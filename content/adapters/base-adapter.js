/**
 * Hợp đồng chuẩn (Adapter Interface) cho mọi lớp tương tác giao diện đăng ký môn học.
 *
 * Kiến trúc tách biệt:
 * - Milestone 2: Triển khai MockAdapter thao tác thuần túy qua DOM trên mock/mock-mybk.html.
 * - Milestone 3: Engine tự động hóa gọi duy nhất hợp đồng này, không phụ thuộc DOM cụ thể.
 * - Milestone 4: Triển khai MyBKAdapter sau khi khảo sát DOM thật trên hệ thống MyBK – HCMUT.
 */

/**
 * @typedef {Object} ScheduleSlot
 * @property {string} day - Thứ trong tuần (ví dụ: "Thứ 3", "Thứ 5").
 * @property {string} periodsText - Chuỗi hiển thị tiết gốc (ví dụ: "--- 4 5 6 ---------").
 * @property {number[]} periods - Danh sách số thứ tự các tiết học đã chuẩn hóa (ví dụ: [4, 5, 6]).
 * @property {string} weeksText - Chuỗi tuần học (ví dụ: "123--6789-12345678----------").
 * @property {string} room - Phòng học (ví dụ: "H6-302").
 * @property {string} [campus] - Cơ sở (ví dụ: "2").
 * @property {string} [labFlag] - Phân loại BT/TN hoặc LT.
 */

/**
 * @typedef {Object} PageReadinessResult
 * @property {boolean} ready - Trang đích có đang hợp lệ và có thể tương tác hay không.
 * @property {string} stage - Giai đoạn màn hình hiện tại (PAGE_STAGES.*).
 * @property {string | null} periodCode - Mã đợt đăng ký đang hiển thị (ví dụ: "HK262_D2").
 * @property {string | null} [periodName] - Tên đợt đăng ký đang hiển thị nếu có.
 * @property {boolean} isLoggedIn - Phiên đăng nhập SSO còn hiệu lực hay không.
 * @property {string} reason - Thông điệp mô tả chi tiết trạng thái trang.
 * @property {number | null} [httpStatus] - Mã HTTP nếu phát hiện lỗi máy chủ (502/503/504).
 */

/**
 * @typedef {Object} RegisteredCourseInfo
 * @property {string} courseCode - Mã môn học (ví dụ: "CO2039").
 * @property {string} courseName - Tên môn học.
 * @property {number} credits - Số tín chỉ.
 * @property {string} groupCode - Mã nhóm lớp dạng chuỗi linh hoạt (hỗ trợ nhóm đơn "L01" và nhóm ghép "L02_L03").
 * @property {string} theoryGroup - Nhóm lý thuyết (Nhóm LT).
 * @property {string} labGroup - Nhóm bài tập / thí nghiệm (Nhóm BT).
 * @property {number} enrolledCount - Số sinh viên đã đăng ký (phần tử trước dấu / trong DK/ Sĩ số).
 * @property {number} maxSlots - Sĩ số tối đa của nhóm (phần tử sau dấu / trong DK/ Sĩ số).
 * @property {number} availableSlots - Số chỗ trống còn lại (maxSlots - enrolledCount).
 * @property {number | null} theoryMaxSlots - Sĩ số LT tối đa (nếu hiển thị).
 * @property {string} [language] - Ngôn ngữ giảng dạy (ví dụ: "V").
 * @property {string} [lecturer] - Giảng viên lý thuyết.
 * @property {string} [labLecturer] - Giảng viên BT/TN.
 * @property {ScheduleSlot[]} schedules - Danh sách các buổi lịch học của nhóm lớp.
 */

/**
 * @typedef {Object} CoursePlanItem
 * @property {string} id
 * @property {'KEEP' | 'SWITCH' | 'REMOVE' | 'ADD'} action
 * @property {string} currentCourseCode
 * @property {string} courseName
 * @property {string} targetCourseCode
 * @property {string[]} preferredGroups
 * @property {boolean} allowFallbackDeleteAndReadd
 */

/**
 * @typedef {Object} GroupAvailabilityInfo
 * @property {string} groupCode - Mã nhóm lớp dạng chuỗi linh hoạt.
 * @property {string} theoryGroup - Nhóm LT.
 * @property {string} labGroup - Nhóm BT.
 * @property {number} enrolledCount - Số đã đăng ký.
 * @property {number} maxSlots - Sĩ số tối đa.
 * @property {number} availableSlots - Số chỗ trống còn lại.
 * @property {number | null} theoryMaxSlots - Sĩ số LT.
 * @property {string} [language] - Ngôn ngữ.
 * @property {string} [lecturer] - Giảng viên.
 * @property {string} [labLecturer] - Giảng viên BT/TN.
 * @property {ScheduleSlot[]} schedules - Danh sách buổi học của nhóm.
 * @property {boolean} isSelectable - Nhóm có nút chọn khả dụng và còn chỗ hay không.
 */

/**
 * @typedef {Object} TargetAvailabilityResult
 * @property {boolean} ok - Quá trình kiểm tra sĩ số có hoàn tất bình thường không.
 * @property {'FOUND' | 'NOT_FOUND' | 'SERVER_ERROR' | 'SESSION_EXPIRED' | 'UNCERTAIN' | 'FAILED'} status
 * @property {string} courseCode - Mã môn mục tiêu.
 * @property {string | null} [courseName] - Tên môn học tìm thấy trên giao diện.
 * @property {GroupAvailabilityInfo[]} allGroups - Toàn bộ các nhóm đang mở của môn học.
 * @property {GroupAvailabilityInfo[]} matchedGroups - Các nhóm khớp danh sách ưu tiên (theo đúng thứ tự ưu tiên).
 * @property {GroupAvailabilityInfo | null} bestEligibleGroup - Nhóm ưu tiên cao nhất đủ điều kiện số chỗ trống.
 * @property {string} message - Ghi chú kết quả kiểm tra.
 * @property {boolean} [transientServerError] - Cờ báo lỗi tạm thời 502/503/504 cần backoff retry.
 */

/**
 * @typedef {Object} AdapterActionResult
 * @property {boolean} success - Thao tác có thành công hay không.
 * @property {string} status - Mã trạng thái kết quả (ADAPTER_ACTION_RESULTS.*).
 * @property {string} message - Mô tả kết quả cho log và người dùng.
 * @property {string | null} [appliedGroup] - Mã nhóm đã áp dụng thành công (nếu có).
 * @property {string | null} [conflictCourseCode] - Mã môn bị trùng lịch (nếu status === SCHEDULE_CONFLICT).
 * @property {string | null} [stage] - Màn hình hiện tại sau khi thực hiện (nếu có).
 * @property {boolean} [transientServerError] - Cờ báo lỗi nghẽn mạng 502/503/504.
 */

/**
 * @typedef {Object} VerificationResult
 * @property {boolean} verified - Trạng thái trên trang có khớp kỳ vọng sau thao tác không.
 * @property {string} status - Mã trạng thái xác minh (ADAPTER_ACTION_RESULTS.*).
 * @property {RegisteredCourseInfo | null} currentRecord - Bản ghi môn học thực tế đọc lại từ giao diện.
 * @property {string} message - Mô tả chi tiết kết quả xác minh.
 */

export class BaseRegistrationAdapter {
  /**
   * Cờ cho biết lớp adapter này đã được triển khai thực tế hay mới là placeholder.
   * Các lớp con sẵn sàng chạy (như MockAdapter, MyBKAdapter M4) ghi đè thành `true`.
   */
  static isImplemented = false;

  /**
   * Cờ xác nhận hộp thoại xác nhận xóa môn (removeCourse) đã được kiểm chứng trên DOM thật.
   * Khi `false`, Engine chặn an toàn cả lệnh REMOVE lẫn nhánh Fallback xóa-đăng ký lại.
   */
  static supportsVerifiedDelete = false;

  /**
   * @param {string} adapterName
   */
  constructor(adapterName = 'BaseRegistrationAdapter') {
    this.adapterName = adapterName;
  }

  /**
   * Trả về trạng thái sẵn sàng triển khai của adapter hiện tại.
   * @returns {boolean}
   */
  get isImplemented() {
    return Boolean(this.constructor.isImplemented);
  }

  /**
   * Trả về trạng thái đã xác minh cơ chế xóa môn an toàn trên DOM hay chưa.
   * @returns {boolean}
   */
  get supportsVerifiedDelete() {
    return Boolean(this.constructor.supportsVerifiedDelete);
  }

  /**
   * Kiểm tra màn hình hiện tại (PORTAL_ENTRY / PERIOD_LIST / PRE_REGISTERED_VIEW /
   * ADJUSTMENT_VIEW / SERVER_ERROR / SESSION_EXPIRED), mã đợt đăng ký và trạng thái phiên SSO.
   * @returns {Promise<PageReadinessResult>}
   */
  async checkPageReady() {
    throw new Error(`${this.adapterName}: Phương thức checkPageReady() chưa được cài đặt.`);
  }

  /**
   * Bấm DUY NHẤT 1 lần vào nút/liên kết "Đăng ký Môn học" trên trang cổng MyBK ban đầu
   * để mở phân hệ ĐKMH (có thể điều hướng cùng tab hoặc mở tab mới).
   * @param {{ timeoutMs?: number }} [options]
   * @returns {Promise<{ success: boolean, status: string, href?: string | null, target?: string | null, message: string }>}
   */
  async clickPortalEntry(options = {}) {
    void options;
    throw new Error(`${this.adapterName}: Phương thức clickPortalEntry() chưa được cài đặt.`);
  }

  /**
   * Điều hướng tuần tự từ Màn hình A (Danh sách đợt) hoặc Màn hình B (Bảng xếp sẵn)
   * vào Màn hình C (Đăng ký / Hiệu chỉnh) cho đúng mã đợt đăng ký.
   * @param {string} [periodCode]
   * @param {{ timeoutMs?: number }} [options]
   * @returns {Promise<AdapterActionResult>}
   */
  async navigateToAdjustmentView(periodCode = '', options = {}) {
    void periodCode;
    void options;
    throw new Error(`${this.adapterName}: Phương thức navigateToAdjustmentView() chưa được cài đặt.`);
  }

  /**
   * Đọc toàn bộ thẻ môn học sinh viên đang đăng ký từ DOM hiện tại.
   * @returns {Promise<RegisteredCourseInfo[]>}
   */
  async getCurrentCourses() {
    throw new Error(`${this.adapterName}: Phương thức getCurrentCourses() chưa được cài đặt.`);
  }

  /**
   * Tìm kiếm môn học (luồng 2 bước: tìm mã môn -> bấm tên môn mở danh sách lớp)
   * và kiểm tra sĩ số chỗ trống, lịch học của các nhóm khớp preferredGroups.
   * @param {string} courseCode
   * @param {string[]} preferredGroups
   * @param {{ minAvailableSlots?: number, timeoutMs?: number }} [options]
   * @returns {Promise<TargetAvailabilityResult>}
   */
  async checkTargetAvailability(courseCode, preferredGroups, options = {}) {
    void courseCode;
    void preferredGroups;
    void options;
    throw new Error(`${this.adapterName}: Phương thức checkTargetAvailability() chưa được cài đặt.`);
  }

  /**
   * Thử chuyển trực tiếp môn/nhóm lớp theo danh sách nhóm ưu tiên qua nút Chuyển lớp (⇄).
   * @param {CoursePlanItem} coursePlan
   * @param {{ dryRun?: boolean, timeoutMs?: number }} [options]
   * @returns {Promise<AdapterActionResult>}
   */
  async trySwitchCourse(coursePlan, options = {}) {
    void coursePlan;
    void options;
    throw new Error(`${this.adapterName}: Phương thức trySwitchCourse() chưa được cài đặt.`);
  }

  /**
   * Xóa một môn học đang có trong Phiếu đăng ký (bấm thùng rác đỏ + xác nhận modal nội bộ).
   * @param {string} courseCode
   * @param {{ dryRun?: boolean, timeoutMs?: number }} [options]
   * @returns {Promise<AdapterActionResult>}
   */
  async removeCourse(courseCode, options = {}) {
    void courseCode;
    void options;
    throw new Error(`${this.adapterName}: Phương thức removeCourse() chưa được cài đặt.`);
  }

  /**
   * Thực hiện luồng tìm kiếm 2 bước (nhập mã môn -> bấm tên môn -> chọn nhóm ưu tiên còn chỗ)
   * và chờ hệ thống xác nhận đăng ký.
   * @param {string} courseCode
   * @param {string[]} preferredGroups
   * @param {{ dryRun?: boolean, timeoutMs?: number }} [options]
   * @returns {Promise<AdapterActionResult>}
   */
  async searchAndAddCourse(courseCode, preferredGroups, options = {}) {
    void courseCode;
    void preferredGroups;
    void options;
    throw new Error(`${this.adapterName}: Phương thức searchAndAddCourse() chưa được cài đặt.`);
  }

  /**
   * Đọc lại Phiếu đăng ký từ DOM để đối chiếu độc lập xem môn học đã đạt trạng thái mục tiêu chưa.
   * @param {CoursePlanItem} coursePlan
   * @param {{ expectedGroup?: string | null }} [options]
   * @returns {Promise<VerificationResult>}
   */
  async verifyCourseState(coursePlan, options = {}) {
    void coursePlan;
    void options;
    throw new Error(`${this.adapterName}: Phương thức verifyCourseState() chưa được cài đặt.`);
  }
}
