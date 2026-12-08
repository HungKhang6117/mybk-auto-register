/**
 * Các hằng số lõi dùng chung toàn bộ extension MyBK Auto Register.
 * Milestone 1 – Milestone 5 (v1.0.0).
 */

export const SCHEMA_VERSION = 1;

export const ACTIONS = Object.freeze({
  KEEP: 'KEEP',
  SWITCH: 'SWITCH',
  REMOVE: 'REMOVE',
  ADD: 'ADD',
});

export const ACTION_LABELS = Object.freeze({
  [ACTIONS.KEEP]: 'Giữ môn',
  [ACTIONS.SWITCH]: 'Chuyển môn / nhóm',
  [ACTIONS.REMOVE]: 'Xóa môn',
  [ACTIONS.ADD]: 'Bổ sung môn',
});

export const RUN_STATES = Object.freeze({
  IDLE: 'IDLE',
  SCHEDULED: 'SCHEDULED',
  RUNNING: 'RUNNING',
  STOPPED: 'STOPPED',
  COMPLETED: 'COMPLETED',
  ERROR: 'ERROR',
});

export const RUN_STATE_LABELS = Object.freeze({
  [RUN_STATES.IDLE]: 'Sẵn sàng (Chờ lệnh)',
  [RUN_STATES.SCHEDULED]: 'Đã lên lịch',
  [RUN_STATES.RUNNING]: 'Đang chạy',
  [RUN_STATES.STOPPED]: 'Đã dừng',
  [RUN_STATES.COMPLETED]: 'Hoàn tất',
  [RUN_STATES.ERROR]: 'Lỗi',
});

export const COURSE_RESULTS = Object.freeze({
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  SKIPPED: 'SKIPPED',
  DEFERRED: 'DEFERRED',
  FAILED: 'FAILED',
  UNCERTAIN: 'UNCERTAIN',
  STOPPED: 'STOPPED',
});

export const COURSE_RESULT_LABELS = Object.freeze({
  [COURSE_RESULTS.PENDING]: 'Chờ xử lý',
  [COURSE_RESULTS.SUCCESS]: 'Thành công',
  [COURSE_RESULTS.SKIPPED]: 'Bỏ qua',
  [COURSE_RESULTS.DEFERRED]: 'Tạm hoãn',
  [COURSE_RESULTS.FAILED]: 'Thất bại',
  [COURSE_RESULTS.UNCERTAIN]: 'Không rõ',
  [COURSE_RESULTS.STOPPED]: 'Đã dừng',
});

export const MODES = Object.freeze({
  TEST_MOCK: 'TEST_MOCK',
  DRY_RUN_MYBK: 'DRY_RUN_MYBK',
  LIVE_MYBK: 'LIVE_MYBK',
});

export const MODE_LABELS = Object.freeze({
  [MODES.TEST_MOCK]: 'CHẾ ĐỘ THỬ NGHIỆM (MOCK)',
  [MODES.DRY_RUN_MYBK]: 'CHẾ ĐỘ CHẠY NHÁP MYBK (DRY RUN)',
  [MODES.LIVE_MYBK]: 'CHẾ ĐỘ THẬT MYBK (LIVE)',
});

/** Các màn hình / trạng thái trang bên trong cổng MyBK & phân hệ ĐKMH. */
export const PAGE_STAGES = Object.freeze({
  UNKNOWN: 'UNKNOWN',
  PORTAL_ENTRY: 'PORTAL_ENTRY',
  PERIOD_LIST: 'PERIOD_LIST',
  PRE_REGISTERED_VIEW: 'PRE_REGISTERED_VIEW',
  ADJUSTMENT_VIEW: 'ADJUSTMENT_VIEW',
  SERVER_ERROR: 'SERVER_ERROR',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
});

export const PAGE_STAGE_LABELS = Object.freeze({
  [PAGE_STAGES.UNKNOWN]: 'Không xác định',
  [PAGE_STAGES.PORTAL_ENTRY]: 'Trang cổng MyBK (Nút Đăng ký Môn học)',
  [PAGE_STAGES.PERIOD_LIST]: 'Danh sách đợt đăng ký (Màn hình A)',
  [PAGE_STAGES.PRE_REGISTERED_VIEW]: 'Bảng đăng ký / Xếp sẵn (Màn hình B)',
  [PAGE_STAGES.ADJUSTMENT_VIEW]: 'Đăng ký / Hiệu chỉnh (Màn hình C)',
  [PAGE_STAGES.SERVER_ERROR]: 'Lỗi máy chủ (500/502/503/504)',
  [PAGE_STAGES.SESSION_EXPIRED]: 'Hết phiên đăng nhập SSO',
});

/** Mã kết quả chuẩn trả về từ các thao tác của Adapter. */
export const ADAPTER_ACTION_RESULTS = Object.freeze({
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
  SCHEDULE_CONFLICT: 'SCHEDULE_CONFLICT',
  SLOT_FULL: 'SLOT_FULL',
  NOT_FOUND: 'NOT_FOUND',
  SERVER_ERROR: 'SERVER_ERROR',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  UNCERTAIN: 'UNCERTAIN',
});

export const LOG_LEVELS = Object.freeze({
  INFO: 'INFO',
  WARN: 'WARN',
  ERROR: 'ERROR',
  SUCCESS: 'SUCCESS',
});

export const STORAGE_KEYS = Object.freeze({
  SCHEMA_VERSION: 'mybk_schema_version',
  REGISTRATION_INFO: 'mybk_registration_info',
  COURSE_PLAN: 'mybk_course_plan',
  SCHEDULE: 'mybk_schedule',
  MODE: 'mybk_mode',
  SAFETY_SETTINGS: 'mybk_safety_settings',
  EXECUTION_STATE: 'mybk_execution_state',
  CLOCK_SYNC: 'mybk_clock_sync',
  LOGS: 'mybk_logs',
});

export const ALARM_NAMES = Object.freeze({
  PRE_WAKE: 'mybk_alarm_pre_wake',
  TARGET_RUN: 'mybk_alarm_target_run',
  KEEP_ALIVE: 'mybk_alarm_keep_alive',
});

export const MESSAGE_TYPES = Object.freeze({
  SCHEDULE_START: 'SCHEDULE_START',
  SCHEDULE_CANCEL: 'SCHEDULE_CANCEL',
  MANUAL_STOP: 'MANUAL_STOP',
  OPEN_MOCK_PAGE: 'OPEN_MOCK_PAGE',
  OPEN_TEST_RUNNER: 'OPEN_TEST_RUNNER',
  RUN_MOCK_CHECK: 'RUN_MOCK_CHECK',
  RUN_MOCK_EXECUTION: 'RUN_MOCK_EXECUTION',
  SET_MODE: 'SET_MODE',
  CALIBRATE_CLOCK: 'CALIBRATE_CLOCK',
  MEASURE_SERVER_CLOCK: 'MEASURE_SERVER_CLOCK',
  ARM_ONE_SHOT_CONFIRM: 'ARM_ONE_SHOT_CONFIRM',
  DISARM_ONE_SHOT_CONFIRM: 'DISARM_ONE_SHOT_CONFIRM',
  GET_STATE: 'GET_STATE',
  INSPECT_MOCK_PAGE: 'INSPECT_MOCK_PAGE',
  NAVIGATE_MOCK_STAGE: 'NAVIGATE_MOCK_STAGE',
  CLICK_PORTAL_ENTRY: 'CLICK_PORTAL_ENTRY',
  START_EXECUTION: 'START_EXECUTION',
  STOP_EXECUTION: 'STOP_EXECUTION',
  EXECUTION_PROGRESS: 'EXECUTION_PROGRESS',
  PLAY_SOUND_ALERT: 'PLAY_SOUND_ALERT',
  KEEP_ALIVE_PING: 'KEEP_ALIVE_PING',
});

export const DEFAULT_SETTINGS = Object.freeze({
  minAvailableSlotsForFallback: 2,
  maxRetriesOnServerError: 3,
  baseBackoffMs: 3000,
  enableSoundAlert: true,
  enableSessionKeepAlive: true,
  // Cấu hình Canh cổng có kiểm soát (Milestone 4)
  enableGateEntryRetrier: true,
  gateLoadTimeoutMs: 12000,
  gateMaxAttempts: 15,
  gateRetryDelayMs: 2500,
});

/** Thời gian đánh thức sớm trước giờ G (60 giây). */
export const PRE_WAKE_LEAD_MS = 60 * 1000;

/** Chu kỳ kiểm tra giữ phiên nhẹ nhàng khi đang lên lịch (phút). */
export const KEEP_ALIVE_INTERVAL_MINUTES = 5;

/** Ngưỡng sai số cho phép khi phục hồi alarm bị trễ nhẹ (2 phút). */
export const LATE_ALARM_GRACE_MS = 2 * 60 * 1000;

/** Ngưỡng bù trừ độ lệch đồng hồ tối đa an toàn (120 giây). */
export const MAX_SAFE_CLOCK_OFFSET_MS = 120 * 1000;

/** Cụm từ xác nhận tường minh bắt buộc khi mở khóa chế độ LIVE_MYBK. */
export const LIVE_CONFIRM_PHRASE = 'XAC NHAN CHAY THAT';

/** Giới hạn số bản ghi log tối đa lưu trong chrome.storage.local. */
export const MAX_LOG_ENTRIES = 200;

/** Đường dẫn tương đối tới trang mô phỏng nội bộ trong extension. */
export const MOCK_PAGE_PATH = 'mock/mock-mybk.html';

/** Đường dẫn tương đối tới trang chạy Unit Test trên trình duyệt. */
export const TEST_RUNNER_PATH = 'tests/test-runner.html';

/** Tiền tố URL hợp lệ của cổng MyBK thật. */
export const MYBK_HOST_PREFIX = 'https://mybk.hcmut.edu.vn/';

/** Đường dẫn phân hệ Đăng ký môn học thật trên MyBK. */
export const MYBK_DKMH_FORM_URL = 'https://mybk.hcmut.edu.vn/dkmh/dangKyMonHocForm.action';

/** Tiền tố URL đầy đủ của phân hệ ĐKMH trên MyBK (dùng khóa phạm vi One-Shot Confirm Guard). */
export const MYBK_DKMH_URL_PREFIX = 'https://mybk.hcmut.edu.vn/dkmh/';

/** Mảnh URL nhận diện phân hệ ĐKMH trên MyBK. */
export const MYBK_DKMH_PATH_FRAGMENT = '/dkmh/';

/** Tên miền xác thực tập trung HCMUT SSO. */
export const HCMUT_SSO_HOST = 'sso.hcmut.edu.vn';
