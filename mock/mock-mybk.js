/**
 * Môi trường giả lập MyBK – HCMUT (Milestone 2).
 * Toàn bộ trạng thái nằm khép kín trong phạm vi ES Module (KHÔNG xuất ra window)
 * để đảm bảo MockAdapter chỉ có thể tương tác thuần túy qua DOM.
 */

const PERIODS_CATALOG = [
  {
    code: 'HK262_D2',
    name: 'Đăng ký môn học HK262 - Đợt 2 (Hiệu chỉnh & Bổ sung)',
    from: '08/12/2026 08:00',
    to: '12/12/2026 17:00',
    status: 'Đang mở',
    isOpen: true,
  },
  {
    code: 'HK262_D1',
    name: 'Đăng ký môn học HK262 - Đợt 1 (Đăng ký chính thức)',
    from: '20/11/2026 08:00',
    to: '25/11/2026 17:00',
    status: 'Đã đóng',
    isOpen: false,
  },
  {
    code: 'HK261_D2',
    name: 'Đăng ký môn học HK261 - Đợt 2 (Hiệu chỉnh)',
    from: '10/08/2026 08:00',
    to: '15/08/2026 17:00',
    status: 'Đã đóng',
    isOpen: false,
  },
];

/**
 * Tạo dữ liệu gốc các môn học & nhóm lớp mở (thiết kế đủ kịch bản M2 & M3).
 */
function createInitialCatalog() {
  return {
    CO2001: {
      courseCode: 'CO2001',
      courseName: 'Kỹ năng Chuyên nghiệp cho Kỹ sư',
      credits: 3,
      groups: [
        {
          groupCode: 'L01',
          enrolledCount: 36,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'TS. Nguyễn Văn An',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 2', periodsText: '--- 4 5 6 ---------', room: 'H6-201', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L02',
          enrolledCount: 25,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L02',
          lecturer: 'TS. Nguyễn Văn An',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 4', periodsText: '------ 7 8 9 ------', room: 'H6-202', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L03',
          enrolledCount: 40,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L03',
          lecturer: 'ThS. Phạm Minh Tuấn',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 5', periodsText: '------ 7 8 9 ------', room: 'H6-205', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          // Còn đúng 1 chỗ trống (39/40) -> test chặn xóa dự phòng khi ngưỡng N = 2
          groupCode: 'L04',
          enrolledCount: 39,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L04',
          lecturer: 'ThS. Phạm Minh Tuấn',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 6', periodsText: '------ 7 8 9 ------', room: 'H6-206', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          // Còn 3 chỗ trống (37/40 >= N=2) -> test nhánh dự phòng hợp lệ
          groupCode: 'L05',
          enrolledCount: 37,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L05',
          lecturer: 'TS. Trần Quốc Bảo',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 7', periodsText: '--- 4 5 6 ---------', room: 'H6-208', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
      ],
    },

    SP1035: {
      courseCode: 'SP1035',
      courseName: 'Chủ nghĩa xã hội khoa học',
      credits: 2,
      groups: [
        {
          groupCode: 'L03',
          enrolledCount: 78,
          maxSlots: 140,
          language: 'V',
          theoryGroup: 'L03',
          lecturer: 'ThS. Trần Thị Bình',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 140,
          schedules: [
            { day: 'Thứ 3', periodsText: '------- 8 9 -------', room: 'H1-101', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L01',
          enrolledCount: 110,
          maxSlots: 140,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'TS. Nguyễn Hồng Sơn',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 140,
          schedules: [
            { day: 'Thứ 2', periodsText: '------- 8 9 -------', room: 'H1-102', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L02',
          enrolledCount: 140,
          maxSlots: 140,
          language: 'V',
          theoryGroup: 'L02',
          lecturer: 'TS. Nguyễn Hồng Sơn',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 140,
          schedules: [
            { day: 'Thứ 4', periodsText: '------- 8 9 -------', room: 'H1-103', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
      ],
    },

    CO2039: {
      courseCode: 'CO2039',
      courseName: 'Lập trình nâng cao',
      credits: 3,
      groups: [
        {
          groupCode: 'L02_L03',
          enrolledCount: 34,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L02',
          lecturer: 'TS. Lê Minh Cường',
          labGroup: 'L03',
          labLecturer: 'KS. Phạm Quốc Duy',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 3', periodsText: '--- 4 5 6 ---------', room: 'H6-304', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 6', periodsText: '- 2 3 -------------', room: 'H6-501', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
        {
          groupCode: 'L01_L01',
          enrolledCount: 28,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'TS. Lê Minh Cường',
          labGroup: 'L01',
          labLecturer: 'KS. Phạm Quốc Duy',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 2', periodsText: '------ 7 8 9 ------', room: 'H6-302', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 5', periodsText: '- 2 3 -------------', room: 'H6-502', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
        {
          groupCode: 'L04_L05',
          enrolledCount: 39,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L04',
          lecturer: 'TS. Vũ Đình Khoa',
          labGroup: 'L05',
          labLecturer: 'ThS. Đỗ Gia Huy',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 4', periodsText: '--------- 10 11 12 -', room: 'H6-309', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 7', periodsText: '------ 7 8 --------', room: 'H6-504', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
      ],
    },

    IM1031: {
      courseCode: 'IM1031',
      courseName: 'Khởi nghiệp công nghệ',
      credits: 3,
      groups: [
        {
          groupCode: 'L07',
          enrolledCount: 32,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L07',
          lecturer: 'ThS. Võ Hoàng Em',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 4', periodsText: '--- 4 5 6 ---------', room: 'H2-204', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          // Phụ thuộc Multi-pass: trùng lịch Thứ 5 tiết 4-5-6 với MT2013 L01
          groupCode: 'L05',
          enrolledCount: 25,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L05',
          lecturer: 'TS. Lưu Quang Hùng',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 5', periodsText: '--- 4 5 6 ---------', room: 'H2-206', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          // Cặp Deadlock với CO2017: trùng lịch Thứ 6 tiết 4-5-6 của CO2017 L01_L02
          groupCode: 'L08',
          enrolledCount: 22,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L08',
          lecturer: 'TS. Lưu Quang Hùng',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 6', periodsText: '--- 4 5 6 ---------', room: 'H2-209', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L09',
          enrolledCount: 37,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L09',
          lecturer: 'ThS. Võ Hoàng Em',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 2', periodsText: '--------- 10 11 12 -', room: 'H2-210', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
      ],
    },

    MT2013: {
      courseCode: 'MT2013',
      courseName: 'Xác suất và Thống kê',
      credits: 4,
      groups: [
        {
          groupCode: 'L01',
          enrolledCount: 55,
          maxSlots: 60,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'PGS.TS. Đặng Văn Phúc',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 120,
          schedules: [
            { day: 'Thứ 5', periodsText: '--- 4 5 6 ---------', room: 'H3-301', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          // Nhóm đích trống Thứ 2 tiết 2-3 giúp giải phóng Thứ 5 tiết 4-5-6 cho IM1031
          groupCode: 'L02',
          enrolledCount: 25,
          maxSlots: 60,
          language: 'V',
          theoryGroup: 'L02',
          lecturer: 'TS. Nguyễn Thị Lan',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 120,
          schedules: [
            { day: 'Thứ 2', periodsText: '- 2 3 -------------', room: 'H3-305', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L03',
          enrolledCount: 60,
          maxSlots: 60,
          language: 'V',
          theoryGroup: 'L03',
          lecturer: 'TS. Nguyễn Thị Lan',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 120,
          schedules: [
            { day: 'Thứ 3', periodsText: '--------- 10 11 12 -', room: 'H3-308', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
      ],
    },

    CO2017: {
      courseCode: 'CO2017',
      courseName: 'Hệ điều hành',
      credits: 3,
      groups: [
        {
          // Nhóm ghép đang đầy 40/40
          groupCode: 'L01_L02',
          enrolledCount: 40,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'TS. Hoàng Minh Giang',
          labGroup: 'L02',
          labLecturer: 'ThS. Bùi Thanh Hải',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 6', periodsText: '--- 4 5 6 ---------', room: 'H6-402', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 7', periodsText: '- 2 3 -------------', room: 'H6-505', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
        {
          // Cặp Deadlock với IM1031: trùng lịch Thứ 4 tiết 4-5-6 của IM1031 L07
          groupCode: 'L04_L04',
          enrolledCount: 30,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L04',
          lecturer: 'TS. Hoàng Minh Giang',
          labGroup: 'L04',
          labLecturer: 'ThS. Bùi Thanh Hải',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 4', periodsText: '--- 4 5 6 ---------', room: 'H6-405', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 7', periodsText: '------- 8 9 -------', room: 'H6-506', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
        {
          groupCode: 'L03_L05',
          enrolledCount: 37,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L03',
          lecturer: 'PGS.TS. Quản Thành Thơ',
          labGroup: 'L05',
          labLecturer: 'KS. Trần Hữu Lộc',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 3', periodsText: '--------- 10 11 12 -', room: 'H6-408', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 5', periodsText: '------- 8 9 -------', room: 'H6-508', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
      ],
    },

    CO3001: {
      courseCode: 'CO3001',
      courseName: 'Công nghệ Phần mềm',
      credits: 3,
      groups: [
        {
          groupCode: 'L01',
          enrolledCount: 25,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'TS. Trương Tuấn Anh',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 2', periodsText: '------ 7 8 9 ------', room: 'H6-601', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L02',
          enrolledCount: 40,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L02',
          lecturer: 'TS. Trương Tuấn Anh',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 4', periodsText: '- 2 3 4 -----------', room: 'H6-602', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          groupCode: 'L03',
          enrolledCount: 39,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L03',
          lecturer: 'ThS. Nguyễn Minh Tâm',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 5', periodsText: '------ 7 8 9 ------', room: 'H6-603', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
        {
          // Trùng lịch với MT2013 L01 (Thứ 5 tiết 4-5-6)
          groupCode: 'L04',
          enrolledCount: 37,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L04',
          lecturer: 'ThS. Nguyễn Minh Tâm',
          labGroup: '--',
          labLecturer: '--',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 5', periodsText: '--- 4 5 6 ---------', room: 'H6-604', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
          ],
        },
      ],
    },

    CO3005: {
      courseCode: 'CO3005',
      courseName: 'Nguyên lý Ngôn ngữ Lập trình',
      credits: 4,
      groups: [
        {
          groupCode: 'L01_L01',
          enrolledCount: 28,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L01',
          lecturer: 'TS. Nguyễn Hứa Phùng',
          labGroup: 'L01',
          labLecturer: 'KS. Lê Hoàng Nam',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 4', periodsText: '------ 7 8 9 ------', room: 'H6-701', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 6', periodsText: '--------- 10 11 ---', room: 'H6-702', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
        {
          // Còn đúng 2 chỗ trống (38/40 = N)
          groupCode: 'L02_L02',
          enrolledCount: 38,
          maxSlots: 40,
          language: 'V',
          theoryGroup: 'L02',
          lecturer: 'TS. Nguyễn Hứa Phùng',
          labGroup: 'L02',
          labLecturer: 'KS. Lê Hoàng Nam',
          theoryMaxSlots: 80,
          schedules: [
            { day: 'Thứ 7', periodsText: '--- 4 5 6 ---------', room: 'H6-703', campus: '2', labFlag: 'LT', weeksText: '123--6789-12345678----------' },
            { day: 'Thứ 7', periodsText: '------- 8 9 -------', room: 'H6-704', campus: '2', labFlag: 'BT/TN', weeksText: '--3456789-12345-------------' },
          ],
        },
      ],
    },
  };
}

function createInitialEnrolledList() {
  return [
    { courseCode: 'CO2001', groupCode: 'L01' },
    { courseCode: 'SP1035', groupCode: 'L03' },
    { courseCode: 'CO2039', groupCode: 'L02_L03' },
    { courseCode: 'IM1031', groupCode: 'L07' },
    { courseCode: 'MT2013', groupCode: 'L01' },
    { courseCode: 'CO2017', groupCode: 'L01_L02' },
  ];
}

// === Trạng thái nội bộ khép kín (KHÔNG gắn lên window) ===
let catalog = createInitialCatalog();
let enrolled = createInitialEnrolledList();
let currentStage = 'ADJUSTMENT_VIEW';
let activePeriodCode = 'HK262_D2';
let lastSearchQuery = '';
let lastSearchMatchedCodes = [];
let expandedCourseCodes = new Set();
let pendingDeleteCourseCode = null;
let pendingSwitchCourseCode = null;
let feedbackSeq = 0;
let searchSeq = 0;
let slipSeq = 0;

const simConfig = {
  switchMode: 'NORMAL',       // 'NORMAL' | 'ALWAYS_FAIL'
  server503Mode: 'OFF',       // 'OFF' | 'TRANSIENT_N' | 'ALWAYS_503'
  server503Remaining: 2,
  networkDelayMs: 400,
  uncertainMode: false,
  emptySearchMode: false,
  sessionExpired: false,
};

// === Tham chiếu DOM ===
const dom = {
  portalRoot: document.getElementById('mybkPortalRoot'),
  portalSsoStatus: document.getElementById('portalSsoStatus'),
  portalBreadcrumbText: document.getElementById('portalBreadcrumbText'),
  portalLoadingBadge: document.getElementById('portalLoadingBadge'),
  portalFeedbackBanner: document.getElementById('portalFeedbackBanner'),

  stagePeriodList: document.getElementById('stagePeriodList'),
  stagePreRegistered: document.getElementById('stagePreRegistered'),
  stageAdjustment: document.getElementById('stageAdjustment'),
  stageServerError: document.getElementById('stageServerError'),
  stageSessionExpired: document.getElementById('stageSessionExpired'),

  periodListBody: document.getElementById('periodListBody'),
  preRegPeriodHeading: document.getElementById('preRegPeriodHeading'),
  preRegPeriodMeta: document.getElementById('preRegPeriodMeta'),
  preRegCourseCount: document.getElementById('preRegCourseCount'),
  preRegCreditCount: document.getElementById('preRegCreditCount'),
  preRegCourseList: document.getElementById('preRegCourseList'),
  btnGoHome: document.getElementById('btnGoHome'),
  btnGoAdjustment: document.getElementById('btnGoAdjustment'),

  adjPeriodCodeLabel: document.getElementById('adjPeriodCodeLabel'),
  adjScheduleTableBody: document.getElementById('adjScheduleTableBody'),
  adjCourseCount: document.getElementById('adjCourseCount'),
  adjCreditCount: document.getElementById('adjCreditCount'),
  btnBackToPreReg: document.getElementById('btnBackToPreReg'),
  btnBackToPeriods: document.getElementById('btnBackToPeriods'),

  courseSearchForm: document.getElementById('courseSearchForm'),
  courseSearchInput: document.getElementById('courseSearchInput'),
  searchResultsArea: document.getElementById('searchResultsArea'),
  registeredCourseList: document.getElementById('registeredCourseList'),

  btnRetryServerError: document.getElementById('btnRetryServerError'),
  btnMockRelogin: document.getElementById('btnMockRelogin'),

  switchClassModal: document.getElementById('switchClassModal'),
  switchModalTitle: document.getElementById('switchModalTitle'),
  switchModalFeedback: document.getElementById('switchModalFeedback'),
  switchModalBody: document.getElementById('switchModalBody'),
  btnCloseSwitchModal: document.getElementById('btnCloseSwitchModal'),
  btnCancelSwitchModal: document.getElementById('btnCancelSwitchModal'),

  deleteConfirmModal: document.getElementById('deleteConfirmModal'),
  deleteModalMessage: document.getElementById('deleteModalMessage'),
  btnCloseDeleteModal: document.getElementById('btnCloseDeleteModal'),
  btnCancelDeleteModal: document.getElementById('btnCancelDeleteModal'),
  btnConfirmDeleteModal: document.getElementById('btnConfirmDeleteModal'),

  // Simulation Control Panel
  simStageButtons: Array.from(document.querySelectorAll('[data-sim-stage]')),
  simSwitchMode: document.getElementById('simSwitchMode'),
  simServer503Mode: document.getElementById('simServer503Mode'),
  sim503CountRow: document.getElementById('sim503CountRow'),
  sim503FailCount: document.getElementById('sim503FailCount'),
  sim503RemainingText: document.getElementById('sim503RemainingText'),
  simNetworkDelay: document.getElementById('simNetworkDelay'),
  simUncertainCheckbox: document.getElementById('simUncertainCheckbox'),
  simEmptySearchCheckbox: document.getElementById('simEmptySearchCheckbox'),
  simSessionExpiredCheckbox: document.getElementById('simSessionExpiredCheckbox'),
  simResetBtn: document.getElementById('simResetBtn'),
  simClearLogBtn: document.getElementById('simClearLogBtn'),
  simMiniLog: document.getElementById('simMiniLog'),
};

// =========================================================
// TIỆN ÍCH LỊCH HỌC & KIỂM TRA TRÙNG LỊCH THẬT
// =========================================================

function parsePeriodsFromText(periodsText) {
  const matches = String(periodsText ?? '').match(/\d+/g);
  return matches ? matches.map((n) => Number(n)).filter((n) => Number.isFinite(n)) : [];
}

function normalizeDay(dayText) {
  return String(dayText ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Kiểm tra hai chuỗi tuần học (ví dụ "123--6789-12345678----------") có trùng ít nhất 1 tuần hay không.
 * Mỗi vị trí ký tự khác '-' và khoảng trắng biểu thị có lịch học ở tuần tương ứng.
 */
function hasOverlappingWeek(weeksA, weeksB) {
  const a = String(weeksA ?? '');
  const b = String(weeksB ?? '');
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const chA = a[i];
    const chB = b[i];
    if (chA !== '-' && chA !== ' ' && chB !== '-' && chB !== ' ') {
      return true;
    }
  }
  return false;
}

/**
 * Kiểm tra nhóm lớp ứng viên có trùng lịch (cùng Thứ + trùng >= 1 Tiết + trùng >= 1 Tuần)
 * với bất kỳ môn KHÁC nào đang nằm trong Phiếu đăng ký hay không.
 *
 * @param {Array<{ day: string, periodsText: string, weeksText: string }>} candidateSchedules
 * @param {string | null} excludeCourseCode - Bỏ qua lịch cũ của chính môn đang chuyển nhóm
 * @returns {{ conflict: boolean, withCourseCode?: string, withCourseName?: string, day?: string, periods?: number[] }}
 */
function detectScheduleConflict(candidateSchedules, excludeCourseCode = null) {
  for (const item of enrolled) {
    if (excludeCourseCode && item.courseCode === excludeCourseCode) {
      continue;
    }
    const courseDef = catalog[item.courseCode];
    const groupDef = courseDef?.groups.find((g) => g.groupCode === item.groupCode);
    if (!courseDef || !groupDef) continue;

    for (const cand of candidateSchedules) {
      const candPeriods = parsePeriodsFromText(cand.periodsText);
      const candDay = normalizeDay(cand.day);

      for (const existing of groupDef.schedules) {
        if (normalizeDay(existing.day) !== candDay) continue;
        const existingPeriods = parsePeriodsFromText(existing.periodsText);
        const overlapPeriods = candPeriods.filter((p) => existingPeriods.includes(p));
        if (overlapPeriods.length === 0) continue;

        if (hasOverlappingWeek(cand.weeksText, existing.weeksText)) {
          return {
            conflict: true,
            withCourseCode: courseDef.courseCode,
            withCourseName: courseDef.courseName,
            day: cand.day,
            periods: overlapPeriods,
          };
        }
      }
    }
  }
  return { conflict: false };
}

// =========================================================
// MINI-LOG & HỖ TRỢ MÔ PHỎNG MẠNG / LỖI
// =========================================================

function appendSimLog(message, level = 'info') {
  const entry = document.createElement('div');
  entry.className = `sim-log-entry ${level}`;
  const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  entry.textContent = `[${time}] ${message}`;
  dom.simMiniLog.prepend(entry);

  while (dom.simMiniLog.children.length > 60) {
    dom.simMiniLog.removeChild(dom.simMiniLog.lastChild);
  }
}

function getEffectiveStage() {
  if (simConfig.sessionExpired) return 'SESSION_EXPIRED';
  if (simConfig.server503Mode === 'ALWAYS_503') return 'SERVER_ERROR';
  return currentStage;
}

function getActivePeriod() {
  return PERIODS_CATALOG.find((p) => p.code === activePeriodCode) || PERIODS_CATALOG[0];
}

function setPortalFeedback(type, message, meta = {}) {
  feedbackSeq += 1;
  dom.portalFeedbackBanner.dataset.feedbackSeq = String(feedbackSeq);
  dom.portalFeedbackBanner.dataset.feedbackType = type || '';
  dom.portalFeedbackBanner.dataset.httpStatus = meta.httpStatus ? String(meta.httpStatus) : '';
  dom.portalFeedbackBanner.dataset.conflictCourse = meta.conflictCourse || '';

  if (!message) {
    dom.portalFeedbackBanner.className = 'portal-feedback hidden';
    dom.portalFeedbackBanner.textContent = '';
    return;
  }

  dom.portalFeedbackBanner.className = `portal-feedback type-${type}`;
  dom.portalFeedbackBanner.textContent = message;
}

function setModalFeedback(type, message, meta = {}) {
  dom.switchModalFeedback.dataset.feedbackType = type || '';
  dom.switchModalFeedback.dataset.conflictCourse = meta.conflictCourse || '';
  if (!message) {
    dom.switchModalFeedback.className = 'modal-feedback hidden';
    dom.switchModalFeedback.textContent = '';
    return;
  }
  dom.switchModalFeedback.className = `modal-feedback type-${type}`;
  dom.switchModalFeedback.textContent = message;
}

function update503CounterUI() {
  dom.sim503CountRow.classList.toggle('hidden', simConfig.server503Mode !== 'TRANSIENT_N');
  dom.sim503RemainingText.textContent = `Còn: ${simConfig.server503Remaining}`;
}

/**
 * Thực thi tác vụ giả lập có tính đến độ trễ mạng, lỗi 503, hết phiên SSO và chế độ UNCERTAIN.
 * @param {string} opName
 * @param {() => void} onExecute
 * @param {{ inSwitchModal?: boolean }} [options]
 */
function runSimulatedRequest(opName, onExecute, options = {}) {
  const delay = simConfig.networkDelayMs;
  dom.portalLoadingBadge.classList.remove('hidden');

  const finish = () => {
    dom.portalLoadingBadge.classList.add('hidden');

    // 1. Kiểm tra hết phiên SSO
    if (simConfig.sessionExpired) {
      appendSimLog(`${opName} -> Bị từ chối (SESSION_EXPIRED)`, 'error');
      renderAll();
      return;
    }

    // 2. Kiểm tra chế độ UNCERTAIN (DOM treo, không cập nhật phản hồi)
    if (simConfig.uncertainMode) {
      appendSimLog(`${opName} -> Mô phỏng UNCERTAIN (DOM cố tình không cập nhật)`, 'warn');
      return;
    }

    // 3. Kiểm tra lỗi 503
    if (simConfig.server503Mode === 'ALWAYS_503') {
      const msg = '503 Service Temporarily Unavailable – Hệ thống MyBK đang quá tải.';
      if (options.inSwitchModal) {
        setModalFeedback('server_error', msg);
      }
      setPortalFeedback('server_error', msg, { httpStatus: 503 });
      appendSimLog(`${opName} -> HTTP 503 (Luôn lỗi)`, 'error');
      renderStageVisibility();
      return;
    }

    if (simConfig.server503Mode === 'TRANSIENT_N' && simConfig.server503Remaining > 0) {
      simConfig.server503Remaining -= 1;
      update503CounterUI();
      const msg = `503 Service Temporarily Unavailable – Lỗi tạm thời (còn ${simConfig.server503Remaining} lần lỗi nữa).`;
      if (options.inSwitchModal) {
        setModalFeedback('server_error', msg);
      }
      setPortalFeedback('server_error', msg, { httpStatus: 503 });
      appendSimLog(`${opName} -> HTTP 503 tạm thời (còn ${simConfig.server503Remaining})`, 'warn');
      return;
    }

    onExecute();
  };

  if (delay > 0) {
    window.setTimeout(finish, delay);
  } else {
    finish();
  }
}

// =========================================================
// RENDER CÁC THÀNH PHẦN GIAO DIỆN MYBK
// =========================================================

function getSlotClass(enrolledCount, maxSlots) {
  const avail = maxSlots - enrolledCount;
  if (avail <= 0) return 'slot-full-text';
  if (avail <= 2) return 'slot-low-text';
  return 'slot-ok-text';
}

/**
 * Tạo bảng thông tin nhóm lớp (Nhóm lớp, DK/ Sĩ số, Ngôn ngữ, Nhóm LT, Giảng viên, Nhóm BT, GV BT/TN, Sĩ số LT).
 */
function createGroupInfoTable(group) {
  const table = document.createElement('table');
  table.className = 'group-info-table';
  table.dataset.role = 'group-info-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  ['Nhóm lớp', 'DK/ Sĩ số', 'Ngôn ngữ', 'Nhóm LT', 'Giảng viên', 'Nhóm BT', 'Giảng viên BT/TN', 'Sĩ số LT'].forEach((label) => {
    const th = document.createElement('th');
    th.textContent = label;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  const row = document.createElement('tr');
  row.dataset.role = 'group-info-row';

  const cells = [
    { role: 'group-code', text: group.groupCode, strong: true },
    { role: 'slot-ratio', text: `${group.enrolledCount}/${group.maxSlots}`, className: getSlotClass(group.enrolledCount, group.maxSlots) },
    { role: 'language', text: group.language },
    { role: 'theory-group', text: group.theoryGroup },
    { role: 'lecturer', text: group.lecturer },
    { role: 'lab-group', text: group.labGroup },
    { role: 'lab-lecturer', text: group.labLecturer },
    { role: 'theory-max-slots', text: String(group.theoryMaxSlots) },
  ];

  cells.forEach((cell) => {
    const td = document.createElement('td');
    td.dataset.col = cell.role;
    if (cell.className) td.className = cell.className;
    if (cell.strong) {
      const strong = document.createElement('strong');
      strong.textContent = cell.text;
      td.appendChild(strong);
    } else {
      td.textContent = cell.text;
    }
    row.appendChild(td);
  });

  tbody.appendChild(row);
  table.appendChild(tbody);
  return table;
}

/**
 * Tạo bảng lịch học con (Thứ, Tiết, Phòng, CS, BT/TN, Tuần học).
 */
function createScheduleSubtable(schedules) {
  const table = document.createElement('table');
  table.className = 'schedule-subtable';
  table.dataset.role = 'schedule-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  ['Thứ', 'Tiết', 'Phòng', 'CS', 'BT/TN', 'Tuần học'].forEach((label) => {
    const th = document.createElement('th');
    th.textContent = label;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  schedules.forEach((slot) => {
    const tr = document.createElement('tr');
    tr.dataset.role = 'schedule-row';

    const cols = [
      { col: 'day', text: slot.day },
      { col: 'periods', text: slot.periodsText, className: 'mono-cell' },
      { col: 'room', text: slot.room },
      { col: 'campus', text: slot.campus },
      { col: 'lab-flag', text: slot.labFlag },
      { col: 'weeks', text: slot.weeksText, className: 'mono-cell' },
    ];

    cols.forEach((c) => {
      const td = document.createElement('td');
      td.dataset.col = c.col;
      if (c.className) td.className = c.className;
      td.textContent = c.text;
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  return table;
}

/**
 * Tạo thẻ môn học đã đăng ký (dùng cho cả Màn hình B và Màn hình C).
 */
function createRegisteredCourseCard(item, index, interactive) {
  const courseDef = catalog[item.courseCode];
  const groupDef = courseDef?.groups.find((g) => g.groupCode === item.groupCode);
  if (!courseDef || !groupDef) return null;

  const card = document.createElement('article');
  card.className = 'course-slip-card';
  card.dataset.role = 'registered-course-card';
  card.dataset.courseCode = courseDef.courseCode;
  card.dataset.groupCode = groupDef.groupCode;
  card.dataset.credits = String(courseDef.credits);

  const header = document.createElement('div');
  header.className = 'course-slip-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'course-slip-title-wrap';

  const stt = document.createElement('span');
  stt.className = 'course-stt-badge';
  stt.textContent = String(index + 1);

  const title = document.createElement('span');
  title.className = 'course-slip-title';
  title.dataset.role = 'course-heading';
  title.textContent = `${courseDef.courseCode} - ${courseDef.courseName}`;

  const credits = document.createElement('span');
  credits.className = 'course-credit-tag';
  credits.dataset.role = 'course-credits';
  credits.textContent = `${courseDef.credits} TC`;

  titleWrap.appendChild(stt);
  titleWrap.appendChild(title);
  titleWrap.appendChild(credits);
  header.appendChild(titleWrap);

  if (interactive) {
    const actions = document.createElement('div');
    actions.className = 'course-slip-actions';

    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'action-icon-btn btn-switch-class';
    switchBtn.dataset.action = 'open-switch-modal';
    switchBtn.dataset.courseCode = courseDef.courseCode;
    switchBtn.title = 'Chuyển lớp';
    switchBtn.textContent = '⇄ Chuyển lớp';
    switchBtn.addEventListener('click', () => openSwitchModal(courseDef.courseCode));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'action-icon-btn btn-delete-class';
    deleteBtn.dataset.action = 'open-delete-modal';
    deleteBtn.dataset.courseCode = courseDef.courseCode;
    deleteBtn.title = 'Xóa nhóm lớp';
    deleteBtn.textContent = '🗑 Xóa';
    deleteBtn.addEventListener('click', () => openDeleteModal(courseDef.courseCode));

    actions.appendChild(switchBtn);
    actions.appendChild(deleteBtn);
    header.appendChild(actions);
  }

  card.appendChild(header);
  card.appendChild(createGroupInfoTable(groupDef));
  card.appendChild(createScheduleSubtable(groupDef.schedules));
  return card;
}

function renderPeriodList() {
  dom.periodListBody.textContent = '';

  PERIODS_CATALOG.forEach((period, index) => {
    const tr = document.createElement('tr');
    tr.className = 'period-row';
    tr.dataset.role = 'period-row';
    tr.dataset.periodCode = period.code;

    const tdStt = document.createElement('td');
    tdStt.className = 'col-stt';
    tdStt.textContent = String(index + 1);

    const tdCode = document.createElement('td');
    const codeBtn = document.createElement('button');
    codeBtn.type = 'button';
    codeBtn.className = 'period-code-link';
    codeBtn.dataset.action = 'select-period';
    codeBtn.dataset.periodCode = period.code;
    codeBtn.textContent = period.code;
    codeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectPeriod(period.code);
    });
    tdCode.appendChild(codeBtn);

    const tdName = document.createElement('td');
    tdName.dataset.col = 'period-name';
    tdName.textContent = period.name;

    const tdTime = document.createElement('td');
    tdTime.textContent = `${period.from} → ${period.to}`;

    const tdStatus = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = period.isOpen ? 'period-status-open' : 'period-status-closed';
    badge.textContent = period.status;
    tdStatus.appendChild(badge);

    tr.appendChild(tdStt);
    tr.appendChild(tdCode);
    tr.appendChild(tdName);
    tr.appendChild(tdTime);
    tr.appendChild(tdStatus);
    tr.addEventListener('click', () => selectPeriod(period.code));

    dom.periodListBody.appendChild(tr);
  });
}

function getTotalCredits() {
  return enrolled.reduce((sum, item) => sum + (catalog[item.courseCode]?.credits ?? 0), 0);
}

function renderPreRegisteredView() {
  const period = getActivePeriod();
  dom.preRegPeriodHeading.textContent = `Bảng đăng ký môn học – Đợt ${period.code}`;
  dom.preRegPeriodMeta.textContent = period.name;
  dom.preRegCourseCount.textContent = String(enrolled.length);
  dom.preRegCreditCount.textContent = String(getTotalCredits());

  dom.preRegCourseList.textContent = '';
  if (enrolled.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'search-hint-empty';
    empty.textContent = 'Chưa có môn học nào được đăng ký trong đợt này.';
    dom.preRegCourseList.appendChild(empty);
    return;
  }

  enrolled.forEach((item, idx) => {
    const card = createRegisteredCourseCard(item, idx, false);
    if (card) dom.preRegCourseList.appendChild(card);
  });
}

function renderRegisteredSlip() {
  slipSeq += 1;
  dom.registeredCourseList.dataset.slipSeq = String(slipSeq);

  const period = getActivePeriod();
  dom.adjPeriodCodeLabel.textContent = period.code;
  dom.adjScheduleTableBody.textContent = '';
  const row = document.createElement('tr');
  const tdFrom = document.createElement('td');
  tdFrom.textContent = period.from;
  const tdTo = document.createElement('td');
  tdTo.textContent = period.to;
  row.appendChild(tdFrom);
  row.appendChild(tdTo);
  dom.adjScheduleTableBody.appendChild(row);

  dom.adjCourseCount.textContent = String(enrolled.length);
  dom.adjCreditCount.textContent = String(getTotalCredits());

  dom.registeredCourseList.textContent = '';
  if (enrolled.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'search-hint-empty';
    empty.textContent = 'Phiếu đăng ký hiện đang trống.';
    dom.registeredCourseList.appendChild(empty);
    return;
  }

  enrolled.forEach((item, idx) => {
    const card = createRegisteredCourseCard(item, idx, true);
    if (card) dom.registeredCourseList.appendChild(card);
  });
}

function renderSearchResults() {
  dom.searchResultsArea.textContent = '';

  if (!lastSearchQuery) {
    dom.searchResultsArea.dataset.searchState = 'IDLE';
    const hint = document.createElement('div');
    hint.className = 'search-hint-empty';
    hint.textContent = 'Nhập mã môn học (VD: CO2001, CO3001, CO3005, IM1031, MT2013) rồi bấm nút Tìm kiếm.';
    dom.searchResultsArea.appendChild(hint);
    return;
  }

  if (lastSearchMatchedCodes.length === 0) {
    dom.searchResultsArea.dataset.searchState = 'EMPTY';
    const empty = document.createElement('div');
    empty.className = 'search-hint-empty';
    empty.dataset.role = 'search-empty-message';
    empty.textContent = `Không tìm thấy môn học phù hợp với từ khóa "${lastSearchQuery}".`;
    dom.searchResultsArea.appendChild(empty);
    return;
  }

  dom.searchResultsArea.dataset.searchState = 'RESULTS';
  lastSearchMatchedCodes.forEach((code) => {
    const course = catalog[code];
    if (!course) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'search-result-course';
    wrapper.dataset.role = 'search-course-item';
    wrapper.dataset.courseCode = course.courseCode;

    const isExpanded = expandedCourseCodes.has(course.courseCode);

    // Bước 2: Dòng tên môn học có thể bấm để xổ danh sách nhóm lớp
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'search-course-trigger';
    trigger.dataset.action = 'toggle-course-groups';
    trigger.dataset.courseCode = course.courseCode;
    trigger.setAttribute('aria-expanded', String(isExpanded));

    const titleSpan = document.createElement('span');
    titleSpan.dataset.role = 'search-course-title';
    titleSpan.textContent = `${course.courseCode} - ${course.courseName} (${course.credits} TC)`;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'search-course-meta';
    metaSpan.textContent = isExpanded
      ? `▲ Đang hiển thị ${course.groups.length} nhóm lớp`
      : `▼ Bấm để xem ${course.groups.length} nhóm lớp`;

    trigger.appendChild(titleSpan);
    trigger.appendChild(metaSpan);
    trigger.addEventListener('click', () => handleToggleExpandCourse(course.courseCode));
    wrapper.appendChild(trigger);

    if (isExpanded) {
      const groupsContainer = document.createElement('div');
      groupsContainer.className = 'search-groups-container';
      groupsContainer.dataset.role = 'open-groups-list';
      groupsContainer.dataset.courseCode = course.courseCode;

      course.groups.forEach((group) => {
        const groupCard = document.createElement('div');
        groupCard.className = 'open-group-card';
        groupCard.dataset.role = 'open-group-item';
        groupCard.dataset.courseCode = course.courseCode;
        groupCard.dataset.groupCode = group.groupCode;

        const top = document.createElement('div');
        top.className = 'open-group-top';

        const badge = document.createElement('span');
        badge.className = 'open-group-badge';
        const avail = Math.max(0, group.maxSlots - group.enrolledCount);
        badge.textContent = `Nhóm ${group.groupCode} · Còn trống: ${avail}/${group.maxSlots}`;

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'mybk-btn mybk-btn-primary mybk-btn-sm';
        selectBtn.dataset.action = 'select-open-group';
        selectBtn.dataset.courseCode = course.courseCode;
        selectBtn.dataset.groupCode = group.groupCode;

        const alreadyEnrolledSame = enrolled.some(
          (e) => e.courseCode === course.courseCode && e.groupCode === group.groupCode,
        );
        if (alreadyEnrolledSame) {
          selectBtn.textContent = 'Đã đăng ký';
          selectBtn.disabled = true;
        } else if (avail <= 0) {
          selectBtn.textContent = 'Hết chỗ';
          selectBtn.disabled = true;
        } else {
          selectBtn.textContent = 'Chọn';
          selectBtn.addEventListener('click', () => handleSelectOpenGroup(course.courseCode, group.groupCode));
        }

        top.appendChild(badge);
        top.appendChild(selectBtn);
        groupCard.appendChild(top);
        groupCard.appendChild(createGroupInfoTable(group));
        groupCard.appendChild(createScheduleSubtable(group.schedules));
        groupsContainer.appendChild(groupCard);
      });

      wrapper.appendChild(groupsContainer);
    }

    dom.searchResultsArea.appendChild(wrapper);
  });
}

function renderStageVisibility() {
  const effectiveStage = getEffectiveStage();
  const period = getActivePeriod();

  dom.portalRoot.dataset.stage = effectiveStage;
  dom.portalRoot.dataset.periodCode = effectiveStage === 'PERIOD_LIST' ? '' : period.code;
  dom.portalRoot.dataset.periodName = effectiveStage === 'PERIOD_LIST' ? '' : period.name;

  // Cập nhật nhãn SSO
  if (simConfig.sessionExpired) {
    dom.portalSsoStatus.className = 'sso-pill sso-expired';
    dom.portalSsoStatus.textContent = 'SSO: Hết phiên đăng nhập';
  } else {
    dom.portalSsoStatus.className = 'sso-pill sso-active';
    dom.portalSsoStatus.textContent = 'SSO: Đang đăng nhập';
  }

  dom.stagePeriodList.classList.toggle('hidden', effectiveStage !== 'PERIOD_LIST');
  dom.stagePreRegistered.classList.toggle('hidden', effectiveStage !== 'PRE_REGISTERED_VIEW');
  dom.stageAdjustment.classList.toggle('hidden', effectiveStage !== 'ADJUSTMENT_VIEW');
  dom.stageServerError.classList.toggle('hidden', effectiveStage !== 'SERVER_ERROR');
  dom.stageSessionExpired.classList.toggle('hidden', effectiveStage !== 'SESSION_EXPIRED');

  const stageNames = {
    PERIOD_LIST: 'Trang chính / Danh sách đợt đăng ký',
    PRE_REGISTERED_VIEW: `Trang chính / Đợt ${period.code} / Bảng đăng ký (Xếp sẵn)`,
    ADJUSTMENT_VIEW: `Trang chính / Đợt ${period.code} / Đăng ký - Hiệu chỉnh`,
    SERVER_ERROR: 'Lỗi máy chủ (503 Service Temporarily Unavailable)',
    SESSION_EXPIRED: 'Xác thực SSO / Hết phiên đăng nhập',
  };
  dom.portalBreadcrumbText.textContent = stageNames[effectiveStage] || effectiveStage;

  // Đồng bộ nút màn hình trên Simulation Control Panel
  dom.simStageButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.simStage === currentStage);
  });
}

function renderAll() {
  renderPeriodList();
  renderPreRegisteredView();
  renderRegisteredSlip();
  renderSearchResults();
  renderStageVisibility();
}

// =========================================================
// XỬ LÝ CÁC LUỒNG NGHIỆP VỤ TRÊN GIAO DIỆN MYBK
// =========================================================

function selectPeriod(periodCode) {
  runSimulatedRequest(`Chọn đợt ${periodCode}`, () => {
    activePeriodCode = periodCode;
    currentStage = 'PRE_REGISTERED_VIEW';
    setPortalFeedback('', '');
    appendSimLog(`Chuyển sang Màn hình B (Bảng xếp sẵn) cho đợt ${periodCode}`, 'info');
    renderAll();
  });
}

function goToAdjustmentView() {
  runSimulatedRequest('Vào màn hình Đăng ký / Hiệu chỉnh', () => {
    currentStage = 'ADJUSTMENT_VIEW';
    setPortalFeedback('', '');
    appendSimLog(`Chuyển sang Màn hình C (Đăng ký / Hiệu chỉnh) cho đợt ${activePeriodCode}`, 'info');
    renderAll();
  });
}

function handleCourseSearch(rawKeyword) {
  const keyword = String(rawKeyword ?? '').trim();
  if (!keyword) {
    setPortalFeedback('error', 'Vui lòng nhập Mã môn học hoặc Tên môn học trước khi tìm kiếm.');
    appendSimLog('Tìm kiếm bị từ chối do từ khóa rỗng', 'warn');
    return;
  }

  runSimulatedRequest(`Tìm kiếm "${keyword}"`, () => {
    searchSeq += 1;
    dom.searchResultsArea.dataset.searchSeq = String(searchSeq);
    lastSearchQuery = keyword;
    expandedCourseCodes.clear();
    setPortalFeedback('', '');

    if (simConfig.emptySearchMode) {
      lastSearchMatchedCodes = [];
      appendSimLog(`Tìm "${keyword}" -> 0 kết quả (Mô phỏng tìm không thấy)`, 'warn');
      renderSearchResults();
      return;
    }

    const q = keyword.toUpperCase();
    lastSearchMatchedCodes = Object.values(catalog)
      .filter((c) => c.courseCode.toUpperCase().includes(q) || c.courseName.toUpperCase().includes(q))
      .map((c) => c.courseCode);

    appendSimLog(`Tìm "${keyword}" -> Tìm thấy ${lastSearchMatchedCodes.length} môn (${lastSearchMatchedCodes.join(', ') || 'không có'})`, 'info');
    renderSearchResults();
  });
}

function handleToggleExpandCourse(courseCode) {
  runSimulatedRequest(`Mở danh sách nhóm lớp ${courseCode}`, () => {
    if (expandedCourseCodes.has(courseCode)) {
      expandedCourseCodes.delete(courseCode);
    } else {
      expandedCourseCodes.add(courseCode);
    }
    searchSeq += 1;
    dom.searchResultsArea.dataset.searchSeq = String(searchSeq);
    appendSimLog(`Mở/đóng danh sách nhóm lớp môn ${courseCode}`, 'info');
    renderSearchResults();
  });
}

function handleSelectOpenGroup(courseCode, groupCode) {
  runSimulatedRequest(`Chọn đăng ký ${courseCode} (${groupCode})`, () => {
    const courseDef = catalog[courseCode];
    const groupDef = courseDef?.groups.find((g) => g.groupCode === groupCode);
    if (!courseDef || !groupDef) {
      setPortalFeedback('error', `Không tìm thấy môn ${courseCode} hoặc nhóm ${groupCode}.`);
      return;
    }

    const existing = enrolled.find((e) => e.courseCode === courseCode);
    if (existing) {
      setPortalFeedback('error', `Môn ${courseCode} đã có trong Phiếu đăng ký (nhóm ${existing.groupCode}). Vui lòng dùng nút Chuyển lớp.`);
      appendSimLog(`Đăng ký ${courseCode} (${groupCode}) thất bại: môn đã tồn tại`, 'warn');
      return;
    }

    if (groupDef.enrolledCount >= groupDef.maxSlots) {
      setPortalFeedback('slot_full', `Nhóm lớp ${groupCode} của môn ${courseCode} đã đủ sĩ số (${groupDef.enrolledCount}/${groupDef.maxSlots}).`);
      appendSimLog(`Đăng ký ${courseCode} (${groupCode}) thất bại: hết chỗ`, 'warn');
      return;
    }

    const conflict = detectScheduleConflict(groupDef.schedules, null);
    if (conflict.conflict) {
      const msg = `Không thể đăng ký ${courseCode} (${groupCode}) do trùng lịch học với môn ${conflict.withCourseCode} (${conflict.withCourseName}) vào ${conflict.day}, tiết ${conflict.periods.join(', ')}.`;
      setPortalFeedback('conflict', msg, { conflictCourse: conflict.withCourseCode });
      appendSimLog(msg, 'error');
      return;
    }

    // Tự động xác nhận đăng ký ngay (không cần nút Lưu tổng)
    groupDef.enrolledCount += 1;
    enrolled.push({ courseCode, groupCode });
    const okMsg = `Đăng ký thành công môn ${courseCode} - ${courseDef.courseName} (Nhóm ${groupCode}). Đã cập nhật Phiếu đăng ký.`;
    setPortalFeedback('success', okMsg);
    appendSimLog(`ADD thành công: ${courseCode} (${groupCode})`, 'success');
    renderAll();
  });
}

// =========================================================
// MODAL CHUYỂN LỚP (⇄)
// =========================================================

function openSwitchModal(courseCode) {
  const courseDef = catalog[courseCode];
  const currentEntry = enrolled.find((e) => e.courseCode === courseCode);
  if (!courseDef || !currentEntry) return;

  pendingSwitchCourseCode = courseCode;
  dom.switchClassModal.dataset.modalCourse = courseCode;
  dom.switchModalTitle.textContent = `Chuyển nhóm lớp: ${courseDef.courseCode} - ${courseDef.courseName} (Hiện tại: ${currentEntry.groupCode})`;
  setModalFeedback('', '');

  dom.switchModalBody.textContent = '';

  courseDef.groups.forEach((group) => {
    const item = document.createElement('div');
    item.className = 'open-group-card';
    item.dataset.role = 'switch-option-item';
    item.dataset.courseCode = courseDef.courseCode;
    item.dataset.groupCode = group.groupCode;

    const top = document.createElement('div');
    top.className = 'open-group-top';

    const avail = Math.max(0, group.maxSlots - group.enrolledCount);
    const isCurrent = group.groupCode === currentEntry.groupCode;

    const badge = document.createElement('span');
    badge.className = 'open-group-badge';
    badge.textContent = isCurrent
      ? `Nhóm ${group.groupCode} (Đang đăng ký · ${group.enrolledCount}/${group.maxSlots})`
      : `Nhóm ${group.groupCode} · Còn trống: ${avail}/${group.maxSlots}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mybk-btn mybk-btn-primary mybk-btn-sm';
    btn.dataset.action = 'confirm-switch-group';
    btn.dataset.courseCode = courseDef.courseCode;
    btn.dataset.groupCode = group.groupCode;

    if (isCurrent) {
      btn.textContent = 'Nhóm hiện tại';
      btn.disabled = true;
    } else if (avail <= 0) {
      btn.textContent = 'Hết chỗ';
      btn.disabled = true;
    } else {
      btn.textContent = 'Chọn chuyển';
      btn.addEventListener('click', () => handleConfirmSwitchGroup(courseDef.courseCode, group.groupCode));
    }

    top.appendChild(badge);
    top.appendChild(btn);
    item.appendChild(top);
    item.appendChild(createGroupInfoTable(group));
    item.appendChild(createScheduleSubtable(group.schedules));
    dom.switchModalBody.appendChild(item);
  });

  dom.switchClassModal.classList.remove('hidden');
  appendSimLog(`Mở popup Chuyển lớp cho ${courseCode}`, 'info');
}

function closeSwitchModal() {
  pendingSwitchCourseCode = null;
  dom.switchClassModal.dataset.modalCourse = '';
  dom.switchClassModal.classList.add('hidden');
  setModalFeedback('', '');
}

function handleConfirmSwitchGroup(courseCode, targetGroupCode) {
  runSimulatedRequest(
    `Chuyển lớp ${courseCode} -> ${targetGroupCode}`,
    () => {
      // Kiểm tra chế độ mô phỏng nút chuyển lớp luôn thất bại
      if (simConfig.switchMode === 'ALWAYS_FAIL') {
        const failMsg = 'Chức năng chuyển lớp tạm lỗi, vui lòng thử lại sau.';
        setModalFeedback('error', failMsg);
        setPortalFeedback('error', failMsg);
        appendSimLog(`SWITCH ${courseCode} -> ${targetGroupCode}: Thất bại theo cấu hình giả lập`, 'error');
        return;
      }

      const courseDef = catalog[courseCode];
      const currentEntry = enrolled.find((e) => e.courseCode === courseCode);
      const oldGroup = courseDef?.groups.find((g) => g.groupCode === currentEntry?.groupCode);
      const newGroup = courseDef?.groups.find((g) => g.groupCode === targetGroupCode);

      if (!courseDef || !currentEntry || !oldGroup || !newGroup) {
        setModalFeedback('error', 'Không tìm thấy thông tin nhóm lớp mục tiêu.');
        return;
      }

      if (newGroup.enrolledCount >= newGroup.maxSlots) {
        const fullMsg = `Nhóm ${targetGroupCode} đã đầy sĩ số (${newGroup.enrolledCount}/${newGroup.maxSlots}).`;
        setModalFeedback('slot_full', fullMsg);
        setPortalFeedback('slot_full', fullMsg);
        appendSimLog(`SWITCH ${courseCode} -> ${targetGroupCode}: Hết chỗ`, 'warn');
        return;
      }

      // Kiểm tra trùng lịch (loại trừ lịch cũ của chính môn đang chuyển)
      const conflict = detectScheduleConflict(newGroup.schedules, courseCode);
      if (conflict.conflict) {
        const conflictMsg = `Không thể chuyển lớp ${courseCode} sang nhóm ${targetGroupCode} do trùng lịch học với môn ${conflict.withCourseCode} (${conflict.withCourseName}) vào ${conflict.day}, tiết ${conflict.periods.join(', ')}.`;
        setModalFeedback('conflict', conflictMsg, { conflictCourse: conflict.withCourseCode });
        setPortalFeedback('conflict', conflictMsg, { conflictCourse: conflict.withCourseCode });
        appendSimLog(conflictMsg, 'error');
        return;
      }

      // Cập nhật sĩ số & phiếu đăng ký
      oldGroup.enrolledCount = Math.max(0, oldGroup.enrolledCount - 1);
      newGroup.enrolledCount += 1;
      const oldGroupCode = currentEntry.groupCode;
      currentEntry.groupCode = targetGroupCode;

      closeSwitchModal();
      const okMsg = `Chuyển lớp thành công môn ${courseCode}: ${oldGroupCode} → ${targetGroupCode}.`;
      setPortalFeedback('success', okMsg);
      appendSimLog(`SWITCH thành công: ${courseCode} (${oldGroupCode} -> ${targetGroupCode})`, 'success');
      renderAll();
    },
    { inSwitchModal: true },
  );
}

// =========================================================
// MODAL XÁC NHẬN XÓA NHÓM LỚP (KHÔNG DÙNG window.confirm)
// =========================================================

function openDeleteModal(courseCode) {
  const courseDef = catalog[courseCode];
  const currentEntry = enrolled.find((e) => e.courseCode === courseCode);
  if (!courseDef || !currentEntry) return;

  pendingDeleteCourseCode = courseCode;
  dom.deleteConfirmModal.dataset.modalCourse = courseCode;
  dom.deleteModalMessage.textContent = `Bạn có chắc chắn muốn xóa môn ${courseDef.courseCode} - ${courseDef.courseName} (Nhóm ${currentEntry.groupCode}) khỏi Phiếu đăng ký không?`;
  dom.deleteConfirmModal.classList.remove('hidden');
  appendSimLog(`Mở modal xác nhận xóa môn ${courseCode}`, 'info');
}

function closeDeleteModal() {
  pendingDeleteCourseCode = null;
  dom.deleteConfirmModal.dataset.modalCourse = '';
  dom.deleteConfirmModal.classList.add('hidden');
}

function handleConfirmDeleteCourse() {
  const courseCode = pendingDeleteCourseCode;
  if (!courseCode) return;

  runSimulatedRequest(`Xóa môn ${courseCode}`, () => {
    const idx = enrolled.findIndex((e) => e.courseCode === courseCode);
    if (idx === -1) {
      closeDeleteModal();
      setPortalFeedback('error', `Môn ${courseCode} không còn tồn tại trong Phiếu đăng ký.`);
      return;
    }

    const removed = enrolled[idx];
    const courseDef = catalog[removed.courseCode];
    const groupDef = courseDef?.groups.find((g) => g.groupCode === removed.groupCode);
    if (groupDef) {
      groupDef.enrolledCount = Math.max(0, groupDef.enrolledCount - 1);
    }

    enrolled.splice(idx, 1);
    closeDeleteModal();
    const msg = `Đã xóa môn ${removed.courseCode} (Nhóm ${removed.groupCode}) khỏi Phiếu đăng ký.`;
    setPortalFeedback('success', msg);
    appendSimLog(`REMOVE thành công: ${removed.courseCode} (${removed.groupCode})`, 'success');
    renderAll();
  });
}

// =========================================================
// RESET & GẮN SỰ KIỆN SIMULATION CONTROL PANEL
// =========================================================

function resetMockData() {
  catalog = createInitialCatalog();
  enrolled = createInitialEnrolledList();
  activePeriodCode = 'HK262_D2';
  currentStage = 'ADJUSTMENT_VIEW';
  lastSearchQuery = '';
  lastSearchMatchedCodes = [];
  expandedCourseCodes.clear();
  closeSwitchModal();
  closeDeleteModal();

  simConfig.switchMode = 'NORMAL';
  simConfig.server503Mode = 'OFF';
  simConfig.server503Remaining = Number(dom.sim503FailCount.value) || 2;
  simConfig.networkDelayMs = 400;
  simConfig.uncertainMode = false;
  simConfig.emptySearchMode = false;
  simConfig.sessionExpired = false;

  dom.courseSearchInput.value = '';
  dom.simSwitchMode.value = 'NORMAL';
  dom.simServer503Mode.value = 'OFF';
  dom.simNetworkDelay.value = '400';
  dom.simUncertainCheckbox.checked = false;
  dom.simEmptySearchCheckbox.checked = false;
  dom.simSessionExpiredCheckbox.checked = false;
  update503CounterUI();

  setPortalFeedback('info', 'Đã khôi phục toàn bộ dữ liệu mô phỏng MyBK về trạng thái mặc định.');
  appendSimLog('Reset toàn bộ dữ liệu Mock & kịch bản lỗi về mặc định', 'info');
  renderAll();
}

function bindEvents() {
  // Màn hình B -> A / C
  dom.btnGoHome.addEventListener('click', () => {
    runSimulatedRequest('Về Trang chính (Danh sách đợt)', () => {
      currentStage = 'PERIOD_LIST';
      setPortalFeedback('', '');
      renderAll();
    });
  });

  dom.btnGoAdjustment.addEventListener('click', goToAdjustmentView);

  // Màn hình C -> B / A
  dom.btnBackToPreReg.addEventListener('click', () => {
    runSimulatedRequest('Quay lại Bảng xếp sẵn', () => {
      currentStage = 'PRE_REGISTERED_VIEW';
      setPortalFeedback('', '');
      renderAll();
    });
  });

  dom.btnBackToPeriods.addEventListener('click', () => {
    runSimulatedRequest('Quay lại Danh sách đợt', () => {
      currentStage = 'PERIOD_LIST';
      setPortalFeedback('', '');
      renderAll();
    });
  });

  // Tìm kiếm môn học
  dom.courseSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleCourseSearch(dom.courseSearchInput.value);
  });

  // Nút trên màn hình lỗi 503 / SSO
  dom.btnRetryServerError.addEventListener('click', () => {
    if (simConfig.server503Mode === 'ALWAYS_503') {
      appendSimLog('Thử tải lại -> Vẫn đang ở chế độ Luôn lỗi 503', 'error');
      return;
    }
    renderStageVisibility();
  });

  dom.btnMockRelogin.addEventListener('click', () => {
    simConfig.sessionExpired = false;
    dom.simSessionExpiredCheckbox.checked = false;
    appendSimLog('Đăng nhập lại SSO thành công', 'success');
    renderAll();
  });

  // Modals
  dom.btnCloseSwitchModal.addEventListener('click', closeSwitchModal);
  dom.btnCancelSwitchModal.addEventListener('click', closeSwitchModal);
  dom.btnCloseDeleteModal.addEventListener('click', closeDeleteModal);
  dom.btnCancelDeleteModal.addEventListener('click', closeDeleteModal);
  dom.btnConfirmDeleteModal.addEventListener('click', handleConfirmDeleteCourse);

  // Simulation Control Panel
  dom.simStageButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextStage = btn.dataset.simStage;
      if (!nextStage) return;
      currentStage = nextStage;
      closeSwitchModal();
      closeDeleteModal();
      setPortalFeedback('', '');
      appendSimLog(`[SimPanel] Chuyển nhanh sang màn hình ${nextStage}`, 'info');
      renderAll();
    });
  });

  dom.simSwitchMode.addEventListener('change', (e) => {
    simConfig.switchMode = e.target.value;
    appendSimLog(`[SimPanel] Chế độ Chuyển lớp: ${simConfig.switchMode}`, 'info');
  });

  dom.simServer503Mode.addEventListener('change', (e) => {
    simConfig.server503Mode = e.target.value;
    if (simConfig.server503Mode === 'TRANSIENT_N') {
      simConfig.server503Remaining = Math.max(1, Number(dom.sim503FailCount.value) || 2);
    }
    update503CounterUI();
    appendSimLog(`[SimPanel] Chế độ lỗi 503: ${simConfig.server503Mode}`, 'warn');
    renderStageVisibility();
  });

  dom.sim503FailCount.addEventListener('change', (e) => {
    const val = Math.max(1, Math.min(10, Number(e.target.value) || 1));
    e.target.value = String(val);
    simConfig.server503Remaining = val;
    update503CounterUI();
  });

  dom.simNetworkDelay.addEventListener('change', (e) => {
    simConfig.networkDelayMs = Math.max(0, Number(e.target.value) || 0);
    appendSimLog(`[SimPanel] Độ trễ mạng: ${simConfig.networkDelayMs}ms`, 'info');
  });

  dom.simUncertainCheckbox.addEventListener('change', (e) => {
    simConfig.uncertainMode = e.target.checked;
    appendSimLog(`[SimPanel] Mô phỏng UNCERTAIN: ${simConfig.uncertainMode ? 'BẬT' : 'TẮT'}`, 'warn');
  });

  dom.simEmptySearchCheckbox.addEventListener('change', (e) => {
    simConfig.emptySearchMode = e.target.checked;
    appendSimLog(`[SimPanel] Mô phỏng tìm không ra kết quả: ${simConfig.emptySearchMode ? 'BẬT' : 'TẮT'}`, 'warn');
  });

  dom.simSessionExpiredCheckbox.addEventListener('change', (e) => {
    simConfig.sessionExpired = e.target.checked;
    appendSimLog(`[SimPanel] Mô phỏng hết phiên SSO: ${simConfig.sessionExpired ? 'BẬT' : 'TẮT'}`, 'warn');
    renderStageVisibility();
  });

  dom.simResetBtn.addEventListener('click', resetMockData);
  dom.simClearLogBtn.addEventListener('click', () => {
    dom.simMiniLog.textContent = '';
  });
}

// Khởi chạy trang Mock
bindEvents();
update503CounterUI();
renderAll();
appendSimLog('Khởi tạo môi trường giả lập MyBK – HCMUT (HK262_D2, 6 môn xếp sẵn)', 'success');
