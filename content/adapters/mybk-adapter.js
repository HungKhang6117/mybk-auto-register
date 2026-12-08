import {
  ACTIONS,
  ADAPTER_ACTION_RESULTS,
  HCMUT_SSO_HOST,
  MESSAGE_TYPES,
  MYBK_DKMH_PATH_FRAGMENT,
  PAGE_STAGES,
} from '../../core/constants.js';
import { BaseRegistrationAdapter } from './base-adapter.js';

const DEFAULT_TIMEOUT_MS = 10000;

/**
 * Chuẩn hóa chuỗi tiếng Việt về dạng NFC và gộp khoảng trắng/xuống dòng.
 * Rất quan trọng vì HTML thật của MyBK dùng nhiều ký tự Unicode NFD (ví dụ "Cho\u0323n", "Thư\u0301 2")
 * và chèn nhiều ký tự xuống dòng/tab trong cột Tiết.
 * @param {string} raw
 * @returns {string}
 */
function normalizeText(raw) {
  return String(raw ?? '')
    .normalize('NFC')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tách danh sách số thứ tự tiết học từ chuỗi dạng "-- 2 3 -----------".
 * @param {string} periodsText
 * @returns {number[]}
 */
function parsePeriodsFromText(periodsText) {
  const matches = normalizeText(periodsText).match(/\d+/g);
  return matches ? matches.map((n) => Number(n)).filter((n) => Number.isFinite(n)) : [];
}

/**
 * Tách cặp "36/40" trong cột "DK/ Sĩ số" thành { enrolledCount, maxSlots, availableSlots }.
 * @param {string} ratioText
 */
function parseSlotRatio(ratioText) {
  const match = /(\d+)\s*\/\s*(\d+)/.exec(normalizeText(ratioText));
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
 * Tách tiêu đề "CO2039 - Lập trình nâng cao" thành { courseCode, courseName }.
 * @param {string} headingText
 */
function parseCourseHeading(headingText) {
  const clean = normalizeText(headingText);
  const idx = clean.indexOf(' - ');
  if (idx === -1) {
    const codeMatch = /^([A-Z]{2,}[0-9]{3,}[A-Z0-9_-]*)\b/i.exec(clean);
    return {
      courseCode: codeMatch ? codeMatch[1].toUpperCase() : clean.toUpperCase(),
      courseName: codeMatch ? clean.slice(codeMatch[0].length).replace(/^[\s\-–]+/, '').trim() : '',
    };
  }
  return {
    courseCode: clean.slice(0, idx).trim().toUpperCase(),
    courseName: clean.slice(idx + 3).trim(),
  };
}

/**
 * Kiểm tra một phần tử DOM có đang thực sự hiển thị trên màn hình hay không.
 * Cần thiết vì Màn hình A, B, C của MyBK dùng chung URL `/dkmh/dangKyMonHocForm.action`
 * và ẩn/hiện từng `<section>` hoặc `<div>` bằng CSS.
 * @param {Element | null} el
 * @returns {boolean}
 */
function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0 || el.offsetParent !== null;
}

/**
 * Kiểm tra màn che tải dữ liệu (loading spinner) của MyBK có đang hiển thị hay không.
 * Quan sát trực tiếp từ `04-tim-kiem.html`: `.p-loading-container`, `.p-loading-spinner`
 * cùng các lớp phủ loading chuẩn AdminLTE/Bootstrap (`.overlay`, `.fa-spinner.fa-spin`).
 * @returns {boolean}
 */
function isLoadingMaskVisible() {
  const masks = document.querySelectorAll(
    '.p-loading-container, .p-loading-spinner, .overlay, .loading-indicator, .fa-spinner.fa-spin',
  );
  return Array.from(masks).some((el) => isElementVisible(el));
}

/**
 * Trích xuất mã môn bị trùng lịch từ thông báo văn bản nếu hệ thống có trả về.
 * @param {string} text
 * @returns {string | null}
 */
function extractConflictCodeFromText(text) {
  const clean = normalizeText(text);
  const match = /trùng[^A-Z0-9]*([A-Z]{2,}[0-9]{3,}[A-Z0-9_-]*)/i.exec(clean);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Lấy danh sách các phần tử `<td>` con trực tiếp của một `<tr>`.
 * @param {HTMLTableRowElement} tr
 * @returns {HTMLTableCellElement[]}
 */
function getDirectCells(tr) {
  if (!tr) return [];
  return Array.from(tr.children).filter((child) => child.tagName === 'TD');
}

/**
 * Chờ biến đổi DOM bằng MutationObserver kèm timeout (không dùng polling setInterval cứng).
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
 * Phân tích bảng lịch học con (`table.table` có 6 cột Thứ / Tiết / Phòng / CS / BT/TN / Tuần học).
 * Quan sát trực tiếp từ `03-bang-xep-san.html`, `04-tim-kiem.html`, `05-phieu-dang-ky.html`.
 * @param {Element | null} containerEl
 */
function parseNestedScheduleTable(containerEl) {
  if (!containerEl) return [];
  const scheduleTable = containerEl.querySelector('table.table');
  if (!scheduleTable) return [];

  const rows = Array.from(scheduleTable.querySelectorAll('tr'));
  const schedules = [];

  for (const row of rows) {
    if (row.classList.contains('bg') || row.querySelector('th')) continue;
    const cells = getDirectCells(row);
    if (cells.length < 6) continue;

    const day = normalizeText(cells[0].textContent);
    const periodsText = normalizeText(cells[1].textContent);
    const room = normalizeText(cells[2].textContent);
    const campus = normalizeText(cells[3].textContent);
    const labFlag = normalizeText(cells[4].textContent);
    const weeksText = normalizeText(cells[5].textContent);

    if (!day && !periodsText && !room) continue;
    schedules.push({
      day,
      periodsText,
      periods: parsePeriodsFromText(periodsText),
      weeksText,
      room,
      campus,
      labFlag,
    });
  }

  return schedules;
}

/**
 * Thu thập văn bản cảnh báo/lỗi đang hiển thị trên giao diện Bootstrap (nếu có).
 * Không giả định ID riêng; chỉ đọc thông báo hiển thị thực sự để phân biệt trùng lịch / đầy chỗ.
 * @returns {string}
 */
function collectVisibleAlertText() {
  const candidates = document.querySelectorAll(
    '.alert-danger, .alert-warning, .callout-danger, .callout-warning, .bootbox .modal-body, .swal2-html-container',
  );
  const parts = [];
  for (const el of candidates) {
    if (!isElementVisible(el)) continue;
    const txt = normalizeText(el.textContent);
    if (txt) parts.push(txt);
  }
  return parts.join(' | ');
}

/**
 * Adapter thực tế cho giao diện web MyBK – HCMUT (v1.0.0 – Milestone 5).
 *
 * Toàn bộ selector được đối chiếu trực tiếp từ 6 mảnh HTML thật + ảnh chụp hộp thoại xác nhận xóa trên MyBK:
 * - Trang cổng MyBK ban đầu (`PORTAL_ENTRY`): `a.fontahome[href*="/dkmh"]`
 * - Màn hình A (`PERIOD_LIST`): `section#div-DanhSachHocKy`, `tr[onclick*="ketQuaDangKyView"]`
 * - Màn hình B (`PRE_REGISTERED_VIEW`): `button[onclick*="dangKyMonHocFormShow('div-DangKyMonHoc')"]`, `div.panel.panel-default`
 * - Màn hình C (`ADJUSTMENT_VIEW`): `#div-DangKyMonHoc`, `#divKetQuaDangKyResponse`, `#txtMSMHSearch`,
 *   `#btnMSMHSearch`, `#divMonHocMoLopResponse`, `div[id^="divTKBMonHoc"] table.gridTable`,
 *   `button[onclick*="dangKyNhomLopMonHoc"]`
 * - Modal Đổi nhóm lớp: `#hieuChinhKetQuaDangKyResponseDiv`, `table#tblNhomLopMonHocHieuChinh`,
 *   `button[onclick*="hieuChinhKetQuaDangKy"]`
 * - Xóa môn học (`xoaKetQuaDangKy`): sử dụng `window.confirm("Bạn chắc chắn muốn hủy đăng ký <MÃ MÔN>?")`,
 *   được xử lý an toàn bằng One-Shot Confirm Guard qua `chrome.scripting.executeScript` (MAIN world)
 *   có kiểm tra khớp chính xác mã môn và tự động khôi phục ngay sau 1 lần gọi.
 */
export class MyBKAdapter extends BaseRegistrationAdapter {
  /** Đã tích hợp đầy đủ DOM thật của MyBK. */
  static isImplemented = true;

  /** Đã xác minh cơ chế xóa môn (`window.confirm`) và triển khai One-Shot Confirm Guard an toàn (Milestone 5). */
  static supportsVerifiedDelete = true;

  /** Danh sách hạng mục DOM còn chờ (trống ở v1.0.0). */
  static pendingSelectorChecklist = Object.freeze([]);

  /**
   * @param {{ confirmGuard?: { arm: (courseCode: string, timeoutMs?: number) => Promise<any>, disarm: () => Promise<any> } }} [options]
   */
  constructor(options = {}) {
    super('MyBKAdapter');
    this.confirmGuard = options.confirmGuard || null;
  }

  /**
   * Kích hoạt One-Shot Confirm Guard trong MAIN world cho đúng mã môn `courseCode`.
   * @param {string} courseCode
   * @param {number} [timeoutMs]
   */
  async armOneShotConfirm(courseCode, timeoutMs = 4000) {
    if (this.confirmGuard && typeof this.confirmGuard.arm === 'function') {
      return this.confirmGuard.arm(courseCode, timeoutMs);
    }
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      return chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.ARM_ONE_SHOT_CONFIRM,
        payload: { courseCode, timeoutMs },
      });
    }
    return { ok: false, error: 'Không có cầu nối One-Shot Confirm Guard khả dụng.' };
  }

  /**
   * Gỡ One-Shot Confirm Guard và đọc lại trạng thái khớp để đảm bảo `window.confirm` luôn nguyên bản.
   */
  async disarmOneShotConfirm() {
    if (this.confirmGuard && typeof this.confirmGuard.disarm === 'function') {
      return this.confirmGuard.disarm();
    }
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      return chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.DISARM_ONE_SHOT_CONFIRM,
      });
    }
    return { ok: true, disarmed: true };
  }

  /**
   * Phát hiện phiên đăng nhập SSO đã hết hạn hoặc bị chuyển về trang đăng nhập HCMUT SSO.
   * @returns {boolean}
   */
  detectSessionExpired() {
    const host = String(location.hostname || '').toLowerCase();
    const path = String(location.pathname || '').toLowerCase();
    if (host.includes(HCMUT_SSO_HOST) || path.includes('/cas/login')) {
      return true;
    }
    const pwdInput = document.querySelector('input[type="password"]');
    return Boolean(pwdInput && isElementVisible(pwdInput));
  }

  /**
   * Phát hiện trang lỗi HTTP 500/502/503/504 (tránh nhầm với số phòng học như H6-503).
   * @returns {{ isError: boolean, httpStatus: number | null, reason: string }}
   */
  detectServerError() {
    // Nếu có bất kỳ mốc DOM hợp lệ nào của MyBK đang tồn tại thì KHÔNG phải trang lỗi HTTP trần
    const hasMyBkMarker = Boolean(
      document.querySelector(
        '#div-DanhSachHocKy, #div-DangKyMonHoc, #divKetQuaDangKyResponse, #txtMSMHSearch, a.fontahome[href*="/dkmh"]',
      ),
    );
    if (hasMyBkMarker) {
      return { isError: false, httpStatus: null, reason: '' };
    }

    const title = normalizeText(document.title);
    const bodySnippet = normalizeText((document.body?.innerText || '').slice(0, 2000));
    const combined = `${title} ${bodySnippet}`;

    const errorMatch = /\b(500|502|503|504)\b[^\n]{0,40}(Bad Gateway|Service(?:\s+Temporarily)?\s+Unavailable|Gateway\s+Time-?out|Internal\s+Server\s+Error)|HTTP\s+Status\s+(500|502|503|504)/i.exec(
      combined,
    );
    if (errorMatch) {
      const code = Number(errorMatch[1] || errorMatch[3] || 503);
      return {
        isError: true,
        httpStatus: code,
        reason: `Phát hiện trang lỗi máy chủ HTTP ${code} từ MyBK.`,
      };
    }

    return { isError: false, httpStatus: null, reason: '' };
  }

  /**
   * Tìm thẻ `<a>` dẫn vào phân hệ Đăng ký Môn học trên trang cổng MyBK ban đầu (`01-nut-vao-cong.html`).
   * @returns {HTMLAnchorElement | null}
   */
  findPortalEntryLink() {
    const primary = Array.from(document.querySelectorAll('a.fontahome[href*="/dkmh"]')).find((el) =>
      isElementVisible(el),
    );
    if (primary) return primary;

    const fallback = Array.from(document.querySelectorAll('a[href*="/dkmh"]')).find((el) => {
      if (!isElementVisible(el)) return false;
      const text = normalizeText(el.textContent).toLowerCase();
      return text.includes('đăng ký môn học') || text.includes('dkmh');
    });
    return fallback || null;
  }

  /**
   * Trích xuất mã đợt và tên đợt đang hiển thị từ tiêu đề `#titleHocKy2`, `#titleHocKy1` hoặc `h3.box-title`.
   * @returns {{ periodCode: string | null, periodName: string | null }}
   */
  extractActivePeriodInfo() {
    const candidates = [
      document.querySelector('#titleHocKy2'),
      document.querySelector('#titleHocKy1'),
      ...Array.from(document.querySelectorAll('h3.box-title')),
    ].filter(Boolean);

    for (const el of candidates) {
      if (!isElementVisible(el)) continue;
      const text = normalizeText(el.textContent);
      if (!text) continue;
      const match = /\(([A-Z0-9_-]{3,})\)/i.exec(text);
      if (match) {
        return {
          periodCode: match[1].toUpperCase(),
          periodName: text,
        };
      }
    }

    // Fallback kiểm tra phần tử chưa visible nhưng có text tiêu đề (phòng trường hợp vừa nạp)
    for (const el of candidates) {
      const text = normalizeText(el.textContent);
      const match = /\(([A-Z0-9_-]{3,})\)/i.exec(text);
      if (match) {
        return {
          periodCode: match[1].toUpperCase(),
          periodName: text,
        };
      }
    }

    return { periodCode: null, periodName: null };
  }

  /**
   * Phiên bản đồng bộ của `checkPageReady()` dùng bên trong MutationObserver predicate.
   */
  inspectPageReadySync() {
    if (this.detectSessionExpired()) {
      return {
        ready: false,
        stage: PAGE_STAGES.SESSION_EXPIRED,
        periodCode: null,
        periodName: null,
        isLoggedIn: false,
        reason: 'Phiên đăng nhập HCMUT SSO đã hết hạn hoặc bị chuyển về trang đăng nhập.',
        httpStatus: 401,
      };
    }

    const serverErr = this.detectServerError();
    if (serverErr.isError) {
      return {
        ready: false,
        stage: PAGE_STAGES.SERVER_ERROR,
        periodCode: null,
        periodName: null,
        isLoggedIn: true,
        reason: serverErr.reason,
        httpStatus: serverErr.httpStatus,
      };
    }

    const pathLower = String(location.pathname || '').toLowerCase();
    const isDkmhSubsystem = pathLower.includes(MYBK_DKMH_PATH_FRAGMENT);

    // 1. Trang cổng MyBK ban đầu chứa nút "Đăng ký Môn học"
    if (!isDkmhSubsystem) {
      const portalLink = this.findPortalEntryLink();
      if (portalLink) {
        return {
          ready: true,
          stage: PAGE_STAGES.PORTAL_ENTRY,
          periodCode: null,
          periodName: null,
          isLoggedIn: true,
          reason: `Đang ở trang cổng MyBK (tìm thấy nút "${normalizeText(portalLink.textContent)}").`,
          httpStatus: null,
        };
      }
    }

    const periodInfo = this.extractActivePeriodInfo();

    // 2. Màn hình C – Đăng ký / Hiệu chỉnh (`#div-DangKyMonHoc`, `#txtMSMHSearch`, `#divKetQuaDangKyResponse`)
    const adjContainer = document.querySelector('#div-DangKyMonHoc');
    const searchInput = document.querySelector('#txtMSMHSearch');
    const regResponse = document.querySelector('#divKetQuaDangKyResponse');
    const hasEditActionsVisible = Boolean(
      regResponse &&
      isElementVisible(regResponse) &&
      regResponse.querySelector('label[onclick*="hieuChinhKetQuaDangKyForm"], label[onclick*="xoaKetQuaDangKy"]'),
    );

    if (
      (adjContainer && isElementVisible(adjContainer)) ||
      (searchInput && isElementVisible(searchInput)) ||
      hasEditActionsVisible
    ) {
      return {
        ready: true,
        stage: PAGE_STAGES.ADJUSTMENT_VIEW,
        periodCode: periodInfo.periodCode,
        periodName: periodInfo.periodName,
        isLoggedIn: true,
        reason: `Đang ở màn hình Đăng ký / Hiệu chỉnh trên MyBK (Đợt ${periodInfo.periodCode || 'không rõ'}).`,
        httpStatus: null,
      };
    }

    // 3. Màn hình B – Bảng đăng ký / Xếp sẵn (có nút chuyển sang `#div-DangKyMonHoc`)
    const btnGoAdj = this.findGoAdjustmentButton();
    if (btnGoAdj) {
      return {
        ready: true,
        stage: PAGE_STAGES.PRE_REGISTERED_VIEW,
        periodCode: periodInfo.periodCode,
        periodName: periodInfo.periodName,
        isLoggedIn: true,
        reason: `Đang ở màn hình Bảng đăng ký / Xếp sẵn (Đợt ${periodInfo.periodCode || 'không rõ'}). Có nút "ĐĂNG KÝ/ HIỆU CHỈNH".`,
        httpStatus: null,
      };
    }

    // 4. Màn hình A – Danh sách đợt đăng ký (`section#div-DanhSachHocKy`)
    const periodSection = document.querySelector('#div-DanhSachHocKy');
    const visiblePeriodRows = Array.from(
      document.querySelectorAll('#div-DanhSachHocKy tr[onclick*="ketQuaDangKyView"], tr[onclick*="ketQuaDangKyView"]'),
    ).filter((r) => isElementVisible(r));

    if ((periodSection && isElementVisible(periodSection)) || visiblePeriodRows.length > 0) {
      return {
        ready: true,
        stage: PAGE_STAGES.PERIOD_LIST,
        periodCode: null,
        periodName: null,
        isLoggedIn: true,
        reason: `Đang ở màn hình Danh sách đợt đăng ký (${visiblePeriodRows.length} đợt hiển thị).`,
        httpStatus: null,
      };
    }

    return {
      ready: false,
      stage: PAGE_STAGES.UNKNOWN,
      periodCode: null,
      periodName: null,
      isLoggedIn: true,
      reason: 'Trang MyBK chưa hiển thị màn hình cổng ĐKMH nhận diện được.',
      httpStatus: null,
    };
  }

  /**
   * Tìm nút "ĐĂNG KÝ/ HIỆU CHỈNH" đang hiển thị trên Màn hình B (`03-bang-xep-san.html`).
   * @returns {HTMLButtonElement | null}
   */
  findGoAdjustmentButton() {
    const buttons = Array.from(document.querySelectorAll('button[onclick*="div-DangKyMonHoc"]'));
    return buttons.find((btn) => isElementVisible(btn)) || null;
  }

  /**
   * Kiểm tra màn hình hiện tại trên trang MyBK thật.
   */
  async checkPageReady() {
    return this.inspectPageReadySync();
  }

  /**
   * Bấm DUY NHẤT 1 lần vào liên kết "Đăng ký Môn học" trên trang cổng MyBK ban đầu (`01-nut-vao-cong.html`).
   */
  async clickPortalEntry() {
    if (this.detectSessionExpired()) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        href: null,
        target: null,
        message: 'Phiên đăng nhập SSO đã hết hạn trước khi bấm vào cổng ĐKMH.',
      };
    }

    const link = this.findPortalEntryLink();
    if (!link) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        href: null,
        target: null,
        message: 'Không tìm thấy nút "Đăng ký Môn học" (a.fontahome[href*="/dkmh"]) trên trang hiện tại.',
      };
    }

    const href = link.href || link.getAttribute('href') || null;
    const target = link.getAttribute('target') || '_self';
    link.click();

    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      href,
      target,
      message: `Đã bấm nút "${normalizeText(link.textContent)}" một lần (target=${target}).`,
    };
  }

  /**
   * Đọc đồng bộ danh sách môn học hiện có trên DOM theo đúng giai đoạn màn hình.
   * @param {string} stage
   */
  readCurrentCoursesSync(stage) {
    let cardElements = [];

    if (stage === PAGE_STAGES.ADJUSTMENT_VIEW) {
      const regContainer = document.querySelector('#divKetQuaDangKyResponse');
      if (regContainer && isElementVisible(regContainer)) {
        cardElements = Array.from(regContainer.querySelectorAll('div.panel.panel-default')).filter((el) =>
          isElementVisible(el),
        );
      }
    } else if (stage === PAGE_STAGES.PRE_REGISTERED_VIEW) {
      cardElements = Array.from(document.querySelectorAll('div.panel.panel-default')).filter((el) => {
        if (!isElementVisible(el)) return false;
        if (el.closest('#divDanhSachMH') || el.closest('#hieuChinhKetQuaDangKyResponseDiv')) {
          return false;
        }
        return true;
      });
    } else {
      return [];
    }

    const courses = [];
    for (const card of cardElements) {
      const parsed = this.parseRegisteredCourseCard(card);
      if (parsed) {
        courses.push(parsed);
      }
    }
    return courses;
  }

  /**
   * Chờ dữ liệu thẻ môn học trên Màn hình B (PRE_REGISTERED_VIEW) tải xong qua AJAX
   * để ghi nhận chính xác `previousCourseCount` trước khi bấm sang Màn hình C.
   * @param {number} [timeoutMs]
   * @returns {Promise<number>}
   */
  waitForPreRegisteredCoursesStable(timeoutMs = 8000) {
    return new Promise((resolve) => {
      let settled = false;
      let mainTimer = null;
      let quietTimer = null;

      const finish = (count) => {
        if (settled) return;
        settled = true;
        if (mainTimer !== null) window.clearTimeout(mainTimer);
        if (quietTimer !== null) window.clearTimeout(quietTimer);
        observer.disconnect();
        resolve(count);
      };

      const evaluate = () => {
        if (settled) return;
        if (this.detectSessionExpired() || this.detectServerError().isError) {
          finish(0);
          return;
        }
        if (isLoadingMaskVisible()) {
          if (quietTimer !== null) {
            window.clearTimeout(quietTimer);
            quietTimer = null;
          }
          return;
        }

        const count = this.readCurrentCoursesSync(PAGE_STAGES.PRE_REGISTERED_VIEW).length;
        if (quietTimer !== null) {
          window.clearTimeout(quietTimer);
        }
        // Nếu đã có thẻ môn thì chờ ngắn 250ms để các thẻ còn lại hoàn tất; nếu 0 môn thì chờ ổn định 600ms
        quietTimer = window.setTimeout(() => {
          if (settled || isLoadingMaskVisible()) return;
          finish(this.readCurrentCoursesSync(PAGE_STAGES.PRE_REGISTERED_VIEW).length);
        }, count > 0 ? 250 : 600);
      };

      const observer = new MutationObserver(() => evaluate());
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true,
      });

      mainTimer = window.setTimeout(() => {
        finish(this.readCurrentCoursesSync(PAGE_STAGES.PRE_REGISTERED_VIEW).length);
      }, timeoutMs);

      evaluate();
    });
  }

  /**
   * Chờ nội dung Phiếu đăng ký (`#divKetQuaDangKyResponse`) trên Màn hình C tải xong qua AJAX.
   * - Chờ mọi lớp phủ loading ẩn hẳn.
   * - Dùng MutationObserver chờ có ít nhất 1 thẻ `div.panel.panel-default`, HOẶC (chỉ khi
   *   `previousCourseCount === 0`) thấy thông báo rõ ràng chưa đăng ký môn nào / DOM ổn định ~600ms.
   * - Nếu `previousCourseCount > 0` mà hết timeout vẫn chỉ có 0 thẻ môn -> trả về `UNCERTAIN`.
   *
   * @param {{ previousCourseCount?: number, timeoutMs?: number, quietMs?: number }} [options]
   */
  waitForRegisteredCoursesReady(options = {}) {
    const previousCourseCount = Math.max(0, Number(options.previousCourseCount) || 0);
    const timeoutMs = Math.max(2000, Number(options.timeoutMs) || 12000);
    const quietMs = Math.max(300, Number(options.quietMs) || 600);

    return new Promise((resolve) => {
      let settled = false;
      let mainTimer = null;
      let settleTimer = null;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (mainTimer !== null) window.clearTimeout(mainTimer);
        if (settleTimer !== null) window.clearTimeout(settleTimer);
        observer.disconnect();
        resolve(result);
      };

      const clearSettleTimer = () => {
        if (settleTimer !== null) {
          window.clearTimeout(settleTimer);
          settleTimer = null;
        }
      };

      const hasExplicitEmptyNotice = (container) => {
        if (!container) return false;
        const txt = normalizeText(container.textContent).toLowerCase();
        return (
          txt.includes('chưa đăng ký môn') ||
          txt.includes('chưa có môn học') ||
          txt.includes('không có môn học nào') ||
          txt.includes('danh sách đăng ký trống')
        );
      };

      const evaluate = () => {
        if (settled) return;

        if (this.detectSessionExpired()) {
          finish({
            ready: false,
            status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
            count: 0,
            message: 'Phiên đăng nhập SSO hết hạn trong lúc chờ tải Phiếu đăng ký trên Màn hình C.',
          });
          return;
        }

        const serverErr = this.detectServerError();
        if (serverErr.isError) {
          finish({
            ready: false,
            status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
            transientServerError: true,
            count: 0,
            message: serverErr.reason,
          });
          return;
        }

        const regContainer = document.querySelector('#divKetQuaDangKyResponse');
        const loading = isLoadingMaskVisible();
        if (!regContainer || !isElementVisible(regContainer) || loading) {
          clearSettleTimer();
          return;
        }

        const cards = this.readCurrentCoursesSync(PAGE_STAGES.ADJUSTMENT_VIEW);
        if (cards.length > 0) {
          // Đã có thẻ môn: chờ thêm nhịp ngắn để toàn bộ thẻ AJAX render xong rồi chốt
          const delay = previousCourseCount > 0 && cards.length >= previousCourseCount ? 180 : 350;
          clearSettleTimer();
          settleTimer = window.setTimeout(() => {
            if (settled || isLoadingMaskVisible()) return;
            const finalCount = this.readCurrentCoursesSync(PAGE_STAGES.ADJUSTMENT_VIEW).length;
            if (finalCount > 0) {
              finish({
                ready: true,
                status: ADAPTER_ACTION_RESULTS.SUCCESS,
                count: finalCount,
                message: `Phiếu đăng ký trên Màn hình C đã tải xong ${finalCount} môn học.`,
              });
            }
          }, delay);
          return;
        }

        // cards.length === 0: CHỈ chấp nhận 0 môn khi trước đó Màn hình B cũng có 0 môn
        if (previousCourseCount === 0) {
          const explicitEmpty = hasExplicitEmptyNotice(regContainer);
          clearSettleTimer();
          settleTimer = window.setTimeout(() => {
            if (settled || isLoadingMaskVisible()) return;
            const finalCount = this.readCurrentCoursesSync(PAGE_STAGES.ADJUSTMENT_VIEW).length;
            finish({
              ready: true,
              status: ADAPTER_ACTION_RESULTS.SUCCESS,
              count: finalCount,
              message: finalCount > 0
                ? `Phiếu đăng ký trên Màn hình C đã tải xong ${finalCount} môn học.`
                : 'Phiếu đăng ký trên Màn hình C đã ổn định (0 môn đăng ký).',
            });
          }, explicitEmpty ? 200 : quietMs);
        }
      };

      const observer = new MutationObserver(() => evaluate());
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true,
      });

      mainTimer = window.setTimeout(() => {
        if (settled) return;
        const loading = isLoadingMaskVisible();
        const finalCount = this.readCurrentCoursesSync(PAGE_STAGES.ADJUSTMENT_VIEW).length;

        if (!loading && finalCount > 0) {
          finish({
            ready: true,
            status: ADAPTER_ACTION_RESULTS.SUCCESS,
            count: finalCount,
            message: `Phiếu đăng ký trên Màn hình C đã tải xong ${finalCount} môn học.`,
          });
          return;
        }

        if (previousCourseCount > 0 && finalCount === 0) {
          finish({
            ready: false,
            status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
            count: 0,
            message: `Phiếu đăng ký trên Màn hình C chưa tải xong dữ liệu môn học (trước đó Màn hình B có ${previousCourseCount} môn).`,
          });
          return;
        }

        if (loading) {
          finish({
            ready: false,
            status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
            count: 0,
            message: 'Phiếu đăng ký trên Màn hình C vẫn đang tải dữ liệu (loading spinner chưa tắt sau thời gian chờ).',
          });
          return;
        }

        finish({
          ready: true,
          status: ADAPTER_ACTION_RESULTS.SUCCESS,
          count: 0,
          message: 'Phiếu đăng ký trên Màn hình C đã ổn định (0 môn đăng ký).',
        });
      }, timeoutMs);

      evaluate();
    });
  }

  /**
   * Điều hướng tuần tự Màn hình A (`PERIOD_LIST`) -> Màn hình B (`PRE_REGISTERED_VIEW`)
   * -> Màn hình C (`ADJUSTMENT_VIEW`) trên `/dkmh/dangKyMonHocForm.action`.
   * @param {string} [periodCode]
   * @param {{ timeoutMs?: number }} [options]
   */
  async navigateToAdjustmentView(periodCode = '', options = {}) {
    const timeoutMs = options.timeoutMs ?? 12000;
    let status = this.inspectPageReadySync();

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
      const regReady = await this.waitForRegisteredCoursesReady({
        previousCourseCount: 0,
        timeoutMs,
      });
      if (!regReady.ready) {
        return {
          success: false,
          status: regReady.status || ADAPTER_ACTION_RESULTS.UNCERTAIN,
          stage: PAGE_STAGES.ADJUSTMENT_VIEW,
          transientServerError: Boolean(regReady.transientServerError),
          message: regReady.message,
        };
      }
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        stage: PAGE_STAGES.ADJUSTMENT_VIEW,
        message: `Đã ở sẵn màn hình Đăng ký / Hiệu chỉnh (Đợt ${status.periodCode || 'không rõ'}, ${regReady.count} môn).`,
      };
    }

    let previousCourseCount = 0;

    // === Bước A -> B: Chọn đúng dòng đợt đăng ký trong `#div-DanhSachHocKy` ===
    if (status.stage === PAGE_STAGES.PERIOD_LIST) {
      const rows = Array.from(
        document.querySelectorAll('#div-DanhSachHocKy tr[onclick*="ketQuaDangKyView"], tr[onclick*="ketQuaDangKyView"]'),
      ).filter((r) => isElementVisible(r));

      const desired = normalizeText(periodCode).toUpperCase();
      let targetRow = null;

      if (desired) {
        targetRow = rows.find((row) => {
          const cells = getDirectCells(row);
          return normalizeText(cells[1]?.textContent).toUpperCase() === desired;
        }) || rows.find((row) => {
          const cells = getDirectCells(row);
          return normalizeText(cells[1]?.textContent).toUpperCase().includes(desired);
        }) || rows.find((row) => normalizeText(row.textContent).toUpperCase().includes(desired));
      } else {
        targetRow = rows[0] || null;
      }

      if (!targetRow) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
          stage: PAGE_STAGES.PERIOD_LIST,
          message: `Không tìm thấy đợt đăng ký khớp "${periodCode || '(dòng đầu tiên)'}" trong bảng Danh sách đợt.`,
        };
      }

      targetRow.click();

      const waitAB = await waitForDomCondition(
        document.body,
        () => {
          const next = this.inspectPageReadySync();
          if (next.stage === PAGE_STAGES.SESSION_EXPIRED) return { kind: 'SESSION_EXPIRED', next };
          if (next.stage === PAGE_STAGES.SERVER_ERROR) return { kind: 'SERVER_ERROR', next };
          if (
            !isLoadingMaskVisible() &&
            (next.stage === PAGE_STAGES.PRE_REGISTERED_VIEW || next.stage === PAGE_STAGES.ADJUSTMENT_VIEW)
          ) {
            return { kind: 'READY', next };
          }
          return null;
        },
        timeoutMs,
      );

      if (waitAB.timedOut || !waitAB.value) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
          stage: PAGE_STAGES.PERIOD_LIST,
          message: 'Hết thời gian chờ chuyển từ Danh sách đợt sang Bảng xếp sẵn trên MyBK.',
        };
      }

      if (waitAB.value.kind === 'SESSION_EXPIRED') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
          stage: PAGE_STAGES.SESSION_EXPIRED,
          message: waitAB.value.next.reason,
        };
      }

      if (waitAB.value.kind === 'SERVER_ERROR') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
          stage: PAGE_STAGES.SERVER_ERROR,
          transientServerError: true,
          message: waitAB.value.next.reason,
        };
      }

      status = waitAB.value.next;
      if (status.stage === PAGE_STAGES.ADJUSTMENT_VIEW) {
        const regReady = await this.waitForRegisteredCoursesReady({
          previousCourseCount: 0,
          timeoutMs,
        });
        if (!regReady.ready) {
          return {
            success: false,
            status: regReady.status || ADAPTER_ACTION_RESULTS.UNCERTAIN,
            stage: PAGE_STAGES.ADJUSTMENT_VIEW,
            transientServerError: Boolean(regReady.transientServerError),
            message: regReady.message,
          };
        }
        return {
          success: true,
          status: ADAPTER_ACTION_RESULTS.SUCCESS,
          stage: PAGE_STAGES.ADJUSTMENT_VIEW,
          message: `Đã mở thẳng màn hình Đăng ký / Hiệu chỉnh (Đợt ${status.periodCode || 'không rõ'}, ${regReady.count} môn).`,
        };
      }

      // Đợi bảng xếp sẵn trên Màn hình B tải xong AJAX trước khi đếm số môn
      previousCourseCount = await this.waitForPreRegisteredCoursesStable(Math.min(8000, timeoutMs));
    }

    // === Bước B -> C: Bấm nút "ĐĂNG KÝ/ HIỆU CHỈNH" ===
    if (status.stage === PAGE_STAGES.PRE_REGISTERED_VIEW) {
      if (previousCourseCount === 0) {
        previousCourseCount = await this.waitForPreRegisteredCoursesStable(Math.min(4000, timeoutMs));
      }

      const btnGoAdj = this.findGoAdjustmentButton();
      if (!btnGoAdj) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.FAILED,
          stage: PAGE_STAGES.PRE_REGISTERED_VIEW,
          message: 'Không tìm thấy nút "ĐĂNG KÝ/ HIỆU CHỈNH" trên màn hình Bảng xếp sẵn.',
        };
      }

      btnGoAdj.click();

      // Bước 1: Chờ khung Màn hình C (`#txtMSMHSearch` và `#divKetQuaDangKyResponse`) hiển thị
      const waitBC = await waitForDomCondition(
        document.body,
        () => {
          const next = this.inspectPageReadySync();
          if (next.stage === PAGE_STAGES.SESSION_EXPIRED) return { kind: 'SESSION_EXPIRED', next };
          if (next.stage === PAGE_STAGES.SERVER_ERROR) return { kind: 'SERVER_ERROR', next };
          const searchEl = document.querySelector('#txtMSMHSearch');
          const regEl = document.querySelector('#divKetQuaDangKyResponse');
          if (
            next.stage === PAGE_STAGES.ADJUSTMENT_VIEW &&
            searchEl && isElementVisible(searchEl) &&
            regEl && isElementVisible(regEl)
          ) {
            return { kind: 'ADJUSTMENT_SHELL', next };
          }
          return null;
        },
        timeoutMs,
      );

      if (waitBC.timedOut || !waitBC.value) {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
          stage: PAGE_STAGES.PRE_REGISTERED_VIEW,
          message: 'Hết thời gian chờ chuyển sang màn hình Đăng ký / Hiệu chỉnh (Màn hình C).',
        };
      }

      if (waitBC.value.kind === 'SESSION_EXPIRED') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
          stage: PAGE_STAGES.SESSION_EXPIRED,
          message: waitBC.value.next.reason,
        };
      }

      if (waitBC.value.kind === 'SERVER_ERROR') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
          stage: PAGE_STAGES.SERVER_ERROR,
          transientServerError: true,
          message: waitBC.value.next.reason,
        };
      }

      // Bước 2 (BẮT BUỘC): Chờ ổn định dữ liệu Phiếu đăng ký bên trong `#divKetQuaDangKyResponse`
      const regReady = await this.waitForRegisteredCoursesReady({
        previousCourseCount,
        timeoutMs,
      });

      if (!regReady.ready) {
        return {
          success: false,
          status: regReady.status || ADAPTER_ACTION_RESULTS.UNCERTAIN,
          stage: PAGE_STAGES.ADJUSTMENT_VIEW,
          transientServerError: Boolean(regReady.transientServerError),
          message: regReady.message,
        };
      }

      const finalReady = this.inspectPageReadySync();
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        stage: PAGE_STAGES.ADJUSTMENT_VIEW,
        message: `Đã điều hướng thành công tới Màn hình C (Đợt ${finalReady.periodCode || 'không rõ'}, tải xong ${regReady.count} môn).`,
      };
    }

    return {
      success: false,
      status: ADAPTER_ACTION_RESULTS.FAILED,
      stage: status.stage,
      message: `Không thể điều hướng tới Màn hình C từ trạng thái ${status.stage}.`,
    };
  }

  /**
   * Phân tích một thẻ môn học `div.panel.panel-default` trong Phiếu đăng ký (`05-phieu-dang-ky.html`)
   * hoặc Bảng xếp sẵn (`03-bang-xep-san.html`).
   * @param {Element} cardEl
   */
  parseRegisteredCourseCard(cardEl) {
    const headingRow = cardEl.querySelector('.panel-heading h4.panel-title .row');
    const headingTitleEl =
      headingRow?.querySelector(':scope > .col-md-8') ||
      cardEl.querySelector('.panel-heading h4.panel-title .col-md-8') ||
      cardEl.querySelector('.panel-heading h4.panel-title');
    if (!headingTitleEl) return null;

    const parsedHeading = parseCourseHeading(headingTitleEl.textContent);
    if (!parsedHeading.courseCode) return null;

    // Đối chiếu từ 03-bang-xep-san.html & 05-phieu-dang-ky.html:
    // Trong .panel-heading h4.panel-title .row:
    //   col[0] (.col-md-1) = STT
    //   col[1] (.col-md-8) = Mã môn - Tên môn
    //   col[2] (.col-md-1) = Số tín chỉ (VD: "3.0", "4.0") -> nằm ngay sau .col-md-8!
    let creditsEl = null;
    if (headingTitleEl.classList.contains('col-md-8') && headingTitleEl.nextElementSibling?.classList.contains('col-md-1')) {
      creditsEl = headingTitleEl.nextElementSibling;
    } else if (headingRow) {
      const colMd1List = Array.from(headingRow.children).filter((el) => el.classList.contains('col-md-1'));
      if (colMd1List.length >= 2) {
        creditsEl = colMd1List[1];
      }
    }
    const creditsMatch = /(\d+(?:[.,]\d+)?)/.exec(normalizeText(creditsEl?.textContent));
    const credits = creditsMatch ? Number(creditsMatch[1].replace(',', '.')) : 0;

    // Tìm hàng dữ liệu chính (9 cột td.item_list, trong đó [0]=Nhóm lớp, [1]=DK/Sĩ số, [7]=Sĩ số LT)
    const bodyEl = cardEl.querySelector('.panel-body');
    if (!bodyEl) return null;

    const allRows = Array.from(bodyEl.querySelectorAll('tr'));
    let infoCells = null;
    for (const tr of allRows) {
      // Bỏ qua các hàng thuộc bảng lịch học lồng bên trong
      if (tr.closest('table.table')) continue;
      const cells = getDirectCells(tr);
      if (cells.length >= 8 && cells[0].classList.contains('item_list')) {
        infoCells = cells;
        break;
      }
    }

    if (!infoCells) return null;

    const groupCode = normalizeText(infoCells[0].textContent);
    const { enrolledCount, maxSlots, availableSlots } = parseSlotRatio(infoCells[1].textContent);
    const language = normalizeText(infoCells[2].textContent);
    const theoryGroup = normalizeText(infoCells[3].textContent);
    const lecturer = normalizeText(infoCells[4].textContent);
    const labGroup = normalizeText(infoCells[5].textContent);
    const labLecturer = normalizeText(infoCells[6].textContent);
    const theoryMaxRaw = normalizeText(infoCells[7].textContent);
    const theoryMaxNum = Number(theoryMaxRaw);

    const schedules = parseNestedScheduleTable(bodyEl);

    return {
      courseCode: parsedHeading.courseCode,
      courseName: parsedHeading.courseName,
      credits: Number.isFinite(credits) ? credits : 0,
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
   * Tìm toàn bộ thẻ `div.panel.panel-default` đang hiển thị trong `#divKetQuaDangKyResponse` khớp mã môn.
   * @param {string} courseCode
   * @returns {Element[]}
   */
  findAllRegisteredCourseCards(courseCode) {
    const cleanCode = normalizeText(courseCode).toUpperCase();
    const container = document.querySelector('#divKetQuaDangKyResponse');
    if (!container || !isElementVisible(container)) return [];

    const cards = Array.from(container.querySelectorAll('div.panel.panel-default')).filter((el) =>
      isElementVisible(el),
    );
    return cards.filter((card) => {
      const parsed = this.parseRegisteredCourseCard(card);
      return Boolean(parsed && parsed.courseCode === cleanCode);
    });
  }

  /**
   * Tìm thẻ `div.panel.panel-default` đầu tiên trong Phiếu đăng ký tương ứng với mã môn học.
   * @param {string} courseCode
   * @returns {Element | null}
   */
  findRegisteredCourseCard(courseCode) {
    return this.findAllRegisteredCourseCards(courseCode)[0] || null;
  }

  /**
   * Đọc danh sách môn học đã đăng ký hiện tại từ DOM thật
   * (hỗ trợ Màn hình C `#divKetQuaDangKyResponse` và Màn hình B bảng xếp sẵn).
   * Tự chờ ngắn nếu loading spinner đang hiển thị để tránh đọc nửa chừng khi AJAX đang cập nhật.
   */
  async getCurrentCourses() {
    if (isLoadingMaskVisible()) {
      await waitForDomCondition(document.body, () => !isLoadingMaskVisible(), 6000);
    }

    const readiness = this.inspectPageReadySync();
    if (!readiness.ready) return [];

    let courses = this.readCurrentCoursesSync(readiness.stage);
    if (readiness.stage === PAGE_STAGES.ADJUSTMENT_VIEW && courses.length === 0) {
      await this.waitForRegisteredCoursesReady({
        previousCourseCount: 0,
        timeoutMs: 3500,
        quietMs: 600,
      });
      courses = this.readCurrentCoursesSync(PAGE_STAGES.ADJUSTMENT_VIEW);
    }

    return courses;
  }

  /**
   * Phân tích bảng danh sách nhóm lớp mở (`table.gridTable` trong `div[id^="divTKBMonHoc"]`)
   * ở kết quả tìm kiếm Bước 2 (`04-tim-kiem.html`).
   * @param {Element} tkbDiv
   */
  parseSearchGroupsFromPanel(tkbDiv) {
    const titleEl = tkbDiv.querySelector('.panel-heading h4.panel-title');
    const parsedHeading = parseCourseHeading(titleEl?.textContent || '');
    const gridTable = tkbDiv.querySelector('table.gridTable, table[id^="tkbLT"]');
    if (!gridTable) {
      return {
        courseCode: parsedHeading.courseCode,
        courseName: parsedHeading.courseName,
        groups: [],
      };
    }

    const tbody = gridTable.querySelector('tbody') || gridTable;
    const rows = Array.from(tbody.children).filter((el) => el.tagName === 'TR');
    const groups = [];

    for (let i = 0; i < rows.length; i += 1) {
      const tr = rows[i];
      const cells = getDirectCells(tr);
      if (cells.length < 8 || !cells[0].classList.contains('item_list')) {
        continue;
      }

      const groupCode = normalizeText(cells[0].textContent);
      // CỘT [1] LÀ DK/ Sĩ số — TUYỆT ĐỐI KHÔNG DÙNG CỘT [7] (Sĩ số LT)
      const { enrolledCount, maxSlots, availableSlots } = parseSlotRatio(cells[1].textContent);
      const language = normalizeText(cells[2].textContent);
      const theoryGroup = normalizeText(cells[3].textContent);
      const lecturer = normalizeText(cells[4].textContent);
      const labGroup = normalizeText(cells[5].textContent);
      const labLecturer = normalizeText(cells[6].textContent);
      const theoryMaxRaw = normalizeText(cells[7].textContent);
      const theoryMaxNum = Number(theoryMaxRaw);
      const actionCell = cells[8] || null;

      // Bắt nút Chọn bằng thuộc tính onclick (tránh lỗi Unicode NFD "Cho\u0323n")
      const selectButton = actionCell?.querySelector('button[onclick*="dangKyNhomLopMonHoc"]') || null;
      const isSelectable = Boolean(selectButton) && !selectButton.disabled && availableSlots > 0;

      // Hàng kế tiếp chứa bảng lịch học lồng nhau (`table.table`)
      const nextRow = rows[i + 1] || null;
      const schedules = nextRow ? parseNestedScheduleTable(nextRow) : [];

      groups.push({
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
        isSelectable,
        _selectButton: selectButton,
      });
    }

    return {
      courseCode: parsedHeading.courseCode,
      courseName: parsedHeading.courseName,
      groups,
    };
  }

  /**
   * Tìm `div[id^="divTKBMonHoc"]` đang hiển thị khớp CHÍNH XÁC mã môn `cleanCode` trong vùng tìm kiếm.
   * @param {Element | null} responseArea
   * @param {string} cleanCode
   */
  findExpandedSearchPanel(responseArea, cleanCode) {
    if (!responseArea) return null;
    const panels = Array.from(responseArea.querySelectorAll('div[id^="divTKBMonHoc"]'));
    for (const panel of panels) {
      if (!isElementVisible(panel)) continue;
      const gridTable = panel.querySelector('table.gridTable, table[id^="tkbLT"]');
      if (!gridTable) continue;
      const titleText = normalizeText(panel.querySelector('.panel-heading h4.panel-title')?.textContent);
      const parsed = parseCourseHeading(titleText);
      if (parsed.courseCode === cleanCode) {
        return panel;
      }
    }
    return null;
  }

  /**
   * Tìm dòng/phần tử có thể bấm (Bước 1 -> Bước 2) khớp chính xác mã môn `cleanCode`
   * bên ngoài các bảng `div[id^="divTKBMonHoc"]`.
   * @param {Element | null} responseArea
   * @param {string} cleanCode
   * @returns {Element | null}
   */
  findStep1CourseClickTarget(responseArea, cleanCode) {
    if (!responseArea) return null;
    const codeBoundaryRe = new RegExp(`(^|[^A-Z0-9])${cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Z0-9]|$)`, 'i');

    const candidates = Array.from(
      responseArea.querySelectorAll('tr[onclick], a[onclick], a[href^="javascript:"], td[onclick], tr'),
    ).filter((el) => {
      if (!isElementVisible(el)) return false;
      if (el.closest('div[id^="divTKBMonHoc"]')) return false;
      const txt = normalizeText(el.textContent).toUpperCase();
      return codeBoundaryRe.test(txt);
    });

    if (candidates.length === 0) return null;
    return (
      candidates.find((el) => el.hasAttribute('onclick') && el.tagName === 'TR') ||
      candidates.find((el) => el.hasAttribute('onclick') || el.tagName === 'A') ||
      candidates[0]
    );
  }

  /**
   * Lấy vùng chứa kết quả tìm kiếm mới nhất (tránh tham chiếu DOM cũ khi AJAX thay thế node).
   * @returns {Element | null}
   */
  getSearchResponseArea() {
    return (
      document.querySelector('#divMonHocMoLopResponse') ||
      document.querySelector('#divMonHocDangKyListResponse')
    );
  }

  /**
   * Thực hiện luồng tìm kiếm 2 bước có đồng bộ AJAX chặt chẽ:
   * 1) Chờ tắt loading cũ -> chụp dấu vết DOM trước khi bấm -> nhập mã môn -> bấm `#btnMSMHSearch`.
   * 2) Chờ phản hồi AJAX thực sự của đúng mã môn `courseCode` (bỏ qua placeholder mặc định chưa cập nhật
   *    và bỏ qua phản hồi đến trễ của mã môn khác).
   * 3) Nếu kết quả ở dạng dòng Bước 1 -> bấm mở rộng đúng dòng khớp `courseCode` và chờ `div[id^="divTKBMonHoc"] table.gridTable`.
   *
   * @param {string} courseCode
   * @param {string[]} preferredGroups
   * @param {{ minAvailableSlots?: number, timeoutMs?: number, includeButtons?: boolean }} [options]
   */
  async checkTargetAvailability(courseCode, preferredGroups = [], options = {}) {
    const cleanCode = normalizeText(courseCode).toUpperCase();
    const minAvailableSlots = options.minAvailableSlots ?? 1;
    const timeoutMs = options.timeoutMs ?? 12000;

    if (!cleanCode) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: '',
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Mã môn học tìm kiếm không được để trống (tránh tải toàn bộ danh sách môn rất nặng).',
        transientServerError: false,
      };
    }

    // 1. Chờ toàn bộ loading spinner hiện tại ẩn hoàn toàn trước khi bắt đầu lượt tìm mới
    if (isLoadingMaskVisible()) {
      await waitForDomCondition(document.body, () => !isLoadingMaskVisible(), Math.min(6000, timeoutMs));
    }

    const readiness = this.inspectPageReadySync();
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
        message: `Cần ở Màn hình C (Đăng ký / Hiệu chỉnh) để tìm kiếm môn (hiện tại: ${readiness.stage}).`,
        transientServerError: false,
      };
    }

    const searchInput = document.querySelector('#txtMSMHSearch');
    const searchBtn = document.querySelector('#btnMSMHSearch');
    const searchListWrapper = document.querySelector('#divMonHocDangKyListResponse') || document.querySelector('#divDanhSachMH');
    const initialResponseArea = this.getSearchResponseArea();

    if (!searchInput || !searchBtn || !initialResponseArea) {
      return {
        ok: false,
        status: 'FAILED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Không tìm thấy khung tìm kiếm (#txtMSMHSearch / #btnMSMHSearch / #divMonHocMoLopResponse).',
        transientServerError: false,
      };
    }

    // 2. Chụp dấu vết nội dung cũ của `#divMonHocMoLopResponse` trước khi bấm tìm kiếm
    const prevAreaNode = initialResponseArea;
    const prevFirstChild = prevAreaNode.firstElementChild || null;
    const prevText = normalizeText(prevAreaNode.textContent);
    const prevHadTargetCode = prevText.toUpperCase().includes(cleanCode);
    const prevWasDefaultPlaceholder =
      prevText.toLowerCase().includes('chưa tìm kiếm') ||
      prevText.toLowerCase().includes('hiện không được mở cho đăng ký');

    const step1Result = await new Promise((resolve) => {
      let settled = false;
      let mainTimer = null;
      let notFoundTimer = null;
      let sawLoadingStart = false;
      let sawLoadingEnd = false;
      let sawSearchBoxMutation = false;

      const clearNotFoundTimer = () => {
        if (notFoundTimer !== null) {
          window.clearTimeout(notFoundTimer);
          notFoundTimer = null;
        }
      };

      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (mainTimer !== null) window.clearTimeout(mainTimer);
        clearNotFoundTimer();
        observer.disconnect();
        resolve(value);
      };

      const evaluate = () => {
        if (settled) return;

        if (this.detectSessionExpired()) {
          finish({ kind: 'SESSION_EXPIRED' });
          return;
        }
        if (this.detectServerError().isError) {
          finish({ kind: 'SERVER_ERROR' });
          return;
        }

        const loadingNow = isLoadingMaskVisible();
        if (loadingNow) {
          sawLoadingStart = true;
          clearNotFoundTimer();
          return;
        }
        if (sawLoadingStart) {
          sawLoadingEnd = true;
        }

        const curArea = this.getSearchResponseArea();
        if (!curArea) return;

        const curText = normalizeText(curArea.textContent);
        const curLower = curText.toLowerCase();
        const nodeReplaced = curArea !== prevAreaNode || curArea.firstElementChild !== prevFirstChild;
        const textChanged = curText !== prevText;
        const ajaxResponseArrived = sawLoadingEnd || nodeReplaced || textChanged || sawSearchBoxMutation;

        // Chưa ghi nhận bất kỳ chu kỳ loading hay thay đổi DOM nào kể từ lúc bấm -> tiếp tục chờ AJAX
        if (!ajaxResponseArrived) {
          return;
        }

        // Ưu tiên 1: Bảng lớp mở `div[id^="divTKBMonHoc"]` khớp CHÍNH XÁC `cleanCode`
        const expandedPanel = this.findExpandedSearchPanel(curArea, cleanCode);
        if (expandedPanel && (sawLoadingEnd || nodeReplaced || textChanged || !prevHadTargetCode)) {
          finish({ kind: 'EXPANDED', panel: expandedPanel });
          return;
        }

        // Ưu tiên 2: Dòng kết quả Bước 1 khớp CHÍNH XÁC `cleanCode` (loại trừ phản hồi đến trễ của môn khác)
        const isNotFoundText =
          curLower.includes('hiện không được mở cho đăng ký') ||
          curLower.includes('không tìm thấy môn học');

        if (!isNotFoundText) {
          const step1Target = this.findStep1CourseClickTarget(curArea, cleanCode);
          if (step1Target && (sawLoadingEnd || nodeReplaced || textChanged || !prevHadTargetCode)) {
            finish({ kind: 'STEP1_ROWS', target: step1Target });
            return;
          }
          // DOM vừa đổi nhưng lại chứa mã môn KHÁC (phản hồi đến trễ của lượt trước) -> tiếp tục chờ
          clearNotFoundTimer();
          return;
        }

        // Ưu tiên 3: Chỉ kết luận NOT_FOUND khi đã thực sự có phản hồi AJAX mới (không phải placeholder ban đầu)
        const confirmedFreshNotFound =
          sawLoadingEnd ||
          nodeReplaced ||
          (textChanged && !prevWasDefaultPlaceholder) ||
          sawSearchBoxMutation;

        if (confirmedFreshNotFound) {
          clearNotFoundTimer();
          notFoundTimer = window.setTimeout(() => {
            if (settled || isLoadingMaskVisible()) return;
            const latestArea = this.getSearchResponseArea();
            if (!latestArea) return;
            // Kiểm tra lại lần cuối phòng trường hợp kết quả thật vừa kịp đổ về
            const latestExpanded = this.findExpandedSearchPanel(latestArea, cleanCode);
            if (latestExpanded) {
              finish({ kind: 'EXPANDED', panel: latestExpanded });
              return;
            }
            const latestTarget = this.findStep1CourseClickTarget(latestArea, cleanCode);
            if (latestTarget) {
              finish({ kind: 'STEP1_ROWS', target: latestTarget });
              return;
            }
            const latestLower = normalizeText(latestArea.textContent).toLowerCase();
            if (
              latestLower.includes('hiện không được mở cho đăng ký') ||
              latestLower.includes('không tìm thấy môn học')
            ) {
              finish({ kind: 'NOT_FOUND', text: normalizeText(latestArea.textContent) });
            }
          }, 450);
        }
      };

      const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (
            searchListWrapper &&
            (m.target === searchListWrapper || searchListWrapper.contains(m.target))
          ) {
            sawSearchBoxMutation = true;
            break;
          }
        }
        evaluate();
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true,
      });

      mainTimer = window.setTimeout(() => {
        if (settled) return;
        const latestArea = this.getSearchResponseArea();
        if (!isLoadingMaskVisible() && latestArea) {
          const latestExpanded = this.findExpandedSearchPanel(latestArea, cleanCode);
          if (latestExpanded && (sawLoadingEnd || sawSearchBoxMutation || !prevHadTargetCode)) {
            finish({ kind: 'EXPANDED', panel: latestExpanded });
            return;
          }
          const latestTarget = this.findStep1CourseClickTarget(latestArea, cleanCode);
          if (latestTarget && (sawLoadingEnd || sawSearchBoxMutation || !prevHadTargetCode)) {
            finish({ kind: 'STEP1_ROWS', target: latestTarget });
            return;
          }
        }
        finish({ kind: 'TIMEOUT' });
      }, timeoutMs);

      // Gắn observer XONG mới điền mã môn và bấm nút Tìm kiếm để không bỏ lỡ bất kỳ mutation/spinner nào
      searchInput.value = cleanCode;
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchInput.dispatchEvent(new Event('change', { bubbles: true }));
      searchBtn.click();
    });

    if (step1Result.kind === 'TIMEOUT') {
      return {
        ok: false,
        status: 'UNCERTAIN',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Hết thời gian chờ (${timeoutMs}ms) phản hồi tìm kiếm cho đúng môn ${cleanCode} trên MyBK.`,
        transientServerError: false,
      };
    }

    if (step1Result.kind === 'SESSION_EXPIRED') {
      return {
        ok: false,
        status: 'SESSION_EXPIRED',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: 'Phiên SSO hết hạn trong lúc tìm kiếm môn học.',
        transientServerError: false,
      };
    }

    if (step1Result.kind === 'SERVER_ERROR') {
      return {
        ok: false,
        status: 'SERVER_ERROR',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Lỗi máy chủ khi tìm kiếm môn ${cleanCode}.`,
        transientServerError: true,
      };
    }

    if (step1Result.kind === 'NOT_FOUND') {
      return {
        ok: false,
        status: 'NOT_FOUND',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Môn ${cleanCode} hiện không được mở cho đăng ký hoặc không tìm thấy.`,
        transientServerError: false,
      };
    }

    // === BƯỚC 2: Nếu bảng nhóm lớp `div[id^="divTKBMonHoc"]` chưa xổ ra, bấm dòng môn học Bước 1 ===
    const curResponseArea = this.getSearchResponseArea();
    let expandedPanel = step1Result.kind === 'EXPANDED'
      ? step1Result.panel
      : this.findExpandedSearchPanel(curResponseArea, cleanCode);

    if (!expandedPanel) {
      const step1ClickTarget =
        (step1Result.target && step1Result.target.isConnected ? step1Result.target : null) ||
        this.findStep1CourseClickTarget(curResponseArea, cleanCode);

      if (!step1ClickTarget) {
        return {
          ok: false,
          status: 'UNCERTAIN',
          courseCode: cleanCode,
          courseName: null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: `Không tìm thấy dòng môn học ${cleanCode} có thể bấm mở rộng danh sách lớp (Bước 1).`,
          transientServerError: false,
        };
      }

      // Chờ tắt loading (nếu có) rồi bấm mở rộng dòng đúng mã môn
      if (isLoadingMaskVisible()) {
        await waitForDomCondition(document.body, () => !isLoadingMaskVisible(), Math.min(4000, timeoutMs));
      }

      step1ClickTarget.click();

      const step2 = await waitForDomCondition(
        document.body,
        () => {
          if (this.detectSessionExpired()) return { kind: 'SESSION_EXPIRED' };
          if (this.detectServerError().isError) return { kind: 'SERVER_ERROR' };
          if (isLoadingMaskVisible()) return null;
          const panel = this.findExpandedSearchPanel(this.getSearchResponseArea(), cleanCode);
          if (panel) return { kind: 'EXPANDED', panel };
          return null;
        },
        timeoutMs,
      );

      if (step2.timedOut || !step2.value) {
        return {
          ok: false,
          status: 'UNCERTAIN',
          courseCode: cleanCode,
          courseName: null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: `Hết thời gian chờ xổ danh sách nhóm lớp mở cho môn ${cleanCode} (Bước 2).`,
          transientServerError: false,
        };
      }

      if (step2.value.kind === 'SESSION_EXPIRED') {
        return {
          ok: false,
          status: 'SESSION_EXPIRED',
          courseCode: cleanCode,
          courseName: null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: 'Phiên SSO hết hạn khi mở danh sách nhóm lớp.',
          transientServerError: false,
        };
      }

      if (step2.value.kind === 'SERVER_ERROR') {
        return {
          ok: false,
          status: 'SERVER_ERROR',
          courseCode: cleanCode,
          courseName: null,
          allGroups: [],
          matchedGroups: [],
          bestEligibleGroup: null,
          message: `Lỗi máy chủ khi mở danh sách nhóm lớp môn ${cleanCode}.`,
          transientServerError: true,
        };
      }

      expandedPanel = step2.value.panel;
    }

    const parsedPanel = this.parseSearchGroupsFromPanel(expandedPanel);
    if (parsedPanel.courseCode && parsedPanel.courseCode !== cleanCode) {
      return {
        ok: false,
        status: 'UNCERTAIN',
        courseCode: cleanCode,
        courseName: null,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: `Bảng lớp hiển thị là của môn ${parsedPanel.courseCode}, không khớp môn đang tìm ${cleanCode} (tránh đọc nhầm phản hồi trễ).`,
        transientServerError: false,
      };
    }

    const buttonMap = new Map();
    const allGroups = parsedPanel.groups.map((g) => {
      if (g._selectButton) {
        buttonMap.set(g.groupCode.toUpperCase(), g._selectButton);
      }
      const { _selectButton, ...cleanGroup } = g;
      void _selectButton;
      return cleanGroup;
    });

    const normalizedPrefs = (Array.isArray(preferredGroups) ? preferredGroups : [])
      .map((p) => normalizeText(p))
      .filter(Boolean);

    const matchedGroups = normalizedPrefs.length > 0
      ? normalizedPrefs
        .map((pref) => allGroups.find((g) => g.groupCode.toUpperCase() === pref.toUpperCase()))
        .filter(Boolean)
      : [...allGroups];

    const bestEligibleGroup = matchedGroups.find(
      (g) => g.isSelectable && g.availableSlots >= minAvailableSlots,
    ) || null;

    const result = {
      ok: true,
      status: 'FOUND',
      courseCode: cleanCode,
      courseName: parsedPanel.courseName || null,
      allGroups,
      matchedGroups,
      bestEligibleGroup,
      message: bestEligibleGroup
        ? `Tìm thấy ${allGroups.length} nhóm lớp môn ${cleanCode}; nhóm ưu tiên phù hợp nhất: ${bestEligibleGroup.groupCode} (còn ${bestEligibleGroup.availableSlots}/${bestEligibleGroup.maxSlots} chỗ).`
        : `Tìm thấy ${allGroups.length} nhóm lớp môn ${cleanCode}, nhưng chưa có nhóm ưu tiên nào còn >= ${minAvailableSlots} chỗ.`,
      transientServerError: false,
    };

    if (options.includeButtons) {
      result._buttonMap = buttonMap;
    }

    return result;
  }

  /**
   * Phân tích danh sách nhóm lớp bên trong Modal "Đổi nhóm lớp" (`06-popup-chuyen-lop.html`).
   * Xử lý chính xác `rowspan` và thứ tự cột thật:
   * `td[0]`=Nhóm lớp, `td[1]`=Số SV tối đa (`maxSlots`), `td[2]`=Số SV đăng ký (`enrolledCount`),
   * `td[3]`=Thứ, `td[4]`=Tiết, `td[5]`=Phòng, `td[6]`=Hành động (`button[onclick*="hieuChinhKetQuaDangKy"]`).
   * @param {Element} modalTable
   */
  parseSwitchModalGroups(modalTable) {
    const groups = [];
    const tbodies = Array.from(modalTable.querySelectorAll('tbody'));
    const allRows = tbodies.length > 0
      ? tbodies.flatMap((tb) => Array.from(tb.children).filter((el) => el.tagName === 'TR'))
      : Array.from(modalTable.querySelectorAll('tr'));

    let currentGroup = null;

    for (const tr of allRows) {
      if (tr.classList.contains('bg') || tr.querySelector('th')) continue;
      const cells = getDirectCells(tr);

      if (cells.length >= 6) {
        const groupCode = normalizeText(cells[0].textContent);
        const maxSlots = Number.parseInt(normalizeText(cells[1].textContent), 10) || 0;
        const enrolledCount = Number.parseInt(normalizeText(cells[2].textContent), 10) || 0;
        const availableSlots = Math.max(0, maxSlots - enrolledCount);

        const day = normalizeText(cells[3].textContent);
        const periodsText = normalizeText(cells[4].textContent);
        const room = normalizeText(cells[5].textContent);
        const actionCell = cells[6] || null;

        const switchButton = actionCell?.querySelector('button[onclick*="hieuChinhKetQuaDangKy"]') || null;
        const isCurrent = Boolean(actionCell?.querySelector('i.fa-check'));
        const isSelectable = Boolean(switchButton) && !switchButton.disabled && availableSlots > 0;

        currentGroup = {
          groupCode,
          enrolledCount,
          maxSlots,
          availableSlots,
          isCurrent,
          isSelectable,
          switchButton,
          schedules: day || periodsText || room
            ? [{ day, periodsText, periods: parsePeriodsFromText(periodsText), weeksText: '', room }]
            : [],
        };
        groups.push(currentGroup);
      } else if (cells.length === 3 && currentGroup) {
        // Dòng nối tiếp do `rowspan > 1` của cùng nhóm lớp (chỉ có Thứ / Tiết / Phòng)
        const day = normalizeText(cells[0].textContent);
        const periodsText = normalizeText(cells[1].textContent);
        const room = normalizeText(cells[2].textContent);
        if (day || periodsText || room) {
          currentGroup.schedules.push({
            day,
            periodsText,
            periods: parsePeriodsFromText(periodsText),
            weeksText: '',
            room,
          });
        }
      }
    }

    return groups;
  }

  /**
   * Đóng Modal "Đổi nhóm lớp" một cách an toàn nếu đang mở.
   */
  closeSwitchModalIfOpen() {
    const modalBody = document.querySelector('#hieuChinhKetQuaDangKyResponseDiv');
    if (!modalBody || !isElementVisible(modalBody)) return;
    const modalRoot = modalBody.closest('.modal-content, .modal');
    const closeBtn = modalRoot?.querySelector('button[data-dismiss="modal"]');
    if (closeBtn) {
      closeBtn.click();
    }
  }

  /**
   * Thử chuyển nhóm trực tiếp qua nút `label[onclick*="hieuChinhKetQuaDangKyForm"]`
   * và bảng Modal `#tblNhomLopMonHocHieuChinh` (`05-phieu-dang-ky.html` + `06-popup-chuyen-lop.html`).
   *
   * @param {object} coursePlan
   * @param {{ timeoutMs?: number }} [options]
   */
  async trySwitchCourse(coursePlan, options = {}) {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const currentCode = normalizeText(coursePlan?.currentCourseCode).toUpperCase();
    const targetCode = normalizeText(coursePlan?.targetCourseCode || currentCode).toUpperCase();
    const preferredGroups = (Array.isArray(coursePlan?.preferredGroups) ? coursePlan.preferredGroups : [])
      .map((g) => normalizeText(g))
      .filter(Boolean);

    if (targetCode !== currentCode) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Modal Đổi nhóm lớp trên MyBK chỉ hỗ trợ đổi nhóm trong cùng mã môn ${currentCode} (không đổi trực tiếp sang ${targetCode}).`,
      };
    }

    const readiness = this.inspectPageReadySync();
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
        message: `Cần ở Màn hình C để chuyển nhóm (hiện tại: ${readiness.stage}).`,
      };
    }

    const card = this.findRegisteredCourseCard(currentCode);
    if (!card) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Không tìm thấy thẻ môn ${currentCode} trong Phiếu đăng ký (#divKetQuaDangKyResponse).`,
      };
    }

    const switchTrigger = card.querySelector('label[onclick*="hieuChinhKetQuaDangKyForm"]');
    if (!switchTrigger) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không tìm thấy nút Đổi nhóm (label[onclick*="hieuChinhKetQuaDangKyForm"]) trên thẻ môn ${currentCode}.`,
      };
    }

    // 1. Mở Modal Đổi nhóm lớp
    switchTrigger.click();

    const waitModal = await waitForDomCondition(
      document.body,
      () => {
        if (this.detectSessionExpired()) return { kind: 'SESSION_EXPIRED' };
        if (this.detectServerError().isError) return { kind: 'SERVER_ERROR' };
        if (isLoadingMaskVisible()) return null;

        const modalDiv = document.querySelector('#hieuChinhKetQuaDangKyResponseDiv');
        const table = document.querySelector('#tblNhomLopMonHocHieuChinh');
        if (modalDiv && table && isElementVisible(modalDiv) && isElementVisible(table)) {
          const title = normalizeText(modalDiv.querySelector('h3.box-title')?.textContent).toUpperCase();
          if (!title || title.includes(currentCode)) {
            return { kind: 'OPEN', modalDiv, table };
          }
        }
        return null;
      },
      timeoutMs,
    );

    if (waitModal.timedOut || !waitModal.value) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Hết thời gian chờ mở Modal Đổi nhóm lớp (#tblNhomLopMonHocHieuChinh) cho môn ${currentCode}.`,
      };
    }

    if (waitModal.value.kind === 'SESSION_EXPIRED') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: 'Phiên SSO hết hạn khi mở Modal Đổi nhóm lớp.',
      };
    }

    if (waitModal.value.kind === 'SERVER_ERROR') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: `Lỗi máy chủ khi mở Modal Đổi nhóm lớp môn ${currentCode}.`,
      };
    }

    const modalGroups = this.parseSwitchModalGroups(waitModal.value.table);
    const matched = preferredGroups
      .map((pref) => modalGroups.find((g) => g.groupCode.toUpperCase() === pref.toUpperCase()))
      .filter(Boolean);

    if (matched.length === 0) {
      this.closeSwitchModalIfOpen();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Không tìm thấy các nhóm ưu tiên (${preferredGroups.join(', ')}) trong Modal Đổi nhóm lớp môn ${currentCode}.`,
      };
    }

    const candidate = matched.find((g) => g.isSelectable && !g.isCurrent) || null;
    if (!candidate) {
      this.closeSwitchModalIfOpen();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: `Tất cả nhóm ưu tiên (${preferredGroups.join(', ')}) của môn ${currentCode} đã đầy hoặc không có nút Chuyển nhóm.`,
      };
    }

    // 2. Bấm nút "Chuyển nhóm" của nhóm ưu tiên khả dụng đầu tiên
    const prevAlertText = collectVisibleAlertText();
    const expectedGroupUpper = candidate.groupCode.toUpperCase();
    candidate.switchButton.click();

    const waitOutcome = await waitForDomCondition(
      document.body,
      () => {
        if (this.detectSessionExpired()) return { kind: 'SESSION_EXPIRED' };
        if (this.detectServerError().isError) return { kind: 'SERVER_ERROR' };
        if (isLoadingMaskVisible()) return null;

        // Xác minh trực tiếp trên Phiếu đăng ký (#divKetQuaDangKyResponse) xem nhóm đã đổi chưa
        const updatedCard = this.findRegisteredCourseCard(currentCode);
        if (updatedCard) {
          const parsed = this.parseRegisteredCourseCard(updatedCard);
          if (parsed && parsed.groupCode.toUpperCase() === expectedGroupUpper) {
            return { kind: 'SUCCESS', appliedGroup: parsed.groupCode };
          }
        }

        // Kiểm tra thông báo lỗi mới xuất hiện (trùng lịch / hết chỗ)
        const curAlertText = collectVisibleAlertText();
        if (curAlertText && curAlertText !== prevAlertText) {
          return { kind: 'ALERT', text: curAlertText };
        }

        return null;
      },
      timeoutMs,
    );

    if (waitOutcome.timedOut || !waitOutcome.value) {
      this.closeSwitchModalIfOpen();
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Đã bấm Chuyển nhóm ${currentCode} → ${candidate.groupCode} nhưng quá thời gian chờ mà Phiếu đăng ký chưa đổi (UNCERTAIN).`,
      };
    }

    if (waitOutcome.value.kind === 'SESSION_EXPIRED') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: 'Phiên SSO hết hạn sau khi bấm Chuyển nhóm.',
      };
    }

    if (waitOutcome.value.kind === 'SERVER_ERROR') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: `Lỗi máy chủ sau khi bấm Chuyển nhóm môn ${currentCode}.`,
      };
    }

    if (waitOutcome.value.kind === 'SUCCESS') {
      this.closeSwitchModalIfOpen();
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        appliedGroup: waitOutcome.value.appliedGroup,
        message: `Đã chuyển thành công môn ${currentCode} sang nhóm ${waitOutcome.value.appliedGroup}.`,
      };
    }

    // Phân loại thông báo lỗi nếu hệ thống trả về alert
    const alertLower = waitOutcome.value.text.toLowerCase();
    this.closeSwitchModalIfOpen();

    if (alertLower.includes('trùng lịch') || alertLower.includes('trùng thời khóa biểu') || alertLower.includes('trùng giờ')) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT,
        conflictCourseCode: extractConflictCodeFromText(waitOutcome.value.text),
        message: waitOutcome.value.text,
      };
    }

    if (alertLower.includes('hết chỗ') || alertLower.includes('đã đầy') || alertLower.includes('vượt quá sĩ số')) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: waitOutcome.value.text,
      };
    }

    return {
      success: false,
      status: ADAPTER_ACTION_RESULTS.FAILED,
      message: waitOutcome.value.text || `Chuyển nhóm môn ${currentCode} không thành công.`,
    };
  }

  /**
   * Xóa một môn học khỏi Phiếu đăng ký bằng One-Shot Confirm Guard chuẩn MV3 (Milestone 5):
   * 1) Kiểm tra có đúng duy nhất 1 thẻ môn khớp `courseCode` trong `#divKetQuaDangKyResponse`
   *    và tìm đúng nút thùng rác (`label[onclick*="xoaKetQuaDangKy"]`) bên trong thẻ đó.
   * 2) Chờ tắt loading spinner -> gọi `ARM_ONE_SHOT_CONFIRM` cho đúng `courseCode`.
   *    Nếu kích hoạt thất bại -> trả `FAILED` ngay, TUYỆT ĐỐI không bấm thùng rác.
   * 3) Gắn `MutationObserver` trước khi bấm thùng rác đúng 1 lần -> luôn gọi `DISARM_ONE_SHOT_CONFIRM` trong `finally`.
   * 4) Chờ loading tắt và thẻ môn biến mất khỏi `#divKetQuaDangKyResponse` (timeout 12000ms),
   *    sau đó đọc lại độc lập Phiếu đăng ký để xác minh.
   *
   * @param {string} courseCode
   * @param {{ timeoutMs?: number, confirmTimeoutMs?: number }} [options]
   */
  async removeCourse(courseCode, options = {}) {
    const timeoutMs = options.timeoutMs ?? 12000;
    const confirmTimeoutMs = options.confirmTimeoutMs ?? 4000;
    const cleanCode = normalizeText(courseCode).toUpperCase();

    if (!cleanCode) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: 'Mã môn học cần xóa không được để trống.',
      };
    }

    if (isLoadingMaskVisible()) {
      await waitForDomCondition(document.body, () => !isLoadingMaskVisible(), Math.min(6000, timeoutMs));
    }

    const readiness = this.inspectPageReadySync();
    if (readiness.stage === PAGE_STAGES.SESSION_EXPIRED) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: readiness.reason,
      };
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
        message: `Cần ở Màn hình C (Đăng ký / Hiệu chỉnh) để xóa môn ${cleanCode} (hiện tại: ${readiness.stage}).`,
      };
    }

    const matchingCards = this.findAllRegisteredCourseCards(cleanCode);
    if (matchingCards.length === 0) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.NOT_FOUND,
        message: `Không tìm thấy môn ${cleanCode} trong Phiếu đăng ký (#divKetQuaDangKyResponse).`,
      };
    }
    if (matchingCards.length > 1) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Tìm thấy ${matchingCards.length} thẻ trùng mã môn ${cleanCode} trong Phiếu đăng ký. Chặn xóa để đảm bảo an toàn.`,
      };
    }

    const targetCard = matchingCards[0];
    const deleteTrigger =
      targetCard.querySelector('label[onclick*="xoaKetQuaDangKy"]') ||
      targetCard.querySelector('label[title*="Huỷ đăng ký"], label[title*="Hủy đăng ký"]') ||
      targetCard.querySelector('i.fa-trash')?.closest('label, button, a') ||
      null;

    if (!deleteTrigger || !isElementVisible(deleteTrigger)) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không tìm thấy nút thùng rác (xoaKetQuaDangKy) đang hiển thị trên thẻ môn ${cleanCode}.`,
      };
    }

    // Kích hoạt One-Shot Confirm Guard trước khi bấm; thất bại thì dừng ngay, không bấm mù
    const armResult = await this.armOneShotConfirm(cleanCode, confirmTimeoutMs);
    if (!armResult?.ok) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không thể kích hoạt One-Shot Confirm Guard cho môn ${cleanCode} (${armResult?.error || 'lỗi nội bộ'}). Đã hủy bấm nút xóa để tránh treo tab.`,
      };
    }

    let disarmed = false;
    const ensureDisarm = async () => {
      if (disarmed) return null;
      disarmed = true;
      try {
        return await this.disarmOneShotConfirm();
      } catch {
        return null;
      }
    };

    try {
      const prevAlertText = collectVisibleAlertText();

      const waitRemovePromise = new Promise((resolve) => {
        let settled = false;
        let mainTimer = null;
        let settleTimer = null;

        const clearSettle = () => {
          if (settleTimer !== null) {
            window.clearTimeout(settleTimer);
            settleTimer = null;
          }
        };

        const finish = (val) => {
          if (settled) return;
          settled = true;
          if (mainTimer !== null) window.clearTimeout(mainTimer);
          clearSettle();
          observer.disconnect();
          resolve(val);
        };

        const evaluate = () => {
          if (settled) return;
          if (this.detectSessionExpired()) {
            finish({ kind: 'SESSION_EXPIRED' });
            return;
          }
          if (this.detectServerError().isError) {
            finish({ kind: 'SERVER_ERROR' });
            return;
          }
          if (isLoadingMaskVisible()) {
            clearSettle();
            return;
          }

          const regContainer = document.querySelector('#divKetQuaDangKyResponse');
          const stillExists = this.findAllRegisteredCourseCards(cleanCode).length > 0;
          if (regContainer && isElementVisible(regContainer) && !stillExists) {
            clearSettle();
            settleTimer = window.setTimeout(() => {
              if (settled || isLoadingMaskVisible()) return;
              if (this.findAllRegisteredCourseCards(cleanCode).length === 0) {
                finish({ kind: 'REMOVED' });
              }
            }, 250);
            return;
          }

          const curAlertText = collectVisibleAlertText();
          if (curAlertText && curAlertText !== prevAlertText) {
            finish({ kind: 'ALERT', text: curAlertText });
          }
        };

        const observer = new MutationObserver(() => evaluate());
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          characterData: true,
        });

        mainTimer = window.setTimeout(() => {
          if (settled) return;
          if (!isLoadingMaskVisible() && this.findAllRegisteredCourseCards(cleanCode).length === 0) {
            finish({ kind: 'REMOVED' });
            return;
          }
          finish({ kind: 'TIMEOUT' });
        }, timeoutMs);

        // Gắn MutationObserver XONG mới bấm nút thùng rác đúng 1 lần
        deleteTrigger.click();
        evaluate();
      });

      // Vì window.confirm là đồng bộ trong luồng click, gỡ guard ngay sau click để đảm bảo nguyên trạng tức thì
      await ensureDisarm();

      const outcome = await waitRemovePromise;

      if (outcome.kind === 'SESSION_EXPIRED') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
          message: `Phiên SSO hết hạn khi đang xóa môn ${cleanCode}.`,
        };
      }

      if (outcome.kind === 'SERVER_ERROR') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
          transientServerError: true,
          message: `Lỗi máy chủ khi đang xóa môn ${cleanCode}.`,
        };
      }

      if (outcome.kind === 'ALERT') {
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.FAILED,
          message: outcome.text || `Hệ thống báo lỗi khi xóa môn ${cleanCode}.`,
        };
      }

      if (outcome.kind === 'REMOVED') {
        // Đọc lại độc lập Phiếu đăng ký để xác minh môn thực sự đã biến mất
        const latestCourses = await this.getCurrentCourses();
        const stillPresent = latestCourses.some((c) => c.courseCode === cleanCode);
        if (!stillPresent) {
          return {
            success: true,
            status: ADAPTER_ACTION_RESULTS.SUCCESS,
            message: `Đã xóa và xác minh thành công môn ${cleanCode} khỏi Phiếu đăng ký (One-Shot Confirm Guard).`,
          };
        }
        return {
          success: false,
          status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
          message: `DOM báo xóa môn ${cleanCode} nhưng đọc lại Phiếu đăng ký vẫn còn môn này (UNCERTAIN).`,
        };
      }

      // Timeout: đọc lại độc lập 1 lần cuối trước khi trả UNCERTAIN
      const finalCourses = await this.getCurrentCourses();
      if (!finalCourses.some((c) => c.courseCode === cleanCode)) {
        return {
          success: true,
          status: ADAPTER_ACTION_RESULTS.SUCCESS,
          message: `Đã xác minh môn ${cleanCode} không còn trong Phiếu đăng ký.`,
        };
      }

      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Đã bấm xóa môn ${cleanCode} nhưng quá thời gian chờ (${timeoutMs}ms) mà môn vẫn còn trên Phiếu đăng ký (UNCERTAIN).`,
      };
    } finally {
      await ensureDisarm();
    }
  }

  /**
   * Tìm kiếm 2 bước và bấm nút Chọn (`button[onclick*="dangKyNhomLopMonHoc"]`) để bổ sung môn mới.
   * @param {string} courseCode
   * @param {string[]} preferredGroups
   * @param {{ timeoutMs?: number }} [options]
   */
  async searchAndAddCourse(courseCode, preferredGroups = [], options = {}) {
    const timeoutMs = options.timeoutMs ?? 12000;
    const cleanCode = normalizeText(courseCode).toUpperCase();

    if (isLoadingMaskVisible()) {
      await waitForDomCondition(document.body, () => !isLoadingMaskVisible(), Math.min(6000, timeoutMs));
    }

    const avail = await this.checkTargetAvailability(cleanCode, preferredGroups, {
      minAvailableSlots: 1,
      timeoutMs,
      includeButtons: true,
    });

    if (!avail.ok) {
      return {
        success: false,
        status: avail.status === 'SESSION_EXPIRED'
          ? ADAPTER_ACTION_RESULTS.SESSION_EXPIRED
          : avail.status === 'SERVER_ERROR'
            ? ADAPTER_ACTION_RESULTS.SERVER_ERROR
            : avail.status === 'NOT_FOUND'
              ? ADAPTER_ACTION_RESULTS.NOT_FOUND
              : avail.status === 'UNCERTAIN'
                ? ADAPTER_ACTION_RESULTS.UNCERTAIN
                : ADAPTER_ACTION_RESULTS.FAILED,
        transientServerError: Boolean(avail.transientServerError),
        message: avail.message,
      };
    }

    if (!avail.bestEligibleGroup) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: avail.message || `Tất cả nhóm ưu tiên của môn ${cleanCode} đã đầy hoặc không có nút Chọn.`,
      };
    }

    const targetGroup = avail.bestEligibleGroup;
    const selectBtn = avail._buttonMap?.get(targetGroup.groupCode.toUpperCase()) || null;
    if (!selectBtn || !selectBtn.isConnected) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: `Không tìm thấy nút Chọn (dangKyNhomLopMonHoc) cho môn ${cleanCode} nhóm ${targetGroup.groupCode}.`,
      };
    }

    const prevAlertText = collectVisibleAlertText();
    const expectedGroupUpper = targetGroup.groupCode.toUpperCase();
    selectBtn.click();

    const waitAdd = await waitForDomCondition(
      document.body,
      () => {
        if (this.detectSessionExpired()) return { kind: 'SESSION_EXPIRED' };
        if (this.detectServerError().isError) return { kind: 'SERVER_ERROR' };
        if (isLoadingMaskVisible()) return null;

        const addedCard = this.findRegisteredCourseCard(cleanCode);
        if (addedCard) {
          const parsed = this.parseRegisteredCourseCard(addedCard);
          if (parsed && parsed.groupCode.toUpperCase() === expectedGroupUpper) {
            return { kind: 'SUCCESS', appliedGroup: parsed.groupCode };
          }
        }

        const curAlertText = collectVisibleAlertText();
        if (curAlertText && curAlertText !== prevAlertText) {
          return { kind: 'ALERT', text: curAlertText };
        }

        return null;
      },
      timeoutMs,
    );

    if (waitAdd.timedOut || !waitAdd.value) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: `Đã bấm Chọn môn ${cleanCode} nhóm ${targetGroup.groupCode} nhưng quá thời gian chờ mà Phiếu đăng ký chưa xuất hiện môn (UNCERTAIN).`,
      };
    }

    if (waitAdd.value.kind === 'SESSION_EXPIRED') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED,
        message: 'Phiên SSO hết hạn sau khi bấm Chọn đăng ký môn.',
      };
    }

    if (waitAdd.value.kind === 'SERVER_ERROR') {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: `Lỗi máy chủ sau khi bấm Chọn đăng ký môn ${cleanCode}.`,
      };
    }

    if (waitAdd.value.kind === 'SUCCESS') {
      return {
        success: true,
        status: ADAPTER_ACTION_RESULTS.SUCCESS,
        appliedGroup: waitAdd.value.appliedGroup,
        message: `Đã bổ sung thành công môn ${cleanCode} nhóm ${waitAdd.value.appliedGroup}.`,
      };
    }

    const alertLower = waitAdd.value.text.toLowerCase();
    if (alertLower.includes('trùng lịch') || alertLower.includes('trùng thời khóa biểu') || alertLower.includes('trùng giờ')) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT,
        conflictCourseCode: extractConflictCodeFromText(waitAdd.value.text),
        message: waitAdd.value.text,
      };
    }

    if (alertLower.includes('hết chỗ') || alertLower.includes('đã đầy') || alertLower.includes('vượt quá sĩ số')) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SLOT_FULL,
        message: waitAdd.value.text,
      };
    }

    return {
      success: false,
      status: ADAPTER_ACTION_RESULTS.FAILED,
      message: waitAdd.value.text || `Bổ sung môn ${cleanCode} không thành công.`,
    };
  }

  /**
   * Đọc lại Phiếu đăng ký (`#divKetQuaDangKyResponse`) độc lập để xác minh kết quả sau thao tác.
   * @param {object} coursePlan
   * @param {{ expectedGroup?: string | null }} [options]
   */
  async verifyCourseState(coursePlan, options = {}) {
    const courses = await this.getCurrentCourses();
    const action = coursePlan?.action;
    const currentCode = normalizeText(coursePlan?.currentCourseCode).toUpperCase();
    const targetCode = normalizeText(coursePlan?.targetCourseCode).toUpperCase();
    const expectedGroup = options.expectedGroup ? normalizeText(options.expectedGroup).toUpperCase() : null;
    const preferredUpper = (Array.isArray(coursePlan?.preferredGroups) ? coursePlan.preferredGroups : [])
      .map((g) => normalizeText(g).toUpperCase())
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
        message: `Xác minh thất bại: Không thấy môn ${codeToCheck} trong Phiếu đăng ký.`,
      };
    }

    const actualGroupUpper = normalizeText(record.groupCode).toUpperCase();
    const groupMatches = expectedGroup
      ? actualGroupUpper === expectedGroup
      : (preferredUpper.length === 0 || preferredUpper.includes(actualGroupUpper));

    return {
      verified: groupMatches,
      status: groupMatches ? ADAPTER_ACTION_RESULTS.SUCCESS : ADAPTER_ACTION_RESULTS.FAILED,
      currentRecord: record,
      message: groupMatches
        ? `Xác minh thành công: Môn ${record.courseCode} đang ở nhóm ${record.groupCode} (sĩ số ${record.enrolledCount}/${record.maxSlots}).`
        : `Xác minh chưa khớp: Môn ${record.courseCode} hiện ở nhóm ${record.groupCode}, chưa khớp nhóm mục tiêu (${expectedGroup || preferredUpper.join(', ')}).`,
    };
  }
}
