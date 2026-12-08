import {
  ACTIONS,
  ADAPTER_ACTION_RESULTS,
  PAGE_STAGES,
} from '../../core/constants.js';
import { BaseRegistrationAdapter } from './base-adapter.js';

const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Tách danh sách số thứ tự tiết học từ chuỗi dạng "--- 4 5 6 ---------".
 * @param {string} periodsText
 * @returns {number[]}
 */
function parsePeriodsFromText(periodsText) {
  const matches = String(periodsText ?? '').match(/\d+/g);
  return matches ? matches.map((n) => Number(n)).filter((n) => Number.isFinite(n)) : [];
}

/**
 * Tách cặp "36/40" thành { enrolledCount, maxSlots, availableSlots }.
 * @param {string} ratioText
 */
function parseSlotRatio(ratioText) {
  const match = /(\d+)\s*\/\s*(\d+)/.exec(String(ratioText ?? ''));
  if (!match) {
    return { enrolledCount: 0, maxSlots: 0, availableSlots: 0 };
  }
  const enrolledCount = Number(match[1]);
  const maxSlots = Number(match[2]);
  return {
    enrolledCount,
    maxSlots,
    availableSlots: Math.max(0, maxSlots - enrolledCount),
  };
}

/**
 * Tách "CO2039 - Lập trình nâng cao" thành { courseCode, courseName }.
 * @param {string} headingText
 */
function parseCourseHeading(headingText) {
  const raw = String(headingText ?? '').trim();
  const idx = raw.indexOf(' - ');
  if (idx === -1) {
    return { courseCode: raw.toUpperCase(), courseName: '' };
  }
  return {
    courseCode: raw.slice(0, idx).trim().toUpperCase(),
    courseName: raw.slice(idx + 3).trim(),
  };
}

/**
 * Trích xuất mã môn bị trùng lịch từ thông báo lỗi trên DOM.
 * @param {string} text
 * @returns {string | null}
 */
function extractConflictCodeFromText(text) {
  const match = /trùng lịch học với môn\s+([A-Z0-9_-]+)/i.exec(String(text ?? ''));
  return match ? match[1].toUpperCase() : null;
}

/**
 * Chờ biến đổi DOM bằng MutationObserver kèm timeout.
 * Kiểm tra predicate ngay lập tức một lần để hỗ trợ cả trường hợp độ trễ 0ms.
 *
 * @template T
 * @param {Node} targetNode
 * @param {() => T | null | false | undefined} predicate
 * @param {number} [timeoutMs]
 * @returns {Promise<{ timedOut: boolean, value: T | null }>}
 */
function waitForDomCondition(targetNode, predicate, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const immediate = predicate();
  if (immediate) {
    return Promise.resolve({ timedOut: false, value: immediate });
  }

  return new Promise((resolve) => {
    let settled = false;
    let timerId = null;

    const cleanup = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      observer.disconnect();
    };

    const observer = new MutationObserver(() => {
      if (settled) return;
      const result = predicate();
      if (result) {
        settled = true;
        cleanup();
        resolve({ timedOut: false, value: result });
      }
    });

    observer.observe(targetNode, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });

    timerId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      const finalCheck = predicate();
      resolve({ timedOut: !finalCheck, value: finalCheck || null });
    }, timeoutMs);
  });
}

/**
 * Adapter thao tác thuần túy qua DOM trên trang mô phỏng mock/mock-mybk.html.
 *
 * QUY TẮC BẮT BUỘC:
 * - Chỉ truy vấn phần tử bên trong `[data-mybk-portal="true"]`.
 * - Tuyệt đối KHÔNG đọc khu vực `[data-mock-control="true"]` (Simulation Control Panel).
 * - Tuyệt đối KHÔNG truy cập biến JS nội bộ của mock-mybk.js.
 */
export class MockAdapter extends BaseRegistrationAdapter {
  static isImplemented = true;
  static supportsVerifiedDelete = true;

  constructor() {
    super('MockAdapter');
  }

  async clickPortalEntry() {
    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      href: location.href,
      target: '_self',
      message: 'Trang mô phỏng đã mở sẵn phân hệ ĐKMH giả lập.',
    };
  }

  /**
   * Trả về phần tử gốc của khu vực giả lập MyBK (tách biệt khỏi Simulation Control Panel).
   * @returns {HTMLElement | null}
   */
  getPortalRoot() {
    const root = document.querySelector('[data-mybk-portal="true"]');
    if (!root || root.closest('[data-mock-control="true"]')) {
      return null;
    }
    return root;
  }

  /**
   * Đọc thông tin banner phản hồi hiện tại bên trong khu vực giả lập MyBK.
   * @param {HTMLElement} portalRoot
   */
  readFeedbackState(portalRoot) {
    const banner = portalRoot.querySelector('#portalFeedbackBanner');
    if (!banner) {
      return { seq: 0, type: '', message: '', httpStatus: null, conflictCourse: null };
    }
    return {
      seq: Number(banner.dataset.feedbackSeq || '0'),
      type: String(banner.dataset.feedbackType || ''),
      message: banner.textContent.trim(),
      httpStatus: banner.dataset.httpStatus ? Number(banner.dataset.httpStatus) : null,
      conflictCourse: banner.dataset.conflictCourse || extractConflictCodeFromText(banner.textContent),
    };
  }

  /**
   * Phân tích DOM của một thẻ nhóm lớp (dùng chung cho Phiếu đăng ký, Kết quả tìm kiếm và Modal chuyển lớp).
   * @param {Element} containerEl
   */
  parseGroupTablesFromElement(containerEl) {
    const infoRow = containerEl.querySelector('[data-role="group-info-row"]');
    const groupCode = infoRow?.querySelector('[data-col="group-code"]')?.textContent.trim() || '';
    const slotRatioText = infoRow?.querySelector('[data-col="slot-ratio"]')?.textContent.trim() || '0/0';
    const language = infoRow?.querySelector('[data-col="language"]')?.textContent.trim() || '';
    const theoryGroup = infoRow?.querySelector('[data-col="theory-group"]')?.textContent.trim() || '';
    const lecturer = infoRow?.querySelector('[data-col="lecturer"]')?.textContent.trim() || '';
    const labGroup = infoRow?.querySelector('[data-col="lab-group"]')?.textContent.trim() || '';
    const labLecturer = infoRow?.querySelector('[data-col="lab-lecturer"]')?.textContent.trim() || '';
    const theoryMaxRaw = infoRow?.querySelector('[data-col="theory-max-slots"]')?.textContent.trim() || '';
    const theoryMaxNum = Number(theoryMaxRaw);

    const { enrolledCount, maxSlots, availableSlots } = parseSlotRatio(slotRatioText);

    const scheduleRows = Array.from(containerEl.querySelectorAll('[data-role="schedule-row"]'));
    const schedules = scheduleRows.map((row) => {
      const day = row.querySelector('[data-col="day"]')?.textContent.trim() || '';
      const periodsText = row.querySelector('[data-col="periods"]')?.textContent.trim() || '';
      const room = row.querySelector('[data-col="room"]')?.textContent.trim() || '';
      const campus = row.querySelector('[data-col="campus"]')?.textContent.trim() || '';
      const labFlag = row.querySelector('[data-col="lab-flag"]')?.textContent.trim() || '';
      const weeksText = row.querySelector('[data-col="weeks"]')?.textContent.trim() || '';
      return {
        day,
        periodsText,
        periods: parsePeriodsFromText(periodsText),
        weeksText,
        room,
        campus,
        labFlag,
      };
    });

    return {
      groupCode,
      theoryGroup,
      labGroup,
      enrolledCount,
      maxSlots,
      availableSlots,
      theoryMaxSlots: Number.isFinite(theoryMaxNum) && theoryMaxRaw !== '' ? theoryMaxNum : null,
      language,
      lecturer,
      labLecturer,
      schedules,
    };
  }

  /**
   * Nhận diện màn hình hiện tại (PERIOD_LIST / PRE_REGISTERED_VIEW / ADJUSTMENT_VIEW /
   * SERVER_ERROR / SESSION_EXPIRED), mã đợt đăng ký và trạng thái phiên SSO từ DOM.
   */
  async checkPageReady() {
    const portalRoot = this.getPortalRoot();
    if (!portalRoot) {
      return {
        ready: false,
        stage: PAGE_STAGES.UNKNOWN,
        periodCode: null,
        periodName: null,
        isLoggedIn: false,
        reason: 'Không tìm thấy khung cổng MyBK giả lập trên trang hiện tại.',
        httpStatus: null,
      };
    }

    const ssoEl = portalRoot.querySelector('#portalSsoStatus');
    const isSsoExpiredVisible = !portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden');
    const isServerErrorVisible = !portalRoot.querySelector('#stageServerError')?.classList.contains('hidden');
    const isPeriodListVisible = !portalRoot.querySelector('#stagePeriodList')?.classList.contains('hidden');
    const isPreRegVisible = !portalRoot.querySelector('#stagePreRegistered')?.classList.contains('hidden');
    const isAdjustmentVisible = !portalRoot.querySelector('#stageAdjustment')?.classList.contains('hidden');

    if (isSsoExpiredVisible || ssoEl?.classList.contains('sso-expired')) {
      return {
        ready: false,
        stage: PAGE_STAGES.SESSION_EXPIRED,
        periodCode: null,
        periodName: null,
        isLoggedIn: false,
        reason: 'Phiên đăng nhập SSO đã hết hạn. Cần đăng nhập lại trước khi thao tác.',
        httpStatus: 401,
      };
    }

    if (isServerErrorVisible) {
      return {
        ready: false,
        stage: PAGE_STAGES.SERVER_ERROR,
        periodCode: portalRoot.dataset.periodCode || null,
        periodName: portalRoot.dataset.periodName || null,
        isLoggedIn: true,
        reason: 'Phát hiện màn hình lỗi máy chủ 503 Service Temporarily Unavailable.',
        httpStatus: 503,
      };
    }

    if (isAdjustmentVisible) {
      const periodCode = portalRoot.querySelector('#adjPeriodCodeLabel')?.textContent.trim()
        || portalRoot.dataset.periodCode
        || null;
      return {
        ready: true,
        stage: PAGE_STAGES.ADJUSTMENT_VIEW,
        periodCode,
        periodName: portalRoot.dataset.periodName || null,
        isLoggedIn: true,
        reason: `Đang ở màn hình Đăng ký / Hiệu chỉnh (Đợt ${periodCode || 'không rõ'}).`,
        httpStatus: null,
      };
    }

    if (isPreRegVisible) {
      const heading = portalRoot.querySelector('#preRegPeriodHeading')?.textContent.trim() || '';
      const periodMatch = /Đợt\s+([A-Z0-9_-]+)/i.exec(heading);
      const periodCode = periodMatch ? periodMatch[1] : (portalRoot.dataset.periodCode || null);
      const periodName = portalRoot.querySelector('#preRegPeriodMeta')?.textContent.trim() || null;
      return {
        ready: true,
        stage: PAGE_STAGES.PRE_REGISTERED_VIEW,
        periodCode,
        periodName,
        isLoggedIn: true,
        reason: `Đang ở màn hình Bảng đăng ký / Xếp sẵn (Đợt ${periodCode || 'không rõ'}). Cần bấm "ĐĂNG KÝ/ HIỆU CHỈNH" để hiệu chỉnh.`,
        httpStatus: null,
      };
    }

    if (isPeriodListVisible) {
      return {
        ready: true,
        stage: PAGE_STAGES.PERIOD_LIST,
        periodCode: null,
        periodName: null,
        isLoggedIn: true,
        reason: 'Đang ở màn hình Danh sách đợt đăng ký. Cần chọn đợt đăng ký để đi tiếp.',
        httpStatus: null,
      };
    }

    return {
      ready: false,
      stage: PAGE_STAGES.UNKNOWN,
      periodCode: null,
      periodName: null,
      isLoggedIn: false,
      reason: 'Không nhận diện được màn hình MyBK hiện tại.',
      httpStatus: null,
    };
  }

  /**
   * Điều hướng tuần tự: PERIOD_LIST -> chọn đợt -> PRE_REGISTERED_VIEW -> bấm "ĐĂNG KÝ/ HIỆU CHỈNH" -> ADJUSTMENT_VIEW.
   * @param {string} [periodCode]
   * @param {{ timeoutMs?: number }} [options]
   */
  async navigateToAdjustmentView(periodCode = '', options = {}) {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const portalRoot = this.getPortalRoot();
    if (!portalRoot) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        stage: PAGE_STAGES.UNKNOWN,
        message: 'Không tìm thấy khu vực cổng MyBK trên trang.',
      };
    }

    let status = await this.checkPageReady();
    if (status.stage === PAGE_STAGES.SESSION_EXPIRED) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        stage: status.stage,
        message: status.reason,
      };
    }
    if (status.stage === PAGE_STAGES.SERVER_ERROR) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        stage: status.stage,
        transientServerError: true,
        message: status.reason,
      };
    }
    if (status.stage === PAGE_STAGES.ADJUSTMENT_VIEW) {
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        stage: PAGE_STAGES.ADJUSTMENT_VIEW,
        message: `Đã ở sẵn màn hình Đăng ký / Hiệu chỉnh (Đợt ${status.periodCode || 'không rõ'}).`,
      };
    }

    // Bước A -> B: Chọn đợt trong PERIOD_LIST
    if (status.stage === PAGE_STAGES.PERIOD_LIST) {
      const rows = Array.from(portalRoot.querySelectorAll('#periodListBody [data-role="period-row"]'));
      const desired = String(periodCode ?? '').trim().toUpperCase();

      let targetRow = null;
      if (desired) {
        targetRow = rows.find((r) => (r.dataset.periodCode || '').toUpperCase() === desired)
          || rows.find((r) => (r.dataset.periodCode || '').toUpperCase().includes(desired))
          || rows.find((r) => (r.textContent || '').toUpperCase().includes(desired));
      } else {
        targetRow = rows.find((r) => Boolean(r.querySelector('.period-status-open'))) || rows[0] || null;
      }

      if (!targetRow) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
          stage: PAGE_STAGES.PERIOD_LIST,
          message: `Không tìm thấy đợt đăng ký phù hợp với "${periodCode || '(mặc định)'}" trong Danh sách đợt.`,
        };
      }

      const prevFeedbackSeq = this.readFeedbackState(portalRoot).seq;
      const clickTarget = targetRow.querySelector('[data-action="select-period"]') || targetRow;
      clickTarget.click();

      const waitA = await waitForDomCondition(
        portalRoot,
        () => {
          if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
            return { kind: 'SESSION_EXPIRED' };
          }
          if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
            return { kind: 'SERVER_ERROR' };
          }
          if (!portalRoot.querySelector('#stagePreRegistered')?.classList.contains('hidden')) {
            return { kind: 'PRE_REGISTERED' };
          }
          const fb = this.readFeedbackState(portalRoot);
          if (fb.seq > prevFeedbackSeq && fb.type) {
            return { kind: 'FEEDBACK', fb };
          }
          return null;
        },
        timeoutMs,
      );

      if (waitA.timedOut || !waitA.value) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
          stage: PAGE_STAGES.PERIOD_LIST,
          message: 'Hết thời gian chờ chuyển từ Danh sách đợt sang Bảng xếp sẵn (DOM không cập nhật).',
        };
      }

      if (waitA.value.kind === 'SESSION_EXPIRED') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
          stage: PAGE_STAGES.SESSION_EXPIRED,
          message: 'Phiên đăng nhập SSO hết hạn khi chọn đợt đăng ký.',
        };
      }

      if (waitA.value.kind === 'SERVER_ERROR' || waitA.value.fb?.type === 'server_error') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
          stage: PAGE_STAGES.SERVER_ERROR,
          transientServerError: true,
          message: waitA.value.fb?.message || 'Lỗi máy chủ 503 khi mở đợt đăng ký.',
        };
      }

      status = await this.checkPageReady();
    }

    // Bước B -> C: Bấm nút "ĐĂNG KÝ/ HIỆU CHỈNH"
    if (status.stage === PAGE_STAGES.PRE_REGISTERED_VIEW) {
      const btnAdj = portalRoot.querySelector('#btnGoAdjustment');
      if (!btnAdj) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.FAILED,
          stage: PAGE_STAGES.PRE_REGISTERED_VIEW,
          message: 'Không tìm thấy nút "ĐĂNG KÝ/ HIỆU CHỈNH" trên màn hình Bảng xếp sẵn.',
        };
      }

      const prevFeedbackSeq = this.readFeedbackState(portalRoot).seq;
      btnAdj.click();

      const waitB = await waitForDomCondition(
        portalRoot,
        () => {
          if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
            return { kind: 'SESSION_EXPIRED' };
          }
          if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
            return { kind: 'SERVER_ERROR' };
          }
          if (!portalRoot.querySelector('#stageAdjustment')?.classList.contains('hidden')) {
            return { kind: 'ADJUSTMENT' };
          }
          const fb = this.readFeedbackState(portalRoot);
          if (fb.seq > prevFeedbackSeq && fb.type) {
            return { kind: 'FEEDBACK', fb };
          }
          return null;
        },
        timeoutMs,
      );

      if (waitB.timedOut || !waitB.value) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
          stage: PAGE_STAGES.PRE_REGISTERED_VIEW,
          message: 'Hết thời gian chờ chuyển sang màn hình Đăng ký / Hiệu chỉnh (DOM không cập nhật).',
        };
      }

      if (waitB.value.kind === 'SESSION_EXPIRED') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
          stage: PAGE_STAGES.SESSION_EXPIRED,
          message: 'Phiên đăng nhập SSO hết hạn khi mở màn hình Đăng ký / Hiệu chỉnh.',
        };
      }

      if (waitB.value.kind === 'SERVER_ERROR' || waitB.value.fb?.type === 'server_error') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
          stage: PAGE_STAGES.SERVER_ERROR,
          transientServerError: true,
          message: waitB.value.fb?.message || 'Lỗi máy chủ 503 khi vào màn hình Đăng ký / Hiệu chỉnh.',
        };
      }

      const finalReady = await this.checkPageReady();
      return {
        success: finalReady.stage === PAGE_STAGES.ADJUSTMENT_VIEW,
        status: finalReady.stage === PAGE_STAGES.ADJUSTMENT_VIEW
          ? ADAPTER_ACTION_RESULTS.SUCCESS
          : ADAPTER_ACTION_RESULTS.FAILED,
        stage: finalReady.stage,
        message: `Đã điều hướng thành công tới màn hình Đăng ký / Hiệu chỉnh (Đợt ${finalReady.periodCode || 'không rõ'}).`,
      };
    }

    return {
      success: false,
      status: ADAPTER_ACTION_RESULTS.FAILED,
      stage: status.stage,
      message: `Không thể điều hướng từ trạng thái màn hình ${status.stage}.`,
    };
  }

  /**
   * Đọc toàn bộ danh sách thẻ môn học hiện đang hiển thị từ DOM
   * (hỗ trợ cả Màn hình B - Bảng xếp sẵn và Màn hình C - Phiếu đăng ký).
   */
  async getCurrentCourses() {
    const portalRoot = this.getPortalRoot();
    if (!portalRoot) return [];

    const readiness = await this.checkPageReady();
    let container = null;
    if (readiness.stage === PAGE_STAGES.ADJUSTMENT_VIEW) {
      container = portalRoot.querySelector('#registeredCourseList');
    } else if (readiness.stage === PAGE_STAGES.PRE_REGISTERED_VIEW) {
      container = portalRoot.querySelector('#preRegCourseList');
    }

    if (!container) return [];

    const cards = Array.from(container.querySelectorAll('[data-role="registered-course-card"]'));
    return cards.map((card) => {
      const headingText = card.querySelector('[data-role="course-heading"]')?.textContent.trim() || '';
      const parsedHeading = parseCourseHeading(headingText);
      const creditsText = card.querySelector('[data-role="course-credits"]')?.textContent.trim() || '0';
      const creditsMatch = /\d+/.exec(creditsText);
      const credits = creditsMatch ? Number(creditsMatch[0]) : 0;

      const groupData = this.parseGroupTablesFromElement(card);
      return {
        courseCode: parsedHeading.courseCode || (card.dataset.courseCode || '').toUpperCase(),
        courseName: parsedHeading.courseName,
        credits,
        ...groupData,
      };
    });
  }

  /**
   * Luồng tìm kiếm 2 bước trên Màn hình C:
   * 1) Nhập mã môn (bắt buộc không rỗng) -> bấm Tìm kiếm -> chờ kết quả.
   * 2) Bấm vào tên môn học để xổ xuống danh sách các nhóm lớp -> đọc sĩ số & lịch học.
   *
   * @param {string} courseCode
   * @param {string[]} preferredGroups
   * @param {{ minAvailableSlots?: number, timeoutMs?: number }} [options]
   */
  async checkTargetAvailability(courseCode, preferredGroups = [], options = {}) {
    const cleanCode = String(courseCode ?? '').trim().toUpperCase();
    const minAvailableSlots = options.minAvailableSlots ?? 1;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    if (!cleanCode) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: '',
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Mã môn học tìm kiếm không được phép để trống (tránh tải toàn bộ lớp rất chậm).',
        transientServerError: false,
      };
    }

    const portalRoot = this.getPortalRoot();
    if (!portalRoot) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Không tìm thấy khung cổng MyBK giả lập.',
        transientServerError: false,
      };
    }

    const readiness = await this.checkPageReady();
    if (readiness.stage === PAGE_STAGES.SESSION_EXPIRED) {
      return {
        ok: false,
        status: 'SESSION_EXPIRED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: readiness.reason,
        transientServerError: false,
      };
    }
    if (readiness.stage === PAGE_STAGES.SERVER_ERROR) {
      return {
        ok: false,
        status: 'SERVER_ERROR',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: readiness.reason,
        transientServerError: true,
      };
    }
    if (readiness.stage !== PAGE_STAGES.ADJUSTMENT_VIEW) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Cần ở màn hình Đăng ký / Hiệu chỉnh để tìm kiếm môn (hiện tại: ${readiness.stage}).`,
        transientServerError: false,
      };
    }

    const searchInput = portalRoot.querySelector('#courseSearchInput');
    const searchBtn = portalRoot.querySelector('#courseSearchBtn');
    const resultsArea = portalRoot.querySelector('#searchResultsArea');

    if (!searchInput || !searchBtn || !resultsArea) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Không tìm thấy khu vực tìm kiếm môn học trên trang.',
        transientServerError: false,
      };
    }

    // === BƯỚC 1: Nhập mã môn và bấm Tìm kiếm ===
    const prevSearchSeq = Number(resultsArea.dataset.searchSeq || '0');
    const prevFeedbackSeq = this.readFeedbackState(portalRoot).seq;

    searchInput.value = cleanCode;
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    searchBtn.click();

    const step1 = await waitForDomCondition(
      portalRoot,
      () => {
        if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
          return { kind: 'SESSION_EXPIRED' };
        }
        if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
          return { kind: 'SERVER_ERROR' };
        }
        const fb = this.readFeedbackState(portalRoot);
        if (fb.seq > prevFeedbackSeq && fb.type === 'server_error') {
          return { kind: 'SERVER_ERROR', fb };
        }
        const curSeq = Number(resultsArea.dataset.searchSeq || '0');
        if (curSeq > prevSearchSeq) {
          return { kind: 'SEARCH_UPDATED' };
        }
        return null;
      },
      timeoutMs,
    );

    if (step1.timedOut || !step1.value) {
      return {
        ok: false,
        status: 'UNCERTAIN',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Hết thời gian chờ kết quả tìm kiếm môn ${cleanCode} (DOM không cập nhật).`,
        transientServerError: false,
      };
    }

    if (step1.value.kind === 'SESSION_EXPIRED') {
      return {
        ok: false,
        status: 'SESSION_EXPIRED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Phiên đăng nhập SSO hết hạn khi tìm kiếm môn học.',
        transientServerError: false,
      };
    }

    if (step1.value.kind === 'SERVER_ERROR') {
      return {
        ok: false,
        status: 'SERVER_ERROR',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: step1.value.fb?.message || `Lỗi máy chủ 503 khi tìm kiếm môn ${cleanCode}.`,
        transientServerError: true,
      };
    }

    const courseItems = Array.from(resultsArea.querySelectorAll('[data-role="search-course-item"]'));
    const matchedCourseItem = courseItems.find(
      (item) => (item.dataset.courseCode || '').toUpperCase() === cleanCode,
    );

    if (!matchedCourseItem) {
      return {
        ok: false,
        status: 'NOT_FOUND',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Không tìm thấy môn học ${cleanCode} trong danh mục lớp mở.`,
        transientServerError: false,
      };
    }

    const titleRaw = matchedCourseItem.querySelector('[data-role="search-course-title"]')?.textContent.trim() || '';
    const parsedTitle = parseCourseHeading(titleRaw.replace(/\(\d+\s*TC\)\s*$/i, '').trim());

    // === BƯỚC 2: Bấm vào tên môn học để xổ danh sách nhóm lớp ===
    const triggerBtn = matchedCourseItem.querySelector('[data-action="toggle-course-groups"]');
    if (!triggerBtn) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: cleanCode,
        courseName: parsedTitle.courseName || null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Không tìm thấy nút mở danh sách nhóm lớp cho môn ${cleanCode}.`,
        transientServerError: false,
      };
    }

    if (triggerBtn.getAttribute('aria-expanded') !== 'true') {
      const beforeExpandSeq = Number(resultsArea.dataset.searchSeq || '0');
      const beforeExpandFbSeq = this.readFeedbackState(portalRoot).seq;
      triggerBtn.click();

      const step2 = await waitForDomCondition(
        portalRoot,
        () => {
          if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
            return { kind: 'SESSION_EXPIRED' };
          }
          if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
            return { kind: 'SERVER_ERROR' };
          }
          const fb = this.readFeedbackState(portalRoot);
          if (fb.seq > beforeExpandFbSeq && fb.type === 'server_error') {
            return { kind: 'SERVER_ERROR', fb };
          }
          const groupsList = resultsArea.querySelector(
            `[data-role="open-groups-list"][data-course-code="${cleanCode}"]`,
          );
          const curSeq = Number(resultsArea.dataset.searchSeq || '0');
          if (groupsList && curSeq > beforeExpandSeq) {
            return { kind: 'EXPANDED', groupsList };
          }
          return null;
        },
        timeoutMs,
      );

      if (step2.timedOut || !step2.value) {
        return {
          ok: false,
          status: 'UNCERTAIN',
          courseCode: cleanCode,
          courseName: parsedTitle.courseName || null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: `Hết thời gian chờ mở danh sách nhóm lớp của môn ${cleanCode} (DOM không cập nhật).`,
          transientServerError: false,
        };
      }

      if (step2.value.kind === 'SESSION_EXPIRED') {
        return {
          ok: false,
          status: 'SESSION_EXPIRED',
          courseCode: cleanCode,
          courseName: parsedTitle.courseName || null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: 'Phiên đăng nhập SSO hết hạn khi mở danh sách nhóm lớp.',
          transientServerError: false,
        };
      }

      if (step2.value.kind === 'SERVER_ERROR') {
        return {
          ok: false,
          status: 'SERVER_ERROR',
          courseCode: cleanCode,
          courseName: parsedTitle.courseName || null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: step2.value.fb?.message || `Lỗi máy chủ 503 khi mở danh sách lớp môn ${cleanCode}.`,
          transientServerError: true,
        };
      }
    }

    const groupsList = resultsArea.querySelector(
      `[data-role="open-groups-list"][data-course-code="${cleanCode}"]`,
    );
    const groupNodes = groupsList
      ? Array.from(groupsList.querySelectorAll('[data-role="open-group-item"]'))
      : [];

    const allGroups = groupNodes.map((node) => {
      const parsed = this.parseGroupTablesFromElement(node);
      const selectBtn = node.querySelector('[data-action="select-open-group"]');
      return {
        ...parsed,
        isSelectable: Boolean(selectBtn && !selectBtn.disabled && parsed.availableSlots > 0),
      };
    });

    const normalizedPrefs = (Array.isArray(preferredGroups) ? preferredGroups : [])
      .map((g) => String(g ?? '').trim())
      .filter((g) => g.length > 0);

    const matchedGroups = normalizedPrefs.length > 0
      ? normalizedPrefs
        .map((pref) => allGroups.find((g) => g.groupCode.toUpperCase() === pref.toUpperCase()))
        .filter(Boolean)
      : [...allGroups];

    const bestEligibleGroup = matchedGroups.find(
      (g) => g.isSelectable && g.availableSlots >= minAvailableSlots,
    ) || null;

    return {
      ok: true,
      status: 'FOUND',
      courseCode: cleanCode,
      courseName: parsedTitle.courseName || null,
      allGroups,
      matchedGroups,
      bestEligibleGroup,
      message: bestEligibleGroup
        ? `Tìm thấy ${allGroups.length} nhóm lớp môn ${cleanCode}; nhóm ưu tiên khả dụng: ${bestEligibleGroup.groupCode} (còn ${bestEligibleGroup.availableSlots}/${bestEligibleGroup.maxSlots} chỗ).`
        : `Tìm thấy ${allGroups.length} nhóm lớp môn ${cleanCode}, nhưng chưa có nhóm ưu tiên nào còn từ ${minAvailableSlots} chỗ trống trở lên.`,
      transientServerError: false,
    };
  }

  /**
   * Thử chuyển trực tiếp nhóm lớp của một môn hiện có qua nút xanh dương (⇄).
   * @param {object} coursePlan
   * @param {{ dryRun?: boolean, timeoutMs?: number }} [options]
   */
  async trySwitchCourse(coursePlan, options = {}) {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const dryRun = Boolean(options.dryRun);
    const currentCode = String(coursePlan?.currentCourseCode ?? '').trim().toUpperCase();
    const targetCode = String(coursePlan?.targetCourseCode ?? currentCode).trim().toUpperCase();
    const preferredGroups = Array.isArray(coursePlan?.preferredGroups) ? coursePlan.preferredGroups : [];

    const portalRoot = this.getPortalRoot();
    if (!portalRoot) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: 'Không tìm thấy khung cổng MyBK giả lập.',
      };
    }

    const readiness = await this.checkPageReady();
    if (readiness.stage === PAGE_STAGES.SESSION_EXPIRED) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED, message: readiness.reason };
    }
    if (readiness.stage === PAGE_STAGES.SERVER_ERROR) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: readiness.reason,
      };
    }
    if (readiness.stage !== PAGE_STAGES.ADJUSTMENT_VIEW) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không thể chuyển lớp khi đang ở màn hình ${readiness.stage}.`,
      };
    }

    if (targetCode && targetCode !== currentCode) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Nút Chuyển lớp (⇄) chỉ hỗ trợ đổi nhóm trong cùng mã môn ${currentCode} (mục tiêu đang là ${targetCode}).`,
      };
    }

    const slipList = portalRoot.querySelector('#registeredCourseList');
    const courseCard = slipList?.querySelector(
      `[data-role="registered-course-card"][data-course-code="${currentCode}"]`,
    );

    if (!courseCard) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Không tìm thấy môn ${currentCode} trong Phiếu đăng ký để chuyển lớp.`,
      };
    }

    const openSwitchBtn = courseCard.querySelector('[data-action="open-switch-modal"]');
    if (!openSwitchBtn) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không tìm thấy nút Chuyển lớp (⇄) trên thẻ môn ${currentCode}.`,
      };
    }

    const switchModal = portalRoot.querySelector('#switchClassModal');
    const switchModalBody = portalRoot.querySelector('#switchModalBody');
    const switchModalFeedback = portalRoot.querySelector('#switchModalFeedback');
    const closeSwitchBtn = portalRoot.querySelector('#btnCloseSwitchModal');

    openSwitchBtn.click();

    const modalOpenWait = await waitForDomCondition(
      portalRoot,
      () => switchModal && !switchModal.classList.contains('hidden') && switchModal.dataset.modalCourse === currentCode,
      timeoutMs,
    );

    if (modalOpenWait.timedOut) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Không thấy popup Chuyển lớp của môn ${currentCode} xuất hiện.`,
      };
    }

    const optionCards = Array.from(switchModalBody.querySelectorAll('[data-role="switch-option-item"]'));
    const normalizedPrefs = preferredGroups.map((g) => String(g ?? '').trim()).filter(Boolean);

    const matchedOptions = normalizedPrefs
      .map((pref) => optionCards.find((card) => (card.dataset.groupCode || '').toUpperCase() === pref.toUpperCase()))
      .filter(Boolean);

    if (matchedOptions.length === 0) {
      closeSwitchBtn?.click();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Không tìm thấy nhóm lớp ưu tiên (${normalizedPrefs.join(', ')}) trong danh sách chuyển lớp của môn ${currentCode}.`,
      };
    }

    // Tìm nhóm ưu tiên đầu tiên có nút "Chọn chuyển" đang khả dụng
    let chosenCard = null;
    let chosenBtn = null;
    for (const card of matchedOptions) {
      const btn = card.querySelector('[data-action="confirm-switch-group"]');
      if (btn && !btn.disabled) {
        chosenCard = card;
        chosenBtn = btn;
        break;
      }
    }

    if (!chosenCard || !chosenBtn) {
      closeSwitchBtn?.click();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: `Tất cả nhóm ưu tiên (${normalizedPrefs.join(', ')}) của môn ${currentCode} đều đã đầy hoặc trùng nhóm hiện tại.`,
      };
    }

    const targetGroupCode = chosenCard.dataset.groupCode || '';
    if (dryRun) {
      closeSwitchBtn?.click();
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        appliedGroup: targetGroupCode,
        message: `[DRY RUN] Sẵn sàng chuyển môn ${currentCode} sang nhóm ${targetGroupCode}.`,
      };
    }

    const prevFeedbackSeq = this.readFeedbackState(portalRoot).seq;
    const prevSlipSeq = Number(slipList.dataset.slipSeq || '0');
    chosenBtn.click();

    const switchOutcome = await waitForDomCondition(
      portalRoot,
      () => {
        if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
          return { kind: 'SESSION_EXPIRED' };
        }
        if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
          return { kind: 'SERVER_ERROR' };
        }
        const modalFbType = switchModalFeedback?.dataset.feedbackType || '';
        const modalFbText = switchModalFeedback?.textContent.trim() || '';
        if (modalFbType && modalFbText) {
          return {
            kind: 'MODAL_ERROR',
            type: modalFbType,
            message: modalFbText,
            conflictCourse: switchModalFeedback.dataset.conflictCourse || extractConflictCodeFromText(modalFbText),
          };
        }
        const curSlipSeq = Number(slipList.dataset.slipSeq || '0');
        const fb = this.readFeedbackState(portalRoot);
        if (switchModal.classList.contains('hidden') && (curSlipSeq > prevSlipSeq || fb.seq > prevFeedbackSeq)) {
          return { kind: 'CLOSED_SUCCESS', fb };
        }
        if (fb.seq > prevFeedbackSeq && fb.type && fb.type !== 'success') {
          return { kind: 'BANNER_ERROR', fb };
        }
        return null;
      },
      timeoutMs,
    );

    if (switchOutcome.timedOut || !switchOutcome.value) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Hết thời gian chờ phản hồi khi chuyển môn ${currentCode} sang nhóm ${targetGroupCode} (DOM không cập nhật).`,
      };
    }

    const outcome = switchOutcome.value;
    if (outcome.kind === 'SESSION_EXPIRED') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: 'Phiên đăng nhập SSO hết hạn trong lúc chuyển lớp.',
      };
    }

    if (outcome.kind === 'SERVER_ERROR') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: 'Lỗi máy chủ 503 khi thực hiện chuyển lớp.',
      };
    }

    if (outcome.kind === 'CLOSED_SUCCESS') {
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        appliedGroup: targetGroupCode,
        message: outcome.fb?.message || `Đã chuyển thành công môn ${currentCode} sang nhóm ${targetGroupCode}.`,
      };
    }

    // Lỗi hiển thị trong modal hoặc banner -> đóng modal sạch sẽ rồi trả đúng mã trạng thái
    const errType = outcome.kind === 'MODAL_ERROR' ? outcome.type : outcome.fb.type;
    const errMsg = outcome.kind === 'MODAL_ERROR' ? outcome.message : outcome.fb.message;
    const conflictCourse = outcome.kind === 'MODAL_ERROR' ? outcome.conflictCourse : outcome.fb.conflictCourse;

    closeSwitchBtn?.click();

    if (errType === 'server_error') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: errMsg,
      };
    }
    if (errType === 'conflict') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT,
        conflictCourseCode: conflictCourse || null,
        message: errMsg,
      };
    }
    if (errType === 'slot_full') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: errMsg,
      };
    }

    return {
      success: false,
      status: ADAPTER_ACTION_RESULTS.FAILED,
      message: errMsg || `Chuyển lớp môn ${currentCode} sang ${targetGroupCode} thất bại.`,
    };
  }

  /**
   * Xóa môn học khỏi Phiếu đăng ký thông qua nút thùng rác đỏ + modal xác nhận HTML nội bộ.
   * @param {string} courseCode
   * @param {{ dryRun?: boolean, timeoutMs?: number }} [options]
   */
  async removeCourse(courseCode, options = {}) {
    const cleanCode = String(courseCode ?? '').trim().toUpperCase();
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const dryRun = Boolean(options.dryRun);

    const portalRoot = this.getPortalRoot();
    if (!portalRoot) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: 'Không tìm thấy khung cổng MyBK giả lập.',
      };
    }

    const readiness = await this.checkPageReady();
    if (readiness.stage === PAGE_STAGES.SESSION_EXPIRED) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED, message: readiness.reason };
    }
    if (readiness.stage === PAGE_STAGES.SERVER_ERROR) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: readiness.reason,
      };
    }
    if (readiness.stage !== PAGE_STAGES.ADJUSTMENT_VIEW) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Cần ở màn hình Đăng ký / Hiệu chỉnh để xóa môn (hiện tại: ${readiness.stage}).`,
      };
    }

    const slipList = portalRoot.querySelector('#registeredCourseList');
    const courseCard = slipList?.querySelector(
      `[data-role="registered-course-card"][data-course-code="${cleanCode}"]`,
    );

    if (!courseCard) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Không tìm thấy môn ${cleanCode} trong Phiếu đăng ký để xóa.`,
      };
    }

    if (dryRun) {
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        message: `[DRY RUN] Sẵn sàng xóa môn ${cleanCode} khỏi Phiếu đăng ký.`,
      };
    }

    const deleteBtn = courseCard.querySelector('[data-action="open-delete-modal"]');
    const deleteModal = portalRoot.querySelector('#deleteConfirmModal');
    const confirmDeleteBtn = portalRoot.querySelector('#btnConfirmDeleteModal');
    const closeDeleteBtn = portalRoot.querySelector('#btnCloseDeleteModal');

    if (!deleteBtn || !deleteModal || !confirmDeleteBtn) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không tìm thấy nút hoặc modal xác nhận xóa môn ${cleanCode}.`,
      };
    }

    deleteBtn.click();

    const modalWait = await waitForDomCondition(
      portalRoot,
      () => !deleteModal.classList.contains('hidden') && deleteModal.dataset.modalCourse === cleanCode,
      timeoutMs,
    );

    if (modalWait.timedOut) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Modal xác nhận xóa môn ${cleanCode} không hiển thị.`,
      };
    }

    const prevSlipSeq = Number(slipList.dataset.slipSeq || '0');
    const prevFeedbackSeq = this.readFeedbackState(portalRoot).seq;
    confirmDeleteBtn.click();

    const outcomeWait = await waitForDomCondition(
      portalRoot,
      () => {
        if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
          return { kind: 'SESSION_EXPIRED' };
        }
        if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
          return { kind: 'SERVER_ERROR' };
        }
        const fb = this.readFeedbackState(portalRoot);
        if (fb.seq > prevFeedbackSeq && fb.type === 'server_error') {
          return { kind: 'SERVER_ERROR', fb };
        }
        const curSlipSeq = Number(slipList.dataset.slipSeq || '0');
        const stillExists = Boolean(
          slipList.querySelector(`[data-role="registered-course-card"][data-course-code="${cleanCode}"]`),
        );
        if (deleteModal.classList.contains('hidden') && curSlipSeq > prevSlipSeq && !stillExists) {
          return { kind: 'REMOVED', fb };
        }
        if (fb.seq > prevFeedbackSeq && fb.type === 'error') {
          return { kind: 'ERROR', fb };
        }
        return null;
      },
      timeoutMs,
    );

    if (outcomeWait.timedOut || !outcomeWait.value) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Hết thời gian chờ xác nhận xóa môn ${cleanCode} (DOM không cập nhật).`,
      };
    }

    const res = outcomeWait.value;
    if (res.kind === 'SESSION_EXPIRED') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: 'Phiên đăng nhập SSO hết hạn khi xóa môn học.',
      };
    }
    if (res.kind === 'SERVER_ERROR') {
      closeDeleteBtn?.click();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: res.fb?.message || `Lỗi máy chủ 503 khi xóa môn ${cleanCode}.`,
      };
    }
    if (res.kind === 'ERROR') {
      closeDeleteBtn?.click();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: res.fb?.message || `Xóa môn ${cleanCode} thất bại.`,
      };
    }

    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      message: res.fb?.message || `Đã xóa thành công môn ${cleanCode}.`,
    };
  }

  /**
   * Thực hiện luồng tìm kiếm 2 bước (tìm mã môn -> bấm tên môn -> chọn nhóm ưu tiên đầu tiên còn chỗ)
   * và chờ tự động xác nhận đăng ký.
   *
   * @param {string} courseCode
   * @param {string[]} preferredGroups
   * @param {{ dryRun?: boolean, timeoutMs?: number }} [options]
   */
  async searchAndAddCourse(courseCode, preferredGroups = [], options = {}) {
    const cleanCode = String(courseCode ?? '').trim().toUpperCase();
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const dryRun = Boolean(options.dryRun);

    const avail = await this.checkTargetAvailability(cleanCode, preferredGroups, {
      minAvailableSlots: 1,
      timeoutMs,
    });

    if (!avail.ok) {
      const statusMap = {
        NOT_FOUND: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        SERVER_ERROR: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        SESSION_EXPIRED: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        UNCERTAIN: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        FAILED: ADAPTER_ACTION_RESULTS.FAILED,
      };
      return {
        success: false,
        status: statusMap[avail.status] || ADAPTER_ACTION_RESULTS.FAILED,
        transientServerError: Boolean(avail.transientServerError),
        message: avail.message,
      };
    }

    if (avail.matchedGroups.length === 0) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Môn ${cleanCode} không có nhóm nào khớp danh sách ưu tiên (${preferredGroups.join(', ')}).`,
      };
    }

    const candidateGroup = avail.bestEligibleGroup;
    if (!candidateGroup) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: `Tất cả nhóm ưu tiên của môn ${cleanCode} đều đã hết chỗ hoặc đã đăng ký.`,
      };
    }

    if (dryRun) {
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        appliedGroup: candidateGroup.groupCode,
        message: `[DRY RUN] Sẵn sàng đăng ký môn ${cleanCode} vào nhóm ${candidateGroup.groupCode} (còn ${candidateGroup.availableSlots} chỗ).`,
      };
    }

    const portalRoot = this.getPortalRoot();
    const resultsArea = portalRoot?.querySelector('#searchResultsArea');
    const slipList = portalRoot?.querySelector('#registeredCourseList');
    const selectBtn = resultsArea?.querySelector(
      `[data-action="select-open-group"][data-course-code="${cleanCode}"][data-group-code="${candidateGroup.groupCode}"]`,
    );

    if (!selectBtn || selectBtn.disabled) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: `Nút Chọn cho nhóm ${candidateGroup.groupCode} môn ${cleanCode} không khả dụng.`,
      };
    }

    const prevFeedbackSeq = this.readFeedbackState(portalRoot).seq;
    const prevSlipSeq = Number(slipList?.dataset.slipSeq || '0');
    selectBtn.click();

    const addOutcome = await waitForDomCondition(
      portalRoot,
      () => {
        if (!portalRoot.querySelector('#stageSessionExpired')?.classList.contains('hidden')) {
          return { kind: 'SESSION_EXPIRED' };
        }
        if (!portalRoot.querySelector('#stageServerError')?.classList.contains('hidden')) {
          return { kind: 'SERVER_ERROR' };
        }
        const fb = this.readFeedbackState(portalRoot);
        const curSlipSeq = Number(slipList?.dataset.slipSeq || '0');
        if (fb.seq > prevFeedbackSeq || curSlipSeq > prevSlipSeq) {
          return { kind: 'UPDATED', fb, slipUpdated: curSlipSeq > prevSlipSeq };
        }
        return null;
      },
      timeoutMs,
    );

    if (addOutcome.timedOut || !addOutcome.value) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Hết thời gian chờ xác nhận đăng ký môn ${cleanCode} nhóm ${candidateGroup.groupCode} (DOM không cập nhật).`,
      };
    }

    const res = addOutcome.value;
    if (res.kind === 'SESSION_EXPIRED') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: 'Phiên đăng nhập SSO hết hạn khi chọn đăng ký nhóm lớp.',
      };
    }
    if (res.kind === 'SERVER_ERROR' || res.fb?.type === 'server_error') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: res.fb?.message || `Lỗi máy chủ 503 khi đăng ký môn ${cleanCode}.`,
      };
    }
    if (res.fb?.type === 'conflict') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT,
        conflictCourseCode: res.fb.conflictCourse || null,
        message: res.fb.message,
      };
    }
    if (res.fb?.type === 'slot_full') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: res.fb.message,
      };
    }
    if (res.fb?.type === 'error') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: res.fb.message,
      };
    }

    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      appliedGroup: candidateGroup.groupCode,
      message: res.fb?.message || `Đã đăng ký thành công môn ${cleanCode} nhóm ${candidateGroup.groupCode}.`,
    };
  }

  /**
   * Đọc lại Phiếu đăng ký từ DOM để đối chiếu độc lập xem môn học đã đạt trạng thái kỳ vọng chưa.
   * @param {object} coursePlan
   * @param {{ expectedGroup?: string | null }} [options]
   */
  async verifyCourseState(coursePlan, options = {}) {
    const courses = await this.getCurrentCourses();
    const action = coursePlan?.action;
    const currentCode = String(coursePlan?.currentCourseCode ?? '').trim().toUpperCase();
    const targetCode = String(coursePlan?.targetCourseCode ?? '').trim().toUpperCase();
    const expectedGroup = options.expectedGroup ? String(options.expectedGroup).trim().toUpperCase() : null;
    const preferredUpper = (Array.isArray(coursePlan?.preferredGroups) ? coursePlan.preferredGroups : [])
      .map((g) => String(g ?? '').trim().toUpperCase())
      .filter(Boolean);

    if (action === ACTIONS.REMOVE) {
      const record = courses.find((c) => c.courseCode === currentCode) || null;
      const verified = record === null;
      return {
        verified,
        status: verified ? ADAPTER_ACTION_RESULTS.SUCCESS : ADAPTER_ACTION_RESULTS.FAILED,
        currentRecord: record,
        message: verified
          ? `Xác minh thành công: Môn ${currentCode} đã không còn trong Phiếu đăng ký.`
          : `Xác minh thất bại: Môn ${currentCode} (nhóm ${record.groupCode}) vẫn còn trong Phiếu đăng ký.`,
      };
    }

    if (action === ACTIONS.KEEP) {
      const record = courses.find((c) => c.courseCode === currentCode) || null;
      const verified = record !== null;
      return {
        verified,
        status: verified ? ADAPTER_ACTION_RESULTS.SUCCESS : ADAPTER_ACTION_RESULTS.FAILED,
        currentRecord: record,
        message: verified
          ? `Xác minh thành công: Môn ${currentCode} vẫn đang được giữ (nhóm ${record.groupCode}).`
          : `Xác minh thất bại: Không thấy môn cần giữ ${currentCode} trong Phiếu đăng ký.`,
      };
    }

    const codeToCheck = targetCode || currentCode;
    const record = courses.find((c) => c.courseCode === codeToCheck) || null;
    if (!record) {
      return {
        verified: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        currentRecord: null,
        message: `Xác minh thất bại: Không tìm thấy môn ${codeToCheck} trong Phiếu đăng ký.`,
      };
    }

    const actualGroupUpper = record.groupCode.toUpperCase();
    const groupMatches = expectedGroup
      ? actualGroupUpper === expectedGroup
      : (preferredUpper.length === 0 || preferredUpper.includes(actualGroupUpper));

    return {
      verified: groupMatches,
      status: groupMatches ? ADAPTER_ACTION_RESULTS.SUCCESS : ADAPTER_ACTION_RESULTS.FAILED,
      currentRecord: record,
      message: groupMatches
        ? `Xác minh thành công: Môn ${record.courseCode} đang ở nhóm ${record.groupCode} (sĩ số ${record.enrolledCount}/${record.maxSlots}).`
        : `Xác minh chưa khớp: Môn ${record.courseCode} hiện ở nhóm ${record.groupCode}, chưa nằm trong nhóm mục tiêu (${expectedGroup || preferredUpper.join(', ')}).`,
    };
  }
}
