import {
  ACTIONS,
  DEFAULT_SETTINGS,
  MODES,
  RUN_STATES,
  SCHEMA_VERSION,
  STORAGE_KEYS,
} from './constants.js';

/**
 * Tạo ID duy nhất cho từng mục môn học.
 * @returns {string}
 */
export function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `course_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Phân tích chuỗi nhóm lớp ưu tiên thành mảng chuỗi linh hoạt.
 * Ví dụ: "L01, L03, CC01-A" -> ["L01", "L03", "CC01-A"].
 * Không ép kiểu số nguyên để hỗ trợ mọi định dạng mã nhóm của HCMUT.
 *
 * @param {string | string[]} rawInput
 * @returns {string[]}
 */
export function parsePreferredGroups(rawInput) {
  if (Array.isArray(rawInput)) {
    return rawInput
      .map((item) => String(item ?? '').trim())
      .filter((item) => item.length > 0);
  }
  if (typeof rawInput !== 'string') {
    return [];
  }
  return rawInput
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Định dạng mảng nhóm lớp thành chuỗi hiển thị ngăn cách bởi dấu phẩy.
 * @param {string[]} groups
 * @returns {string}
 */
export function formatPreferredGroups(groups) {
  return parsePreferredGroups(groups).join(', ');
}

/**
 * Tạo đối tượng môn học mới với giá trị mặc định an toàn.
 * @param {Partial<{
 *   id: string,
 *   action: string,
 *   currentCourseCode: string,
 *   courseName: string,
 *   targetCourseCode: string,
 *   preferredGroups: string[] | string,
 *   allowFallbackDeleteAndReadd: boolean
 * }>} [overrides]
 */
export function createEmptyCourseItem(overrides = {}) {
  const action = Object.values(ACTIONS).includes(overrides.action)
    ? overrides.action
    : ACTIONS.SWITCH;

  return {
    id: overrides.id ? String(overrides.id) : generateId(),
    action,
    currentCourseCode: String(overrides.currentCourseCode ?? '').trim().toUpperCase(),
    courseName: String(overrides.courseName ?? '').trim(),
    targetCourseCode: String(overrides.targetCourseCode ?? '').trim().toUpperCase(),
    preferredGroups: parsePreferredGroups(overrides.preferredGroups ?? []),
    // Mặc định TẮT để an toàn, tránh tự ý xóa môn khi chuyển thất bại
    allowFallbackDeleteAndReadd: Boolean(overrides.allowFallbackDeleteAndReadd ?? false),
  };
}

/**
 * Tạo trạng thái mặc định cho thông tin học kỳ/đợt đăng ký (không hardcode giá trị cố định).
 */
export function createDefaultRegistrationInfo() {
  return {
    termPeriod: '',
  };
}

/**
 * Tạo cấu hình lịch chạy mặc định.
 */
export function createDefaultSchedule() {
  return {
    localDate: '',
    localTime: '',
    scheduledIso: null,
    scheduledTimestamp: null,
    timezoneOffsetMinutes: null,
  };
}

/**
 * Tạo cấu hình an toàn mặc định.
 */
export function createDefaultSafetySettings() {
  return {
    ...DEFAULT_SETTINGS,
  };
}

/**
 * Tạo trạng thái phiên thực thi mặc định (lưu bền vững để phục hồi sau khi SW restart).
 */
export function createDefaultExecutionState() {
  return {
    runState: RUN_STATES.IDLE,
    runId: null,
    activeTabId: null,
    startedAt: null,
    updatedAt: new Date().toISOString(),
    preWakeScheduledAt: null,
    targetScheduledAt: null,
    lastCheckMessage: 'Chưa thực hiện kiểm tra sẵn sàng.',
    lastError: null,
    currentPass: 0,
    currentCourseIndex: 0,
    currentCourseCode: null,
    completedCount: 0,
    totalCount: 0,
    courseResults: {},
    courseStatuses: {},
    stopRequested: false,
    lastMockInspection: null,
    gateEntryState: {
      active: false,
      sourceTabId: null,
      targetTabId: null,
      attempt: 0,
      maxAttempts: 0,
      status: 'IDLE',
      message: '',
      updatedAt: null,
    },
  };
}

/**
 * Tạo trạng thái mặc định cho đo độ lệch đồng hồ so với máy chủ MyBK.
 */
export function createDefaultClockSync() {
  return {
    clockOffsetMs: null,
    calibratedAt: null,
    rttMs: null,
    serverDateIso: null,
    status: 'UNMEASURED',
    note: 'Chưa đo độ lệch đồng hồ.',
  };
}

/**
 * Tạo bộ state đầy đủ mặc định.
 */
export function createDefaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    registrationInfo: createDefaultRegistrationInfo(),
    coursePlan: [],
    schedule: createDefaultSchedule(),
    // Mặc định luôn khóa ở chế độ TEST_MOCK
    mode: MODES.TEST_MOCK,
    safetySettings: createDefaultSafetySettings(),
    executionState: createDefaultExecutionState(),
    clockSync: createDefaultClockSync(),
  };
}

/**
 * Chuyển cặp ngày (YYYY-MM-DD) và giờ (HH:MM hoặc HH:MM:SS) theo múi giờ địa phương
 * sang object lịch chuẩn gồm ISO string và timestamp cục bộ.
 *
 * @param {string} localDate
 * @param {string} localTime
 * @returns {{
 *   localDate: string,
 *   localTime: string,
 *   scheduledIso: string | null,
 *   scheduledTimestamp: number | null,
 *   timezoneOffsetMinutes: number | null
 * }}
 */
export function buildScheduleFromLocalDateTime(localDate, localTime) {
  const dateStr = String(localDate ?? '').trim();
  const timeStr = String(localTime ?? '').trim();

  if (!dateStr || !timeStr) {
    return {
      localDate: dateStr,
      localTime: timeStr,
      scheduledIso: null,
      scheduledTimestamp: null,
      timezoneOffsetMinutes: null,
    };
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr);

  if (!dateMatch || !timeMatch) {
    return {
      localDate: dateStr,
      localTime: timeStr,
      scheduledIso: null,
      scheduledTimestamp: null,
      timezoneOffsetMinutes: null,
    };
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] ?? '0');

  const dt = new Date(year, month - 1, day, hour, minute, second, 0);
  // Kiểm tra ngày không bị tràn (ví dụ 31/02)
  const isExactDate =
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day &&
    dt.getHours() === hour &&
    dt.getMinutes() === minute &&
    dt.getSeconds() === second;

  if (!isExactDate || Number.isNaN(dt.getTime())) {
    return {
      localDate: dateStr,
      localTime: timeStr,
      scheduledIso: null,
      scheduledTimestamp: null,
      timezoneOffsetMinutes: null,
    };
  }

  const normalizedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;

  return {
    localDate: dateStr,
    localTime: normalizedTime,
    scheduledIso: dt.toISOString(),
    scheduledTimestamp: dt.getTime(),
    timezoneOffsetMinutes: dt.getTimezoneOffset(),
  };
}

/**
 * Chuẩn hóa đối tượng cấu hình an toàn.
 * @param {object} raw
 */
export function normalizeSafetySettings(raw = {}) {
  const minSlots = Number(raw?.minAvailableSlotsForFallback);
  const maxRetries = Number(raw?.maxRetriesOnServerError);
  const baseBackoff = Number(raw?.baseBackoffMs);
  const gateLoadTimeout = Number(raw?.gateLoadTimeoutMs);
  const gateMaxAttempts = Number(raw?.gateMaxAttempts);
  const gateRetryDelay = Number(raw?.gateRetryDelayMs);

  return {
    minAvailableSlotsForFallback: Number.isFinite(minSlots)
      ? Math.trunc(minSlots)
      : DEFAULT_SETTINGS.minAvailableSlotsForFallback,
    maxRetriesOnServerError: Number.isFinite(maxRetries)
      ? Math.trunc(maxRetries)
      : DEFAULT_SETTINGS.maxRetriesOnServerError,
    baseBackoffMs: Number.isFinite(baseBackoff)
      ? Math.trunc(baseBackoff)
      : DEFAULT_SETTINGS.baseBackoffMs,
    enableSoundAlert: typeof raw?.enableSoundAlert === 'boolean'
      ? raw.enableSoundAlert
      : DEFAULT_SETTINGS.enableSoundAlert,
    enableSessionKeepAlive: typeof raw?.enableSessionKeepAlive === 'boolean'
      ? raw.enableSessionKeepAlive
      : DEFAULT_SETTINGS.enableSessionKeepAlive,
    enableGateEntryRetrier: typeof raw?.enableGateEntryRetrier === 'boolean'
      ? raw.enableGateEntryRetrier
      : DEFAULT_SETTINGS.enableGateEntryRetrier,
    gateLoadTimeoutMs: Number.isFinite(gateLoadTimeout)
      ? Math.trunc(gateLoadTimeout)
      : DEFAULT_SETTINGS.gateLoadTimeoutMs,
    gateMaxAttempts: Number.isFinite(gateMaxAttempts)
      ? Math.trunc(gateMaxAttempts)
      : DEFAULT_SETTINGS.gateMaxAttempts,
    gateRetryDelayMs: Number.isFinite(gateRetryDelay)
      ? Math.trunc(gateRetryDelay)
      : DEFAULT_SETTINGS.gateRetryDelayMs,
  };
}

/**
 * Kiểm tra tính hợp lệ của cấu hình an toàn.
 * @param {object} settings
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateSafetySettings(settings) {
  const errors = [];
  if (!settings || typeof settings !== 'object') {
    return { valid: false, errors: ['Thiếu cấu hình an toàn.'] };
  }

  if (
    !Number.isInteger(settings.minAvailableSlotsForFallback) ||
    settings.minAvailableSlotsForFallback < 1 ||
    settings.minAvailableSlotsForFallback > 50
  ) {
    errors.push('Ngưỡng sĩ số trống tối thiểu để cho phép xóa môn phải là số nguyên từ 1 đến 50.');
  }

  if (
    !Number.isInteger(settings.maxRetriesOnServerError) ||
    settings.maxRetriesOnServerError < 0 ||
    settings.maxRetriesOnServerError > 10
  ) {
    errors.push('Số lần thử lại khi gặp lỗi 502/503/504 phải là số nguyên từ 0 đến 10.');
  }

  if (
    !Number.isInteger(settings.baseBackoffMs) ||
    settings.baseBackoffMs < 500 ||
    settings.baseBackoffMs > 60000
  ) {
    errors.push('Thời gian chờ cơ sở (backoff) phải nằm trong khoảng 500ms đến 60000ms.');
  }

  if (
    !Number.isInteger(settings.gateLoadTimeoutMs) ||
    settings.gateLoadTimeoutMs < 5000 ||
    settings.gateLoadTimeoutMs > 30000
  ) {
    errors.push('Thời gian chờ mỗi lượt tải cổng phải nằm trong khoảng 5000ms đến 30000ms.');
  }

  if (
    !Number.isInteger(settings.gateMaxAttempts) ||
    settings.gateMaxAttempts < 1 ||
    settings.gateMaxAttempts > 50
  ) {
    errors.push('Số lượt thử lại vào cổng tối đa phải là số nguyên từ 1 đến 50.');
  }

  if (
    !Number.isInteger(settings.gateRetryDelayMs) ||
    settings.gateRetryDelayMs < 500 ||
    settings.gateRetryDelayMs > 30000
  ) {
    errors.push('Khoảng nghỉ giữa các lượt thử vào cổng phải nằm trong khoảng 500ms đến 30000ms.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Kiểm tra tính hợp lệ của một mục môn học theo loại thao tác.
 * @param {object} course
 * @param {number} index
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateCourseItem(course, index) {
  const errors = [];
  const label = `Môn #${index + 1}`;

  if (!course || typeof course !== 'object') {
    return { valid: false, errors: [`${label}: Dữ liệu môn học không hợp lệ.`] };
  }

  if (!Object.values(ACTIONS).includes(course.action)) {
    errors.push(`${label}: Loại thao tác không hợp lệ (${course.action}).`);
    return { valid: false, errors };
  }

  const currentCode = String(course.currentCourseCode ?? '').trim();
  const targetCode = String(course.targetCourseCode ?? '').trim();
  const groups = parsePreferredGroups(course.preferredGroups);

  if (course.action === ACTIONS.KEEP || course.action === ACTIONS.REMOVE) {
    if (!currentCode) {
      errors.push(`${label}: Vui lòng nhập mã môn hiện tại.`);
    }
  } else if (course.action === ACTIONS.ADD) {
    if (!targetCode) {
      errors.push(`${label}: Vui lòng nhập mã môn mục tiêu cần bổ sung.`);
    }
    if (groups.length === 0) {
      errors.push(`${label}: Vui lòng nhập ít nhất 1 nhóm lớp ưu tiên.`);
    }
  } else if (course.action === ACTIONS.SWITCH) {
    if (!currentCode) {
      errors.push(`${label}: Vui lòng nhập mã môn hiện tại cần chuyển.`);
    }
    if (!targetCode) {
      errors.push(`${label}: Vui lòng nhập mã môn mục tiêu (có thể trùng mã hiện tại nếu chỉ đổi nhóm).`);
    }
    if (groups.length === 0) {
      errors.push(`${label}: Vui lòng nhập ít nhất 1 nhóm lớp ưu tiên.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Kiểm tra tính hợp lệ của cấu hình chung trước khi lưu.
 * @param {{
 *   registrationInfo?: { termPeriod?: string },
 *   coursePlan?: Array<object>,
 *   safetySettings?: object,
 *   mode?: string
 * }} config
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateConfig(config) {
  const errors = [];

  if (config.mode && !Object.values(MODES).includes(config.mode)) {
    errors.push(`Chế độ hoạt động không hợp lệ: ${config.mode}.`);
  }

  if (config.safetySettings) {
    const safetyCheck = validateSafetySettings(normalizeSafetySettings(config.safetySettings));
    errors.push(...safetyCheck.errors);
  }

  if (Array.isArray(config.coursePlan)) {
    config.coursePlan.forEach((item, index) => {
      const courseCheck = validateCourseItem(item, index);
      errors.push(...courseCheck.errors);
    });
  } else if (config.coursePlan !== undefined) {
    errors.push('Danh sách môn học không đúng định dạng mảng.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Kiểm tra cấu hình thời gian trước khi lập lịch.
 * @param {object} schedule
 * @param {number} [nowMs]
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateSchedule(schedule, nowMs = Date.now()) {
  const errors = [];
  if (!schedule || typeof schedule !== 'object') {
    return { valid: false, errors: ['Vui lòng chọn ngày và giờ chạy lịch.'] };
  }

  if (!schedule.localDate || !schedule.localTime) {
    errors.push('Vui lòng chọn đầy đủ Ngày và Giờ:Phút:Giây.');
    return { valid: false, errors };
  }

  if (!Number.isFinite(schedule.scheduledTimestamp) || !schedule.scheduledIso) {
    errors.push('Định dạng ngày hoặc giờ không hợp lệ.');
    return { valid: false, errors };
  }

  if (schedule.scheduledTimestamp <= nowMs + 2000) {
    errors.push('Thời điểm lên lịch phải nằm trong tương lai (sau thời điểm hiện tại ít nhất 2 giây).');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Kiểm tra tổng thể toàn bộ cấu hình trước khi bấm Lên lịch.
 * @param {object} state
 * @param {number} [nowMs]
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateForScheduling(state, nowMs = Date.now()) {
  const errors = [];

  const configCheck = validateConfig(state);
  errors.push(...configCheck.errors);

  if (!Array.isArray(state.coursePlan) || state.coursePlan.length === 0) {
    errors.push('Vui lòng thêm ít nhất 1 môn học vào danh sách trước khi lên lịch.');
  }

  const scheduleCheck = validateSchedule(state.schedule, nowMs);
  errors.push(...scheduleCheck.errors);

  return { valid: errors.length === 0, errors };
}

/**
 * Khởi tạo dữ liệu mặc định trong chrome.storage.local nếu chưa có.
 * Bảo toàn hoàn toàn dữ liệu người dùng đã lưu từ trước.
 * @returns {Promise<object>}
 */
export async function initializeState() {
  const existing = await chrome.storage.local.get([
    STORAGE_KEYS.SCHEMA_VERSION,
    STORAGE_KEYS.REGISTRATION_INFO,
    STORAGE_KEYS.COURSE_PLAN,
    STORAGE_KEYS.SCHEDULE,
    STORAGE_KEYS.MODE,
    STORAGE_KEYS.SAFETY_SETTINGS,
    STORAGE_KEYS.EXECUTION_STATE,
    STORAGE_KEYS.CLOCK_SYNC,
    STORAGE_KEYS.LOGS,
  ]);

  const defaults = createDefaultState();
  const patch = {};

  if (existing[STORAGE_KEYS.SCHEMA_VERSION] === undefined) {
    patch[STORAGE_KEYS.SCHEMA_VERSION] = defaults.schemaVersion;
  }
  if (!existing[STORAGE_KEYS.REGISTRATION_INFO]) {
    patch[STORAGE_KEYS.REGISTRATION_INFO] = defaults.registrationInfo;
  }
  if (!Array.isArray(existing[STORAGE_KEYS.COURSE_PLAN])) {
    patch[STORAGE_KEYS.COURSE_PLAN] = defaults.coursePlan;
  }
  if (!existing[STORAGE_KEYS.SCHEDULE]) {
    patch[STORAGE_KEYS.SCHEDULE] = defaults.schedule;
  }
  // Không bao giờ tự chuyển sang LIVE_MYBK; nếu chưa có hoặc sai giá trị thì ép về TEST_MOCK
  if (!Object.values(MODES).includes(existing[STORAGE_KEYS.MODE])) {
    patch[STORAGE_KEYS.MODE] = MODES.TEST_MOCK;
  }
  if (!existing[STORAGE_KEYS.SAFETY_SETTINGS]) {
    patch[STORAGE_KEYS.SAFETY_SETTINGS] = defaults.safetySettings;
  }
  if (!existing[STORAGE_KEYS.EXECUTION_STATE]) {
    patch[STORAGE_KEYS.EXECUTION_STATE] = defaults.executionState;
  }
  if (!existing[STORAGE_KEYS.CLOCK_SYNC]) {
    patch[STORAGE_KEYS.CLOCK_SYNC] = defaults.clockSync;
  }
  if (!Array.isArray(existing[STORAGE_KEYS.LOGS])) {
    patch[STORAGE_KEYS.LOGS] = [];
  }

  if (Object.keys(patch).length > 0) {
    await chrome.storage.local.set(patch);
  }

  return getState();
}

/**
 * Đọc toàn bộ trạng thái và cấu hình hiện tại từ chrome.storage.local.
 * @returns {Promise<{
 *   schemaVersion: number,
 *   registrationInfo: { termPeriod: string },
 *   coursePlan: Array<object>,
 *   schedule: object,
 *   mode: string,
 *   safetySettings: object,
 *   executionState: object
 * }>}
 */
export async function getState() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.SCHEMA_VERSION,
    STORAGE_KEYS.REGISTRATION_INFO,
    STORAGE_KEYS.COURSE_PLAN,
    STORAGE_KEYS.SCHEDULE,
    STORAGE_KEYS.MODE,
    STORAGE_KEYS.SAFETY_SETTINGS,
    STORAGE_KEYS.EXECUTION_STATE,
    STORAGE_KEYS.CLOCK_SYNC,
  ]);

  const defaults = createDefaultState();

  const rawCoursePlan = Array.isArray(stored[STORAGE_KEYS.COURSE_PLAN])
    ? stored[STORAGE_KEYS.COURSE_PLAN].map((item) => createEmptyCourseItem(item))
    : defaults.coursePlan;

  const rawMode = stored[STORAGE_KEYS.MODE];
  const safeMode = Object.values(MODES).includes(rawMode) ? rawMode : MODES.TEST_MOCK;

  return {
    schemaVersion: stored[STORAGE_KEYS.SCHEMA_VERSION] ?? defaults.schemaVersion,
    registrationInfo: {
      ...defaults.registrationInfo,
      ...(stored[STORAGE_KEYS.REGISTRATION_INFO] ?? {}),
    },
    coursePlan: rawCoursePlan,
    schedule: {
      ...defaults.schedule,
      ...(stored[STORAGE_KEYS.SCHEDULE] ?? {}),
    },
    mode: safeMode,
    safetySettings: normalizeSafetySettings({
      ...defaults.safetySettings,
      ...(stored[STORAGE_KEYS.SAFETY_SETTINGS] ?? {}),
    }),
    executionState: {
      ...defaults.executionState,
      ...(stored[STORAGE_KEYS.EXECUTION_STATE] ?? {}),
    },
    clockSync: {
      ...defaults.clockSync,
      ...(stored[STORAGE_KEYS.CLOCK_SYNC] ?? {}),
    },
  };
}

/**
 * Lưu các trường cấu hình người dùng vào chrome.storage.local.
 * Không cho phép hàm này tự ý thay đổi `mode` sang LIVE_MYBK.
 *
 * @param {{
 *   registrationInfo?: { termPeriod: string },
 *   coursePlan?: Array<object>,
 *   schedule?: object,
 *   safetySettings?: object
 * }} partialConfig
 * @param {{ skipCourseValidation?: boolean }} [options]
 * @returns {Promise<{ ok: boolean, errors: string[], state?: object }>}
 */
export async function saveConfig(partialConfig, options = {}) {
  const { skipCourseValidation = false } = options;
  const toStore = {};
  const errors = [];

  if (partialConfig.registrationInfo !== undefined) {
    toStore[STORAGE_KEYS.REGISTRATION_INFO] = {
      termPeriod: String(partialConfig.registrationInfo?.termPeriod ?? '').trim(),
    };
  }

  if (partialConfig.safetySettings !== undefined) {
    const normalized = normalizeSafetySettings(partialConfig.safetySettings);
    const check = validateSafetySettings(normalized);
    if (!check.valid) {
      errors.push(...check.errors);
    } else {
      toStore[STORAGE_KEYS.SAFETY_SETTINGS] = normalized;
    }
  }

  if (partialConfig.coursePlan !== undefined) {
    const normalizedPlan = Array.isArray(partialConfig.coursePlan)
      ? partialConfig.coursePlan.map((item) => createEmptyCourseItem(item))
      : [];

    if (!skipCourseValidation) {
      normalizedPlan.forEach((item, idx) => {
        const check = validateCourseItem(item, idx);
        if (!check.valid) {
          errors.push(...check.errors);
        }
      });
    }

    if (errors.length === 0) {
      toStore[STORAGE_KEYS.COURSE_PLAN] = normalizedPlan;
    }
  }

  if (partialConfig.schedule !== undefined) {
    const rawSched = partialConfig.schedule;
    toStore[STORAGE_KEYS.SCHEDULE] = buildScheduleFromLocalDateTime(
      rawSched?.localDate ?? '',
      rawSched?.localTime ?? '',
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  if (Object.keys(toStore).length > 0) {
    await chrome.storage.local.set(toStore);
  }

  const nextState = await getState();
  return { ok: true, errors: [], state: nextState };
}

/**
 * Cập nhật một phần trạng thái phiên chạy vào chrome.storage.local.
 * @param {Partial<ReturnType<typeof createDefaultExecutionState>>} patch
 * @returns {Promise<object>}
 */
export async function updateExecutionState(patch) {
  const current = await getState();
  const nextExecutionState = {
    ...current.executionState,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  await chrome.storage.local.set({
    [STORAGE_KEYS.EXECUTION_STATE]: nextExecutionState,
  });

  return nextExecutionState;
}

/**
 * Lưu kết quả đo độ lệch đồng hồ vào chrome.storage.local.
 * @param {Partial<ReturnType<typeof createDefaultClockSync>>} patch
 * @returns {Promise<object>}
 */
export async function saveClockSync(patch) {
  const current = await getState();
  const nextClockSync = {
    ...current.clockSync,
    ...patch,
  };
  await chrome.storage.local.set({
    [STORAGE_KEYS.CLOCK_SYNC]: nextClockSync,
  });
  return nextClockSync;
}

/**
 * Cập nhật chế độ hoạt động có kiểm soát khóa an toàn.
 * Tuyệt đối không cho phép chuyển sang LIVE_MYBK nếu MyBKAdapter chưa hoàn thiện
 * hoặc người dùng chưa xác nhận tường minh.
 *
 * @param {string} nextMode
 * @param {{ mybkImplemented?: boolean, liveConfirmed?: boolean }} [guard]
 * @returns {Promise<{ ok: boolean, errors: string[], mode?: string }>}
 */
export async function saveMode(nextMode, guard = {}) {
  if (!Object.values(MODES).includes(nextMode)) {
    return { ok: false, errors: [`Chế độ hoạt động không hợp lệ: ${String(nextMode)}.`] };
  }

  if (nextMode === MODES.LIVE_MYBK) {
    if (guard.mybkImplemented !== true) {
      return {
        ok: false,
        errors: ['Không thể mở khóa LIVE_MYBK: MyBKAdapter chưa được tích hợp DOM thật (chờ Milestone 4).'],
      };
    }
    if (guard.liveConfirmed !== true) {
      return {
        ok: false,
        errors: ['Vui lòng hoàn tất bước xác nhận hiểu rõ rủi ro trước khi bật LIVE_MYBK.'],
      };
    }
  }

  await chrome.storage.local.set({
    [STORAGE_KEYS.MODE]: nextMode,
  });

  return { ok: true, errors: [], mode: nextMode };
}
