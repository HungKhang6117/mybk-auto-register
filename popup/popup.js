import {
  ACTION_LABELS,
  ACTIONS,
  COURSE_RESULT_LABELS,
  COURSE_RESULTS,
  LIVE_CONFIRM_PHRASE,
  MESSAGE_TYPES,
  MODE_LABELS,
  MODES,
  PAGE_STAGE_LABELS,
  PAGE_STAGES,
  RUN_STATE_LABELS,
  RUN_STATES,
} from '../core/constants.js';
import { clearLogs, getLogs } from '../core/logger.js';
import {
  buildScheduleFromLocalDateTime,
  createEmptyCourseItem,
  formatPreferredGroups,
  getState,
  initializeState,
  parsePreferredGroups,
  saveConfig,
  validateConfig,
} from '../core/state-manager.js';

// === Tham chiếu phần tử DOM ===
const el = {
  saveIndicator: document.getElementById('saveIndicator'),
  modeBadge: document.getElementById('modeBadge'),
  alertBanner: document.getElementById('alertBanner'),
  adapterReadyTag: document.getElementById('adapterReadyTag'),
  modeBtnMock: document.getElementById('modeBtnMock'),
  modeBtnDryRun: document.getElementById('modeBtnDryRun'),
  modeBtnLive: document.getElementById('modeBtnLive'),
  dryRunModeSub: document.getElementById('dryRunModeSub'),
  liveModeSub: document.getElementById('liveModeSub'),
  modeGuardNote: document.getElementById('modeGuardNote'),
  liveUnlockPanel: document.getElementById('liveUnlockPanel'),
  liveCondAdapter: document.getElementById('liveCondAdapter'),
  liveRiskAckCheckbox: document.getElementById('liveRiskAckCheckbox'),
  liveConfirmPhraseInput: document.getElementById('liveConfirmPhraseInput'),
  confirmLiveUnlockBtn: document.getElementById('confirmLiveUnlockBtn'),
  termPeriodInput: document.getElementById('termPeriodInput'),
  timezoneLabel: document.getElementById('timezoneLabel'),
  scheduleDateInput: document.getElementById('scheduleDateInput'),
  scheduleTimeInput: document.getElementById('scheduleTimeInput'),
  clockOffsetText: document.getElementById('clockOffsetText'),
  clockSyncNote: document.getElementById('clockSyncNote'),
  calibrateClockBtn: document.getElementById('calibrateClockBtn'),
  minSlotsInput: document.getElementById('minSlotsInput'),
  maxRetriesInput: document.getElementById('maxRetriesInput'),
  baseBackoffInput: document.getElementById('baseBackoffInput'),
  soundAlertCheckbox: document.getElementById('soundAlertCheckbox'),
  keepAliveCheckbox: document.getElementById('keepAliveCheckbox'),
  gateEntryCheckbox: document.getElementById('gateEntryCheckbox'),
  gateLoadTimeoutInput: document.getElementById('gateLoadTimeoutInput'),
  gateMaxAttemptsInput: document.getElementById('gateMaxAttemptsInput'),
  gateRetryDelayInput: document.getElementById('gateRetryDelayInput'),
  courseCount: document.getElementById('courseCount'),
  courseList: document.getElementById('courseList'),
  saveConfigBtn: document.getElementById('saveConfigBtn'),
  addCourseBtn: document.getElementById('addCourseBtn'),
  exportPlanBtn: document.getElementById('exportPlanBtn'),
  importPlanBtn: document.getElementById('importPlanBtn'),
  importPlanFileInput: document.getElementById('importPlanFileInput'),
  scheduleBtn: document.getElementById('scheduleBtn'),
  cancelScheduleBtn: document.getElementById('cancelScheduleBtn'),
  openMockBtn: document.getElementById('openMockBtn'),
  runMockCheckBtn: document.getElementById('runMockCheckBtn'),
  mockDryRunCheckbox: document.getElementById('mockDryRunCheckbox'),
  runMockExecBtn: document.getElementById('runMockExecBtn'),
  emergencyStopBtn: document.getElementById('emergencyStopBtn'),
  openTestRunnerBtn: document.getElementById('openTestRunnerBtn'),
  copyLogsBtn: document.getElementById('copyLogsBtn'),
  exportLogsBtn: document.getElementById('exportLogsBtn'),
  clearLogsBtn: document.getElementById('clearLogsBtn'),
  runStateBadge: document.getElementById('runStateBadge'),
  nextScheduleText: document.getElementById('nextScheduleText'),
  lastCheckText: document.getElementById('lastCheckText'),
  executionProgressBox: document.getElementById('executionProgressBox'),
  progressPassBadge: document.getElementById('progressPassBadge'),
  progressCountText: document.getElementById('progressCountText'),
  progressActiveCourseText: document.getElementById('progressActiveCourseText'),
  progressBarFill: document.getElementById('progressBarFill'),
  courseProgressList: document.getElementById('courseProgressList'),
  mockInspectionBox: document.getElementById('mockInspectionBox'),
  inspectionTitle: document.getElementById('inspectionTitle'),
  inspectionFootnote: document.getElementById('inspectionFootnote'),
  navigateToAdjBtn: document.getElementById('navigateToAdjBtn'),
  inspectStageText: document.getElementById('inspectStageText'),
  inspectPeriodText: document.getElementById('inspectPeriodText'),
  inspectSsoText: document.getElementById('inspectSsoText'),
  inspectCourseList: document.getElementById('inspectCourseList'),
  logList: document.getElementById('logList'),
};

/** Trạng thái UI cục bộ (luôn đồng bộ với chrome.storage.local). */
let uiState = {
  registrationInfo: { termPeriod: '' },
  coursePlan: [],
  schedule: { localDate: '', localTime: '', scheduledIso: null, scheduledTimestamp: null },
  mode: MODES.TEST_MOCK,
  safetySettings: null,
  executionState: null,
  clockSync: null,
};

let adapterStatus = {
  mybkImplemented: false,
  supportsVerifiedDelete: false,
  pendingChecklist: [],
};

let autoSaveTimer = null;

/**
 * Hiển thị thông báo trên banner đầu popup.
 * @param {'info' | 'success' | 'warn' | 'error'} type
 * @param {string} message
 */
function showAlert(type, message) {
  el.alertBanner.textContent = message;
  el.alertBanner.className = `alert-banner ${type}`;
}

function hideAlert() {
  el.alertBanner.className = 'alert-banner hidden';
  el.alertBanner.textContent = '';
}

/**
 * Cập nhật nhãn trạng thái lưu trữ ở góc phải header.
 * @param {'idle' | 'saving' | 'saved' | 'error'} status
 * @param {string} text
 */
function setSaveIndicator(status, text) {
  el.saveIndicator.className = `save-indicator ${status}`;
  el.saveIndicator.textContent = text;
}

/**
 * Định dạng múi giờ hiện tại của trình duyệt (ví dụ: GMT+07:00).
 * @returns {string}
 */
function getBrowserTimezoneText() {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, '0');
  const mm = String(absMin % 60).padStart(2, '0');
  return `GMT${sign}${hh}:${mm}`;
}

/**
 * Định dạng timestamp sang chuỗi ngày giờ tiếng Việt.
 * @param {number | string | null} value
 * @returns {string}
 */
function formatDateTime(value) {
  if (!value) return 'Chưa có lịch';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return 'Không hợp lệ';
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
 * Tải xuống một file văn bản/JSON cục bộ hoàn toàn phía trình duyệt.
 * @param {string} filename
 * @param {string} content
 * @param {string} mimeType
 */
function triggerTextDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Định dạng toàn bộ danh sách nhật ký thành văn bản thuần có dấu thời gian để sao chép hoặc xuất file .txt.
 * @param {Array<object>} logs
 * @param {string} mode
 * @returns {string}
 */
function formatLogsAsPlainText(logs, mode) {
  const header = [
    '=== MyBK Auto Register v1.0.0 – Nhật ký thực thi ===',
    `Thời điểm xuất: ${formatDateTime(Date.now())}`,
    `Chế độ hiện tại: ${MODE_LABELS[mode] || mode}`,
    `Tổng số dòng: ${logs.length}`,
    '====================================================',
    '',
  ];

  const lines = logs.map((entry) => {
    const timeStr = entry.timestamp ? formatDateTime(entry.timestamp) : '--';
    const level = entry.level || 'INFO';
    const tags = [entry.courseCode, entry.action, entry.status].filter(Boolean).join(' | ');
    const tagPart = tags ? ` [${tags}]` : '';
    return `[${timeStr}] [${level}]${tagPart} ${entry.message || ''}`;
  });

  return [...header, ...lines].join('\n');
}

/**
 * Gửi thông điệp tới background service worker.
 * @param {string} type
 * @param {object} [payload]
 * @returns {Promise<any>}
 */
function sendBackgroundMessage(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, payload });
}

/**
 * Đọc dữ liệu form hiện tại (không bao gồm coursePlan đã được cập nhật trực tiếp).
 */
function collectFormPayload() {
  const localDate = el.scheduleDateInput.value;
  const localTime = el.scheduleTimeInput.value;

  return {
    registrationInfo: {
      termPeriod: el.termPeriodInput.value.trim(),
    },
    schedule: buildScheduleFromLocalDateTime(localDate, localTime),
    safetySettings: {
      minAvailableSlotsForFallback: Number(el.minSlotsInput.value),
      maxRetriesOnServerError: Number(el.maxRetriesInput.value),
      baseBackoffMs: Number(el.baseBackoffInput.value),
      enableSoundAlert: el.soundAlertCheckbox.checked,
      enableSessionKeepAlive: el.keepAliveCheckbox.checked,
      enableGateEntryRetrier: el.gateEntryCheckbox.checked,
      gateLoadTimeoutMs: Number(el.gateLoadTimeoutInput.value),
      gateMaxAttempts: Number(el.gateMaxAttemptsInput.value),
      gateRetryDelayMs: Number(el.gateRetryDelayInput.value),
    },
    coursePlan: uiState.coursePlan,
  };
}

/**
 * Lưu cấu hình xuống chrome.storage.local.
 * @param {{ validateStrict?: boolean, showToast?: boolean }} [options]
 */
async function persistConfig(options = {}) {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  const { validateStrict = false, showToast = false } = options;
  setSaveIndicator('saving', 'Đang lưu...');

  const payload = collectFormPayload();

  if (validateStrict) {
    const check = validateConfig(payload);
    if (!check.valid) {
      setSaveIndicator('error', 'Lỗi cấu hình');
      showAlert('error', check.errors.join(' '));
      return { ok: false, errors: check.errors };
    }
  }

  const result = await saveConfig(payload, { skipCourseValidation: !validateStrict });
  if (!result.ok) {
    setSaveIndicator('error', 'Lỗi lưu');
    showAlert('error', result.errors.join(' '));
    return result;
  }

  uiState = result.state;
  setSaveIndicator('saved', 'Đã lưu');
  if (showToast) {
    showAlert('success', 'Đã lưu toàn bộ cấu hình vào bộ nhớ cục bộ của Chrome.');
  }
  return result;
}

/**
 * Tự động lưu nháp có debounce để không mất dữ liệu khi đóng popup đột ngột.
 */
function scheduleAutoSave() {
  setSaveIndicator('saving', 'Chưa lưu...');
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
  }
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    persistConfig({ validateStrict: false, showToast: false }).catch((err) => {
      console.error('[MyBK Popup] Auto-save thất bại:', err);
      setSaveIndicator('error', 'Lỗi lưu');
    });
  }, 250);
}

/**
 * Render nhãn chế độ hiện tại.
 * @param {string} mode
 */
function renderModeBadge(mode) {
  el.modeBadge.textContent = MODE_LABELS[mode] ?? MODE_LABELS[MODES.TEST_MOCK];
  el.modeBadge.className = 'mode-badge';
  if (mode === MODES.LIVE_MYBK) {
    el.modeBadge.classList.add('mode-live');
  } else if (mode === MODES.DRY_RUN_MYBK) {
    el.modeBadge.classList.add('mode-dry-run');
  } else {
    el.modeBadge.classList.add('mode-mock');
  }

  renderModeControls(mode);
}

/**
 * Cập nhật giao diện bộ chọn chế độ, trạng thái MyBKAdapter (M4) và khóa an toàn LIVE_MYBK.
 * @param {string} mode
 */
function renderModeControls(mode) {
  const mybkReady = Boolean(adapterStatus?.mybkImplemented);
  const supportsDelete = Boolean(adapterStatus?.supportsVerifiedDelete);

  el.adapterReadyTag.textContent = !mybkReady
    ? 'MyBK: Chưa tích hợp'
    : (supportsDelete ? 'MyBK v1.0: Sẵn sàng đầy đủ' : 'MyBK: Sẵn sàng (Khóa xóa)');
  el.adapterReadyTag.className = `muted-tag ${mybkReady ? 'tag-ok' : 'tag-warn'}`;

  el.dryRunModeSub.textContent = mybkReady ? 'Chỉ đọc trên MyBK' : 'Chờ DOM thật';
  el.liveModeSub.textContent = mybkReady ? 'Cần xác nhận mở khóa' : 'Đang khóa';

  [el.modeBtnMock, el.modeBtnDryRun, el.modeBtnLive].forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  el.liveCondAdapter.textContent = mybkReady
    ? (supportsDelete
      ? '✅ Điều kiện 1: MyBKAdapter.isImplemented === true (v1.0.0 – hỗ trợ đầy đủ cả One-Shot Confirm xóa môn).'
      : '✅ Điều kiện 1: MyBKAdapter.isImplemented === true (xóa môn đang khóa an toàn).')
    : '❌ Điều kiện 1: MyBKAdapter.isImplemented === false.';

  el.liveRiskAckCheckbox.disabled = !mybkReady;
  el.liveConfirmPhraseInput.disabled = !mybkReady;
  updateLiveUnlockButtonState();

  const deleteLockNote = !supportsDelete
    ? ' Lưu ý: lệnh Xóa môn (REMOVE) và nhánh Fallback xóa-đăng ký lại đang tạm khóa an toàn.'
    : '';

  if (mode === MODES.TEST_MOCK) {
    el.modeGuardNote.textContent =
      'Đang ở chế độ thử nghiệm an toàn TEST_MOCK. Mọi thao tác chỉ tác động trên trang giả lập nội bộ.';
    el.liveUnlockPanel.classList.add('hidden');
  } else if (mode === MODES.DRY_RUN_MYBK) {
    el.modeGuardNote.textContent = mybkReady
      ? `Đang ở DRY_RUN_MYBK: chỉ đọc dữ liệu và kiểm chứng tìm kiếm 2 bước trên MyBK thật, tuyệt đối không ghi/xóa.${deleteLockNote}`
      : 'DRY_RUN_MYBK bị vô hiệu hóa vì MyBKAdapter.isImplemented === false.';
    el.liveUnlockPanel.classList.add('hidden');
  } else {
    el.modeGuardNote.textContent = mybkReady
      ? `CẢNH BÁO: Đang ở chế độ LIVE_MYBK – mọi thao tác (KEEP/SWITCH/REMOVE/ADD & Fallback nếu bật) sẽ tác động trực tiếp trên tài khoản MyBK thật!${deleteLockNote}`
      : 'LIVE_MYBK đang bị khóa vì MyBKAdapter chưa tích hợp DOM thật.';
  }

  // Cập nhật trạng thái nút chạy theo chế độ & tình trạng adapter
  const isRunning = uiState.executionState?.runState === RUN_STATES.RUNNING;
  const blockedByM4 = mode !== MODES.TEST_MOCK && !mybkReady;
  el.runMockExecBtn.disabled = isRunning || blockedByM4;
  el.scheduleBtn.disabled = blockedByM4;
  el.mockDryRunCheckbox.disabled = mode !== MODES.TEST_MOCK;
  el.runMockCheckBtn.textContent = mode === MODES.TEST_MOCK
    ? 'Kiểm tra trang Mock'
    : 'Kiểm tra trang MyBK';
  if (el.inspectionTitle) {
    el.inspectionTitle.textContent = mode === MODES.TEST_MOCK
      ? 'Kết quả đọc DOM trang Mock'
      : 'Kết quả đọc DOM cổng MyBK';
  }
  if (el.inspectionFootnote) {
    if (mode === MODES.TEST_MOCK) {
      el.inspectionFootnote.textContent =
        'Chế độ kiểm tra chỉ đọc DOM (không thay đổi dữ liệu Mock). Dùng "Chạy thử mô phỏng" để thực thi kế hoạch.';
    } else if (mode === MODES.DRY_RUN_MYBK) {
      el.inspectionFootnote.textContent =
        'Chế độ kiểm tra chỉ đọc DOM trên cổng MyBK thật (tuyệt đối không ghi/xóa dữ liệu). Dùng "Chạy nháp trên MyBK (DRY-RUN)" để kiểm chứng tìm kiếm 2 bước.';
    } else {
      el.inspectionFootnote.textContent =
        'Chế độ kiểm tra chỉ đọc DOM trên cổng MyBK thật. Khi chạy LIVE_MYBK, các thao tác trong kế hoạch sẽ tác động trực tiếp trên tài khoản.';
    }
  }

  if (mode === MODES.TEST_MOCK) {
    el.runMockExecBtn.textContent = el.mockDryRunCheckbox.checked
      ? '▶ Chạy mô phỏng chỉ đọc (DRY-RUN trên Mock)'
      : '▶ Chạy thử mô phỏng (Engine)';
  } else if (mode === MODES.DRY_RUN_MYBK) {
    el.runMockExecBtn.textContent = mybkReady
      ? '▶ Chạy nháp trên MyBK (DRY-RUN)'
      : 'Chạy nháp MyBK (Chưa sẵn sàng)';
  } else {
    el.runMockExecBtn.textContent = mybkReady
      ? '▶ Chạy trực tiếp trên MyBK (LIVE)'
      : 'Chạy thật MyBK (Đang khóa)';
  }
}

function updateLiveUnlockButtonState() {
  const mybkReady = Boolean(adapterStatus?.mybkImplemented);
  const acked = el.liveRiskAckCheckbox.checked;
  const phraseOk = el.liveConfirmPhraseInput.value.trim().toUpperCase() === LIVE_CONFIRM_PHRASE;
  el.confirmLiveUnlockBtn.disabled = !(mybkReady && acked && phraseOk);
}

/**
 * Hiển thị trạng thái đo độ lệch đồng hồ so với máy chủ MyBK.
 * @param {object | null} clockSync
 */
function renderClockSync(clockSync) {
  if (!clockSync || clockSync.status === 'UNMEASURED') {
    el.clockOffsetText.textContent = 'Chưa đo';
    el.clockOffsetText.className = 'clock-sync-val';
    el.clockSyncNote.textContent =
      'Đo 1 lần qua HTTP HEAD cùng nguồn gốc trên tab MyBK đang mở để tự bù sai lệch khi lên lịch (ngưỡng ±120s).';
    return;
  }

  if (clockSync.status === 'OK' && Number.isFinite(clockSync.clockOffsetMs)) {
    const sec = clockSync.clockOffsetMs / 1000;
    const sign = sec >= 0 ? '+' : '';
    el.clockOffsetText.textContent = `${sign}${sec.toFixed(1)}s so với MyBK`;
    el.clockOffsetText.className = 'clock-sync-val ok';
    el.clockSyncNote.textContent = clockSync.note || 'Đã đồng bộ độ lệch đồng hồ.';
    return;
  }

  if (clockSync.status === 'OUT_OF_RANGE' && Number.isFinite(clockSync.clockOffsetMs)) {
    const sec = clockSync.clockOffsetMs / 1000;
    const sign = sec >= 0 ? '+' : '';
    el.clockOffsetText.textContent = `${sign}${sec.toFixed(1)}s (vượt ±120s)`;
    el.clockOffsetText.className = 'clock-sync-val warn';
    el.clockSyncNote.textContent = clockSync.note || 'Độ lệch quá lớn, không tự bù trừ.';
    return;
  }

  el.clockOffsetText.textContent = 'Không đo được (dùng giờ máy)';
  el.clockOffsetText.className = 'clock-sync-val warn';
  el.clockSyncNote.textContent = clockSync.note || 'Không đo được giờ máy chủ MyBK.';
}

/**
 * Render trạng thái thực thi và trạng thái nút điều khiển.
 * @param {object} exec
 */
function renderExecutionStatus(exec) {
  const runState = exec?.runState ?? RUN_STATES.IDLE;
  el.runStateBadge.textContent = RUN_STATE_LABELS[runState] ?? runState;
  el.runStateBadge.className = `state-badge state-${runState.toLowerCase()}`;

  if (runState === RUN_STATES.SCHEDULED && exec?.targetScheduledAt) {
    let text = formatDateTime(exec.targetScheduledAt);
    if (exec.preWakeScheduledAt) {
      text += ` (đánh thức sớm: ${formatDateTime(exec.preWakeScheduledAt)})`;
    }
    el.nextScheduleText.textContent = text;
  } else {
    el.nextScheduleText.textContent = 'Chưa có lịch hoạt động';
  }

  el.lastCheckText.textContent = exec?.lastCheckMessage || 'Chưa có thông tin mới.';

  const isRunning = runState === RUN_STATES.RUNNING;
  const isActive = runState === RUN_STATES.SCHEDULED || isRunning;
  const blockedByM4 = uiState.mode !== MODES.TEST_MOCK && !adapterStatus?.mybkImplemented;
  el.cancelScheduleBtn.disabled = runState !== RUN_STATES.SCHEDULED;
  el.runMockExecBtn.disabled = isRunning || blockedByM4;
  el.emergencyStopBtn.disabled = false;
  el.emergencyStopBtn.classList.toggle('active-emergency', isActive);

  renderExecutionProgress(exec);
  renderMockInspection(exec?.lastMockInspection || null);
}

/**
 * Hiển thị tiến trình thực thi trực tiếp từng môn và từng lượt (Milestone 3).
 * @param {object} exec
 */
function renderExecutionProgress(exec) {
  const statusesMap = exec?.courseStatuses && typeof exec.courseStatuses === 'object'
    ? exec.courseStatuses
    : {};
  const entries = Object.values(statusesMap);

  if (entries.length === 0) {
    el.executionProgressBox.classList.add('hidden');
    return;
  }

  el.executionProgressBox.classList.remove('hidden');

  const total = exec.totalCount || entries.length;
  const completed = Number.isFinite(exec.completedCount)
    ? exec.completedCount
    : entries.filter((s) => s.status !== COURSE_RESULTS.PENDING && s.status !== COURSE_RESULTS.DEFERRED).length;
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  el.progressPassBadge.textContent = exec.currentPass > 0 ? `Lượt ${exec.currentPass}` : 'Chuẩn bị / Pha 1';
  el.progressCountText.textContent = `Tiến độ: ${completed}/${total} môn (${pct}%)`;
  el.progressActiveCourseText.textContent = exec.currentCourseCode
    ? `Đang xử lý: ${exec.currentCourseCode}`
    : (exec.runState === RUN_STATES.RUNNING ? 'Đang điều phối...' : 'Đã kết thúc lượt');
  el.progressBarFill.style.width = `${pct}%`;

  // Sắp xếp theo thứ tự người dùng trong uiState.coursePlan
  const orderedIds = uiState.coursePlan.map((c) => c.id);
  const orderedEntries = [...entries].sort((a, b) => {
    const idxA = orderedIds.indexOf(a.courseId);
    const idxB = orderedIds.indexOf(b.courseId);
    const rankA = idxA === -1 ? 9999 : idxA;
    const rankB = idxB === -1 ? 9999 : idxB;
    return rankA - rankB;
  });

  el.courseProgressList.textContent = '';
  const fragment = document.createDocumentFragment();

  orderedEntries.forEach((item) => {
    const statusKey = item.status || COURSE_RESULTS.PENDING;
    const row = document.createElement('div');
    row.className = `course-progress-item st-${statusKey}`;

    const top = document.createElement('div');
    top.className = 'course-progress-top';

    const codeSpan = document.createElement('span');
    codeSpan.className = 'course-progress-code';
    const actionText = ACTION_LABELS[item.action] || item.action || '';
    const courseLabel = item.courseCode && item.targetCourseCode && item.courseCode !== item.targetCourseCode
      ? `${item.courseCode} → ${item.targetCourseCode}`
      : (item.courseCode || item.targetCourseCode || 'N/A');
    const groupSuffix = item.resolvedGroup ? ` [${item.resolvedGroup}]` : '';
    codeSpan.textContent = `${courseLabel}${groupSuffix} · ${actionText}`;

    const pill = document.createElement('span');
    pill.className = `course-progress-pill pill-${statusKey}`;
    pill.textContent = COURSE_RESULT_LABELS[statusKey] || statusKey;

    top.appendChild(codeSpan);
    top.appendChild(pill);

    const reasonDiv = document.createElement('div');
    reasonDiv.className = 'course-progress-reason';
    reasonDiv.textContent = item.reason || '';

    row.appendChild(top);
    row.appendChild(reasonDiv);
    fragment.appendChild(row);
  });

  el.courseProgressList.appendChild(fragment);
}

/**
 * Hiển thị bản tóm tắt dữ liệu đọc được từ DOM trang Mock (Milestone 2).
 * @param {object | null} inspection
 */
function renderMockInspection(inspection) {
  if (!inspection || !inspection.readiness) {
    el.mockInspectionBox.classList.add('hidden');
    return;
  }

  el.mockInspectionBox.classList.remove('hidden');
  const { readiness, courses = [] } = inspection;

  el.inspectStageText.textContent = PAGE_STAGE_LABELS[readiness.stage] ?? readiness.stage;
  el.inspectPeriodText.textContent = readiness.periodCode || 'Chưa chọn đợt';
  el.inspectSsoText.textContent = readiness.isLoggedIn ? 'Đang đăng nhập' : 'Hết phiên SSO';

  const canNavigateToAdj =
    readiness.stage === PAGE_STAGES.PERIOD_LIST ||
    readiness.stage === PAGE_STAGES.PRE_REGISTERED_VIEW;
  el.navigateToAdjBtn.classList.toggle('hidden', !canNavigateToAdj);

  el.inspectCourseList.textContent = '';
  if (!Array.isArray(courses) || courses.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'inspect-course-item';
    empty.textContent = readiness.stage === PAGE_STAGES.PERIOD_LIST
      ? 'Đang ở Danh sách đợt – hãy vào Màn hình B hoặc C để đọc danh sách môn.'
      : 'Không đọc thấy môn học nào trong danh sách hiện tại.';
    el.inspectCourseList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  courses.forEach((course) => {
    const row = document.createElement('div');
    row.className = 'inspect-course-item';

    const top = document.createElement('div');
    top.className = 'inspect-course-top';

    const left = document.createElement('span');
    left.textContent = `${course.courseCode} · Nhóm ${course.groupCode} (${course.credits} TC)`;

    const right = document.createElement('span');
    right.className = course.availableSlots <= 0 ? 'inspect-slot-full' : 'inspect-slot-ok';
    right.textContent = `${course.enrolledCount}/${course.maxSlots} (trống ${course.availableSlots})`;

    top.appendChild(left);
    top.appendChild(right);

    const sub = document.createElement('div');
    sub.className = 'inspect-course-sub';
    const schedSummary = Array.isArray(course.schedules) && course.schedules.length > 0
      ? course.schedules.map((s) => `${s.day} [T:${(s.periods || []).join(',')}] ${s.room}`).join(' | ')
      : 'Chưa có lịch học';
    sub.textContent = `${course.courseName || ''} — ${schedSummary}`;

    row.appendChild(top);
    row.appendChild(sub);
    fragment.appendChild(row);
  });

  el.inspectCourseList.appendChild(fragment);
}

/**
 * Render danh sách log gần đây.
 * @param {Array<object>} logs
 */
function renderLogs(logs) {
  el.logList.textContent = '';

  if (!Array.isArray(logs) || logs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Chưa có nhật ký nào.';
    el.logList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  logs.slice(0, 40).forEach((entry) => {
    const item = document.createElement('div');
    item.className = `log-item level-${entry.level || 'INFO'}`;

    const meta = document.createElement('div');
    meta.className = 'log-meta';

    const levelSpan = document.createElement('span');
    levelSpan.className = 'log-level';
    const metaParts = [entry.level || 'INFO'];
    if (entry.courseCode) metaParts.push(entry.courseCode);
    if (entry.action) metaParts.push(entry.action);
    levelSpan.textContent = metaParts.join(' · ');

    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatDateTime(entry.timestamp);

    meta.appendChild(levelSpan);
    meta.appendChild(timeSpan);

    const msgDiv = document.createElement('div');
    msgDiv.className = 'log-msg';
    msgDiv.textContent = entry.message || '';

    item.appendChild(meta);
    item.appendChild(msgDiv);
    fragment.appendChild(item);
  });

  el.logList.appendChild(fragment);
}

/**
 * Xác định trường nào hiển thị/bật dựa trên loại thao tác môn học.
 * @param {string} action
 */
function getFieldVisibilityByAction(action) {
  switch (action) {
    case ACTIONS.KEEP:
    case ACTIONS.REMOVE:
      return {
        showCurrentCode: true,
        showTargetCode: false,
        showPreferredGroups: false,
        showFallbackOption: false,
      };
    case ACTIONS.ADD:
      return {
        showCurrentCode: false,
        showTargetCode: true,
        showPreferredGroups: true,
        showFallbackOption: false,
      };
    case ACTIONS.SWITCH:
    default:
      return {
        showCurrentCode: true,
        showTargetCode: true,
        showPreferredGroups: true,
        showFallbackOption: true,
      };
  }
}

/**
 * Tạo DOM card cho một mục môn học trong danh sách.
 * @param {object} course
 * @param {number} index
 * @param {number} total
 * @returns {HTMLElement}
 */
function createCourseCardElement(course, index, total) {
  const vis = getFieldVisibilityByAction(course.action);

  const card = document.createElement('div');
  card.className = 'course-card';
  card.dataset.courseId = course.id;

  // Header: số thứ tự + nút lên/xuống/xóa
  const header = document.createElement('div');
  header.className = 'course-card-header';

  const orderTag = document.createElement('span');
  orderTag.className = 'course-order-tag';
  orderTag.textContent = `#${index + 1}`;

  const tools = document.createElement('div');
  tools.className = 'course-card-tools';

  const upBtn = document.createElement('button');
  upBtn.type = 'button';
  upBtn.className = 'icon-btn';
  upBtn.textContent = '↑ Lên';
  upBtn.title = 'Tăng độ ưu tiên';
  upBtn.disabled = index === 0;
  upBtn.addEventListener('click', () => moveCourse(index, -1));

  const downBtn = document.createElement('button');
  downBtn.type = 'button';
  downBtn.className = 'icon-btn';
  downBtn.textContent = '↓ Xuống';
  downBtn.title = 'Giảm độ ưu tiên';
  downBtn.disabled = index === total - 1;
  downBtn.addEventListener('click', () => moveCourse(index, 1));

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'icon-btn delete-btn';
  delBtn.textContent = 'Xóa';
  delBtn.title = 'Xóa môn học khỏi kế hoạch';
  delBtn.addEventListener('click', () => removeCourse(index));

  tools.appendChild(upBtn);
  tools.appendChild(downBtn);
  tools.appendChild(delBtn);
  header.appendChild(orderTag);
  header.appendChild(tools);
  card.appendChild(header);

  // Dòng 1: Loại thao tác + Tên môn (không bắt buộc)
  const row1 = document.createElement('div');
  row1.className = 'grid-2';

  const actionGroup = document.createElement('div');
  actionGroup.className = 'form-group';
  const actionLabel = document.createElement('label');
  actionLabel.className = 'form-label';
  actionLabel.textContent = 'Thao tác';
  const actionSelect = document.createElement('select');
  actionSelect.className = 'form-select';
  Object.values(ACTIONS).forEach((actionKey) => {
    const opt = document.createElement('option');
    opt.value = actionKey;
    opt.textContent = ACTION_LABELS[actionKey];
    if (course.action === actionKey) {
      opt.selected = true;
    }
    actionSelect.appendChild(opt);
  });
  actionSelect.addEventListener('change', (e) => {
    const nextAction = e.target.value;
    uiState.coursePlan[index].action = nextAction;
    // Nếu chuyển khỏi SWITCH thì tự tắt tùy chọn fallback để an toàn
    if (nextAction !== ACTIONS.SWITCH) {
      uiState.coursePlan[index].allowFallbackDeleteAndReadd = false;
    }
    renderCourseList();
    scheduleAutoSave();
  });
  actionGroup.appendChild(actionLabel);
  actionGroup.appendChild(actionSelect);

  const nameGroup = document.createElement('div');
  nameGroup.className = 'form-group';
  const nameLabel = document.createElement('label');
  nameLabel.className = 'form-label';
  nameLabel.textContent = 'Tên môn (tùy chọn)';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'form-input';
  nameInput.placeholder = 'VD: Cấu trúc dữ liệu';
  nameInput.value = course.courseName || '';
  nameInput.addEventListener('input', (e) => {
    uiState.coursePlan[index].courseName = e.target.value;
    scheduleAutoSave();
  });
  nameGroup.appendChild(nameLabel);
  nameGroup.appendChild(nameInput);

  row1.appendChild(actionGroup);
  row1.appendChild(nameGroup);
  card.appendChild(row1);

  // Dòng 2: Mã môn hiện tại & Mã môn mục tiêu
  const row2 = document.createElement('div');
  row2.className = vis.showCurrentCode && vis.showTargetCode ? 'grid-2' : '';

  if (vis.showCurrentCode) {
    const currentGroup = document.createElement('div');
    currentGroup.className = 'form-group';
    const currentLabel = document.createElement('label');
    currentLabel.className = 'form-label';
    currentLabel.textContent = 'Mã môn hiện tại *';
    const currentInput = document.createElement('input');
    currentInput.type = 'text';
    currentInput.className = 'form-input';
    currentInput.placeholder = 'VD: CO2003';
    currentInput.value = course.currentCourseCode || '';
    currentInput.addEventListener('input', (e) => {
      uiState.coursePlan[index].currentCourseCode = e.target.value.toUpperCase();
      scheduleAutoSave();
    });
    currentGroup.appendChild(currentLabel);
    currentGroup.appendChild(currentInput);
    row2.appendChild(currentGroup);
  }

  if (vis.showTargetCode) {
    const targetGroup = document.createElement('div');
    targetGroup.className = 'form-group';
    const targetLabel = document.createElement('label');
    targetLabel.className = 'form-label';
    targetLabel.textContent = 'Mã môn mục tiêu *';
    const targetInput = document.createElement('input');
    targetInput.type = 'text';
    targetInput.className = 'form-input';
    targetInput.placeholder = course.action === ACTIONS.SWITCH
      ? 'VD: CO2003 (hoặc mã mới)'
      : 'VD: CO3001';
    targetInput.value = course.targetCourseCode || '';
    targetInput.addEventListener('input', (e) => {
      uiState.coursePlan[index].targetCourseCode = e.target.value.toUpperCase();
      scheduleAutoSave();
    });
    targetGroup.appendChild(targetLabel);
    targetGroup.appendChild(targetInput);
    row2.appendChild(targetGroup);
  }

  card.appendChild(row2);

  // Dòng 3: Danh sách nhóm lớp ưu tiên
  if (vis.showPreferredGroups) {
    const groupsWrap = document.createElement('div');
    groupsWrap.className = 'form-group';
    const groupsLabel = document.createElement('label');
    groupsLabel.className = 'form-label';
    groupsLabel.textContent = 'Nhóm lớp ưu tiên (ngăn cách bằng dấu phẩy) *';
    const groupsInput = document.createElement('input');
    groupsInput.type = 'text';
    groupsInput.className = 'form-input';
    groupsInput.placeholder = 'VD: L01, L03, L05 hoặc CC01-A, TN02';
    groupsInput.value = formatPreferredGroups(course.preferredGroups);
    groupsInput.addEventListener('input', (e) => {
      uiState.coursePlan[index].preferredGroups = parsePreferredGroups(e.target.value);
      scheduleAutoSave();
    });
    groupsWrap.appendChild(groupsLabel);
    groupsWrap.appendChild(groupsInput);
    card.appendChild(groupsWrap);
  }

  // Dòng 4: Checkbox dự phòng (chỉ dành cho SWITCH, mặc định tắt)
  if (vis.showFallbackOption) {
    const fallbackLabel = document.createElement('label');
    fallbackLabel.className = 'checkbox-row danger-opt';

    const fallbackCheckbox = document.createElement('input');
    fallbackCheckbox.type = 'checkbox';
    fallbackCheckbox.checked = Boolean(course.allowFallbackDeleteAndReadd);
    fallbackCheckbox.addEventListener('change', (e) => {
      uiState.coursePlan[index].allowFallbackDeleteAndReadd = e.target.checked;
      scheduleAutoSave();
    });

    const fallbackText = document.createElement('span');
    fallbackText.textContent =
      'Cho phép xóa & đăng ký lại nếu chuyển môn thất bại (chỉ chạy khi còn ≥ N chỗ trống)';

    fallbackLabel.appendChild(fallbackCheckbox);
    fallbackLabel.appendChild(fallbackText);
    card.appendChild(fallbackLabel);
  }

  return card;
}

/**
 * Render toàn bộ danh sách môn học.
 */
function renderCourseList() {
  el.courseCount.textContent = String(uiState.coursePlan.length);
  el.courseList.textContent = '';

  if (uiState.coursePlan.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Chưa có môn học nào. Bấm "+ Thêm môn" để bắt đầu lập kế hoạch.';
    el.courseList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  uiState.coursePlan.forEach((course, idx) => {
    fragment.appendChild(createCourseCardElement(course, idx, uiState.coursePlan.length));
  });
  el.courseList.appendChild(fragment);
}

/**
 * Đổ toàn bộ state vào các ô input trên giao diện.
 * @param {object} state
 */
function hydrateFormFromState(state) {
  uiState = state;

  renderModeBadge(state.mode);
  el.termPeriodInput.value = state.registrationInfo?.termPeriod ?? '';
  el.scheduleDateInput.value = state.schedule?.localDate ?? '';
  el.scheduleTimeInput.value = state.schedule?.localTime ?? '';

  el.minSlotsInput.value = String(state.safetySettings?.minAvailableSlotsForFallback ?? 2);
  el.maxRetriesInput.value = String(state.safetySettings?.maxRetriesOnServerError ?? 3);
  el.baseBackoffInput.value = String(state.safetySettings?.baseBackoffMs ?? 3000);
  el.soundAlertCheckbox.checked = Boolean(state.safetySettings?.enableSoundAlert);
  el.keepAliveCheckbox.checked = Boolean(state.safetySettings?.enableSessionKeepAlive);
  el.gateEntryCheckbox.checked = state.safetySettings?.enableGateEntryRetrier !== false;
  el.gateLoadTimeoutInput.value = String(state.safetySettings?.gateLoadTimeoutMs ?? 12000);
  el.gateMaxAttemptsInput.value = String(state.safetySettings?.gateMaxAttempts ?? 15);
  el.gateRetryDelayInput.value = String(state.safetySettings?.gateRetryDelayMs ?? 2500);

  renderCourseList();
  renderExecutionStatus(state.executionState);
  renderClockSync(state.clockSync);
}

function addCourse() {
  hideAlert();
  uiState.coursePlan.push(createEmptyCourseItem({ action: ACTIONS.SWITCH }));
  renderCourseList();
  scheduleAutoSave();
}

function removeCourse(index) {
  hideAlert();
  uiState.coursePlan.splice(index, 1);
  renderCourseList();
  persistConfig({ validateStrict: false, showToast: false }).catch(console.error);
}

function moveCourse(index, delta) {
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= uiState.coursePlan.length) {
    return;
  }
  const [moved] = uiState.coursePlan.splice(index, 1);
  uiState.coursePlan.splice(targetIndex, 0, moved);
  renderCourseList();
  persistConfig({ validateStrict: false, showToast: false }).catch(console.error);
}

/**
 * Gắn sự kiện tương tác cho các phần tử cố định trên popup.
 */
function bindStaticEvents() {
  // Tự động lưu khi sửa thông tin chung, lịch hoặc cấu hình an toàn
  [
    el.termPeriodInput,
    el.scheduleDateInput,
    el.scheduleTimeInput,
    el.minSlotsInput,
    el.maxRetriesInput,
    el.baseBackoffInput,
    el.gateLoadTimeoutInput,
    el.gateMaxAttemptsInput,
    el.gateRetryDelayInput,
  ].forEach((input) => {
    input.addEventListener('input', () => {
      hideAlert();
      scheduleAutoSave();
    });
    input.addEventListener('change', () => {
      persistConfig({ validateStrict: false, showToast: false }).catch(console.error);
    });
  });

  [el.soundAlertCheckbox, el.keepAliveCheckbox, el.gateEntryCheckbox].forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      persistConfig({ validateStrict: false, showToast: false }).catch(console.error);
    });
  });

  // Bộ chọn chế độ hoạt động có khóa an toàn
  [el.modeBtnMock, el.modeBtnDryRun].forEach((btn) => {
    btn.addEventListener('click', async () => {
      hideAlert();
      const targetMode = btn.dataset.mode;
      const resp = await sendBackgroundMessage(MESSAGE_TYPES.SET_MODE, { mode: targetMode });
      if (resp?.adapterStatus) adapterStatus = resp.adapterStatus;
      if (!resp?.ok) {
        showAlert('error', (resp?.errors || ['Không thể đổi chế độ.']).join(' '));
        return;
      }
      uiState = resp.state;
      renderModeBadge(resp.state.mode);
      renderLogs(resp.logs);
      showAlert('info', `Đã chuyển sang ${MODE_LABELS[resp.state.mode]}.`);
    });
  });

  el.modeBtnLive.addEventListener('click', () => {
    hideAlert();
    el.liveUnlockPanel.classList.toggle('hidden');
    if (!adapterStatus?.mybkImplemented) {
      showAlert(
        'warn',
        'Chế độ LIVE_MYBK đang bị khóa an toàn vì MyBKAdapter.isImplemented === false (chờ dữ liệu DOM thật ở Milestone 4).',
      );
    }
  });

  el.liveRiskAckCheckbox.addEventListener('change', updateLiveUnlockButtonState);
  el.liveConfirmPhraseInput.addEventListener('input', updateLiveUnlockButtonState);

  el.confirmLiveUnlockBtn.addEventListener('click', async () => {
    hideAlert();
    const phraseOk = el.liveConfirmPhraseInput.value.trim().toUpperCase() === LIVE_CONFIRM_PHRASE;
    const liveConfirmed = el.liveRiskAckCheckbox.checked && phraseOk;
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.SET_MODE, {
      mode: MODES.LIVE_MYBK,
      liveConfirmed,
    });
    if (resp?.adapterStatus) adapterStatus = resp.adapterStatus;
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể mở khóa LIVE_MYBK.']).join(' '));
      return;
    }
    uiState = resp.state;
    el.liveUnlockPanel.classList.add('hidden');
    renderModeBadge(resp.state.mode);
    renderLogs(resp.logs);
    showAlert('warn', 'Đã mở khóa chế độ LIVE_MYBK.');
  });

  // Đo độ lệch đồng hồ (Clock Sync)
  el.calibrateClockBtn.addEventListener('click', async () => {
    hideAlert();
    el.calibrateClockBtn.disabled = true;
    el.calibrateClockBtn.textContent = 'Đang đo...';
    try {
      const resp = await sendBackgroundMessage(MESSAGE_TYPES.CALIBRATE_CLOCK);
      if (resp?.state) {
        uiState = resp.state;
        renderClockSync(resp.state.clockSync);
        renderLogs(resp.logs);
      }
      showAlert(resp?.ok ? 'success' : 'warn', resp?.message || 'Hoàn tất kiểm tra độ lệch đồng hồ.');
    } finally {
      el.calibrateClockBtn.disabled = false;
      el.calibrateClockBtn.textContent = 'Đo lệch giờ';
    }
  });

  el.mockDryRunCheckbox.addEventListener('change', () => {
    renderModeControls(uiState.mode);
  });

  el.openTestRunnerBtn.addEventListener('click', async () => {
    hideAlert();
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.OPEN_TEST_RUNNER);
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể mở trình chạy Unit Test.']).join(' '));
      return;
    }
    showAlert('info', 'Đã mở trình chạy 15 bài Unit Test trong tab mới.');
  });

  el.addCourseBtn.addEventListener('click', addCourse);

  el.saveConfigBtn.addEventListener('click', async () => {
    await persistConfig({ validateStrict: true, showToast: true });
  });

  // Xuất kế hoạch môn học ra file JSON (chỉ chứa mã đợt & danh sách môn, 0 thông tin cá nhân)
  el.exportPlanBtn.addEventListener('click', () => {
    hideAlert();
    const exportPayload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      termPeriod: el.termPeriodInput.value.trim(),
      coursePlan: uiState.coursePlan.map((item) => ({
        action: item.action,
        currentCourseCode: item.currentCourseCode || '',
        courseName: item.courseName || '',
        targetCourseCode: item.targetCourseCode || '',
        preferredGroups: parsePreferredGroups(item.preferredGroups),
        allowFallbackDeleteAndReadd: Boolean(item.allowFallbackDeleteAndReadd),
      })),
    };
    const jsonText = JSON.stringify(exportPayload, null, 2);
    triggerTextDownload('mybk-course-plan.json', jsonText, 'application/json;charset=utf-8');
    showAlert('success', `Đã xuất kế hoạch ${exportPayload.coursePlan.length} môn ra file mybk-course-plan.json.`);
  });

  // Nhập kế hoạch môn học từ file JSON (kiểm tra hợp lệ toàn bộ trường trước khi lưu)
  el.importPlanBtn.addEventListener('click', () => {
    hideAlert();
    el.importPlanFileInput.value = '';
    el.importPlanFileInput.click();
  });

  el.importPlanFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);

      const rawList = Array.isArray(parsed) ? parsed : parsed?.coursePlan;
      if (!Array.isArray(rawList)) {
        showAlert('error', 'File JSON không hợp lệ: thiếu mảng "coursePlan".');
        return;
      }

      const validActions = new Set(Object.values(ACTIONS));
      const importErrors = [];
      const normalizedPlan = rawList.map((rawItem, idx) => {
        if (!rawItem || typeof rawItem !== 'object') {
          importErrors.push(`Mục #${idx + 1}: phải là đối tượng JSON hợp lệ.`);
          return null;
        }
        if (!validActions.has(rawItem.action)) {
          importErrors.push(`Mục #${idx + 1}: loại thao tác "${String(rawItem.action)}" không hợp lệ.`);
          return null;
        }
        return createEmptyCourseItem({
          action: rawItem.action,
          currentCourseCode: rawItem.currentCourseCode ?? '',
          courseName: rawItem.courseName ?? '',
          targetCourseCode: rawItem.targetCourseCode ?? '',
          preferredGroups: rawItem.preferredGroups ?? [],
          allowFallbackDeleteAndReadd: rawItem.action === ACTIONS.SWITCH
            ? Boolean(rawItem.allowFallbackDeleteAndReadd)
            : false,
        });
      });

      if (importErrors.length > 0) {
        showAlert('error', `Không thể nhập file JSON: ${importErrors.join(' ')}`);
        return;
      }

      const importedTerm = typeof parsed?.termPeriod === 'string'
        ? parsed.termPeriod.trim()
        : el.termPeriodInput.value.trim();

      const candidatePayload = {
        ...collectFormPayload(),
        registrationInfo: { termPeriod: importedTerm },
        coursePlan: normalizedPlan,
      };

      const check = validateConfig(candidatePayload);
      if (!check.valid) {
        showAlert('error', `Dữ liệu kế hoạch trong JSON có lỗi: ${check.errors.join(' ')}`);
        return;
      }

      el.termPeriodInput.value = importedTerm;
      uiState.coursePlan = normalizedPlan;
      renderCourseList();
      const saved = await persistConfig({ validateStrict: true, showToast: false });
      if (saved.ok) {
        showAlert('success', `Đã nhập thành công ${normalizedPlan.length} môn từ "${file.name}" và lưu bền vững.`);
      }
    } catch (err) {
      showAlert('error', `Không thể đọc file JSON: ${err?.message ?? String(err)}`);
    } finally {
      el.importPlanFileInput.value = '';
    }
  });

  el.scheduleBtn.addEventListener('click', async () => {
    hideAlert();
    const saved = await persistConfig({ validateStrict: true, showToast: false });
    if (!saved.ok) return;

    const resp = await sendBackgroundMessage(MESSAGE_TYPES.SCHEDULE_START);
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể lên lịch.']).join(' '));
      return;
    }

    uiState = resp.state;
    renderExecutionStatus(resp.state.executionState);
    renderLogs(resp.logs);
    showAlert('success', resp.message || 'Đã lên lịch thành công.');
  });

  el.cancelScheduleBtn.addEventListener('click', async () => {
    hideAlert();
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.SCHEDULE_CANCEL);
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể hủy lịch.']).join(' '));
      return;
    }

    uiState = resp.state;
    renderExecutionStatus(resp.state.executionState);
    renderLogs(resp.logs);
    showAlert('info', resp.message || 'Đã hủy lịch.');
  });

  el.openMockBtn.addEventListener('click', async () => {
    hideAlert();
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.OPEN_MOCK_PAGE);
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể mở trang mô phỏng.']).join(' '));
      return;
    }
    showAlert('info', 'Đã mở trang mô phỏng trong tab mới.');
  });

  el.runMockCheckBtn.addEventListener('click', async () => {
    hideAlert();
    const saved = await persistConfig({ validateStrict: false, showToast: false });
    if (!saved.ok) return;

    const resp = await sendBackgroundMessage(MESSAGE_TYPES.RUN_MOCK_CHECK);
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Kiểm tra sẵn sàng thất bại.']).join(' '));
      return;
    }

    uiState = resp.state;
    renderExecutionStatus(resp.state.executionState);
    renderLogs(resp.logs);
    showAlert(resp.ready ? 'success' : 'warn', resp.message);
  });

  el.runMockExecBtn.addEventListener('click', async () => {
    hideAlert();
    const saved = await persistConfig({ validateStrict: true, showToast: false });
    if (!saved.ok) return;

    const resp = await sendBackgroundMessage(MESSAGE_TYPES.RUN_MOCK_EXECUTION, {
      dryRun: uiState.mode === MODES.TEST_MOCK ? el.mockDryRunCheckbox.checked : false,
    });
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể khởi chạy mô phỏng.']).join(' '));
      if (resp?.state) {
        uiState = resp.state;
        renderExecutionStatus(resp.state.executionState);
        renderLogs(resp.logs);
      }
      return;
    }

    uiState = resp.state;
    renderExecutionStatus(resp.state.executionState);
    renderLogs(resp.logs);
    showAlert('info', resp.message || 'Đang chạy thử mô phỏng trên trang Mock...');
  });

  el.navigateToAdjBtn.addEventListener('click', async () => {
    hideAlert();
    const termText = el.termPeriodInput.value.trim();
    const periodMatch = /[A-Z]{2}\d{3}_D\d+/i.exec(termText);
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.NAVIGATE_MOCK_STAGE, {
      periodCode: periodMatch ? periodMatch[0].toUpperCase() : '',
    });
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Điều hướng trang mô phỏng thất bại.']).join(' '));
      if (resp?.state) {
        uiState = resp.state;
        renderExecutionStatus(resp.state.executionState);
        renderLogs(resp.logs);
      }
      return;
    }

    uiState = resp.state;
    renderExecutionStatus(resp.state.executionState);
    renderLogs(resp.logs);
    showAlert('success', resp.message || 'Đã điều hướng vào Màn hình C.');
  });

  el.emergencyStopBtn.addEventListener('click', async () => {
    hideAlert();
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.MANUAL_STOP);
    if (!resp?.ok) {
      showAlert('error', (resp?.errors || ['Không thể kích hoạt dừng khẩn cấp.']).join(' '));
      return;
    }

    uiState = resp.state;
    renderExecutionStatus(resp.state.executionState);
    renderLogs(resp.logs);
    showAlert('warn', resp.message || 'Đã dừng khẩn cấp.');
  });

  el.copyLogsBtn.addEventListener('click', async () => {
    hideAlert();
    const logs = await getLogs({ newestFirst: false });
    if (!logs || logs.length === 0) {
      showAlert('warn', 'Chưa có nhật ký nào để sao chép.');
      return;
    }
    const text = formatLogsAsPlainText(logs, uiState.mode);
    try {
      await navigator.clipboard.writeText(text);
      showAlert('success', `Đã sao chép ${logs.length} dòng nhật ký vào clipboard.`);
    } catch (err) {
      showAlert('error', `Không thể sao chép vào clipboard: ${err?.message ?? String(err)}`);
    }
  });

  el.exportLogsBtn.addEventListener('click', async () => {
    hideAlert();
    const logs = await getLogs({ newestFirst: false });
    if (!logs || logs.length === 0) {
      showAlert('warn', 'Chưa có nhật ký nào để xuất.');
      return;
    }
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
      '-',
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0'),
    ].join('');
    const text = formatLogsAsPlainText(logs, uiState.mode);
    triggerTextDownload(`mybk-logs-${stamp}.txt`, text, 'text/plain;charset=utf-8');
    showAlert('success', `Đã xuất ${logs.length} dòng nhật ký ra file mybk-logs-${stamp}.txt.`);
  });

  el.clearLogsBtn.addEventListener('click', async () => {
    await clearLogs();
    renderLogs([]);
    showAlert('info', 'Đã xóa toàn bộ nhật ký.');
  });

  // Lắng nghe thay đổi từ background (ví dụ khi alarm kích hoạt lúc popup đang mở)
  chrome.storage.onChanged.addListener(async (changes, areaName) => {
    if (areaName !== 'local') return;
    const [latestState, latestLogs] = await Promise.all([
      getState(),
      getLogs({ newestFirst: true }),
    ]);
    uiState.executionState = latestState.executionState;
    uiState.mode = latestState.mode;
    uiState.clockSync = latestState.clockSync;
    renderModeBadge(latestState.mode);
    renderExecutionStatus(latestState.executionState);
    renderClockSync(latestState.clockSync);
    renderLogs(latestLogs);
  });
}

/**
 * Khởi chạy popup khi mở.
 */
async function initPopup() {
  el.timezoneLabel.textContent = `Giờ địa phương (${getBrowserTimezoneText()})`;
  bindStaticEvents();

  try {
    await initializeState();
    const resp = await sendBackgroundMessage(MESSAGE_TYPES.GET_STATE);
    if (resp?.ok) {
      if (resp.adapterStatus) adapterStatus = resp.adapterStatus;
      hydrateFormFromState(resp.state);
      renderLogs(resp.logs);
      setSaveIndicator('saved', 'Đã đồng bộ');
      return;
    }
  } catch (err) {
    console.warn('[MyBK Popup] Fallback đọc trực tiếp storage:', err);
  }

  // Fallback đọc trực tiếp chrome.storage.local nếu SW chưa phản hồi kịp
  const [state, logs] = await Promise.all([getState(), getLogs({ newestFirst: true })]);
  hydrateFormFromState(state);
  renderLogs(logs);
  setSaveIndicator('saved', 'Đã đồng bộ');
}

document.addEventListener('DOMContentLoaded', () => {
  initPopup().catch((err) => {
    console.error('[MyBK Popup] Lỗi khởi tạo:', err);
    showAlert('error', `Lỗi khởi tạo giao diện: ${err?.message ?? String(err)}`);
  });
});
