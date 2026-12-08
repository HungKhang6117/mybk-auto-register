import {
  ACTIONS,
  ADAPTER_ACTION_RESULTS,
  COURSE_RESULTS,
  DEFAULT_SETTINGS,
  LOG_LEVELS,
  MODES,
  PAGE_STAGES,
  RUN_STATES,
} from './constants.js';

/**
 * Hàm chờ mặc định không phụ thuộc đối tượng DOM/window.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function defaultSleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Chuẩn hóa tên thứ trong tuần để so sánh trùng lịch.
 * @param {string} day
 * @returns {string}
 */
function normalizeDay(day) {
  return String(day ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Trích xuất danh sách tiết học dạng số nguyên từ đối tượng buổi học.
 * @param {{ periods?: number[], periodsText?: string }} slot
 * @returns {number[]}
 */
function extractPeriods(slot) {
  if (Array.isArray(slot?.periods) && slot.periods.length > 0) {
    return slot.periods.map((n) => Number(n)).filter((n) => Number.isFinite(n));
  }
  const matches = String(slot?.periodsText ?? '').match(/\d+/g);
  return matches ? matches.map((n) => Number(n)).filter((n) => Number.isFinite(n)) : [];
}

/**
 * Kiểm tra hai chuỗi tuần học có giao nhau ít nhất một tuần hay không.
 * Nếu thiếu dữ liệu tuần ở một trong hai bên, giả định có giao nhau để bảo toàn an toàn.
 * @param {string} weeksA
 * @param {string} weeksB
 * @returns {boolean}
 */
function hasOverlappingWeek(weeksA, weeksB) {
  const a = String(weeksA ?? '').trim();
  const b = String(weeksB ?? '').trim();
  if (!a || !b) return true;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] !== '-' && a[i] !== ' ' && b[i] !== '-' && b[i] !== ' ') {
      return true;
    }
  }
  return false;
}

/**
 * Kiểm tra sơ bộ xung đột lịch học giữa các buổi học của nhóm mục tiêu
 * với các môn KHÁC đang có trong Phiếu đăng ký (loại trừ môn nguồn sắp xóa).
 *
 * @param {Array<{ day: string, periods?: number[], periodsText?: string, weeksText?: string }>} candidateSchedules
 * @param {Array<{ courseCode: string, schedules?: Array<object> }>} currentCourses
 * @param {string | null} excludeCourseCode
 * @returns {{ conflict: boolean, withCourseCode?: string, day?: string, periods?: number[] }}
 */
export function findPreliminaryScheduleConflict(
  candidateSchedules,
  currentCourses,
  excludeCourseCode = null,
) {
  const excludeUpper = excludeCourseCode ? String(excludeCourseCode).trim().toUpperCase() : null;
  const candList = Array.isArray(candidateSchedules) ? candidateSchedules : [];
  const enrolledList = Array.isArray(currentCourses) ? currentCourses : [];

  for (const existingCourse of enrolledList) {
    const existingCode = String(existingCourse?.courseCode ?? '').trim().toUpperCase();
    if (excludeUpper && existingCode === excludeUpper) {
      continue;
    }

    const existingSchedules = Array.isArray(existingCourse?.schedules) ? existingCourse.schedules : [];
    for (const cand of candList) {
      const candDay = normalizeDay(cand?.day);
      const candPeriods = extractPeriods(cand);
      if (!candDay || candPeriods.length === 0) continue;

      for (const exist of existingSchedules) {
        if (normalizeDay(exist?.day) !== candDay) continue;
        const existPeriods = extractPeriods(exist);
        const overlap = candPeriods.filter((p) => existPeriods.includes(p));
        if (overlap.length === 0) continue;
        if (hasOverlappingWeek(cand?.weeksText, exist?.weeksText)) {
          return {
            conflict: true,
            withCourseCode: existingCode,
            day: cand.day,
            periods: overlap,
          };
        }
      }
    }
  }

  return { conflict: false };
}

/**
 * Xác định trạng thái của một môn đã là kết thúc cố định hay chưa (dùng cho idempotency/phục hồi).
 * @param {string} status
 * @returns {boolean}
 */
function isTerminalSuccessOrSkipped(status) {
  return status === COURSE_RESULTS.SUCCESS || status === COURSE_RESULTS.SKIPPED;
}

/**
 * Xác định kết quả của adapter có phải lỗi máy chủ tạm thời 502/503/504 hay không.
 * @param {object} result
 * @returns {boolean}
 */
function isServerErrorResult(result) {
  if (!result || typeof result !== 'object') return false;
  return (
    result.stage === PAGE_STAGES.SERVER_ERROR ||
    result.status === ADAPTER_ACTION_RESULTS.SERVER_ERROR ||
    result.status === 'SERVER_ERROR' ||
    Boolean(result.transientServerError)
  );
}

/**
 * Xác định kết quả của adapter có phải hết phiên SSO hay không.
 * @param {object} result
 * @returns {boolean}
 */
function isSessionExpiredResult(result) {
  if (!result || typeof result !== 'object') return false;
  return (
    result.stage === PAGE_STAGES.SESSION_EXPIRED ||
    result.status === ADAPTER_ACTION_RESULTS.SESSION_EXPIRED ||
    result.status === 'SESSION_EXPIRED' ||
    result.isLoggedIn === false
  );
}

/**
 * Bộ xử lý nghiệp vụ đăng ký môn học (State Machine) độc lập hoàn toàn với DOM.
 * Chỉ tương tác thông qua hợp đồng BaseRegistrationAdapter.
 */
export class RegistrationEngine {
  /**
   * @param {{
   *   adapter: import('../content/adapters/base-adapter.js').BaseRegistrationAdapter,
   *   logger?: (entry: { level: string, courseCode?: string | null, action?: string | null, status?: string | null, message: string }) => void | Promise<void>,
   *   settings?: Partial<typeof DEFAULT_SETTINGS>,
   *   callbacks?: {
   *     onProgress?: (snapshot: object) => void | Promise<void>,
   *     shouldStop?: () => boolean,
   *     onAlert?: (type: 'SUCCESS' | 'WARN' | 'ERROR', message: string) => void | Promise<void>
   *   },
   *   sleepFn?: (ms: number) => Promise<void>,
   *   randomFn?: () => number
   * }} options
   */
  constructor(options = {}) {
    this.adapter = options.adapter || null;
    this.logger = typeof options.logger === 'function' ? options.logger : () => {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(options.settings || {}),
    };
    this.callbacks = {
      onProgress: options.callbacks?.onProgress || (() => {}),
      shouldStop: options.callbacks?.shouldStop || (() => false),
      onAlert: options.callbacks?.onAlert || (() => {}),
    };
    this.sleepFn = typeof options.sleepFn === 'function' ? options.sleepFn : defaultSleep;
    this.randomFn = typeof options.randomFn === 'function' ? options.randomFn : Math.random;
  }

  /**
   * Ghi log có cấu trúc qua hàm logger được tiêm vào.
   */
  async log(level, message, meta = {}) {
    try {
      await this.logger({
        level,
        courseCode: meta.courseCode ?? null,
        action: meta.action ?? null,
        status: meta.status ?? null,
        message,
      });
    } catch {
      // Không để lỗi ghi log làm gián đoạn state machine
    }
  }

  /**
   * Kích hoạt cảnh báo (âm thanh/thông báo) nếu được cấu hình.
   */
  async triggerAlert(type, message) {
    if (!this.settings.enableSoundAlert) return;
    try {
      await this.callbacks.onAlert(type, message);
    } catch {
      // Bỏ qua lỗi phát âm thanh nếu bị trình duyệt chặn
    }
  }

  /**
   * Kiểm tra cờ dừng hợp tác do người dùng kích hoạt.
   * @returns {boolean}
   */
  isStopRequested() {
    try {
      return Boolean(this.callbacks.shouldStop());
    } catch {
      return false;
    }
  }

  /**
   * Tính thời gian chờ theo công thức Exponential Backoff + Jitter (0..500ms).
   * @param {number} attempt - Số thứ tự lần retry (1, 2, 3...)
   * @returns {number}
   */
  computeBackoffDelayMs(attempt) {
    const base = Math.max(0, Number(this.settings.baseBackoffMs) || 0);
    const exponential = base * (2 ** Math.max(0, attempt - 1));
    const jitter = Math.floor(this.randomFn() * 501);
    return exponential + jitter;
  }

  /**
   * Thực thi một lệnh adapter kèm retry có giới hạn khi gặp lỗi máy chủ 502/503/504.
   *
   * @template T
   * @param {string} opLabel
   * @param {() => Promise<T>} fn
   * @param {{ courseCode?: string | null, action?: string | null }} [meta]
   * @returns {Promise<{ stopped: boolean, retriesUsed: number, retriesExhausted: boolean, result: T | null }>}
   */
  async executeWithServerRetry(opLabel, fn, meta = {}) {
    const maxRetries = Math.max(0, Number(this.settings.maxRetriesOnServerError) || 0);
    let attempt = 0;

    while (true) {
      if (this.isStopRequested()) {
        return { stopped: true, retriesUsed: attempt, retriesExhausted: false, result: null };
      }

      const result = await fn();
      if (!isServerErrorResult(result)) {
        return { stopped: false, retriesUsed: attempt, retriesExhausted: false, result };
      }

      if (attempt >= maxRetries) {
        await this.log(
          LOG_LEVELS.ERROR,
          `[${opLabel}] Gặp lỗi máy chủ 502/503/504 và đã vượt quá giới hạn thử lại (${maxRetries} lần). Dừng phiên an toàn.`,
          { ...meta, status: ADAPTER_ACTION_RESULTS.SERVER_ERROR },
        );
        return { stopped: false, retriesUsed: attempt, retriesExhausted: true, result };
      }

      attempt += 1;
      const delayMs = this.computeBackoffDelayMs(attempt);
      await this.log(
        LOG_LEVELS.WARN,
        `[${opLabel}] Gặp lỗi 502/503/504. Nghỉ ${delayMs}ms rồi thử lại lần ${attempt}/${maxRetries}...`,
        { ...meta, status: ADAPTER_ACTION_RESULTS.SERVER_ERROR },
      );

      await this.sleepFn(delayMs);

      if (this.isStopRequested()) {
        return { stopped: true, retriesUsed: attempt, retriesExhausted: false, result: null };
      }
    }
  }

  /**
   * Chạy toàn bộ kế hoạch đăng ký môn học theo máy trạng thái tuần tự + Multi-pass Deferral.
   *
   * @param {{
   *   mode: string,
   *   coursePlan: Array<object>,
   *   periodCode?: string,
   *   previousStatuses?: Record<string, object>,
   *   dryRun?: boolean
   * }} runInput
   */
  async run(runInput) {
    const mode = runInput?.mode;
    const isDryRun = Boolean(runInput?.dryRun) || mode === MODES.DRY_RUN_MYBK;
    const rawPlan = Array.isArray(runInput?.coursePlan) ? runInput.coursePlan : [];
    const periodCode = String(runInput?.periodCode ?? '').trim();
    const previousStatuses = runInput?.previousStatuses && typeof runInput.previousStatuses === 'object'
      ? runInput.previousStatuses
      : {};

    const courseStatuses = {};
    const coursePlan = rawPlan.map((item, idx) => {
      const normalized = {
        id: item.id || `course_${idx + 1}`,
        action: item.action,
        currentCourseCode: String(item.currentCourseCode ?? '').trim().toUpperCase(),
        courseName: String(item.courseName ?? '').trim(),
        targetCourseCode: String(item.targetCourseCode ?? '').trim().toUpperCase(),
        preferredGroups: Array.isArray(item.preferredGroups)
          ? item.preferredGroups.map((g) => String(g ?? '').trim()).filter(Boolean)
          : [],
        allowFallbackDeleteAndReadd: Boolean(
          item.allowFallbackDeleteAndReadd ?? item.allowFallbackDelete ?? false,
        ),
        originalIndex: idx,
      };

      const prev = previousStatuses[normalized.id];
      if (prev && isTerminalSuccessOrSkipped(prev.status)) {
        courseStatuses[normalized.id] = { ...prev };
      } else {
        courseStatuses[normalized.id] = {
          courseId: normalized.id,
          courseCode: normalized.currentCourseCode || normalized.targetCourseCode,
          targetCourseCode: normalized.targetCourseCode || normalized.currentCourseCode,
          action: normalized.action,
          status: COURSE_RESULTS.PENDING,
          reason: 'Đang chờ xử lý',
          reasonCode: null,
          resolvedGroup: null,
          updatedAt: new Date().toISOString(),
        };
      }

      return normalized;
    });

    const totalCount = coursePlan.length;
    let currentPass = 0;
    let currentCourseIndex = 0;
    let currentCourseCode = null;
    let runState = RUN_STATES.RUNNING;
    let abortReason = null;

    const getCompletedCount = () => Object.values(courseStatuses).filter((s) =>
      s.status !== COURSE_RESULTS.PENDING && s.status !== COURSE_RESULTS.DEFERRED,
    ).length;

    const buildCourseResultsMap = () => {
      const map = {};
      Object.entries(courseStatuses).forEach(([id, info]) => {
        map[id] = info.status;
      });
      return map;
    };

    const emitProgress = async (message = '') => {
      const snapshot = {
        runState,
        currentPass,
        currentCourseIndex,
        currentCourseCode,
        completedCount: getCompletedCount(),
        totalCount,
        courseStatuses: JSON.parse(JSON.stringify(courseStatuses)),
        courseResults: buildCourseResultsMap(),
        lastCheckMessage: message,
        abortReason,
        updatedAt: new Date().toISOString(),
      };
      try {
        await this.callbacks.onProgress(snapshot);
      } catch {
        // Bỏ qua lỗi callback progress
      }
      return snapshot;
    };

    const setCourseStatus = async (course, status, reason, extra = {}) => {
      courseStatuses[course.id] = {
        courseId: course.id,
        courseCode: course.currentCourseCode || course.targetCourseCode,
        targetCourseCode: course.targetCourseCode || course.currentCourseCode,
        action: course.action,
        status,
        reason,
        reasonCode: extra.reasonCode ?? null,
        resolvedGroup: extra.resolvedGroup ?? courseStatuses[course.id]?.resolvedGroup ?? null,
        updatedAt: new Date().toISOString(),
      };
      await emitProgress(reason);
    };

    const markRemainingAsStopped = (reason) => {
      coursePlan.forEach((course) => {
        const st = courseStatuses[course.id]?.status;
        if (st === COURSE_RESULTS.PENDING || st === COURSE_RESULTS.DEFERRED) {
          courseStatuses[course.id] = {
            ...courseStatuses[course.id],
            status: COURSE_RESULTS.STOPPED,
            reason,
            updatedAt: new Date().toISOString(),
          };
        }
      });
    };

    const finalizeAbortedSession = async (finalState, reasonCode, message, alertLevel = 'ERROR') => {
      runState = finalState;
      abortReason = reasonCode;
      markRemainingAsStopped(message);
      const snapshot = await emitProgress(message);
      await this.triggerAlert(alertLevel, message);
      return {
        runState,
        abortReason,
        totalPasses: currentPass,
        courseStatuses: snapshot.courseStatuses,
        courseResults: snapshot.courseResults,
        summaryMessage: message,
      };
    };

    // === A.1: Kiểm tra chế độ hoạt động & trạng thái sẵn sàng của Adapter ===
    if (!Object.values(MODES).includes(mode)) {
      const msg = `Từ chối khởi chạy: Chế độ hoạt động không hợp lệ (${String(mode)}).`;
      await this.log(LOG_LEVELS.ERROR, msg, { action: 'ENGINE_INIT', status: 'MODE_BLOCKED' });
      return finalizeAbortedSession(RUN_STATES.ERROR, 'MODE_NOT_ALLOWED', msg, 'ERROR');
    }

    if (!this.adapter) {
      const msg = 'Từ chối khởi chạy: Adapter chưa được khởi tạo.';
      await this.log(LOG_LEVELS.ERROR, msg, { action: 'ENGINE_INIT', status: 'NO_ADAPTER' });
      return finalizeAbortedSession(RUN_STATES.ERROR, 'ADAPTER_MISSING', msg, 'ERROR');
    }

    if (this.adapter.isImplemented !== true) {
      const msg = mode === MODES.DRY_RUN_MYBK || mode === MODES.LIVE_MYBK
        ? 'MyBKAdapter chưa được tích hợp DOM thật – vui lòng hoàn thiện Milestone 4 trước khi chạy trên MyBK.'
        : `Adapter (${this.adapter.adapterName || 'unknown'}) chưa được triển khai đầy đủ (isImplemented !== true).`;
      await this.log(LOG_LEVELS.ERROR, msg, { action: 'ENGINE_INIT', status: 'ADAPTER_NOT_IMPLEMENTED' });
      return finalizeAbortedSession(RUN_STATES.ERROR, 'ADAPTER_NOT_IMPLEMENTED', msg, 'ERROR');
    }

    if (totalCount === 0) {
      const msg = 'Danh sách kế hoạch môn học đang trống, không có môn nào cần xử lý.';
      await this.log(LOG_LEVELS.WARN, msg, { action: 'ENGINE_INIT', status: 'EMPTY_PLAN' });
      runState = RUN_STATES.COMPLETED;
      const snapshot = await emitProgress(msg);
      return {
        runState,
        dryRun: isDryRun,
        abortReason: null,
        totalPasses: 0,
        courseStatuses: snapshot.courseStatuses,
        courseResults: snapshot.courseResults,
        summaryMessage: msg,
      };
    }

    await this.log(
      LOG_LEVELS.INFO,
      `Bắt đầu phiên chạy RegistrationEngine (${mode}${isDryRun ? ' · DRY-RUN' : ''}) với ${totalCount} môn trong kế hoạch.`,
      { action: 'ENGINE_START', status: RUN_STATES.RUNNING },
    );
    await emitProgress(`Đang khởi tạo phiên chạy (${totalCount} môn${isDryRun ? ' · DRY-RUN' : ''})...`);

    // === A.2: Kiểm tra sẵn sàng trang & điều hướng tới ADJUSTMENT_VIEW ===
    const readyCheck = await this.executeWithServerRetry(
      'checkPageReady',
      () => this.adapter.checkPageReady(),
      { action: 'CHECK_PAGE_READY' },
    );

    if (readyCheck.stopped) {
      const msg = 'Người dùng đã kích hoạt DỪNG KHẨN CẤP (STOP) trong lúc kiểm tra trang.';
      await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
      return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
    }

    if (readyCheck.retriesExhausted) {
      const msg = readyCheck.result?.reason || 'Lỗi máy chủ 502/503/504 liên tiếp khi kiểm tra trang đích. Đã dừng an toàn.';
      return finalizeAbortedSession(RUN_STATES.ERROR, 'SERVER_ERROR', msg, 'ERROR');
    }

    let readiness = readyCheck.result;
    if (isSessionExpiredResult(readiness)) {
      const msg = readiness?.reason || 'Phiên đăng nhập SSO đã hết hạn. Dừng toàn bộ phiên chạy ngay lập tức.';
      await this.log(LOG_LEVELS.ERROR, msg, { action: 'CHECK_PAGE_READY', status: PAGE_STAGES.SESSION_EXPIRED });
      return finalizeAbortedSession(RUN_STATES.ERROR, 'SESSION_EXPIRED', msg, 'ERROR');
    }

    if (
      readiness?.stage === PAGE_STAGES.PERIOD_LIST ||
      readiness?.stage === PAGE_STAGES.PRE_REGISTERED_VIEW
    ) {
      await this.log(
        LOG_LEVELS.INFO,
        `Đang ở màn hình ${readiness.stage}. Tự động điều hướng chỉ đọc sang màn hình Đăng ký / Hiệu chỉnh...`,
        { action: 'NAVIGATE_STAGE', status: readiness.stage },
      );

      const navRetry = await this.executeWithServerRetry(
        'navigateToAdjustmentView',
        () => this.adapter.navigateToAdjustmentView(periodCode),
        { action: 'NAVIGATE_STAGE' },
      );

      if (navRetry.stopped) {
        const msg = 'Đã dừng theo yêu cầu người dùng trong lúc điều hướng trang.';
        await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
        return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
      }

      if (navRetry.retriesExhausted) {
        const msg = navRetry.result?.message || 'Lỗi máy chủ 502/503/504 khi điều hướng vào màn hình hiệu chỉnh.';
        return finalizeAbortedSession(RUN_STATES.ERROR, 'SERVER_ERROR', msg, 'ERROR');
      }

      const navRes = navRetry.result;
      if (isSessionExpiredResult(navRes)) {
        const msg = navRes?.message || 'Phiên đăng nhập SSO đã hết hạn khi điều hướng trang.';
        await this.log(LOG_LEVELS.ERROR, msg, { action: 'NAVIGATE_STAGE', status: PAGE_STAGES.SESSION_EXPIRED });
        return finalizeAbortedSession(RUN_STATES.ERROR, 'SESSION_EXPIRED', msg, 'ERROR');
      }

      if (!navRes?.success) {
        const msg = navRes?.message || 'Không thể điều hướng tới màn hình Đăng ký / Hiệu chỉnh.';
        // Nếu gặp UNCERTAIN (ví dụ Phiếu đăng ký Màn hình C chưa tải xong AJAX dù Màn hình B có môn) -> BẮT BUỘC dừng an toàn kể cả DRY-RUN
        if (navRes?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
          await this.log(LOG_LEVELS.ERROR, msg, { action: 'NAVIGATE_STAGE', status: ADAPTER_ACTION_RESULTS.UNCERTAIN });
          return finalizeAbortedSession(RUN_STATES.ERROR, 'UNCERTAIN', msg, 'ERROR');
        }
        if (isDryRun) {
          await this.log(
            LOG_LEVELS.WARN,
            `[DRY-RUN] Chưa vào được Màn hình C (${msg}). Tiếp tục mô phỏng chỉ đọc trên màn hình hiện tại.`,
            { action: 'NAVIGATE_STAGE', status: navRes?.status || 'FAILED' },
          );
        } else {
          await this.log(LOG_LEVELS.ERROR, msg, { action: 'NAVIGATE_STAGE', status: navRes?.status || 'FAILED' });
          return finalizeAbortedSession(
            RUN_STATES.ERROR,
            'NAVIGATION_FAILED',
            msg,
            'ERROR',
          );
        }
      }

      readiness = await this.adapter.checkPageReady();
    }

    if (!readiness || (!isDryRun && readiness.stage !== PAGE_STAGES.ADJUSTMENT_VIEW) || (isDryRun && !readiness.ready)) {
      const msg = readiness?.reason || `Trang đích chưa sẵn sàng ở màn hình Đăng ký / Hiệu chỉnh (hiện tại: ${readiness?.stage || 'UNKNOWN'}).`;
      await this.log(LOG_LEVELS.ERROR, msg, { action: 'CHECK_PAGE_READY', status: readiness?.stage || 'UNKNOWN' });
      return finalizeAbortedSession(RUN_STATES.ERROR, 'PAGE_NOT_READY', msg, 'ERROR');
    }

    // === A.3: Nhánh DRY_RUN (CHỈ ĐỌC, tuyệt đối KHÔNG gọi trySwitchCourse / removeCourse / searchAndAddCourse) ===
    if (isDryRun) {
      const currentCourses = await this.adapter.getCurrentCourses();
      await this.log(
        LOG_LEVELS.INFO,
        `[DRY-RUN] Đã đọc ${currentCourses.length} môn hiện tại từ màn hình ${readiness.stage}. Bắt đầu mô phỏng kế hoạch (0 thao tác ghi dữ liệu)...`,
        { action: 'DRY_RUN_START', status: 'READ_ONLY' },
      );

      currentPass = 1;
      for (const course of coursePlan) {
        if (this.isStopRequested()) {
          const msg = '[DRY-RUN] Đã nhận lệnh DỪNG KHẨN CẤP (STOP).';
          await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
          return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
        }

        if (isTerminalSuccessOrSkipped(courseStatuses[course.id].status)) {
          continue;
        }

        currentCourseIndex = course.originalIndex;
        currentCourseCode = course.action === ACTIONS.ADD
          ? course.targetCourseCode
          : course.currentCourseCode;

        await this.simulateDryRunCourse(course, currentCourses, readiness.stage, {
          setCourseStatus,
        });
      }

      runState = RUN_STATES.COMPLETED;
      currentCourseCode = null;
      const summaryMessage = `[DRY-RUN] Hoàn tất mô phỏng kế hoạch cho ${totalCount} môn (0 thay đổi dữ liệu thực tế).`;
      await this.log(LOG_LEVELS.SUCCESS, summaryMessage, {
        action: 'DRY_RUN_COMPLETE',
        status: RUN_STATES.COMPLETED,
      });
      const finalSnapshot = await emitProgress(summaryMessage);
      await this.triggerAlert('SUCCESS', summaryMessage);

      return {
        runState,
        dryRun: true,
        abortReason: null,
        totalPasses: currentPass,
        courseStatuses: finalSnapshot.courseStatuses,
        courseResults: finalSnapshot.courseResults,
        summaryMessage,
      };
    }

    // === A.3 (Chạy thực thi): Đọc trạng thái môn học ban đầu ===
    let currentCourses = await this.adapter.getCurrentCourses();
    await this.log(
      LOG_LEVELS.INFO,
      `Đã sẵn sàng tại Màn hình C (Đợt ${readiness.periodCode || 'không rõ'}). Hiện có ${currentCourses.length} môn trong Phiếu đăng ký.`,
      { action: 'READ_INITIAL_COURSES', status: 'READY' },
    );

    // =========================================================================
    // PHA 1: XỬ LÝ TUẦN TỰ KEEP & REMOVE (giải phóng lịch và tín chỉ trước)
    // =========================================================================
    const phase1Items = coursePlan.filter(
      (c) => (c.action === ACTIONS.KEEP || c.action === ACTIONS.REMOVE) &&
        !isTerminalSuccessOrSkipped(courseStatuses[c.id].status),
    );

    for (const course of phase1Items) {
      if (this.isStopRequested()) {
        const msg = 'Đã nhận lệnh DỪNG KHẨN CẤP (STOP) trước khi xử lý môn kế tiếp.';
        await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
        return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
      }

      currentCourseIndex = course.originalIndex;
      currentCourseCode = course.currentCourseCode;
      await emitProgress(`Pha 1: Đang xử lý ${course.action} môn ${currentCourseCode}...`);

      currentCourses = await this.adapter.getCurrentCourses();

      if (course.action === ACTIONS.KEEP) {
        const record = currentCourses.find((c) => c.courseCode === course.currentCourseCode);
        if (record) {
          const msg = `Giữ nguyên môn ${course.currentCourseCode} (nhóm ${record.groupCode}).`;
          await this.log(LOG_LEVELS.INFO, msg, {
            courseCode: course.currentCourseCode,
            action: ACTIONS.KEEP,
            status: COURSE_RESULTS.SKIPPED,
          });
          await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
            resolvedGroup: record.groupCode,
          });
        } else {
          const msg = `Không tìm thấy môn cần giữ ${course.currentCourseCode} trong Phiếu đăng ký.`;
          await this.log(LOG_LEVELS.WARN, msg, {
            courseCode: course.currentCourseCode,
            action: ACTIONS.KEEP,
            status: COURSE_RESULTS.FAILED,
          });
          await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
        }
        continue;
      }

      // === REMOVE ===
      const existing = currentCourses.find((c) => c.courseCode === course.currentCourseCode);
      if (!existing) {
        const msg = `Môn ${course.currentCourseCode} đã không còn trong Phiếu đăng ký (lũy đẳng).`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: course.currentCourseCode,
          action: ACTIONS.REMOVE,
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg);
        continue;
      }

      if (this.adapter.supportsVerifiedDelete === false) {
        const msg = `Tạm khóa an toàn thao tác REMOVE cho môn ${course.currentCourseCode}: hộp thoại xác nhận xóa trên ${this.adapter.adapterName} chưa được xác minh (Milestone 5).`;
        await this.log(LOG_LEVELS.WARN, msg, {
          courseCode: course.currentCourseCode,
          action: ACTIONS.REMOVE,
          status: COURSE_RESULTS.FAILED,
        });
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, {
          reasonCode: 'DELETE_NOT_VERIFIED',
        });
        continue;
      }

      if (this.isStopRequested()) {
        const msg = `Đã dừng trước khi xóa môn ${course.currentCourseCode}.`;
        await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
        return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
      }

      const removeRetry = await this.executeWithServerRetry(
        `removeCourse(${course.currentCourseCode})`,
        () => this.adapter.removeCourse(course.currentCourseCode),
        { courseCode: course.currentCourseCode, action: ACTIONS.REMOVE },
      );

      if (removeRetry.stopped) {
        const msg = `Đã dừng theo yêu cầu người dùng khi đang xóa môn ${course.currentCourseCode}.`;
        await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
        return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
      }

      if (removeRetry.retriesExhausted) {
        const msg = removeRetry.result?.message || `Lỗi 503 liên tiếp khi xóa môn ${course.currentCourseCode}.`;
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
        return finalizeAbortedSession(RUN_STATES.ERROR, 'SERVER_ERROR', msg, 'ERROR');
      }

      const rmRes = removeRetry.result;
      if (isSessionExpiredResult(rmRes)) {
        const msg = rmRes?.message || 'Phiên đăng nhập SSO hết hạn khi xóa môn học.';
        await this.log(LOG_LEVELS.ERROR, msg, {
          courseCode: course.currentCourseCode,
          action: ACTIONS.REMOVE,
          status: PAGE_STAGES.SESSION_EXPIRED,
        });
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
        return finalizeAbortedSession(RUN_STATES.ERROR, 'SESSION_EXPIRED', msg, 'ERROR');
      }

      if (rmRes?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
        const verify = await this.adapter.verifyCourseState(course);
        if (verify?.verified) {
          const msg = `Phản hồi xóa không rõ nhưng xác minh lại cho thấy môn ${course.currentCourseCode} đã được xóa.`;
          await this.log(LOG_LEVELS.SUCCESS, msg, {
            courseCode: course.currentCourseCode,
            action: ACTIONS.REMOVE,
            status: COURSE_RESULTS.SUCCESS,
          });
          await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg);
          continue;
        }
        const msg = `Trạng thái xóa môn ${course.currentCourseCode} không rõ ràng (UNCERTAIN). Dừng toàn bộ phiên an toàn.`;
        await this.log(LOG_LEVELS.ERROR, msg, {
          courseCode: course.currentCourseCode,
          action: ACTIONS.REMOVE,
          status: COURSE_RESULTS.UNCERTAIN,
        });
        await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
        return finalizeAbortedSession(RUN_STATES.ERROR, 'UNCERTAIN', msg, 'ERROR');
      }

      if (rmRes?.success || rmRes?.status === ADAPTER_ACTION_RESULTS.NOT_FOUND) {
        const verify = await this.adapter.verifyCourseState(course);
        if (verify?.verified) {
          const msg = `Đã xóa và xác minh thành công môn ${course.currentCourseCode} khỏi Phiếu đăng ký.`;
          await this.log(LOG_LEVELS.SUCCESS, msg, {
            courseCode: course.currentCourseCode,
            action: ACTIONS.REMOVE,
            status: COURSE_RESULTS.SUCCESS,
          });
          await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg);
        } else {
          const msg = `Lệnh xóa môn ${course.currentCourseCode} báo thành công nhưng xác minh DOM không khớp (UNCERTAIN). Dừng phiên an toàn.`;
          await this.log(LOG_LEVELS.ERROR, msg, {
            courseCode: course.currentCourseCode,
            action: ACTIONS.REMOVE,
            status: COURSE_RESULTS.UNCERTAIN,
          });
          await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
          return finalizeAbortedSession(RUN_STATES.ERROR, 'UNCERTAIN', msg, 'ERROR');
        }
      } else {
        const msg = rmRes?.message || `Xóa môn ${course.currentCourseCode} thất bại.`;
        await this.log(LOG_LEVELS.ERROR, msg, {
          courseCode: course.currentCourseCode,
          action: ACTIONS.REMOVE,
          status: COURSE_RESULTS.FAILED,
        });
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      }
    }

    // =========================================================================
    // PHA 2: XỬ LÝ TUẦN TỰ SWITCH & ADD VỚI CƠ CHẾ MULTI-PASS DEFERRAL
    // =========================================================================
    let queue = coursePlan.filter(
      (c) => (c.action === ACTIONS.SWITCH || c.action === ACTIONS.ADD) &&
        !isTerminalSuccessOrSkipped(courseStatuses[c.id].status),
    );

    /** Ghi nhớ các môn đã đang ở nhóm dự phòng hợp lệ nhưng đang chờ thử lên nhóm ưu tiên cao hơn */
    const backupGroupHolders = new Map();

    while (queue.length > 0) {
      currentPass += 1;
      const deferred = [];
      let progressInPass = 0;

      await this.log(
        LOG_LEVELS.INFO,
        `Bắt đầu Lượt ${currentPass} với ${queue.length} môn cần xử lý (SWITCH/ADD).`,
        { action: 'PASS_START', status: `PASS_${currentPass}` },
      );
      await emitProgress(`Lượt ${currentPass}: Đang xử lý ${queue.length} môn...`);

      for (const course of queue) {
        if (this.isStopRequested()) {
          const msg = `Đã nhận lệnh DỪNG KHẨN CẤP (STOP) tại Lượt ${currentPass}.`;
          await this.log(LOG_LEVELS.WARN, msg, { action: 'MANUAL_STOP', status: RUN_STATES.STOPPED });
          return finalizeAbortedSession(RUN_STATES.STOPPED, 'USER_STOPPED', msg, 'WARN');
        }

        currentCourseIndex = course.originalIndex;
        currentCourseCode = course.action === ACTIONS.ADD
          ? course.targetCourseCode
          : course.currentCourseCode;
        await emitProgress(`Lượt ${currentPass}: Đang xử lý ${course.action} môn ${currentCourseCode}...`);

        const stepResult = course.action === ACTIONS.SWITCH
          ? await this.processSwitchCourse(course, currentPass, {
            setCourseStatus,
            backupGroupHolders,
          })
          : await this.processAddCourse(course, currentPass, {
            setCourseStatus,
          });

        if (stepResult.outcome === 'ABORT_SESSION') {
          const finalState = stepResult.abortType === 'USER_STOPPED'
            ? RUN_STATES.STOPPED
            : RUN_STATES.ERROR;
          const alertLevel = stepResult.abortType === 'USER_STOPPED' ? 'WARN' : 'ERROR';
          return finalizeAbortedSession(
            finalState,
            stepResult.abortType,
            stepResult.message,
            alertLevel,
          );
        }

        if (stepResult.outcome === 'DEFERRED') {
          deferred.push(course);
          continue;
        }

        if (stepResult.succeeded) {
          progressInPass += 1;
        }
      }

      if (deferred.length === 0) {
        break;
      }

      if (progressInPass > 0) {
        await this.log(
          LOG_LEVELS.INFO,
          `Kết thúc Lượt ${currentPass}: ${progressInPass} môn thành công, còn ${deferred.length} môn tạm hoãn. Chuyển sang Lượt ${currentPass + 1}.`,
          { action: 'PASS_NEXT', status: `PASS_${currentPass}` },
        );
        queue = deferred;
      } else {
        // Không có môn nào đạt tiến triển -> Phát hiện Deadlock hoặc trùng lịch cố định
        await this.log(
          LOG_LEVELS.ERROR,
          `Phát hiện bế tắc trùng lịch (SCHEDULE_CONFLICT_DEADLOCK) sau Lượt ${currentPass}: ${deferred.length} môn không thể giải phóng lịch. Dừng vòng lặp an toàn, không tự ý xóa lớp.`,
          { action: 'DEADLOCK_DETECTED', status: 'SCHEDULE_CONFLICT_DEADLOCK' },
        );

        for (const stuckCourse of deferred) {
          if (backupGroupHolders.has(stuckCourse.id)) {
            const heldGroup = backupGroupHolders.get(stuckCourse.id);
            const msg = `Không thể chuyển lên nhóm ưu tiên cao hơn do bế tắc trùng lịch; giữ nguyên nhóm dự phòng hợp lệ (${heldGroup}), không xóa lớp cũ.`;
            await setCourseStatus(stuckCourse, COURSE_RESULTS.SKIPPED, msg, {
              resolvedGroup: heldGroup,
              reasonCode: 'KEPT_BACKUP_ON_CONFLICT',
            });
          } else {
            const prevReason = courseStatuses[stuckCourse.id]?.reason || 'Trùng lịch học với môn khác';
            const msg = `[SCHEDULE_CONFLICT_DEADLOCK] Bế tắc trùng lịch (vòng tròn hoặc trùng môn cố định), không thể tự giải. Chi tiết: ${prevReason}`;
            await setCourseStatus(stuckCourse, COURSE_RESULTS.FAILED, msg, {
              reasonCode: 'SCHEDULE_CONFLICT_DEADLOCK',
            });
          }
        }
        break;
      }
    }

    // === Hoàn tất toàn phiên ===
    runState = RUN_STATES.COMPLETED;
    currentCourseCode = null;

    const counts = {
      success: 0,
      skipped: 0,
      failed: 0,
      uncertain: 0,
      stopped: 0,
    };
    Object.values(courseStatuses).forEach((s) => {
      if (s.status === COURSE_RESULTS.SUCCESS) counts.success += 1;
      else if (s.status === COURSE_RESULTS.SKIPPED) counts.skipped += 1;
      else if (s.status === COURSE_RESULTS.FAILED) counts.failed += 1;
      else if (s.status === COURSE_RESULTS.UNCERTAIN) counts.uncertain += 1;
      else if (s.status === COURSE_RESULTS.STOPPED) counts.stopped += 1;
    });

    const summaryMessage =
      `Hoàn tất phiên chạy sau ${currentPass || 1} lượt: ` +
      `${counts.success} thành công, ${counts.skipped} bỏ qua, ${counts.failed} thất bại.`;

    await this.log(
      counts.failed > 0 ? LOG_LEVELS.WARN : LOG_LEVELS.SUCCESS,
      summaryMessage,
      { action: 'ENGINE_COMPLETE', status: RUN_STATES.COMPLETED },
    );

    const finalSnapshot = await emitProgress(summaryMessage);
    await this.triggerAlert(counts.failed > 0 ? 'WARN' : 'SUCCESS', summaryMessage);

    return {
      runState,
      abortReason: null,
      totalPasses: currentPass,
      counts,
      courseStatuses: finalSnapshot.courseStatuses,
      courseResults: finalSnapshot.courseResults,
      summaryMessage,
    };
  }

  /**
   * Xử lý logic chi tiết cho hành động SWITCH (chuyển nhóm cùng môn hoặc chuyển sang môn khác).
   */
  async processSwitchCourse(course, passNumber, helpers) {
    const { setCourseStatus, backupGroupHolders } = helpers;
    const currentCode = course.currentCourseCode;
    const targetCode = course.targetCourseCode || currentCode;
    const prefs = course.preferredGroups;
    const isSameCourse = currentCode === targetCode;

    const currentCourses = await this.adapter.getCurrentCourses();
    const currentMatches = currentCourses.filter((c) => c.courseCode === currentCode);
    const currentRecord = currentMatches[0] || null;
    const targetRecord = currentCourses.find((c) => c.courseCode === targetCode) || null;

    // === Kiểm tra lũy đẳng (Idempotency) thông minh ===
    let candidateGroups = [...prefs];
    let hasSafeBackupGroup = false;

    if (isSameCourse) {
      if (!currentRecord) {
        const msg = `Không tìm thấy môn nguồn ${currentCode} trong Phiếu đăng ký để chuyển nhóm.`;
        await this.log(LOG_LEVELS.WARN, msg, {
          courseCode: currentCode,
          action: ACTIONS.SWITCH,
          status: COURSE_RESULTS.FAILED,
        });
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
        return { outcome: 'TERMINAL', succeeded: false };
      }

      const currentGroupUpper = String(currentRecord.groupCode || '').trim().toUpperCase();
      const matchedRank = prefs.findIndex((g) => g.toUpperCase() === currentGroupUpper);

      if (matchedRank === 0) {
        const msg = `Đã ở nhóm ưu tiên cao nhất (${currentRecord.groupCode}), bỏ qua.`;
        await this.log(LOG_LEVELS.INFO, msg, {
          courseCode: currentCode,
          action: ACTIONS.SWITCH,
          status: COURSE_RESULTS.SKIPPED,
        });
        await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
          resolvedGroup: currentRecord.groupCode,
        });
        return { outcome: 'TERMINAL', succeeded: false };
      }

      if (matchedRank > 0) {
        candidateGroups = prefs.slice(0, matchedRank);
        hasSafeBackupGroup = true;
        backupGroupHolders.set(course.id, currentRecord.groupCode);
        await this.log(
          LOG_LEVELS.INFO,
          `Môn ${currentCode} đang ở nhóm dự phòng hợp lệ (${currentRecord.groupCode}, hạng #${matchedRank + 1}). Chỉ thử nâng cấp lên: ${candidateGroups.join(', ')}.`,
          { courseCode: currentCode, action: ACTIONS.SWITCH, status: 'UPGRADE_ONLY' },
        );
      }
    } else if (!currentRecord && targetRecord && prefs.length > 0) {
      const targetGroupUpper = String(targetRecord.groupCode || '').trim().toUpperCase();
      if (targetGroupUpper === prefs[0].toUpperCase()) {
        const msg = `Môn đích ${targetCode} đã có ở nhóm ưu tiên số 1 (${targetRecord.groupCode}) và môn cũ ${currentCode} đã được gỡ (lũy đẳng).`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: ACTIONS.SWITCH,
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, {
          resolvedGroup: targetRecord.groupCode,
        });
        return { outcome: 'TERMINAL', succeeded: true };
      }
    }

    // === BƯỚC 1: Thử nút Chuyển lớp trực tiếp (trySwitchCourse) ===
    if (this.isStopRequested()) {
      return {
        outcome: 'ABORT_SESSION',
        abortType: 'USER_STOPPED',
        message: `Đã dừng trước khi gọi chuyển lớp môn ${currentCode}.`,
      };
    }

    const switchPlanSlice = {
      ...course,
      preferredGroups: candidateGroups,
    };

    let switchResult = null;
    if (isSameCourse) {
      const switchRetry = await this.executeWithServerRetry(
        `trySwitchCourse(${currentCode})`,
        () => this.adapter.trySwitchCourse(switchPlanSlice),
        { courseCode: currentCode, action: ACTIONS.SWITCH },
      );

      if (switchRetry.stopped) {
        return {
          outcome: 'ABORT_SESSION',
          abortType: 'USER_STOPPED',
          message: `Đã dừng theo yêu cầu người dùng khi chuyển lớp môn ${currentCode}.`,
        };
      }

      if (switchRetry.retriesExhausted) {
        const msg = switchRetry.result?.message || `Lỗi máy chủ 502/503/504 liên tiếp khi chuyển lớp môn ${currentCode}.`;
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
        return { outcome: 'ABORT_SESSION', abortType: 'SERVER_ERROR', message: msg };
      }

      switchResult = switchRetry.result;
    } else {
      // Đổi sang mã môn khác: thử direct switch nếu adapter hỗ trợ, nếu trả FAILED thì qua nhánh dự phòng
      const switchRetry = await this.executeWithServerRetry(
        `trySwitchCourse(${currentCode}->${targetCode})`,
        () => this.adapter.trySwitchCourse(switchPlanSlice),
        { courseCode: currentCode, action: ACTIONS.SWITCH },
      );

      if (switchRetry.stopped) {
        return {
          outcome: 'ABORT_SESSION',
          abortType: 'USER_STOPPED',
          message: `Đã dừng theo yêu cầu người dùng khi chuyển môn ${currentCode} -> ${targetCode}.`,
        };
      }

      if (switchRetry.retriesExhausted) {
        const msg = switchRetry.result?.message || `Lỗi 503 liên tiếp khi chuyển môn ${currentCode}.`;
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
        return { outcome: 'ABORT_SESSION', abortType: 'SERVER_ERROR', message: msg };
      }

      switchResult = switchRetry.result;
    }

    if (isSessionExpiredResult(switchResult)) {
      const msg = switchResult?.message || 'Phiên đăng nhập SSO đã hết hạn khi chuyển lớp.';
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: PAGE_STAGES.SESSION_EXPIRED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SESSION_EXPIRED', message: msg };
    }

    // Nhánh SUCCESS -> xác minh độc lập qua verifyCourseState
    if (switchResult?.success) {
      const verify = await this.adapter.verifyCourseState(switchPlanSlice, {
        expectedGroup: switchResult.appliedGroup || null,
      });
      if (verify?.verified) {
        const applied = verify.currentRecord?.groupCode || switchResult.appliedGroup;
        const msg = `Chuyển lớp thành công môn ${targetCode} sang nhóm ${applied} (đã xác minh DOM).`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: ACTIONS.SWITCH,
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, { resolvedGroup: applied });
        return { outcome: 'TERMINAL', succeeded: true };
      }

      const msg = `Chuyển lớp môn ${currentCode} báo thành công nhưng xác minh DOM không khớp (UNCERTAIN). Dừng phiên an toàn.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.UNCERTAIN,
      });
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    // Nhánh SCHEDULE_CONFLICT -> đưa vào hàng đợi tạm hoãn (DEFERRED)
    if (switchResult?.status === ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT) {
      const conflictHint = switchResult.conflictCourseCode
        ? `trùng lịch với môn ${switchResult.conflictCourseCode}`
        : 'trùng lịch học';
      const msg = `Tạm hoãn ở Lượt ${passNumber} do ${conflictHint}. Sẽ thử lại ở lượt kế tiếp nếu lịch thay đổi.`;
      await this.log(LOG_LEVELS.WARN, `[${currentCode}] ${msg}`, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.DEFERRED,
      });
      await setCourseStatus(course, COURSE_RESULTS.DEFERRED, msg, {
        reasonCode: 'SCHEDULE_CONFLICT',
      });
      return { outcome: 'DEFERRED', succeeded: false };
    }

    // Nhánh SLOT_FULL -> KHÔNG chuyển sang nhánh xóa
    if (switchResult?.status === ADAPTER_ACTION_RESULTS.SLOT_FULL) {
      if (hasSafeBackupGroup) {
        const msg = `Các nhóm ưu tiên cao hơn (${candidateGroups.join(', ')}) đã đầy. Đã ở nhóm dự phòng hợp lệ (${currentRecord.groupCode}), không xóa lớp cũ.`;
        await this.log(LOG_LEVELS.INFO, msg, {
          courseCode: currentCode,
          action: ACTIONS.SWITCH,
          status: COURSE_RESULTS.SKIPPED,
        });
        await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
          resolvedGroup: currentRecord.groupCode,
        });
        return { outcome: 'TERMINAL', succeeded: false };
      }

      const msg = switchResult.message || `Tất cả nhóm ưu tiên (${candidateGroups.join(', ')}) đã hết chỗ.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, { reasonCode: 'SLOT_FULL' });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Nhánh UNCERTAIN -> thử verify lại một lần; nếu vẫn không rõ thì DỪNG TOÀN PHIÊN
    if (switchResult?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
      await this.log(
        LOG_LEVELS.WARN,
        `Phản hồi chuyển lớp môn ${currentCode} không rõ (UNCERTAIN). Tiến hành đọc lại DOM để xác minh...`,
        { courseCode: currentCode, action: ACTIONS.SWITCH, status: COURSE_RESULTS.UNCERTAIN },
      );

      const recheck = await this.adapter.verifyCourseState(switchPlanSlice);
      if (recheck?.verified) {
        const applied = recheck.currentRecord?.groupCode || null;
        const msg = `Xác minh lại DOM cho thấy môn ${targetCode} đã chuyển thành công sang nhóm ${applied}.`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: ACTIONS.SWITCH,
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, { resolvedGroup: applied });
        return { outcome: 'TERMINAL', succeeded: true };
      }

      const msg = `Trạng thái môn ${currentCode} vẫn không rõ sau khi xác minh lại DOM (UNCERTAIN). Dừng toàn bộ phiên ngay lập tức, không xóa môn cũ.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.UNCERTAIN,
      });
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg, { reasonCode: 'UNCERTAIN' });
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    // Nhánh NOT_FOUND -> không thử fallback xóa mù
    if (switchResult?.status === ADAPTER_ACTION_RESULTS.NOT_FOUND) {
      const msg = switchResult.message || `Không tìm thấy môn hoặc nhóm ưu tiên của ${currentCode}.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, { reasonCode: 'NOT_FOUND' });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Nếu đang giữ nhóm dự phòng hợp lệ -> tuyệt đối không xóa lớp cũ khi nâng cấp thất bại
    if (hasSafeBackupGroup) {
      const msg = `Chuyển lên nhóm ưu tiên cao hơn thất bại (${switchResult?.message || 'lỗi'}). Giữ nguyên nhóm dự phòng hợp lệ (${currentRecord.groupCode}), không xóa lớp cũ.`;
      await this.log(LOG_LEVELS.INFO, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.SKIPPED,
      });
      await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
        resolvedGroup: currentRecord.groupCode,
      });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // =========================================================================
    // BƯỚC 2: PHƯƠNG ÁN DỰ PHÒNG (XÓA MÔN CŨ -> TÌM & ĐĂNG KÝ LẠI)
    // Chỉ thực hiện khi THỎA MÃN TẤT CẢ 4 ĐIỀU KIỆN BẢO VỆ
    // =========================================================================

    // Điều kiện (0): Adapter phải xác nhận hỗ trợ cơ chế xóa đã kiểm chứng DOM thật
    if (this.adapter.supportsVerifiedDelete === false) {
      const msg = `Chuyển lớp trực tiếp thất bại và nhánh xóa dự phòng bị tạm khóa an toàn vì hộp thoại xác nhận xóa trên ${this.adapter.adapterName} chưa được kiểm chứng (Milestone 5). Giữ nguyên môn cũ ${currentCode}.`;
      await this.log(LOG_LEVELS.WARN, `[${currentCode}] ${msg}`, {
        courseCode: currentCode,
        action: 'FALLBACK_BLOCKED',
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, {
        reasonCode: 'DELETE_NOT_VERIFIED',
      });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Điều kiện (1): Người dùng bật quyền xóa dự phòng trên chính môn này
    if (!course.allowFallbackDeleteAndReadd) {
      const msg = `Chuyển môn thất bại (${switchResult?.message || 'lỗi chuyển lớp'}) và chưa bật quyền xóa dự phòng.`;
      await this.log(LOG_LEVELS.WARN, `[${currentCode}] ${msg}`, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, {
        reasonCode: 'FALLBACK_DISABLED',
      });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Điều kiện (2): Xác định duy nhất được môn nguồn trong Phiếu đăng ký
    if (currentMatches.length !== 1) {
      const msg = `Không xác định duy nhất môn nguồn ${currentCode} trong Phiếu đăng ký (tìm thấy ${currentMatches.length}). Chặn xóa dự phòng để đảm bảo an toàn.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: currentCode,
        action: ACTIONS.SWITCH,
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, {
        reasonCode: 'SOURCE_NOT_UNIQUE',
      });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Điều kiện (3): Kiểm tra sĩ số trống >= minAvailableSlotsForFallback TRƯỚC KHI XÓA
    const minSlots = Math.max(1, Number(this.settings.minAvailableSlotsForFallback) || DEFAULT_SETTINGS.minAvailableSlotsForFallback);
    await this.log(
      LOG_LEVELS.INFO,
      `[${currentCode}] Chuyển lớp trực tiếp thất bại. Kiểm tra sĩ số mục tiêu ${targetCode} (yêu cầu >= ${minSlots} chỗ trống) trước khi xóa dự phòng...`,
      { courseCode: currentCode, action: 'FALLBACK_PRECHECK', status: 'CHECKING' },
    );

    const availRetry = await this.executeWithServerRetry(
      `checkTargetAvailability(${targetCode})`,
      () => this.adapter.checkTargetAvailability(targetCode, candidateGroups, {
        minAvailableSlots: minSlots,
      }),
      { courseCode: targetCode, action: 'FALLBACK_PRECHECK' },
    );

    if (availRetry.stopped) {
      return {
        outcome: 'ABORT_SESSION',
        abortType: 'USER_STOPPED',
        message: `Đã dừng trước khi kiểm tra sĩ số dự phòng môn ${targetCode}.`,
      };
    }

    if (availRetry.retriesExhausted) {
      const msg = availRetry.result?.message || `Lỗi 503 liên tiếp khi kiểm tra sĩ số mục tiêu ${targetCode}. Không xóa môn cũ.`;
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SERVER_ERROR', message: msg };
    }

    const avail = availRetry.result;
    if (isSessionExpiredResult(avail)) {
      const msg = avail?.message || 'Phiên đăng nhập SSO hết hạn khi kiểm tra sĩ số mục tiêu.';
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SESSION_EXPIRED', message: msg };
    }

    if (avail?.status === 'UNCERTAIN' || avail?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
      const msg = avail?.message || `Không đọc rõ sĩ số mục tiêu ${targetCode} (UNCERTAIN). Dừng phiên, không xóa môn cũ.`;
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    if (!avail?.ok) {
      const msg = avail?.message || `Không thể kiểm tra sĩ số môn mục tiêu ${targetCode}. Hủy nhánh xóa dự phòng.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: targetCode,
        action: 'FALLBACK_PRECHECK',
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'TERMINAL', succeeded: false };
    }

    const eligibleBySlots = (Array.isArray(avail.matchedGroups) ? avail.matchedGroups : []).filter(
      (g) => g.isSelectable !== false && Number(g.availableSlots) >= minSlots,
    );

    if (eligibleBySlots.length === 0) {
      const slotDetail = (avail.matchedGroups || [])
        .map((g) => `${g.groupCode}: trống ${g.availableSlots}`)
        .join(', ');
      const msg = `Không đủ sĩ số trống tối thiểu (${minSlots} chỗ) để xóa môn cũ an toàn (${slotDetail || 'không có nhóm phù hợp'}).`;
      await this.log(LOG_LEVELS.WARN, `[${currentCode}] ${msg}`, {
        courseCode: currentCode,
        action: 'FALLBACK_BLOCKED',
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, {
        reasonCode: 'INSUFFICIENT_SLOTS_FOR_FALLBACK',
      });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Điều kiện (4): Kiểm tra sơ bộ trùng lịch với các môn KHÁC (loại trừ currentCode sắp xóa)
    const conflictFreeGroups = [];
    let lastConflictCourse = null;

    for (const grp of eligibleBySlots) {
      const conflictCheck = findPreliminaryScheduleConflict(
        grp.schedules || [],
        currentCourses,
        currentCode,
      );
      if (conflictCheck.conflict) {
        lastConflictCourse = conflictCheck.withCourseCode || lastConflictCourse;
      } else {
        conflictFreeGroups.push(grp);
      }
    }

    if (conflictFreeGroups.length === 0) {
      const msg = `Tất cả nhóm đủ sĩ số của ${targetCode} đều trùng lịch với môn khác (${lastConflictCourse || 'đang có'}). Tạm hoãn ở Lượt ${passNumber}, KHÔNG xóa môn cũ ${currentCode}.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: currentCode,
        action: 'FALLBACK_DEFERRED',
        status: COURSE_RESULTS.DEFERRED,
      });
      await setCourseStatus(course, COURSE_RESULTS.DEFERRED, msg, {
        reasonCode: 'SCHEDULE_CONFLICT',
      });
      return { outcome: 'DEFERRED', succeeded: false };
    }

    // Đủ cả 4 điều kiện -> kiểm tra STOP trước khi thực sự xóa môn cũ
    if (this.isStopRequested()) {
      return {
        outcome: 'ABORT_SESSION',
        abortType: 'USER_STOPPED',
        message: `Đã dừng ngay trước bước xóa dự phòng môn ${currentCode}.`,
      };
    }

    const filteredGroupCodes = conflictFreeGroups.map((g) => g.groupCode);
    await this.log(
      LOG_LEVELS.WARN,
      `[${currentCode}] Đủ 4 điều kiện an toàn (nhóm khả dụng: ${filteredGroupCodes.join(', ')}). Bắt đầu xóa môn cũ ${currentCode} để đăng ký lại ${targetCode}...`,
      { courseCode: currentCode, action: 'FALLBACK_REMOVE', status: 'EXECUTING' },
    );

    const rmRes = await this.adapter.removeCourse(currentCode);
    if (isSessionExpiredResult(rmRes)) {
      const msg = rmRes?.message || `Phiên SSO hết hạn khi xóa dự phòng môn ${currentCode}.`;
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SESSION_EXPIRED', message: msg };
    }
    if (isServerErrorResult(rmRes)) {
      const msg = rmRes?.message || `Lỗi máy chủ 503 khi xóa dự phòng môn ${currentCode}. Dừng phiên ngay lập tức.`;
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SERVER_ERROR', message: msg };
    }
    if (rmRes?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
      const msg = rmRes?.message || `Trạng thái xóa dự phòng môn ${currentCode} không rõ (UNCERTAIN). Dừng phiên ngay lập tức.`;
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }
    if (!rmRes?.success) {
      const msg = rmRes?.message || `Xóa môn cũ ${currentCode} trong phương án dự phòng thất bại.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: currentCode,
        action: 'FALLBACK_REMOVE',
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'TERMINAL', succeeded: false };
    }

    // Đã xóa xong môn cũ -> tiến hành đăng ký lại môn mục tiêu
    const addRetry = await this.executeWithServerRetry(
      `searchAndAddCourse(${targetCode})`,
      () => this.adapter.searchAndAddCourse(targetCode, filteredGroupCodes),
      { courseCode: targetCode, action: 'FALLBACK_READD' },
    );

    if (addRetry.stopped) {
      const msg = `CẢNH BÁO: Đã xóa môn cũ ${currentCode} nhưng người dùng bấm STOP trước khi đăng ký lại ${targetCode}! Hãy kiểm tra ngay trên MyBK.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: 'FALLBACK_READD',
        status: COURSE_RESULTS.STOPPED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'USER_STOPPED', message: msg };
    }

    if (addRetry.retriesExhausted) {
      const msg = `CẢNH BÁO NGHIÊM TRỌNG: Đã xóa môn cũ ${currentCode} nhưng đăng ký lại ${targetCode} gặp lỗi 503 liên tiếp! Vui lòng đăng ký lại thủ công ngay.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: 'FALLBACK_READD',
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, { reasonCode: 'FALLBACK_LOST_OLD_COURSE' });
      return { outcome: 'ABORT_SESSION', abortType: 'SERVER_ERROR', message: msg };
    }

    const addRes = addRetry.result;
    if (isSessionExpiredResult(addRes)) {
      const msg = `CẢNH BÁO NGHIÊM TRỌNG: Đã xóa môn cũ ${currentCode} nhưng hết phiên SSO khi đăng ký lại ${targetCode}!`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: 'FALLBACK_READD',
        status: PAGE_STAGES.SESSION_EXPIRED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, { reasonCode: 'FALLBACK_LOST_OLD_COURSE' });
      return { outcome: 'ABORT_SESSION', abortType: 'SESSION_EXPIRED', message: msg };
    }

    if (addRes?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
      const recheck = await this.adapter.verifyCourseState({
        ...course,
        action: ACTIONS.ADD,
        targetCourseCode: targetCode,
        preferredGroups: filteredGroupCodes,
      });
      if (recheck?.verified) {
        const applied = recheck.currentRecord?.groupCode || null;
        const msg = `Dự phòng xóa & đăng ký lại thành công: ${targetCode} nhóm ${applied} (đã xác minh DOM).`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: 'FALLBACK_READD',
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, { resolvedGroup: applied });
        return { outcome: 'TERMINAL', succeeded: true };
      }

      const msg = `CẢNH BÁO: Đã xóa ${currentCode}, trạng thái đăng ký lại ${targetCode} không rõ (UNCERTAIN). Dừng phiên an toàn.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: 'FALLBACK_READD',
        status: COURSE_RESULTS.UNCERTAIN,
      });
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    if (addRes?.success) {
      const verify = await this.adapter.verifyCourseState(
        {
          ...course,
          action: ACTIONS.ADD,
          targetCourseCode: targetCode,
          preferredGroups: filteredGroupCodes,
        },
        { expectedGroup: addRes.appliedGroup || null },
      );

      if (verify?.verified) {
        const applied = verify.currentRecord?.groupCode || addRes.appliedGroup;
        const msg = `Dự phòng xóa & đăng ký lại thành công: ${currentCode} → ${targetCode} nhóm ${applied} (đã xác minh DOM).`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: 'FALLBACK_READD',
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, { resolvedGroup: applied });
        return { outcome: 'TERMINAL', succeeded: true };
      }

      const msg = `Đăng ký lại ${targetCode} báo thành công nhưng xác minh DOM không khớp (UNCERTAIN). Dừng phiên an toàn.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: 'FALLBACK_READD',
        status: COURSE_RESULTS.UNCERTAIN,
      });
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    // Xóa xong nhưng đăng ký lại thất bại (ví dụ lớp đầy đột ngột giữa 2 bước)
    const lostMsg = `CẢNH BÁO NGHIÊM TRỌNG: Đã xóa môn cũ ${currentCode} nhưng đăng ký lại ${targetCode} thất bại (${addRes?.message || 'hết chỗ/lỗi'}). Vui lòng xử lý ngay trên MyBK!`;
    await this.log(LOG_LEVELS.ERROR, lostMsg, {
      courseCode: targetCode,
      action: 'FALLBACK_LOST_OLD_COURSE',
      status: COURSE_RESULTS.FAILED,
    });
    await setCourseStatus(course, COURSE_RESULTS.FAILED, lostMsg, {
      reasonCode: 'FALLBACK_LOST_OLD_COURSE',
    });
    await this.triggerAlert('ERROR', lostMsg);
    return { outcome: 'TERMINAL', succeeded: false };
  }

  /**
   * Xử lý logic chi tiết cho hành động ADD (bổ sung môn mới).
   */
  async processAddCourse(course, passNumber, helpers) {
    const { setCourseStatus } = helpers;
    const targetCode = course.targetCourseCode;
    const prefs = course.preferredGroups;

    const currentCourses = await this.adapter.getCurrentCourses();
    const existing = currentCourses.find((c) => c.courseCode === targetCode);

    if (existing) {
      const existingGroupUpper = String(existing.groupCode || '').trim().toUpperCase();
      const inPreferred = prefs.length === 0 || prefs.some((g) => g.toUpperCase() === existingGroupUpper);
      if (inPreferred) {
        const msg = `Môn ${targetCode} đã có sẵn trong Phiếu đăng ký (nhóm ${existing.groupCode}), bỏ qua.`;
        await this.log(LOG_LEVELS.INFO, msg, {
          courseCode: targetCode,
          action: ACTIONS.ADD,
          status: COURSE_RESULTS.SKIPPED,
        });
        await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
          resolvedGroup: existing.groupCode,
        });
        return { outcome: 'TERMINAL', succeeded: false };
      }

      const msg = `Môn ${targetCode} đã có trong Phiếu đăng ký ở nhóm khác (${existing.groupCode}). Hãy dùng thao tác SWITCH nếu muốn đổi nhóm.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'TERMINAL', succeeded: false };
    }

    if (this.isStopRequested()) {
      return {
        outcome: 'ABORT_SESSION',
        abortType: 'USER_STOPPED',
        message: `Đã dừng trước khi bổ sung môn ${targetCode}.`,
      };
    }

    const addRetry = await this.executeWithServerRetry(
      `searchAndAddCourse(${targetCode})`,
      () => this.adapter.searchAndAddCourse(targetCode, prefs),
      { courseCode: targetCode, action: ACTIONS.ADD },
    );

    if (addRetry.stopped) {
      return {
        outcome: 'ABORT_SESSION',
        abortType: 'USER_STOPPED',
        message: `Đã dừng theo yêu cầu người dùng khi đang bổ sung môn ${targetCode}.`,
      };
    }

    if (addRetry.retriesExhausted) {
      const msg = addRetry.result?.message || `Lỗi máy chủ 502/503/504 liên tiếp khi bổ sung môn ${targetCode}.`;
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SERVER_ERROR', message: msg };
    }

    const addRes = addRetry.result;
    if (isSessionExpiredResult(addRes)) {
      const msg = addRes?.message || 'Phiên đăng nhập SSO đã hết hạn khi bổ sung môn học.';
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: PAGE_STAGES.SESSION_EXPIRED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'SESSION_EXPIRED', message: msg };
    }

    if (addRes?.status === ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT) {
      const conflictHint = addRes.conflictCourseCode
        ? `trùng lịch với môn ${addRes.conflictCourseCode}`
        : 'trùng lịch học';
      const msg = `Tạm hoãn bổ sung ${targetCode} ở Lượt ${passNumber} do ${conflictHint}.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: COURSE_RESULTS.DEFERRED,
      });
      await setCourseStatus(course, COURSE_RESULTS.DEFERRED, msg, {
        reasonCode: 'SCHEDULE_CONFLICT',
      });
      return { outcome: 'DEFERRED', succeeded: false };
    }

    if (addRes?.status === ADAPTER_ACTION_RESULTS.SLOT_FULL) {
      const msg = addRes.message || `Tất cả nhóm ưu tiên của môn ${targetCode} đều đã hết chỗ.`;
      await this.log(LOG_LEVELS.WARN, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: COURSE_RESULTS.FAILED,
      });
      await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, { reasonCode: 'SLOT_FULL' });
      return { outcome: 'TERMINAL', succeeded: false };
    }

    if (addRes?.status === ADAPTER_ACTION_RESULTS.UNCERTAIN) {
      const recheck = await this.adapter.verifyCourseState(course);
      if (recheck?.verified) {
        const applied = recheck.currentRecord?.groupCode || null;
        const msg = `Phản hồi không rõ nhưng xác minh lại DOM cho thấy đã bổ sung thành công ${targetCode} nhóm ${applied}.`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: ACTIONS.ADD,
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, { resolvedGroup: applied });
        return { outcome: 'TERMINAL', succeeded: true };
      }

      const msg = `Trạng thái bổ sung môn ${targetCode} không rõ ràng sau khi xác minh DOM (UNCERTAIN). Dừng toàn bộ phiên an toàn.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: COURSE_RESULTS.UNCERTAIN,
      });
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg, { reasonCode: 'UNCERTAIN' });
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    if (addRes?.success) {
      const verify = await this.adapter.verifyCourseState(course, {
        expectedGroup: addRes.appliedGroup || null,
      });
      if (verify?.verified) {
        const applied = verify.currentRecord?.groupCode || addRes.appliedGroup;
        const msg = `Bổ sung thành công môn ${targetCode} vào nhóm ${applied} (đã xác minh DOM).`;
        await this.log(LOG_LEVELS.SUCCESS, msg, {
          courseCode: targetCode,
          action: ACTIONS.ADD,
          status: COURSE_RESULTS.SUCCESS,
        });
        await setCourseStatus(course, COURSE_RESULTS.SUCCESS, msg, { resolvedGroup: applied });
        return { outcome: 'TERMINAL', succeeded: true };
      }

      const msg = `Bổ sung môn ${targetCode} báo thành công nhưng xác minh DOM không khớp (UNCERTAIN). Dừng phiên an toàn.`;
      await this.log(LOG_LEVELS.ERROR, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: COURSE_RESULTS.UNCERTAIN,
      });
      await setCourseStatus(course, COURSE_RESULTS.UNCERTAIN, msg);
      return { outcome: 'ABORT_SESSION', abortType: 'UNCERTAIN', message: msg };
    }

    const msg = addRes?.message || `Bổ sung môn ${targetCode} thất bại.`;
    await this.log(LOG_LEVELS.ERROR, msg, {
      courseCode: targetCode,
      action: ACTIONS.ADD,
      status: COURSE_RESULTS.FAILED,
    });
    await setCourseStatus(course, COURSE_RESULTS.FAILED, msg);
    return { outcome: 'TERMINAL', succeeded: false };
  }

  /**
   * Mô phỏng chỉ đọc cho 1 môn ở chế độ DRY_RUN (tuyệt đối không gọi trySwitchCourse / removeCourse / searchAndAddCourse).
   * @param {object} course
   * @param {Array<object>} currentCourses
   * @param {string} stage
   * @param {{ setCourseStatus: Function }} helpers
   */
  async simulateDryRunCourse(course, currentCourses, stage, helpers) {
    const { setCourseStatus } = helpers;
    const currentCode = course.currentCourseCode;
    const targetCode = course.targetCourseCode || currentCode;
    const prefs = course.preferredGroups;
    const fallbackLabel = course.allowFallbackDeleteAndReadd ? 'BẬT' : 'TẮT';
    const minSlots = Math.max(
      1,
      Number(this.settings.minAvailableSlotsForFallback) || DEFAULT_SETTINGS.minAvailableSlotsForFallback,
    );

    if (course.action === ACTIONS.KEEP) {
      const rec = currentCourses.find((c) => c.courseCode === currentCode);
      const msg = rec
        ? `[DRY-RUN] Dự kiến giữ nguyên môn ${currentCode} (nhóm hiện tại: ${rec.groupCode}).`
        : `[DRY-RUN] Cảnh báo: không tìm thấy môn cần giữ ${currentCode} trong Phiếu đăng ký.`;
      await this.log(rec ? LOG_LEVELS.INFO : LOG_LEVELS.WARN, msg, {
        courseCode: currentCode,
        action: ACTIONS.KEEP,
        status: 'DRY_RUN',
      });
      await setCourseStatus(course, rec ? COURSE_RESULTS.SKIPPED : COURSE_RESULTS.FAILED, msg, {
        resolvedGroup: rec?.groupCode || null,
        reasonCode: 'DRY_RUN_PLANNED',
      });
      return;
    }

    if (course.action === ACTIONS.REMOVE) {
      const rec = currentCourses.find((c) => c.courseCode === currentCode);
      const deleteGuardNote = this.adapter.supportsVerifiedDelete === false
        ? ' (lưu ý: lệnh xóa đang tạm khóa an toàn trên MyBK thật chờ Milestone 5)'
        : '';
      const msg = rec
        ? `[DRY-RUN] Dự kiến xóa môn ${currentCode} (nhóm hiện tại: ${rec.groupCode}); không ghi dữ liệu${deleteGuardNote}.`
        : `[DRY-RUN] Môn ${currentCode} hiện không có trong Phiếu đăng ký (lũy đẳng).`;
      await this.log(LOG_LEVELS.INFO, msg, {
        courseCode: currentCode,
        action: ACTIONS.REMOVE,
        status: 'DRY_RUN',
      });
      await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
        resolvedGroup: rec?.groupCode || null,
        reasonCode: 'DRY_RUN_PLANNED',
      });
      return;
    }

    if (course.action === ACTIONS.SWITCH) {
      const currentRec = currentCourses.find((c) => c.courseCode === currentCode);
      if (!currentRec && currentCode === targetCode) {
        const msg = `[DRY-RUN] Không thấy môn nguồn ${currentCode} trong Phiếu đăng ký để chuyển.`;
        await this.log(LOG_LEVELS.WARN, msg, {
          courseCode: currentCode,
          action: ACTIONS.SWITCH,
          status: 'DRY_RUN',
        });
        await setCourseStatus(course, COURSE_RESULTS.FAILED, msg, { reasonCode: 'DRY_RUN_PLANNED' });
        return;
      }

      const currentGroupUpper = String(currentRec?.groupCode || '').toUpperCase();
      const matchedRank = currentCode === targetCode
        ? prefs.findIndex((g) => g.toUpperCase() === currentGroupUpper)
        : -1;

      if (matchedRank === 0) {
        const msg = `[DRY-RUN] Môn ${currentCode} đã ở nhóm ưu tiên số 1 (${currentRec.groupCode}), dự kiến bỏ qua.`;
        await this.log(LOG_LEVELS.INFO, msg, {
          courseCode: currentCode,
          action: ACTIONS.SWITCH,
          status: 'DRY_RUN',
        });
        await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
          resolvedGroup: currentRec.groupCode,
          reasonCode: 'DRY_RUN_PLANNED',
        });
        return;
      }

      const candidateGroups = matchedRank > 0 ? prefs.slice(0, matchedRank) : prefs;
      let plannedGroup = candidateGroups[0] || '';
      let msg = '';
      let logLevel = LOG_LEVELS.INFO;
      let resultStatus = COURSE_RESULTS.SKIPPED;

      if (stage === PAGE_STAGES.ADJUSTMENT_VIEW) {
        const avail = await this.adapter.checkTargetAvailability(targetCode, candidateGroups, {
          minAvailableSlots: 1,
        });
        if (avail?.ok && avail.bestEligibleGroup) {
          plannedGroup = avail.bestEligibleGroup.groupCode;
          const g = avail.bestEligibleGroup;
          const conflict = findPreliminaryScheduleConflict(g.schedules || [], currentCourses, currentCode);
          const conflictText = conflict.conflict
            ? `dự kiến tạm hoãn do trùng lịch ${conflict.withCourseCode}`
            : 'không trùng lịch';
          msg =
            `[DRY-RUN] Tìm thấy ${targetCode} (${avail.allGroups.length} nhóm mở): nhóm ${g.groupCode} còn ${g.availableSlots}/${g.maxSlots} chỗ trống (${conflictText}); ` +
            `dự kiến chuyển ${currentCode}${currentCode !== targetCode ? ` → ${targetCode}` : ''} nhưng không ghi dữ liệu ` +
            `(xóa dự phòng: ${fallbackLabel}, ngưỡng N = ${minSlots}).`;
        } else if (avail?.ok) {
          const matchedInfo = (avail.matchedGroups || [])
            .map((g) => `${g.groupCode} (${g.availableSlots}/${g.maxSlots} trống)`)
            .join(', ');
          msg =
            `[DRY-RUN] Tìm thấy ${targetCode} (${avail.allGroups.length} nhóm mở) nhưng chưa có nhóm ưu tiên còn chỗ ` +
            `(${matchedInfo || `không thấy nhóm ${candidateGroups.join(', ')}`}); giữ nguyên ${currentCode} (${currentRec?.groupCode || '--'}), không ghi dữ liệu.`;
          logLevel = LOG_LEVELS.WARN;
        } else {
          msg = `[DRY-RUN] Kiểm tra tìm kiếm 2 bước môn ${targetCode} thất bại (${avail?.status || 'FAILED'}): ${avail?.message || 'không đọc được danh sách lớp'}.`;
          logLevel = LOG_LEVELS.WARN;
          resultStatus = COURSE_RESULTS.FAILED;
        }
      } else {
        msg =
          `[DRY-RUN] Dự kiến chuyển ${currentCode}${currentCode !== targetCode ? ` → ${targetCode}` : ''} ` +
          `sang ${plannedGroup || candidateGroups.join('/')} (chưa ở Màn hình C nên chưa kiểm tra tìm kiếm 2 bước); ` +
          `nhánh xóa dự phòng: ${fallbackLabel} (ngưỡng N = ${minSlots}).`;
      }

      await this.log(logLevel, msg, {
        courseCode: targetCode,
        action: ACTIONS.SWITCH,
        status: 'DRY_RUN',
      });
      await setCourseStatus(course, resultStatus, msg, {
        resolvedGroup: plannedGroup || null,
        reasonCode: 'DRY_RUN_PLANNED',
      });
      return;
    }

    // ACTIONS.ADD
    const existing = currentCourses.find((c) => c.courseCode === targetCode);
    if (existing) {
      const msg = `[DRY-RUN] Môn ${targetCode} đã có trong Phiếu đăng ký (nhóm ${existing.groupCode}), dự kiến bỏ qua.`;
      await this.log(LOG_LEVELS.INFO, msg, {
        courseCode: targetCode,
        action: ACTIONS.ADD,
        status: 'DRY_RUN',
      });
      await setCourseStatus(course, COURSE_RESULTS.SKIPPED, msg, {
        resolvedGroup: existing.groupCode,
        reasonCode: 'DRY_RUN_PLANNED',
      });
      return;
    }

    let plannedGroup = prefs[0] || '';
    let msg = '';
    let logLevel = LOG_LEVELS.INFO;
    let resultStatus = COURSE_RESULTS.SKIPPED;

    if (stage === PAGE_STAGES.ADJUSTMENT_VIEW) {
      const avail = await this.adapter.checkTargetAvailability(targetCode, prefs, {
        minAvailableSlots: 1,
      });
      if (avail?.ok && avail.bestEligibleGroup) {
        plannedGroup = avail.bestEligibleGroup.groupCode;
        const g = avail.bestEligibleGroup;
        const conflict = findPreliminaryScheduleConflict(g.schedules || [], currentCourses, null);
        const conflictText = conflict.conflict
          ? `dự kiến tạm hoãn do trùng lịch ${conflict.withCourseCode}`
          : 'không trùng lịch';
        msg =
          `[DRY-RUN] Tìm thấy ${targetCode} (${avail.allGroups.length} nhóm mở): nhóm ${g.groupCode} còn ${g.availableSlots}/${g.maxSlots} chỗ trống (${conflictText}); ` +
          'dự kiến bổ sung nhưng không ghi dữ liệu.';
      } else if (avail?.ok) {
        const matchedInfo = (avail.matchedGroups || [])
          .map((g) => `${g.groupCode} (${g.availableSlots}/${g.maxSlots} trống)`)
          .join(', ');
        msg =
          `[DRY-RUN] Tìm thấy ${targetCode} (${avail.allGroups.length} nhóm mở) nhưng chưa có nhóm ưu tiên còn chỗ ` +
          `(${matchedInfo || `không thấy nhóm ${prefs.join(', ')}`}); không ghi dữ liệu.`;
        logLevel = LOG_LEVELS.WARN;
      } else {
        msg = `[DRY-RUN] Kiểm tra tìm kiếm 2 bước môn ${targetCode} thất bại (${avail?.status || 'FAILED'}): ${avail?.message || 'không đọc được danh sách lớp'}.`;
        logLevel = LOG_LEVELS.WARN;
        resultStatus = COURSE_RESULTS.FAILED;
      }
    } else {
      msg = `[DRY-RUN] Dự kiến bổ sung ${targetCode} vào nhóm ${plannedGroup || prefs.join('/')} (chưa ở Màn hình C nên chưa kiểm tra tìm kiếm 2 bước); không ghi dữ liệu.`;
    }

    await this.log(logLevel, msg, {
      courseCode: targetCode,
      action: ACTIONS.ADD,
      status: 'DRY_RUN',
    });
    await setCourseStatus(course, resultStatus, msg, {
      resolvedGroup: plannedGroup || null,
      reasonCode: 'DRY_RUN_PLANNED',
    });
  }
}
