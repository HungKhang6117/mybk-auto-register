import {
  ALARM_NAMES,
  COURSE_RESULTS,
  DEFAULT_SETTINGS,
  HCMUT_SSO_HOST,
  KEEP_ALIVE_INTERVAL_MINUTES,
  LATE_ALARM_GRACE_MS,
  MAX_SAFE_CLOCK_OFFSET_MS,
  MESSAGE_TYPES,
  MOCK_PAGE_PATH,
  MODE_LABELS,
  MODES,
  MYBK_DKMH_FORM_URL,
  MYBK_DKMH_PATH_FRAGMENT,
  MYBK_DKMH_URL_PREFIX,
  MYBK_HOST_PREFIX,
  PAGE_STAGE_LABELS,
  PAGE_STAGES,
  PRE_WAKE_LEAD_MS,
  RUN_STATES,
  TEST_RUNNER_PATH,
} from './core/constants.js';
import {
  addLog,
  getLogs,
  logError,
  logInfo,
  logSuccess,
  logWarn,
} from './core/logger.js';
import {
  generateId,
  getState,
  initializeState,
  saveClockSync,
  saveMode,
  updateExecutionState,
  validateConfig,
  validateForScheduling,
} from './core/state-manager.js';
import { MyBKAdapter } from './content/adapters/mybk-adapter.js';

/** Trạng thái tích hợp thực tế của MyBKAdapter (Milestone 4). */
function getAdapterStatus() {
  return {
    mybkImplemented: Boolean(MyBKAdapter.isImplemented),
    supportsVerifiedDelete: Boolean(MyBKAdapter.supportsVerifiedDelete),
    pendingChecklist: MyBKAdapter.pendingSelectorChecklist || [],
  };
}

/** Bộ hẹn giờ trong bộ nhớ cho luồng Canh cổng (trạng thái lõi vẫn lưu bền vững trong chrome.storage.local). */
let gateWatchdogTimer = null;
let gateRetryTimer = null;

function clearGateTimers() {
  if (gateWatchdogTimer !== null) {
    clearTimeout(gateWatchdogTimer);
    gateWatchdogTimer = null;
  }
  if (gateRetryTimer !== null) {
    clearTimeout(gateRetryTimer);
    gateRetryTimer = null;
  }
}

function createInactiveGateState(status = 'IDLE') {
  return {
    active: false,
    runId: null,
    sourceTabId: null,
    targetTabId: null,
    attempt: 0,
    maxAttempts: 0,
    loadTimeoutMs: DEFAULT_SETTINGS.gateLoadTimeoutMs,
    retryDelayMs: DEFAULT_SETTINGS.gateRetryDelayMs,
    dryRun: false,
    source: null,
    status,
    startedAt: null,
    lastAttemptAt: null,
  };
}

function isSsoLoginUrl(url) {
  const lower = String(url || '').toLowerCase();
  return lower.includes(HCMUT_SSO_HOST) || lower.includes('/cas/login');
}

function isDkmhFormUrl(url) {
  const lower = String(url || '').toLowerCase();
  return lower.includes('/dkmh/dangkymonhocform.action');
}

function isDkmhSubsystemUrl(url) {
  return String(url || '').toLowerCase().includes(MYBK_DKMH_PATH_FRAGMENT);
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Định dạng thời gian cục bộ dễ đọc để ghi vào log.
 * @param {number | string | null} value
 * @returns {string}
 */
function formatLocalTime(value) {
  if (!value) return 'không xác định';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return 'không xác định';
  return dt.toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

/**
 * Định dạng độ lệch đồng hồ gọn gàng (ví dụ: "+1.2s", "-0.4s").
 * @param {number} offsetMs
 * @returns {string}
 */
function formatOffsetSeconds(offsetMs) {
  const sec = offsetMs / 1000;
  const sign = sec >= 0 ? '+' : '';
  return `${sign}${sec.toFixed(1)}s`;
}

/**
 * Trích xuất mã đợt đăng ký chuẩn (ví dụ "HK262_D2") từ ô nhập học kỳ/đợt nếu có.
 * @param {string} termPeriod
 * @returns {string}
 */
function extractPeriodCode(termPeriod) {
  const match = /[A-Z]{2}\d{3}_D\d+/i.exec(String(termPeriod ?? ''));
  return match ? match[0].toUpperCase() : '';
}

/**
 * Ước lượng độ lệch giữa đồng hồ cục bộ và thời gian máy chủ MyBK bằng yêu cầu HTTP HEAD
 * cùng nguồn gốc (`same-origin`) thông qua content.js trên tab MyBK đang mở (tránh lỗi CORS
 * khi Service Worker gọi trực tiếp mybk.hcmut.edu.vn bị chuyển hướng sang /my/).
 */
async function calibrateClockOffset() {
  const mybkTabLookup = await findTargetTabByMode(MODES.DRY_RUN_MYBK);
  if (!mybkTabLookup.found || typeof mybkTabLookup.tab?.id !== 'number') {
    const result = await saveClockSync({
      clockOffsetMs: null,
      calibratedAt: new Date().toISOString(),
      rttMs: null,
      serverDateIso: null,
      status: 'ERROR',
      note: 'Hãy mở một tab MyBK để đo độ lệch đồng hồ máy chủ (tránh CORS).',
    });
    await logWarn(`[CLOCK_SYNC] ${result.note}`, { action: 'CALIBRATE_CLOCK', status: 'NO_MYBK_TAB' });
    return { ok: false, clockSync: result };
  }

  const tabId = mybkTabLookup.tab.id;
  let measureResp = null;
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      measureResp = await chrome.tabs.sendMessage(tabId, {
        type: MESSAGE_TYPES.MEASURE_SERVER_CLOCK,
      });
      break;
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await sleep(300);
      }
    }
  }

  if (!measureResp) {
    const reason = lastError?.message || 'chưa kết nối được content script trên tab MyBK (hãy tải lại tab MyBK)';
    const result = await saveClockSync({
      clockOffsetMs: null,
      calibratedAt: new Date().toISOString(),
      rttMs: null,
      serverDateIso: null,
      status: 'ERROR',
      note: `Không đo được giờ máy chủ MyBK qua tab #${tabId} (${reason}). Sẽ sử dụng đồng hồ cục bộ.`,
    });
    await logWarn(`[CLOCK_SYNC] ${result.note}`, { action: 'CALIBRATE_CLOCK', status: 'TAB_UNREACHABLE' });
    return { ok: false, clockSync: result };
  }

  if (!measureResp.ok || !Number.isFinite(measureResp.serverTimeMs)) {
    const reason = measureResp.error || 'máy chủ không trả về header Date hợp lệ';
    const result = await saveClockSync({
      clockOffsetMs: null,
      calibratedAt: new Date().toISOString(),
      rttMs: Number.isFinite(measureResp.rttMs) ? measureResp.rttMs : null,
      serverDateIso: null,
      status: 'ERROR',
      note: `Không đo được giờ máy chủ MyBK (${reason}). Sẽ sử dụng đồng hồ cục bộ.`,
    });
    await logWarn(`[CLOCK_SYNC] ${result.note}`, { action: 'CALIBRATE_CLOCK', status: 'ERROR' });
    return { ok: false, clockSync: result };
  }

  const serverMs = measureResp.serverTimeMs;
  const rttMs = Math.max(0, Number(measureResp.rttMs) || 0);
  const localMidMs = Number.isFinite(measureResp.localMidMs)
    ? measureResp.localMidMs
    : Math.round(Date.now() - rttMs / 2);
  const clockOffsetMs = serverMs - localMidMs;
  const isWithinSafeRange = Math.abs(clockOffsetMs) <= MAX_SAFE_CLOCK_OFFSET_MS;
  const formatted = formatOffsetSeconds(clockOffsetMs);
  const statusSuffix = measureResp.httpStatus ? `, HTTP ${measureResp.httpStatus}` : '';
  const pathSuffix = measureResp.measuredPath ? `, ${measureResp.measuredPath}` : '';

  const note = isWithinSafeRange
    ? `Lệch ${formatted} so với máy chủ MyBK (RTT ${rttMs}ms${statusSuffix}${pathSuffix}) – sẽ tự bù trừ khi lên lịch.`
    : `Lệch ${formatted} vượt ngưỡng an toàn ±120s (RTT ${rttMs}ms${pathSuffix}). Không tự bù trừ, hãy đồng bộ lại giờ máy tính!`;

  const result = await saveClockSync({
    clockOffsetMs,
    calibratedAt: new Date().toISOString(),
    rttMs,
    serverDateIso: new Date(serverMs).toISOString(),
    status: isWithinSafeRange ? 'OK' : 'OUT_OF_RANGE',
    note,
  });

  await (isWithinSafeRange ? logSuccess : logWarn)(`[CLOCK_SYNC] ${note}`, {
    action: 'CALIBRATE_CLOCK',
    status: result.status,
  });

  return { ok: isWithinSafeRange, clockSync: result };
}

/**
 * Tính thời điểm local timestamp đã bù trừ clockOffsetMs (nếu hợp lệ trong ngưỡng ±120s).
 * serverTime ≈ localTime + clockOffsetMs  =>  localTarget = desiredServerTarget - clockOffsetMs.
 *
 * @param {number} desiredTargetTimestamp
 * @param {object} clockSync
 * @returns {{ effectiveTimestamp: number, appliedOffsetMs: number }}
 */
function computeCompensatedTimestamp(desiredTargetTimestamp, clockSync) {
  if (
    clockSync?.status === 'OK' &&
    Number.isFinite(clockSync.clockOffsetMs) &&
    Math.abs(clockSync.clockOffsetMs) <= MAX_SAFE_CLOCK_OFFSET_MS
  ) {
    const compensated = desiredTargetTimestamp - clockSync.clockOffsetMs;
    return {
      effectiveTimestamp: Math.max(Date.now() + 1500, compensated),
      appliedOffsetMs: clockSync.clockOffsetMs,
    };
  }
  return {
    effectiveTimestamp: desiredTargetTimestamp,
    appliedOffsetMs: 0,
  };
}

/**
 * Xóa toàn bộ alarm do extension quản lý.
 * @returns {Promise<void>}
 */
async function clearManagedAlarms() {
  await Promise.all([
    chrome.alarms.clear(ALARM_NAMES.PRE_WAKE),
    chrome.alarms.clear(ALARM_NAMES.TARGET_RUN),
    chrome.alarms.clear(ALARM_NAMES.KEEP_ALIVE),
  ]);
}

/**
 * Tạo cặp alarm đánh thức sớm (nếu đủ thời gian), alarm giữ phiên nhẹ nhàng (nếu bật)
 * và alarm chính đến giờ G.
 *
 * @param {number} targetTimestamp
 * @param {{ enableSessionKeepAlive?: boolean }} [options]
 */
async function createScheduleAlarms(targetTimestamp, options = {}) {
  await clearManagedAlarms();

  const now = Date.now();
  let preWakeScheduledAt = null;
  let keepAliveEnabled = false;

  if (targetTimestamp - now > PRE_WAKE_LEAD_MS + 5000) {
    preWakeScheduledAt = targetTimestamp - PRE_WAKE_LEAD_MS;
    await chrome.alarms.create(ALARM_NAMES.PRE_WAKE, {
      when: preWakeScheduledAt,
    });
  }

  if (
    options.enableSessionKeepAlive &&
    targetTimestamp - now > KEEP_ALIVE_INTERVAL_MINUTES * 60 * 1000 + 15000
  ) {
    keepAliveEnabled = true;
    await chrome.alarms.create(ALARM_NAMES.KEEP_ALIVE, {
      delayInMinutes: KEEP_ALIVE_INTERVAL_MINUTES,
      periodInMinutes: KEEP_ALIVE_INTERVAL_MINUTES,
    });
  }

  await chrome.alarms.create(ALARM_NAMES.TARGET_RUN, {
    when: targetTimestamp,
  });

  return {
    preWakeScheduledAt,
    targetScheduledAt: targetTimestamp,
    keepAliveEnabled,
  };
}

/**
 * Tìm tab đích phù hợp với chế độ hoạt động hiện tại.
 * Với chế độ MyBK thật, ưu tiên tab đang mở `/dkmh/dangKyMonHocForm.action` trước tab trang cổng.
 * @param {string} mode
 */
async function findTargetTabByMode(mode) {
  const allTabs = await chrome.tabs.query({});
  const expectedUrlPrefix = mode === MODES.TEST_MOCK
    ? chrome.runtime.getURL(MOCK_PAGE_PATH)
    : MYBK_HOST_PREFIX;

  const matchingTabs = allTabs.filter(
    (tab) => typeof tab.url === 'string' && tab.url.startsWith(expectedUrlPrefix),
  );

  if (matchingTabs.length === 0) {
    return { found: false, tab: null, expectedUrlPrefix };
  }

  if (mode !== MODES.TEST_MOCK) {
    const activeDkmh = matchingTabs.find((t) => t.active && isDkmhFormUrl(t.url));
    if (activeDkmh) return { found: true, tab: activeDkmh, expectedUrlPrefix };

    const anyDkmh = matchingTabs.find((t) => isDkmhFormUrl(t.url));
    if (anyDkmh) return { found: true, tab: anyDkmh, expectedUrlPrefix };
  }

  const activeMatch = matchingTabs.find((tab) => tab.active) ?? matchingTabs[0];
  return { found: true, tab: activeMatch, expectedUrlPrefix };
}

/**
 * Gửi lệnh kiểm tra DOM tới tab đích thông qua content/content.js.
 * Hỗ trợ thử lại 1 nhịp ngắn nếu dynamic ESM loader (`content-loader.js`) vừa mới nạp xong.
 * @param {number} tabId
 * @param {{ retries?: number }} [options]
 */
async function inspectTargetTab(tabId, options = {}) {
  const maxAttempts = Math.max(1, (options.retries ?? 1) + 1);
  let lastError = null;

  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: MESSAGE_TYPES.INSPECT_MOCK_PAGE,
      });
      if (!response || !response.ok) {
        return {
          ok: false,
          error: response?.error || 'Tab đích không trả về dữ liệu kiểm tra hợp lệ.',
        };
      }
      return response;
    } catch (err) {
      lastError = err;
      if (i < maxAttempts - 1) {
        await sleep(350);
      }
    }
  }

  return {
    ok: false,
    error: `Không thể kết nối tới content script trên tab #${tabId} (hãy tải lại tab đích). Chi tiết: ${lastError?.message ?? String(lastError)}`,
  };
}

/**
 * Định dạng tóm tắt danh sách môn đọc được từ DOM để ghi log.
 * @param {Array<object>} courses
 */
function summarizeCoursesForLog(courses) {
  if (!Array.isArray(courses) || courses.length === 0) {
    return '0 môn';
  }
  const items = courses.map(
    (c) => `${c.courseCode}(${c.groupCode}, trống ${c.availableSlots}/${c.maxSlots})`,
  );
  return `${courses.length} môn: ${items.join('; ')}`;
}

/**
 * Kiểm tra sẵn sàng CHỈ ĐỌC DOM (không sửa dữ liệu Mock – tính năng "Kiểm tra trang Mock").
 */
async function performReadinessCheck(state, context) {
  const modeLabel = MODE_LABELS[state.mode] ?? state.mode;
  const planCount = Array.isArray(state.coursePlan) ? state.coursePlan.length : 0;
  const configValidation = validateConfig(state);

  if (state.mode !== MODES.TEST_MOCK && MyBKAdapter.isImplemented !== true) {
    const message = `[${context.source}] Chế độ ${modeLabel}: MyBKAdapter chưa được tích hợp DOM thật (chờ Milestone 4).`;
    await logWarn(message, { action: context.source, status: 'ADAPTER_NOT_IMPLEMENTED' });
    return { ready: false, message, tabId: null, inspection: null };
  }

  const tabLookup = await findTargetTabByMode(state.mode);
  if (!tabLookup.found || !tabLookup.tab?.id) {
    const targetHint = state.mode === MODES.TEST_MOCK
      ? 'trang mô phỏng (bấm "Mở trang mô phỏng" trước)'
      : 'tab cổng MyBK (https://mybk.hcmut.edu.vn/)';
    const message = `[${context.source}] Chưa sẵn sàng (${modeLabel}): Chưa tìm thấy ${targetHint}.`;
    await logWarn(message, { action: context.source, status: 'TAB_MISSING' });
    return { ready: false, message, tabId: null, inspection: null };
  }

  const inspectResult = await inspectTargetTab(tabLookup.tab.id);
  if (!inspectResult.ok) {
    const message = `[${context.source}] Lỗi đọc DOM trang đích: ${inspectResult.error}`;
    await logError(message, { action: context.source, status: 'INSPECT_FAILED' });
    return { ready: false, message, tabId: tabLookup.tab.id, inspection: null };
  }

  const { readiness, courses = [], inspectedAt } = inspectResult;
  const stageLabel = PAGE_STAGE_LABELS[readiness.stage] ?? readiness.stage;
  const ssoText = readiness.isLoggedIn ? 'SSO hợp lệ' : 'SSO hết hạn';
  const periodText = readiness.periodCode || 'Chưa chọn đợt';

  const inspectionSnapshot = {
    tabId: tabLookup.tab.id,
    readiness,
    courses,
    inspectedAt: inspectedAt || new Date().toISOString(),
  };

  if (!readiness.ready) {
    const message =
      `[${context.source}] Trang đích chưa sẵn sàng | Màn hình: ${stageLabel} | ${ssoText}. ` +
      `${readiness.reason}`;
    await logWarn(message, { action: context.source, status: readiness.stage });
    return {
      ready: false,
      message,
      tabId: tabLookup.tab.id,
      inspection: inspectionSnapshot,
    };
  }

  const courseSummary = summarizeCoursesForLog(courses);
  const configNote = !configValidation.valid
    ? ` Lưu ý kế hoạch môn đang có lỗi: ${configValidation.errors[0]}`
    : (planCount === 0 ? ' (Kế hoạch môn trong popup đang trống).' : ` | Kế hoạch popup: ${planCount} môn.`);

  const message =
    `[${context.source}] Kiểm tra DOM thành công (Tab #${tabLookup.tab.id}) | ${stageLabel} | ` +
    `Đợt: ${periodText} | ${ssoText} | Nhận diện ${courseSummary}.${configNote}`;

  await logSuccess(message, {
    action: context.source,
    status: readiness.stage,
  });

  return {
    ready: true,
    message,
    tabId: tabLookup.tab.id,
    inspection: inspectionSnapshot,
  };
}

/**
 * Phát âm thanh cảnh báo trên tab đích nếu cài đặt âm thanh đang bật.
 * @param {number | null} tabId
 * @param {'SUCCESS' | 'WARN' | 'ERROR'} alertType
 * @param {object} [safetySettings]
 */
async function triggerTabSoundAlert(tabId, alertType, safetySettings) {
  if (!safetySettings?.enableSoundAlert || typeof tabId !== 'number') return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: MESSAGE_TYPES.PLAY_SOUND_ALERT,
      payload: { alertType },
    });
  } catch {
    // Bỏ qua nếu tab chưa nạp content script
  }
}

/**
 * Gửi lệnh `START_EXECUTION` trực tiếp tới tab đã sẵn sàng phân hệ ĐKMH (hoặc tab Mock).
 * @param {object} state
 * @param {number} targetTabId
 * @param {{ source: string, dryRun?: boolean, existingRunId?: string }} context
 */
async function startEngineOnTab(state, targetTabId, context) {
  const runId = context.existingRunId || generateId();
  const periodCode = extractPeriodCode(state.registrationInfo?.termPeriod || '');
  const dryRun = Boolean(context.dryRun) || state.mode === MODES.DRY_RUN_MYBK;

  const initialStatuses = {};
  const initialResults = {};
  state.coursePlan.forEach((item) => {
    initialStatuses[item.id] = {
      courseId: item.id,
      courseCode: item.currentCourseCode || item.targetCourseCode,
      targetCourseCode: item.targetCourseCode || item.currentCourseCode,
      action: item.action,
      status: COURSE_RESULTS.PENDING,
      reason: dryRun ? 'Đang chờ mô phỏng DRY-RUN...' : 'Đang chờ khởi chạy...',
      reasonCode: null,
      resolvedGroup: null,
      updatedAt: new Date().toISOString(),
    };
    initialResults[item.id] = COURSE_RESULTS.PENDING;
  });

  const startMsg =
    `[${context.source}] Đang khởi chạy RegistrationEngine (${state.mode}${dryRun ? ' · DRY-RUN' : ''}) ` +
    `trên tab #${targetTabId} (${state.coursePlan.length} môn)...`;

  await updateExecutionState({
    runState: RUN_STATES.RUNNING,
    runId,
    activeTabId: targetTabId,
    startedAt: new Date().toISOString(),
    preWakeScheduledAt: null,
    targetScheduledAt: null,
    lastCheckMessage: startMsg,
    lastError: null,
    currentPass: 0,
    currentCourseIndex: 0,
    currentCourseCode: null,
    completedCount: 0,
    totalCount: state.coursePlan.length,
    courseStatuses: initialStatuses,
    courseResults: initialResults,
    stopRequested: false,
    gateEntryState: createInactiveGateState('HANDED_OFF'),
  });

  await logInfo(startMsg, { action: context.source, status: RUN_STATES.RUNNING });

  try {
    const startResp = await chrome.tabs.sendMessage(targetTabId, {
      type: MESSAGE_TYPES.START_EXECUTION,
      payload: {
        runId,
        mode: state.mode,
        dryRun,
        coursePlan: state.coursePlan,
        safetySettings: state.safetySettings,
        periodCode,
      },
    });

    if (!startResp?.ok) {
      const errMsg = startResp?.error || 'Tab đích từ chối khởi chạy RegistrationEngine.';
      await logError(errMsg, { action: context.source, status: RUN_STATES.ERROR });
      await updateExecutionState({
        runState: RUN_STATES.ERROR,
        activeTabId: null,
        lastCheckMessage: errMsg,
        lastError: errMsg,
      });
      return { ok: false, errors: [errMsg] };
    }

    return { ok: true, started: true, runId, tabId: targetTabId, message: startMsg };
  } catch (err) {
    const errMsg = `Không gửi được lệnh chạy tới tab #${targetTabId} (hãy tải lại tab đích). Chi tiết: ${err?.message ?? String(err)}`;
    await logError(errMsg, { action: context.source, status: RUN_STATES.ERROR });
    await updateExecutionState({
      runState: RUN_STATES.ERROR,
      activeTabId: null,
      lastCheckMessage: errMsg,
      lastError: errMsg,
    });
    return { ok: false, errors: [errMsg] };
  }
}

/**
 * Dừng luồng Canh cổng (Gate-Entry Retrier) với trạng thái lỗi hoặc dừng an toàn.
 */
async function abortGateEntry(runId, finalState, statusCode, message, alertTabId = null) {
  clearGateTimers();
  const state = await getState();
  if (runId && state.executionState?.gateEntryState?.runId && state.executionState.gateEntryState.runId !== runId) {
    return;
  }

  await updateExecutionState({
    runState: finalState,
    activeTabId: null,
    lastCheckMessage: message,
    lastError: finalState === RUN_STATES.ERROR ? message : null,
    gateEntryState: createInactiveGateState(statusCode),
  });

  if (finalState === RUN_STATES.ERROR) {
    await logError(message, { action: 'GATE_ENTRY', status: statusCode });
    await triggerTabSoundAlert(alertTabId, 'ERROR', state.safetySettings);
  } else {
    await logWarn(message, { action: 'GATE_ENTRY', status: statusCode });
  }
}

/**
 * Lên lịch tải lại DUY NHẤT tab đích (1 tab duy nhất, có delay + jitter 0..1000ms)
 * khi cổng ĐKMH bị 500/502/503/504 hoặc quá thời gian chờ tải.
 */
async function scheduleGateRetry(runId, targetTabId, reason) {
  clearGateTimers();
  const state = await getState();
  const exec = state.executionState;
  const gate = exec?.gateEntryState;

  if (!gate?.active || gate.runId !== runId || exec.stopRequested) {
    return;
  }

  if (gate.attempt >= gate.maxAttempts) {
    await abortGateEntry(
      runId,
      RUN_STATES.ERROR,
      'MAX_ATTEMPTS_REACHED',
      `[GATE_ENTRY] Đã thử ${gate.maxAttempts}/${gate.maxAttempts} lượt nhưng chưa vào được cổng ĐKMH (${reason}). Dừng an toàn.`,
      targetTabId || gate.sourceTabId,
    );
    return;
  }

  const nextAttempt = gate.attempt + 1;
  const jitterMs = Math.floor(Math.random() * 1001);
  const waitMs = Math.max(500, Number(gate.retryDelayMs) || DEFAULT_SETTINGS.gateRetryDelayMs) + jitterMs;
  const retryMsg =
    `[GATE_ENTRY] Lượt ${gate.attempt}/${gate.maxAttempts} thất bại (${reason}). ` +
    `Nghỉ ${waitMs}ms rồi tải lại duy nhất tab #${targetTabId} (lượt ${nextAttempt}/${gate.maxAttempts})...`;

  await updateExecutionState({
    lastCheckMessage: retryMsg,
    gateEntryState: {
      ...gate,
      targetTabId,
      attempt: nextAttempt,
      status: 'WAITING_RETRY',
      lastAttemptAt: new Date().toISOString(),
    },
  });
  await logWarn(retryMsg, { action: 'GATE_ENTRY', status: `RETRY_${nextAttempt}` });

  gateRetryTimer = setTimeout(async () => {
    gateRetryTimer = null;
    try {
      const latest = await getState();
      const latestGate = latest.executionState?.gateEntryState;
      if (!latestGate?.active || latestGate.runId !== runId || latest.executionState?.stopRequested) {
        return;
      }

      const reloadTabId = latestGate.targetTabId || targetTabId;
      await updateExecutionState({
        activeTabId: reloadTabId,
        gateEntryState: {
          ...latestGate,
          status: 'RELOADING_TARGET',
          lastAttemptAt: new Date().toISOString(),
        },
      });

      await chrome.tabs.reload(reloadTabId);
      armGateWatchdog(runId, latestGate.loadTimeoutMs);
    } catch (err) {
      await abortGateEntry(
        runId,
        RUN_STATES.ERROR,
        'TAB_CLOSED',
        `[GATE_ENTRY] Không thể tải lại tab đích (tab có thể đã bị đóng): ${err?.message ?? String(err)}`,
        null,
      );
    }
  }, waitMs);
}

/**
 * Đặt bộ đếm quá thời gian tải cổng (watchdog) cho lượt hiện tại.
 */
function armGateWatchdog(runId, timeoutMs) {
  if (gateWatchdogTimer !== null) {
    clearTimeout(gateWatchdogTimer);
  }
  const safeTimeout = Math.max(5000, Number(timeoutMs) || DEFAULT_SETTINGS.gateLoadTimeoutMs);
  gateWatchdogTimer = setTimeout(async () => {
    gateWatchdogTimer = null;
    try {
      const state = await getState();
      const exec = state.executionState;
      const gate = exec?.gateEntryState;
      if (!gate?.active || gate.runId !== runId || exec.stopRequested) {
        return;
      }

      const watchTabId = gate.targetTabId || gate.sourceTabId;
      if (!gate.targetTabId) {
        // Nếu bấm link mà chưa bắt được tab mới và tab gốc vẫn đứng ở trang cổng -> thử kiểm tra tab gốc
        const inspect = await inspectTargetTab(watchTabId, { retries: 0 });
        if (inspect.ok && inspect.readiness?.stage === PAGE_STAGES.SESSION_EXPIRED) {
          await abortGateEntry(runId, RUN_STATES.ERROR, 'SESSION_EXPIRED', `[GATE_ENTRY] ${inspect.readiness.reason}`, watchTabId);
          return;
        }
        if (
          inspect.ok &&
          (
            inspect.readiness?.stage === PAGE_STAGES.PERIOD_LIST ||
            inspect.readiness?.stage === PAGE_STAGES.PRE_REGISTERED_VIEW ||
            inspect.readiness?.stage === PAGE_STAGES.ADJUSTMENT_VIEW
          )
        ) {
          await evaluateGateTabLoaded(watchTabId, runId);
          return;
        }
      }

      await scheduleGateRetry(
        runId,
        watchTabId,
        `quá thời gian chờ tải cổng (${safeTimeout}ms)`,
      );
    } catch (err) {
      console.error('[MyBK Gate Watchdog]', err);
    }
  }, safeTimeout);
}

/**
 * Đánh giá DOM ngay khi tab đích của Gate-Entry Retrier hoàn tất tải (`status === 'complete'`).
 */
async function evaluateGateTabLoaded(tabId, expectedRunId) {
  clearGateTimers();
  const state = await getState();
  const exec = state.executionState;
  const gate = exec?.gateEntryState;

  if (!gate?.active || gate.runId !== expectedRunId || exec.stopRequested) {
    return;
  }

  let tabInfo = null;
  try {
    tabInfo = await chrome.tabs.get(tabId);
  } catch {
    await abortGateEntry(
      expectedRunId,
      RUN_STATES.ERROR,
      'TAB_CLOSED',
      `[GATE_ENTRY] Tab đích #${tabId} đã bị đóng trong lúc canh cổng.`,
      null,
    );
    return;
  }

  if (isSsoLoginUrl(tabInfo.url)) {
    await abortGateEntry(
      expectedRunId,
      RUN_STATES.ERROR,
      'SESSION_EXPIRED',
      '[GATE_ENTRY] Tab đích bị chuyển hướng về trang đăng nhập HCMUT SSO (hết phiên). Dừng ngay lập tức.',
      tabId,
    );
    return;
  }

  const inspect = await inspectTargetTab(tabId, { retries: 2 });
  if (!inspect.ok) {
    await scheduleGateRetry(expectedRunId, tabId, inspect.error || 'không đọc được DOM sau khi tải');
    return;
  }

  const readiness = inspect.readiness;
  if (readiness?.stage === PAGE_STAGES.SESSION_EXPIRED || readiness?.isLoggedIn === false) {
    await abortGateEntry(
      expectedRunId,
      RUN_STATES.ERROR,
      'SESSION_EXPIRED',
      `[GATE_ENTRY] ${readiness?.reason || 'Phiên đăng nhập SSO đã hết hạn.'}`,
      tabId,
    );
    return;
  }

  if (
    readiness?.stage === PAGE_STAGES.PERIOD_LIST ||
    readiness?.stage === PAGE_STAGES.PRE_REGISTERED_VIEW ||
    readiness?.stage === PAGE_STAGES.ADJUSTMENT_VIEW
  ) {
    const stageLabel = PAGE_STAGE_LABELS[readiness.stage] || readiness.stage;
    const enteredMsg =
      `[GATE_ENTRY] Đã lọt qua cổng đăng ký (${stageLabel}, tab #${tabId}) ở lượt ${gate.attempt}/${gate.maxAttempts}! ` +
      `Chuyển tiếp sang RegistrationEngine (${state.mode}${gate.dryRun ? ' · DRY-RUN' : ''})...`;

    await logSuccess(enteredMsg, { action: 'GATE_ENTRY', status: 'ENTERED' });
    await triggerTabSoundAlert(tabId, 'SUCCESS', state.safetySettings);

    await updateExecutionState({
      lastCheckMessage: enteredMsg,
      lastMockInspection: {
        tabId,
        readiness,
        courses: inspect.courses || [],
        inspectedAt: inspect.inspectedAt || new Date().toISOString(),
      },
      gateEntryState: createInactiveGateState('ENTERED'),
    });

    const latestState = await getState();
    await startEngineOnTab(latestState, tabId, {
      source: gate.source || 'GATE_ENTRY',
      dryRun: gate.dryRun,
      existingRunId: expectedRunId,
    });
    return;
  }

  if (readiness?.stage === PAGE_STAGES.SERVER_ERROR) {
    await scheduleGateRetry(expectedRunId, tabId, readiness.reason || 'lỗi máy chủ 500/502/503/504');
    return;
  }

  // Nếu vẫn ở trang lỗi/không xác định sau khi tải -> coi là cổng chưa mở/lỗi tải và thử reload lại tab đích
  await scheduleGateRetry(
    expectedRunId,
    tabId,
    readiness?.reason || `màn hình chưa sẵn sàng (${readiness?.stage || PAGE_STAGES.UNKNOWN})`,
  );
}

/**
 * Khởi động luồng Canh cổng có kiểm soát & Tab Handoff:
 * - Nếu bắt đầu từ `PORTAL_ENTRY`: bấm DUY NHẤT 1 lần vào "Đăng ký Môn học", chờ bắt tab mới (`openerTabId`)
 *   hoặc điều hướng cùng tab, sau đó chỉ reload duy nhất tab đích nếu gặp 502/503/504/timeout.
 * - Nếu tab đích đã ở `/dkmh/` nhưng đang lỗi 502/503/504: reload duy nhất tab đó theo đúng giới hạn.
 */
async function startGateEntryFlow(state, sourceTabId, context, options = {}) {
  clearGateTimers();
  const runId = generateId();
  const dryRun = Boolean(context.dryRun) || state.mode === MODES.DRY_RUN_MYBK;
  const maxAttempts = Math.max(1, Number(state.safetySettings?.gateMaxAttempts) || DEFAULT_SETTINGS.gateMaxAttempts);
  const loadTimeoutMs = Math.max(5000, Number(state.safetySettings?.gateLoadTimeoutMs) || DEFAULT_SETTINGS.gateLoadTimeoutMs);
  const retryDelayMs = Math.max(500, Number(state.safetySettings?.gateRetryDelayMs) || DEFAULT_SETTINGS.gateRetryDelayMs);
  const alreadyOnDkmh = Boolean(options.alreadyOnDkmh);

  const gateState = {
    active: true,
    runId,
    sourceTabId,
    targetTabId: alreadyOnDkmh ? sourceTabId : null,
    attempt: 1,
    maxAttempts,
    loadTimeoutMs,
    retryDelayMs,
    dryRun,
    source: context.source,
    status: alreadyOnDkmh ? 'RELOADING_TARGET' : 'CLICKING_PORTAL',
    startedAt: new Date().toISOString(),
    lastAttemptAt: new Date().toISOString(),
  };

  const initMsg = alreadyOnDkmh
    ? `[GATE_ENTRY] Tab #${sourceTabId} đang ở phân hệ ĐKMH nhưng chưa tải xong/gặp lỗi. Bắt đầu canh cổng có kiểm soát (tối đa ${maxAttempts} lượt)...`
    : `[GATE_ENTRY] Bắt đầu canh cổng từ tab cổng MyBK #${sourceTabId}: bấm "Đăng ký Môn học" 1 lần và chờ Tab Handoff (tối đa ${maxAttempts} lượt)...`;

  await updateExecutionState({
    runState: RUN_STATES.RUNNING,
    runId,
    activeTabId: sourceTabId,
    startedAt: new Date().toISOString(),
    preWakeScheduledAt: null,
    targetScheduledAt: null,
    lastCheckMessage: initMsg,
    lastError: null,
    stopRequested: false,
    gateEntryState: gateState,
  });

  await logInfo(initMsg, { action: 'GATE_ENTRY', status: 'STARTED' });

  if (alreadyOnDkmh) {
    try {
      await chrome.tabs.reload(sourceTabId);
      armGateWatchdog(runId, loadTimeoutMs);
      return { ok: true, started: true, gateEntry: true, runId, tabId: sourceTabId, message: initMsg };
    } catch (err) {
      const errMsg = `[GATE_ENTRY] Không thể tải lại tab #${sourceTabId}: ${err?.message ?? String(err)}`;
      await abortGateEntry(runId, RUN_STATES.ERROR, 'RELOAD_FAILED', errMsg, null);
      return { ok: false, errors: [errMsg] };
    }
  }

  // Bấm nút "Đăng ký Môn học" DUY NHẤT 1 LẦN
  try {
    const clickResp = await chrome.tabs.sendMessage(sourceTabId, {
      type: MESSAGE_TYPES.CLICK_PORTAL_ENTRY,
    });

    if (!clickResp?.ok) {
      const errMsg = `[GATE_ENTRY] Không thể bấm nút "Đăng ký Môn học": ${clickResp?.clickResult?.message || clickResp?.error || 'không rõ nguyên nhân'}`;
      await abortGateEntry(runId, RUN_STATES.ERROR, 'CLICK_FAILED', errMsg, sourceTabId);
      return { ok: false, errors: [errMsg] };
    }

    const clickNote = `[GATE_ENTRY] ${clickResp.clickResult?.message || 'Đã bấm nút Đăng ký Môn học 1 lần.'} Đang chờ Tab Handoff...`;
    await logInfo(clickNote, { action: 'GATE_ENTRY', status: 'WAITING_HANDOFF' });
    await updateExecutionState({
      lastCheckMessage: clickNote,
      gateEntryState: {
        ...gateState,
        status: 'WAITING_HANDOFF',
      },
    });

    armGateWatchdog(runId, loadTimeoutMs);
    return { ok: true, started: true, gateEntry: true, runId, tabId: sourceTabId, message: clickNote };
  } catch (err) {
    const errMsg = `[GATE_ENTRY] Lỗi gửi lệnh bấm cổng tới tab #${sourceTabId}: ${err?.message ?? String(err)}`;
    await abortGateEntry(runId, RUN_STATES.ERROR, 'MESSAGE_FAILED', errMsg, null);
    return { ok: false, errors: [errMsg] };
  }
}

/**
 * Khởi chạy RegistrationEngine trên tab đích phù hợp theo chế độ hiện tại.
 * - Với TEST_MOCK: chạy thẳng trên tab Mock.
 * - Với DRY_RUN_MYBK / LIVE_MYBK:
 *   + Nếu đã ở `/dkmh/dangKyMonHocForm.action` và trang sẵn sàng: chạy thẳng Engine.
 *   + Nếu đang ở `PORTAL_ENTRY` hoặc `/dkmh/` đang lỗi 502/503/504 và bật `enableGateEntryRetrier`:
 *     chạy Controlled Gate-Entry Retrier + Tab Handoff rồi tự bàn giao sang Engine.
 *
 * @param {object} state
 * @param {{ source: 'MANUAL_EXECUTION' | 'ALARM' | 'RECOVERY', dryRun?: boolean }} context
 */
async function launchExecution(state, context) {
  const isMybkMode = state.mode === MODES.DRY_RUN_MYBK || state.mode === MODES.LIVE_MYBK;
  if (isMybkMode && MyBKAdapter.isImplemented !== true) {
    const msg = 'MyBKAdapter chưa được tích hợp DOM thật – vui lòng hoàn thiện Milestone 4 trước khi chạy trên MyBK.';
    await logError(`[${context.source}] ${msg}`, {
      action: context.source,
      status: 'ADAPTER_NOT_IMPLEMENTED',
    });
    await updateExecutionState({
      runState: RUN_STATES.ERROR,
      lastCheckMessage: msg,
      lastError: msg,
      activeTabId: null,
    });
    return { ok: false, errors: [msg] };
  }

  const configValidation = validateConfig(state);
  if (!configValidation.valid) {
    const msg = `Không thể chạy do lỗi cấu hình: ${configValidation.errors.join(' ')}`;
    await logWarn(msg, { action: context.source, status: 'VALIDATION_FAILED' });
    return { ok: false, errors: configValidation.errors };
  }

  if (!Array.isArray(state.coursePlan) || state.coursePlan.length === 0) {
    const msg = 'Danh sách kế hoạch môn học đang trống. Vui lòng thêm ít nhất 1 môn trước khi chạy.';
    await logWarn(msg, { action: context.source, status: 'EMPTY_PLAN' });
    return { ok: false, errors: [msg] };
  }

  const tabLookup = await findTargetTabByMode(state.mode);
  if (!tabLookup.found || !tabLookup.tab?.id) {
    const hint = state.mode === MODES.TEST_MOCK
      ? 'Chưa tìm thấy tab trang mô phỏng. Hãy bấm "Mở trang mô phỏng" trước khi chạy.'
      : `Chưa tìm thấy tab cổng MyBK (${MYBK_HOST_PREFIX}). Hãy đăng nhập MyBK trước khi chạy.`;
    await logWarn(hint, { action: context.source, status: 'TAB_MISSING' });
    await updateExecutionState({
      runState: RUN_STATES.ERROR,
      lastCheckMessage: hint,
      lastError: hint,
      activeTabId: null,
    });
    return { ok: false, errors: [hint] };
  }

  const targetTab = tabLookup.tab;
  const targetTabId = targetTab.id;

  // Nhánh MyBK thật: kiểm tra xem có cần chạy Gate-Entry Retrier + Tab Handoff không
  if (isMybkMode) {
    const gateEnabled = state.safetySettings?.enableGateEntryRetrier !== false;
    const inspect = await inspectTargetTab(targetTabId, { retries: 1 });
    const stage = inspect.ok ? inspect.readiness?.stage : PAGE_STAGES.UNKNOWN;

    if (stage === PAGE_STAGES.SESSION_EXPIRED) {
      const msg = `[${context.source}] ${inspect.readiness?.reason || 'Phiên SSO đã hết hạn.'}`;
      await logError(msg, { action: context.source, status: PAGE_STAGES.SESSION_EXPIRED });
      await updateExecutionState({
        runState: RUN_STATES.ERROR,
        lastCheckMessage: msg,
        lastError: msg,
        activeTabId: null,
      });
      return { ok: false, errors: [msg] };
    }

    if (stage === PAGE_STAGES.PORTAL_ENTRY) {
      if (gateEnabled) {
        return startGateEntryFlow(state, targetTabId, context, { alreadyOnDkmh: false });
      }
      const msg =
        `Tab MyBK #${targetTabId} đang ở trang cổng ban đầu (chưa vào ${MYBK_DKMH_FORM_URL}). ` +
        'Hãy bật "Canh cổng tự động" trong mục 3 hoặc tự mở sẵn trang ĐKMH trước khi chạy.';
      await logWarn(msg, { action: context.source, status: 'PORTAL_ENTRY_GATE_DISABLED' });
      return { ok: false, errors: [msg] };
    }

    const needDkmhReload =
      isDkmhSubsystemUrl(targetTab.url) &&
      (!inspect.ok || stage === PAGE_STAGES.SERVER_ERROR || stage === PAGE_STAGES.UNKNOWN);

    if (needDkmhReload && gateEnabled) {
      return startGateEntryFlow(state, targetTabId, context, { alreadyOnDkmh: true });
    }
  }

  return startEngineOnTab(state, targetTabId, context);
}

/**
 * Gửi lệnh STOP_EXECUTION tới tab đang chạy (nếu có).
 * @param {number | null} activeTabId
 */
async function notifyActiveTabsToStop(activeTabId, gateEntryState = null) {
  const targetIds = new Set();
  if (typeof activeTabId === 'number') {
    targetIds.add(activeTabId);
  }
  if (typeof gateEntryState?.sourceTabId === 'number') {
    targetIds.add(gateEntryState.sourceTabId);
  }
  if (typeof gateEntryState?.targetTabId === 'number') {
    targetIds.add(gateEntryState.targetTabId);
  }
  const [mockTab, mybkTab] = await Promise.all([
    findTargetTabByMode(MODES.TEST_MOCK),
    findTargetTabByMode(MODES.DRY_RUN_MYBK),
  ]);
  if (mockTab.found && typeof mockTab.tab?.id === 'number') {
    targetIds.add(mockTab.tab.id);
  }
  if (mybkTab.found && typeof mybkTab.tab?.id === 'number') {
    targetIds.add(mybkTab.tab.id);
  }

  await Promise.all(
    Array.from(targetIds).map((tabId) =>
      chrome.tabs
        .sendMessage(tabId, { type: MESSAGE_TYPES.STOP_EXECUTION })
        .catch(() => {}),
    ),
  );
}

/**
 * Phục hồi trạng thái lịch và phiên làm việc sau khi Service Worker khởi động lại.
 */
async function recoverStateOnBoot(triggerReason) {
  const state = await initializeState();
  const exec = state.executionState;

  // Khóa an toàn: nếu mode lưu trữ là LIVE_MYBK nhưng M4 chưa triển khai -> ép về TEST_MOCK
  if (state.mode === MODES.LIVE_MYBK && MyBKAdapter.isImplemented !== true) {
    await saveMode(MODES.TEST_MOCK);
    await logWarn('Phát hiện mode LIVE_MYBK khi MyBKAdapter chưa tích hợp DOM thật. Đã tự khóa về TEST_MOCK.', {
      action: 'SW_BOOT_GUARD',
      status: MODES.TEST_MOCK,
    });
  }

  await logInfo(
    `Service Worker khởi động (${triggerReason}). Trạng thái lưu trữ: ${exec.runState}, Chế độ: ${state.mode}.`,
    { action: 'SW_BOOT', status: exec.runState },
  );

  if (exec.runState === RUN_STATES.SCHEDULED && Number.isFinite(exec.targetScheduledAt)) {
    const now = Date.now();
    const diffMs = exec.targetScheduledAt - now;

    if (diffMs > 2000) {
      const existingTargetAlarm = await chrome.alarms.get(ALARM_NAMES.TARGET_RUN);
      if (!existingTargetAlarm) {
        const alarms = await createScheduleAlarms(exec.targetScheduledAt, {
          enableSessionKeepAlive: state.safetySettings?.enableSessionKeepAlive,
        });
        await updateExecutionState({
          preWakeScheduledAt: alarms.preWakeScheduledAt,
          targetScheduledAt: alarms.targetScheduledAt,
          lastCheckMessage: `Đã khôi phục lịch chạy lúc ${formatLocalTime(exec.targetScheduledAt)} sau khi khởi động lại.`,
        });
        await logInfo(
          `Đã khôi phục chrome.alarms cho lịch lúc ${formatLocalTime(exec.targetScheduledAt)}.`,
          { action: 'RECOVER_SCHEDULE', status: RUN_STATES.SCHEDULED },
        );
      }
      return;
    }

    if (Math.abs(diffMs) <= LATE_ALARM_GRACE_MS) {
      await clearManagedAlarms();
      await logWarn(
        `Phát hiện lịch đến hạn muộn nhẹ (${Math.round(Math.abs(diffMs) / 1000)} giây) khi phục hồi SW. Khởi chạy ngay trên chế độ ${state.mode}.`,
        { action: 'RECOVER_SCHEDULE', status: 'LATE_TRIGGER' },
      );
      await launchExecution(state, { source: 'RECOVERY' });
      return;
    }

    await clearManagedAlarms();
    const expiredMsg = `Lịch chạy lúc ${formatLocalTime(exec.targetScheduledAt)} đã qua hạn khi Chrome không hoạt động. Đã hủy lịch cũ để đảm bảo an toàn.`;
    await updateExecutionState({
      runState: RUN_STATES.STOPPED,
      preWakeScheduledAt: null,
      targetScheduledAt: null,
      lastCheckMessage: expiredMsg,
      lastError: expiredMsg,
    });
    await logWarn(expiredMsg, { action: 'RECOVER_SCHEDULE', status: 'EXPIRED' });
    return;
  }

  if (exec.runState === RUN_STATES.RUNNING) {
    clearGateTimers();
    await clearManagedAlarms();
    const interruptMsg = 'Phát hiện phiên chạy trước bị gián đoạn khi Service Worker khởi động lại. Đã chuyển sang trạng thái STOPPED để đảm bảo an toàn.';
    await updateExecutionState({
      runState: RUN_STATES.STOPPED,
      activeTabId: null,
      stopRequested: true,
      gateEntryState: createInactiveGateState('INTERRUPTED'),
      lastCheckMessage: interruptMsg,
      lastError: interruptMsg,
    });
    await logWarn(interruptMsg, { action: 'RECOVER_RUNNING', status: RUN_STATES.STOPPED });
  }
}

/**
 * Xử lý sự kiện khi đến hạn chrome.alarms.
 */
async function handleAlarm(alarm) {
  if (
    alarm.name !== ALARM_NAMES.PRE_WAKE &&
    alarm.name !== ALARM_NAMES.TARGET_RUN &&
    alarm.name !== ALARM_NAMES.KEEP_ALIVE
  ) {
    return;
  }

  const state = await getState();
  const exec = state.executionState;

  if (exec.runState !== RUN_STATES.SCHEDULED || exec.stopRequested) {
    await clearManagedAlarms();
    await logInfo(
      `Bỏ qua alarm ${alarm.name} vì trạng thái hiện tại là ${exec.runState} (không còn SCHEDULED).`,
      { action: 'ALARM_IGNORED', status: exec.runState },
    );
    return;
  }

  if (alarm.name === ALARM_NAMES.KEEP_ALIVE) {
    if (!state.safetySettings?.enableSessionKeepAlive) {
      await chrome.alarms.clear(ALARM_NAMES.KEEP_ALIVE);
      return;
    }
    const tabLookup = await findTargetTabByMode(state.mode);
    if (!tabLookup.found || !tabLookup.tab?.id) {
      await logWarn(
        `[KEEP_ALIVE] Chưa thấy tab đích cho chế độ ${state.mode} trước giờ G (${formatLocalTime(exec.targetScheduledAt)}).`,
        { action: 'KEEP_ALIVE', status: 'TAB_MISSING' },
      );
      return;
    }
    try {
      const ping = await chrome.tabs.sendMessage(tabLookup.tab.id, {
        type: MESSAGE_TYPES.KEEP_ALIVE_PING,
      });
      const ssoOk = ping?.readiness?.isLoggedIn;
      const stage = ping?.readiness?.stage || PAGE_STAGES.UNKNOWN;
      const tabLabel = state.mode === MODES.TEST_MOCK ? 'Mock' : 'MyBK';
      if (ssoOk) {
        await logInfo(
          `[KEEP_ALIVE] Kiểm tra nhẹ tab ${tabLabel} #${tabLookup.tab.id}: SSO hợp lệ, màn hình ${stage}.`,
          { action: 'KEEP_ALIVE', status: 'OK' },
        );
      } else {
        await logWarn(
          `[KEEP_ALIVE] Cảnh báo: tab ${tabLabel} #${tabLookup.tab.id} báo hết phiên SSO hoặc không sẵn sàng (${stage})!`,
          { action: 'KEEP_ALIVE', status: stage },
        );
      }
    } catch {
      await logWarn(
        `[KEEP_ALIVE] Không thể ping tab #${tabLookup.tab.id}. Hãy kiểm tra lại tab đích.`,
        { action: 'KEEP_ALIVE', status: 'PING_FAILED' },
      );
    }
    return;
  }

  if (alarm.name === ALARM_NAMES.PRE_WAKE) {
    const tabLookup = await findTargetTabByMode(state.mode);
    const preWakeMsg = tabLookup.found
      ? `Đánh thức sớm trước giờ G (${formatLocalTime(exec.targetScheduledAt)}): Đã tìm thấy tab đích #${tabLookup.tab.id}. Giữ Chrome mở để chờ đến giờ G.`
      : `Đánh thức sớm trước giờ G (${formatLocalTime(exec.targetScheduledAt)}): CHƯA tìm thấy tab đích cho chế độ ${state.mode}. Vui lòng mở sẵn tab đích ngay!`;

    await updateExecutionState({
      preWakeScheduledAt: null,
      lastCheckMessage: preWakeMsg,
    });

    if (tabLookup.found) {
      await logInfo(preWakeMsg, { action: 'PRE_WAKE', status: 'TAB_FOUND' });
    } else {
      await logWarn(preWakeMsg, { action: 'PRE_WAKE', status: 'TAB_MISSING' });
    }
    return;
  }

  if (alarm.name === ALARM_NAMES.TARGET_RUN) {
    await clearManagedAlarms();
    await logInfo(
      `Đã đến giờ G (${formatLocalTime(Date.now())}). Kích hoạt phiên thực thi theo chế độ ${state.mode}...`,
      { action: 'TARGET_ALARM', status: RUN_STATES.RUNNING },
    );

    await launchExecution(state, { source: 'ALARM' });
  }
}

/**
 * Hàm chạy trong MAIN world của tab MyBK để cài đặt One-Shot Confirm Guard:
 * - Lưu `window.confirm` gốc (không bọc chồng nhiều lớp).
 * - Chỉ trả `true` cho DUY NHẤT 1 lần gọi `window.confirm(msg)` khi nội dung khớp đúng mã môn
 *   và bối cảnh hủy/xóa đăng ký (VD: "Bạn chắc chắn muốn hủy đăng ký CO3001?").
 * - Lập tức khôi phục `window.confirm` gốc sau 1 lần gọi hoặc khi hết `timeoutMs`.
 * - Nếu bắt gặp hộp thoại KHÔNG khớp mã môn, khôi phục gốc và chuyển tiếp cho người dùng xem.
 *
 * @param {string} expectedCode
 * @param {number} timeoutMs
 */
function armOneShotConfirmInMainWorld(expectedCode, timeoutMs) {
  const key = '__MYBK_AUTO_REGISTER_ONE_SHOT_CONFIRM__';
  const prev = window[key];
  if (prev && typeof prev.restore === 'function') {
    prev.restore();
  }

  const originalConfirm = (prev && typeof prev.originalConfirm === 'function')
    ? prev.originalConfirm
    : window.confirm;

  const cleanCode = String(expectedCode || '').trim().toUpperCase();
  const escapedCode = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const codeBoundaryRe = new RegExp(`(^|[^A-Z0-9])${escapedCode}([^A-Z0-9]|$)`, 'i');

  const guardState = {
    armed: true,
    expectedCode: cleanCode,
    originalConfirm,
    called: false,
    matched: false,
    timedOut: false,
    lastMessage: null,
    timerId: null,
    restore() {
      if (guardState.timerId !== null) {
        window.clearTimeout(guardState.timerId);
        guardState.timerId = null;
      }
      if (window.confirm !== originalConfirm) {
        window.confirm = originalConfirm;
      }
      guardState.armed = false;
    },
  };

  window.confirm = function mybkOneShotConfirm(rawMessage) {
    // Khôi phục ngay lập tức TRƯỚC mọi xử lý để đảm bảo tuyệt đối chỉ chạy 1 lần duy nhất
    guardState.restore();

    const normalizedMsg = String(rawMessage ?? '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim();
    const lowerMsg = normalizedMsg.toLowerCase();

    const hasCourseCode = cleanCode.length > 0 && codeBoundaryRe.test(normalizedMsg);
    const hasDeleteContext =
      lowerMsg.includes('hủy đăng ký') ||
      lowerMsg.includes('huỷ đăng ký') ||
      lowerMsg.includes('xóa') ||
      lowerMsg.includes('xoá') ||
      lowerMsg.includes('hủy') ||
      lowerMsg.includes('huỷ');

    guardState.called = true;
    guardState.lastMessage = normalizedMsg;
    guardState.matched = hasCourseCode && hasDeleteContext;

    if (guardState.matched) {
      return true;
    }

    // Không khớp mã môn -> gọi lại hộp thoại gốc để người dùng tự quyết định
    return originalConfirm.call(window, rawMessage);
  };

  guardState.timerId = window.setTimeout(() => {
    if (guardState.armed) {
      guardState.timedOut = true;
      guardState.restore();
    }
  }, timeoutMs);

  window[key] = guardState;
  return { armed: true, expectedCode: cleanCode, timeoutMs };
}

/**
 * Hàm chạy trong MAIN world để dọn sạch trạng thái/timer của One-Shot Confirm Guard
 * và đảm bảo `window.confirm` đã trở về nguyên bản.
 */
function disarmOneShotConfirmInMainWorld() {
  const key = '__MYBK_AUTO_REGISTER_ONE_SHOT_CONFIRM__';
  const state = window[key];
  if (!state) {
    return { disarmed: true, called: false, matched: false, timedOut: false, lastMessage: null };
  }
  if (typeof state.restore === 'function') {
    state.restore();
  }
  const snapshot = {
    disarmed: true,
    called: Boolean(state.called),
    matched: Boolean(state.matched),
    timedOut: Boolean(state.timedOut),
    lastMessage: state.lastMessage ?? null,
  };
  delete window[key];
  return snapshot;
}

/**
 * Kiểm tra quyền gọi One-Shot Confirm Guard: chỉ chấp nhận tab đang mở đúng `/dkmh/` của MyBK.
 * @param {chrome.runtime.MessageSender} sender
 */
function validateOneShotConfirmSender(sender) {
  const tabId = sender?.tab?.id;
  const tabUrl = sender?.tab?.url || '';
  if (typeof tabId !== 'number') {
    return { valid: false, error: 'Không xác định được tabId gửi yêu cầu One-Shot Confirm Guard.' };
  }
  if (!tabUrl.startsWith(MYBK_DKMH_URL_PREFIX)) {
    return {
      valid: false,
      error: `Từ chối cài One-Shot Confirm Guard ngoài phạm vi phân hệ ĐKMH (${MYBK_DKMH_URL_PREFIX}).`,
    };
  }
  return { valid: true, tabId, tabUrl };
}

const BACKGROUND_MESSAGE_TYPES = new Set([
  MESSAGE_TYPES.GET_STATE,
  MESSAGE_TYPES.SET_MODE,
  MESSAGE_TYPES.CALIBRATE_CLOCK,
  MESSAGE_TYPES.ARM_ONE_SHOT_CONFIRM,
  MESSAGE_TYPES.DISARM_ONE_SHOT_CONFIRM,
  MESSAGE_TYPES.SCHEDULE_START,
  MESSAGE_TYPES.SCHEDULE_CANCEL,
  MESSAGE_TYPES.MANUAL_STOP,
  MESSAGE_TYPES.OPEN_MOCK_PAGE,
  MESSAGE_TYPES.OPEN_TEST_RUNNER,
  MESSAGE_TYPES.RUN_MOCK_CHECK,
  MESSAGE_TYPES.RUN_MOCK_EXECUTION,
  MESSAGE_TYPES.NAVIGATE_MOCK_STAGE,
  MESSAGE_TYPES.EXECUTION_PROGRESS,
]);

async function handleMessage(message, sender) {
  const type = message?.type;

  switch (type) {
    case MESSAGE_TYPES.GET_STATE: {
      const [state, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);
      return { ok: true, state, logs, alarms, adapterStatus: getAdapterStatus() };
    }

    case MESSAGE_TYPES.SET_MODE: {
      const nextMode = message.payload?.mode;
      const liveConfirmed = Boolean(message.payload?.liveConfirmed);
      const result = await saveMode(nextMode, {
        mybkImplemented: MyBKAdapter.isImplemented,
        liveConfirmed,
      });

      if (!result.ok) {
        await logWarn(`Từ chối chuyển sang chế độ ${String(nextMode)}: ${result.errors.join(' ')}`, {
          action: 'SET_MODE',
          status: 'BLOCKED',
        });
      } else {
        await logInfo(`Đã chuyển chế độ hoạt động sang ${MODE_LABELS[nextMode] || nextMode}.`, {
          action: 'SET_MODE',
          status: nextMode,
        });
      }

      const [state, logs] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
      ]);
      return {
        ok: result.ok,
        errors: result.errors,
        state,
        logs,
        adapterStatus: getAdapterStatus(),
      };
    }

    case MESSAGE_TYPES.CALIBRATE_CLOCK: {
      const cal = await calibrateClockOffset();
      const [state, logs] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
      ]);
      return {
        ok: cal.ok,
        clockSync: cal.clockSync,
        message: cal.clockSync.note,
        state,
        logs,
        adapterStatus: getAdapterStatus(),
      };
    }

    case MESSAGE_TYPES.ARM_ONE_SHOT_CONFIRM: {
      const check = validateOneShotConfirmSender(sender);
      if (!check.valid) {
        await logWarn(`[CONFIRM_GUARD] ${check.error}`, { action: 'ARM_ONE_SHOT_CONFIRM', status: 'BLOCKED' });
        return { ok: false, error: check.error };
      }

      const courseCode = String(message.payload?.courseCode ?? '').trim().toUpperCase();
      if (!courseCode || !/^[A-Z0-9_-]{3,20}$/.test(courseCode)) {
        return { ok: false, error: `Mã môn học không hợp lệ cho One-Shot Confirm Guard: "${courseCode}".` };
      }

      const rawTimeout = Number(message.payload?.timeoutMs);
      const safeTimeoutMs = Number.isFinite(rawTimeout)
        ? Math.min(8000, Math.max(1000, Math.round(rawTimeout)))
        : 4000;

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: check.tabId },
          world: 'MAIN',
          func: armOneShotConfirmInMainWorld,
          args: [courseCode, safeTimeoutMs],
        });
        const armedResult = results?.[0]?.result;
        if (!armedResult?.armed) {
          return { ok: false, error: 'Không nhận được xác nhận kích hoạt One-Shot Confirm Guard trong MAIN world.' };
        }
        return { ok: true, ...armedResult };
      } catch (err) {
        const errMsg = `Lỗi cài One-Shot Confirm Guard trên tab #${check.tabId}: ${err?.message ?? String(err)}`;
        await logError(`[CONFIRM_GUARD] ${errMsg}`, { action: 'ARM_ONE_SHOT_CONFIRM', status: 'ERROR' });
        return { ok: false, error: errMsg };
      }
    }

    case MESSAGE_TYPES.DISARM_ONE_SHOT_CONFIRM: {
      const check = validateOneShotConfirmSender(sender);
      if (!check.valid) {
        return { ok: false, error: check.error };
      }

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: check.tabId },
          world: 'MAIN',
          func: disarmOneShotConfirmInMainWorld,
        });
        const snapshot = results?.[0]?.result || { disarmed: true, called: false, matched: false };
        return { ok: true, ...snapshot };
      } catch (err) {
        return { ok: false, error: err?.message ?? String(err) };
      }
    }

    case MESSAGE_TYPES.SCHEDULE_START: {
      const state = await getState();
      if (state.mode !== MODES.TEST_MOCK && MyBKAdapter.isImplemented !== true) {
        const errMsg = `Không thể lên lịch ở chế độ ${MODE_LABELS[state.mode]}: MyBKAdapter chưa tích hợp DOM thật (chờ Milestone 4).`;
        await logWarn(errMsg, { action: 'SCHEDULE_START', status: 'ADAPTER_NOT_IMPLEMENTED' });
        return { ok: false, errors: [errMsg] };
      }

      const validation = validateForScheduling(state, Date.now());
      if (!validation.valid) {
        await logWarn(`Không thể lên lịch: ${validation.errors.join(' ')}`, {
          action: 'SCHEDULE_START',
          status: 'VALIDATION_FAILED',
        });
        return { ok: false, errors: validation.errors };
      }

      const desiredTimestamp = state.schedule.scheduledTimestamp;
      const { effectiveTimestamp, appliedOffsetMs } = computeCompensatedTimestamp(
        desiredTimestamp,
        state.clockSync,
      );

      const alarmsCreated = await createScheduleAlarms(effectiveTimestamp, {
        enableSessionKeepAlive: state.safetySettings?.enableSessionKeepAlive,
      });
      const runId = generateId();

      const offsetNote = appliedOffsetMs !== 0
        ? ` [Đã bù lệch đồng hồ ${formatOffsetSeconds(appliedOffsetMs)} → kích hoạt cục bộ lúc ${formatLocalTime(effectiveTimestamp)}]`
        : '';
      const keepAliveNote = alarmsCreated.keepAliveEnabled
        ? ` | Giữ phiên nhẹ mỗi ${KEEP_ALIVE_INTERVAL_MINUTES} phút.`
        : '';
      const msg = alarmsCreated.preWakeScheduledAt
        ? `Đã lên lịch chạy lúc ${formatLocalTime(desiredTimestamp)}${offsetNote} (đánh thức sớm lúc ${formatLocalTime(alarmsCreated.preWakeScheduledAt)}).${keepAliveNote}`
        : `Đã lên lịch chạy lúc ${formatLocalTime(desiredTimestamp)}${offsetNote} (không cần đánh thức sớm vì còn dưới 65 giây).${keepAliveNote}`;

      await updateExecutionState({
        runState: RUN_STATES.SCHEDULED,
        runId,
        activeTabId: null,
        startedAt: null,
        preWakeScheduledAt: alarmsCreated.preWakeScheduledAt,
        targetScheduledAt: alarmsCreated.targetScheduledAt,
        lastCheckMessage: msg,
        lastError: null,
        currentPass: 0,
        currentCourseIndex: 0,
        currentCourseCode: null,
        completedCount: 0,
        totalCount: state.coursePlan.length,
        courseResults: {},
        courseStatuses: {},
        stopRequested: false,
      });

      await logSuccess(msg, {
        action: 'SCHEDULE_START',
        status: RUN_STATES.SCHEDULED,
      });

      const [nextState, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);

      return { ok: true, message: msg, state: nextState, logs, alarms, adapterStatus: getAdapterStatus() };
    }

    case MESSAGE_TYPES.SCHEDULE_CANCEL: {
      await clearManagedAlarms();
      const msg = 'Đã hủy lịch chạy tự động.';
      await updateExecutionState({
        runState: RUN_STATES.IDLE,
        activeTabId: null,
        preWakeScheduledAt: null,
        targetScheduledAt: null,
        lastCheckMessage: msg,
        lastError: null,
        stopRequested: false,
      });

      await logInfo(msg, { action: 'SCHEDULE_CANCEL', status: RUN_STATES.IDLE });

      const [nextState, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);

      return { ok: true, message: msg, state: nextState, logs, alarms, adapterStatus: getAdapterStatus() };
    }

    case MESSAGE_TYPES.MANUAL_STOP: {
      const current = await getState();
      clearGateTimers();
      await clearManagedAlarms();
      await notifyActiveTabsToStop(
        current.executionState?.activeTabId ?? null,
        current.executionState?.gateEntryState ?? null,
      );

      const msg = 'Đã kích hoạt DỪNG KHẨN CẤP (STOP). Đã hủy mọi lịch chờ, dừng canh cổng và gửi lệnh dừng tức thời tới tiến trình đang chạy.';
      await updateExecutionState({
        runState: RUN_STATES.STOPPED,
        activeTabId: null,
        preWakeScheduledAt: null,
        targetScheduledAt: null,
        lastCheckMessage: msg,
        lastError: null,
        stopRequested: true,
        gateEntryState: createInactiveGateState('STOPPED'),
      });

      await logWarn(msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });

      const [nextState, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);

      return { ok: true, message: msg, state: nextState, logs, alarms, adapterStatus: getAdapterStatus() };
    }

    case MESSAGE_TYPES.OPEN_MOCK_PAGE: {
      const mockUrl = chrome.runtime.getURL(MOCK_PAGE_PATH);
      const createdTab = await chrome.tabs.create({ url: mockUrl, active: true });
      await logInfo(`Đã mở trang mô phỏng trong tab mới (#${createdTab.id}).`, {
        action: 'OPEN_MOCK_PAGE',
        status: 'OPENED',
      });
      return { ok: true, tabId: createdTab.id, url: mockUrl };
    }

    case MESSAGE_TYPES.OPEN_TEST_RUNNER: {
      const runnerUrl = chrome.runtime.getURL(TEST_RUNNER_PATH);
      const createdTab = await chrome.tabs.create({ url: runnerUrl, active: true });
      await logInfo(`Đã mở trình chạy 15 bài Unit Test trong tab mới (#${createdTab.id}).`, {
        action: 'OPEN_TEST_RUNNER',
        status: 'OPENED',
      });
      return { ok: true, tabId: createdTab.id, url: runnerUrl };
    }

    case MESSAGE_TYPES.RUN_MOCK_CHECK: {
      const state = await getState();
      const checkResult = await performReadinessCheck(state, { source: 'MANUAL_CHECK' });

      await updateExecutionState({
        lastCheckMessage: checkResult.message,
        lastError: checkResult.ready ? null : checkResult.message,
        lastMockInspection: checkResult.inspection,
      });

      const [nextState, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);

      return {
        ok: true,
        ready: checkResult.ready,
        message: checkResult.message,
        inspection: checkResult.inspection,
        state: nextState,
        logs,
        alarms,
        adapterStatus: getAdapterStatus(),
      };
    }

    case MESSAGE_TYPES.RUN_MOCK_EXECUTION: {
      const state = await getState();
      if (state.executionState?.runState === RUN_STATES.RUNNING) {
        return {
          ok: false,
          errors: ['Đang có một phiên chạy đang thực thi. Hãy chờ hoàn tất hoặc bấm STOP.'],
        };
      }

      const dryRun = Boolean(message.payload?.dryRun);
      const launchResult = await launchExecution(state, {
        source: 'MANUAL_EXECUTION',
        dryRun,
      });
      const [nextState, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);

      return {
        ...launchResult,
        state: nextState,
        logs,
        alarms,
        adapterStatus: getAdapterStatus(),
      };
    }

    case MESSAGE_TYPES.NAVIGATE_MOCK_STAGE: {
      const state = await getState();
      const tabLookup = await findTargetTabByMode(state.mode);
      if (!tabLookup.found || !tabLookup.tab?.id) {
        const errHint = state.mode === MODES.TEST_MOCK
          ? 'Chưa mở trang mô phỏng. Hãy bấm "Mở trang mô phỏng" trước.'
          : 'Chưa mở tab cổng MyBK (https://mybk.hcmut.edu.vn/).';
        return {
          ok: false,
          errors: [errHint],
        };
      }

      const periodCode = message.payload?.periodCode || '';
      const navResp = await chrome.tabs.sendMessage(tabLookup.tab.id, {
        type: MESSAGE_TYPES.NAVIGATE_MOCK_STAGE,
        payload: { periodCode },
      });

      const inspection = navResp?.readiness
        ? {
          tabId: tabLookup.tab.id,
          readiness: navResp.readiness,
          courses: navResp.courses || [],
          inspectedAt: navResp.inspectedAt || new Date().toISOString(),
        }
        : null;

      const msg = navResp?.navResult?.message || 'Hoàn tất lệnh điều hướng trang Mock.';
      if (navResp?.ok) {
        await logSuccess(`[NAVIGATE] ${msg}`, {
          action: 'NAVIGATE_MOCK_STAGE',
          status: navResp.readiness?.stage || PAGE_STAGES.ADJUSTMENT_VIEW,
        });
      } else {
        await logWarn(`[NAVIGATE] ${msg}`, {
          action: 'NAVIGATE_MOCK_STAGE',
          status: navResp?.navResult?.status || 'FAILED',
        });
      }

      await updateExecutionState({
        lastCheckMessage: msg,
        lastError: navResp?.ok ? null : msg,
        lastMockInspection: inspection,
      });

      const [nextState, logs, alarms] = await Promise.all([
        getState(),
        getLogs({ newestFirst: true }),
        chrome.alarms.getAll(),
      ]);

      return {
        ok: Boolean(navResp?.ok),
        message: msg,
        errors: navResp?.ok ? [] : [msg],
        inspection,
        state: nextState,
        logs,
        alarms,
        adapterStatus: getAdapterStatus(),
      };
    }

    case MESSAGE_TYPES.EXECUTION_PROGRESS: {
      const payload = message.payload || {};

      if (payload.logEntry) {
        await addLog(payload.logEntry);
      }

      const currentState = await getState();
      const exec = currentState.executionState;

      if (payload.runId && exec.runId && payload.runId !== exec.runId) {
        return { ok: true, ignored: true };
      }

      const patch = {};

      if (payload.snapshot) {
        const snap = payload.snapshot;
        patch.runState =
          exec.stopRequested && snap.runState === RUN_STATES.RUNNING
            ? RUN_STATES.STOPPED
            : snap.runState;
        patch.currentPass = snap.currentPass ?? exec.currentPass;
        patch.currentCourseIndex = snap.currentCourseIndex ?? exec.currentCourseIndex;
        patch.currentCourseCode = snap.currentCourseCode ?? null;
        patch.completedCount = snap.completedCount ?? exec.completedCount;
        patch.totalCount = snap.totalCount ?? exec.totalCount;
        patch.courseStatuses = snap.courseStatuses ?? exec.courseStatuses;
        patch.courseResults = snap.courseResults ?? exec.courseResults;
        if (snap.lastCheckMessage) {
          patch.lastCheckMessage = snap.lastCheckMessage;
        }
        if (snap.runState === RUN_STATES.ERROR && snap.lastCheckMessage) {
          patch.lastError = snap.lastCheckMessage;
        }
      }

      if (payload.completed) {
        patch.activeTabId = null;
        if (payload.finalResult) {
          patch.runState = payload.finalResult.runState || patch.runState || RUN_STATES.COMPLETED;
          if (payload.finalResult.courseStatuses) {
            patch.courseStatuses = payload.finalResult.courseStatuses;
          }
          if (payload.finalResult.courseResults) {
            patch.courseResults = payload.finalResult.courseResults;
          }
          if (payload.finalResult.summaryMessage) {
            patch.lastCheckMessage = payload.finalResult.summaryMessage;
          }
          if (patch.runState === RUN_STATES.ERROR) {
            patch.lastError = payload.finalResult.summaryMessage || 'Phiên chạy dừng do lỗi.';
          } else {
            patch.lastError = null;
          }
        }
        if (payload.finalInspection) {
          patch.lastMockInspection = {
            tabId: sender?.tab?.id ?? exec.activeTabId ?? null,
            ...payload.finalInspection,
          };
        }
      }

      if (Object.keys(patch).length > 0) {
        await updateExecutionState(patch);
      }

      return { ok: true };
    }

    default: {
      return { ok: false, errors: [`Loại thông điệp không được hỗ trợ: ${String(type)}`] };
    }
  }
}

// === Tab Handoff & Gate-Entry Retrier Listeners (Milestone 4) ===

chrome.tabs.onCreated.addListener((tab) => {
  (async () => {
    const state = await getState();
    const exec = state.executionState;
    const gate = exec?.gateEntryState;
    if (!gate?.active || exec.stopRequested) return;
    if (gate.targetTabId !== null) return;
    if (typeof tab?.id !== 'number' || tab.openerTabId !== gate.sourceTabId) return;

    const handoffMsg =
      `[GATE_ENTRY] Tab Handoff thành công: bắt được tab mới #${tab.id} mở từ tab cổng #${gate.sourceTabId}. Đang chờ tải phân hệ ĐKMH...`;

    await updateExecutionState({
      activeTabId: tab.id,
      lastCheckMessage: handoffMsg,
      gateEntryState: {
        ...gate,
        targetTabId: tab.id,
        status: 'LOADING_TARGET',
        lastAttemptAt: new Date().toISOString(),
      },
    });
    await logInfo(handoffMsg, { action: 'TAB_HANDOFF', status: 'NEW_TAB' });
    armGateWatchdog(gate.runId, gate.loadTimeoutMs);
  })().catch((err) => {
    console.error('[MyBK Auto Register] Lỗi xử lý tabs.onCreated:', err);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  (async () => {
    const state = await getState();
    const exec = state.executionState;
    const gate = exec?.gateEntryState;
    if (!gate?.active || exec.stopRequested) return;

    const currentUrl = tab?.url || changeInfo?.url || '';
    let effectiveTargetId = gate.targetTabId;

    // Nhánh điều hướng trong cùng tab (khi nút không mở tab mới)
    if (effectiveTargetId === null && tabId === gate.sourceTabId) {
      if (isDkmhSubsystemUrl(currentUrl) || isSsoLoginUrl(currentUrl)) {
        effectiveTargetId = tabId;
        const sameTabMsg = `[GATE_ENTRY] Tab Handoff (cùng tab): tab #${tabId} đang điều hướng tới phân hệ ĐKMH...`;
        await updateExecutionState({
          activeTabId: tabId,
          lastCheckMessage: sameTabMsg,
          gateEntryState: {
            ...gate,
            targetTabId: tabId,
            status: 'LOADING_TARGET',
            lastAttemptAt: new Date().toISOString(),
          },
        });
        await logInfo(sameTabMsg, { action: 'TAB_HANDOFF', status: 'SAME_TAB' });
        armGateWatchdog(gate.runId, gate.loadTimeoutMs);
      }
    }

    if (effectiveTargetId !== tabId) return;

    // Dừng ngay lập tức nếu bị đẩy về HCMUT SSO
    if (isSsoLoginUrl(currentUrl)) {
      await abortGateEntry(
        gate.runId,
        RUN_STATES.ERROR,
        'SESSION_EXPIRED',
        '[GATE_ENTRY] Tab đích bị chuyển hướng về HCMUT SSO (hết phiên). Dừng canh cổng ngay lập tức.',
        tabId,
      );
      return;
    }

    if (changeInfo.status === 'complete') {
      await evaluateGateTabLoaded(tabId, gate.runId);
    }
  })().catch((err) => {
    console.error('[MyBK Auto Register] Lỗi xử lý tabs.onUpdated:', err);
  });
});

// === Đăng ký các trình lắng nghe sự kiện của Chrome MV3 Service Worker ===

chrome.runtime.onInstalled.addListener(() => {
  recoverStateOnBoot('INSTALLED').catch((err) => {
    console.error('[MyBK Auto Register] Lỗi khi onInstalled:', err);
  });
});

chrome.runtime.onStartup.addListener(() => {
  recoverStateOnBoot('STARTUP').catch((err) => {
    console.error('[MyBK Auto Register] Lỗi khi onStartup:', err);
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  handleAlarm(alarm).catch(async (err) => {
    console.error('[MyBK Auto Register] Lỗi khi xử lý alarm:', err);
    await logError(`Lỗi không mong muốn khi xử lý alarm: ${err?.message ?? String(err)}`, {
      action: 'ALARM_ERROR',
      status: RUN_STATES.ERROR,
    });
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!BACKGROUND_MESSAGE_TYPES.has(message?.type)) {
    return false;
  }

  handleMessage(message, sender)
    .then((response) => {
      sendResponse(response);
    })
    .catch((err) => {
      console.error('[MyBK Auto Register] Lỗi khi xử lý message:', err);
      sendResponse({
        ok: false,
        errors: [err?.message ?? 'Lỗi nội bộ trong Service Worker.'],
      });
    });

  return true;
});
