import {
  ACTIONS,
  ADAPTER_ACTION_RESULTS,
  COURSE_RESULTS,
  MODES,
  PAGE_STAGES,
  RUN_STATES,
} from '../core/constants.js';
import { BaseRegistrationAdapter } from '../content/adapters/base-adapter.js';
import { MyBKAdapter } from '../content/adapters/mybk-adapter.js';
import {
  findPreliminaryScheduleConflict,
  RegistrationEngine,
} from '../core/registration-engine.js';

/**
 * Helper assert bằng JavaScript thuần (không phụ thuộc module `node:*`)
 * để chạy đồng nhất trên cả trình duyệt Chrome lẫn Node.js.
 */
const assert = {
  equal(actual, expected, message = '') {
    if (!Object.is(actual, expected)) {
      const prefix = message ? `${message} — ` : '';
      throw new Error(
        `${prefix}Kỳ vọng ${JSON.stringify(expected)}, nhưng nhận được ${JSON.stringify(actual)}`,
      );
    }
  },
  deepEqual(actual, expected, message = '') {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) {
      const prefix = message ? `${message} — ` : '';
      throw new Error(`${prefix}Kỳ vọng ${b}, nhưng nhận được ${a}`);
    }
  },
  ok(value, message = '') {
    if (!value) {
      throw new Error(message || `Kỳ vọng giá trị truthy, nhưng nhận được ${JSON.stringify(value)}`);
    }
  },
};

/**
 * Fake Adapter chạy hoàn toàn trong bộ nhớ (0 DOM) để kiểm thử máy trạng thái RegistrationEngine.
 */
export class FakeRegistrationAdapter extends BaseRegistrationAdapter {
  static isImplemented = true;
  static supportsVerifiedDelete = true;

  constructor(config = {}) {
    super('FakeRegistrationAdapter');
    this._implementedOverride = config.isImplemented;
    this._supportsVerifiedDeleteOverride = config.supportsVerifiedDelete;
    this.stage = config.stage || PAGE_STAGES.ADJUSTMENT_VIEW;
    this.periodCode = config.periodCode || 'HK262_D2';
    this.isLoggedIn = config.isLoggedIn !== undefined ? config.isLoggedIn : true;

    this.catalog = JSON.parse(JSON.stringify(config.catalog || createBaseCatalog()));
    this.enrolled = JSON.parse(JSON.stringify(config.enrolled || createBaseEnrolled()));

    this.faults = {
      alwaysFailSwitch: Boolean(config.faults?.alwaysFailSwitch),
      server503Count: Number(config.faults?.server503Count || 0),
      alwaysServer503: Boolean(config.faults?.alwaysServer503),
      uncertainOnSwitch: Boolean(config.faults?.uncertainOnSwitch),
      failAddAfterRemove: Boolean(config.faults?.failAddAfterRemove),
    };

    this.calls = [];
    this.onAfterCall = config.onAfterCall || null;
  }

  get isImplemented() {
    if (typeof this._implementedOverride === 'boolean') {
      return this._implementedOverride;
    }
    return true;
  }

  get supportsVerifiedDelete() {
    if (typeof this._supportsVerifiedDeleteOverride === 'boolean') {
      return this._supportsVerifiedDeleteOverride;
    }
    return true;
  }

  recordCall(method, args = {}) {
    this.calls.push({ method, args });
    if (typeof this.onAfterCall === 'function') {
      this.onAfterCall(method, args, this);
    }
  }

  consumeTransient503() {
    if (this.faults.alwaysServer503) return true;
    if (this.faults.server503Count > 0) {
      this.faults.server503Count -= 1;
      return true;
    }
    return false;
  }

  async checkPageReady() {
    this.recordCall('checkPageReady');
    if (!this.isLoggedIn || this.stage === PAGE_STAGES.SESSION_EXPIRED) {
      return {
        ready: false,
        stage: PAGE_STAGES.SESSION_EXPIRED,
        periodCode: null,
        isLoggedIn: false,
        reason: 'Phiên SSO đã hết hạn (fake).',
        httpStatus: 401,
      };
    }
    if (this.consumeTransient503()) {
      return {
        ready: false,
        stage: PAGE_STAGES.SERVER_ERROR,
        periodCode: this.periodCode,
        isLoggedIn: true,
        reason: '503 Service Temporarily Unavailable (fake).',
        httpStatus: 503,
      };
    }
    return {
      ready: true,
      stage: this.stage,
      periodCode: this.stage === PAGE_STAGES.PERIOD_LIST ? null : this.periodCode,
      isLoggedIn: true,
      reason: `Fake stage ${this.stage}`,
      httpStatus: null,
    };
  }

  async navigateToAdjustmentView(periodCode = '') {
    this.recordCall('navigateToAdjustmentView', { periodCode });
    if (!this.isLoggedIn) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED, message: 'Hết phiên SSO.' };
    }
    if (this.consumeTransient503()) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: '503 khi điều hướng.',
      };
    }
    this.stage = PAGE_STAGES.ADJUSTMENT_VIEW;
    if (periodCode) this.periodCode = periodCode;
    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      stage: PAGE_STAGES.ADJUSTMENT_VIEW,
      message: `Đã vào ADJUSTMENT_VIEW (${this.periodCode}).`,
    };
  }

  async getCurrentCourses() {
    this.recordCall('getCurrentCourses');
    return this.enrolled.map((item) => {
      const c = this.catalog[item.courseCode];
      const g = c.groups.find((grp) => grp.groupCode === item.groupCode);
      return {
        courseCode: c.courseCode,
        courseName: c.courseName,
        credits: c.credits,
        groupCode: g.groupCode,
        theoryGroup: g.theoryGroup || g.groupCode,
        labGroup: g.labGroup || '--',
        enrolledCount: g.enrolledCount,
        maxSlots: g.maxSlots,
        availableSlots: Math.max(0, g.maxSlots - g.enrolledCount),
        theoryMaxSlots: g.theoryMaxSlots || 80,
        schedules: JSON.parse(JSON.stringify(g.schedules || [])),
      };
    });
  }

  async checkTargetAvailability(courseCode, preferredGroups = [], options = {}) {
    const code = courseCode.toUpperCase();
    const minSlots = options.minAvailableSlots ?? 1;
    this.recordCall('checkTargetAvailability', { courseCode: code, preferredGroups, minSlots });

    if (!this.isLoggedIn) {
      return { ok: false, status: 'SESSION_EXPIRED', courseCode: code, allGroups: [], matchedGroups: [], bestEligibleGroup: null, message: 'Hết phiên SSO.' };
    }
    if (this.consumeTransient503()) {
      return {
        ok: false,
        status: 'SERVER_ERROR',
        transientServerError: true,
        courseCode: code,
        allGroups: [],
        matchedGroups: [],
        bestEligibleGroup: null,
        message: '503 khi tìm kiếm môn.',
      };
    }

    const c = this.catalog[code];
    if (!c) {
      return { ok: false, status: 'NOT_FOUND', courseCode: code, allGroups: [], matchedGroups: [], bestEligibleGroup: null, message: 'Không tìm thấy môn.' };
    }

    const allGroups = c.groups.map((g) => ({
      groupCode: g.groupCode,
      theoryGroup: g.theoryGroup || g.groupCode,
      labGroup: g.labGroup || '--',
      enrolledCount: g.enrolledCount,
      maxSlots: g.maxSlots,
      availableSlots: Math.max(0, g.maxSlots - g.enrolledCount),
      theoryMaxSlots: g.theoryMaxSlots || 80,
      schedules: JSON.parse(JSON.stringify(g.schedules || [])),
      isSelectable: g.maxSlots - g.enrolledCount > 0,
    }));

    const matchedGroups = preferredGroups
      .map((pref) => allGroups.find((g) => g.groupCode.toUpperCase() === pref.toUpperCase()))
      .filter(Boolean);

    const bestEligibleGroup = matchedGroups.find((g) => g.isSelectable && g.availableSlots >= minSlots) || null;
    return {
      ok: true,
      status: 'FOUND',
      courseCode: code,
      courseName: c.courseName,
      allGroups,
      matchedGroups,
      bestEligibleGroup,
      message: 'OK',
      transientServerError: false,
    };
  }

  async trySwitchCourse(coursePlan) {
    const code = coursePlan.currentCourseCode.toUpperCase();
    const targetCode = (coursePlan.targetCourseCode || code).toUpperCase();
    const prefs = coursePlan.preferredGroups || [];
    this.recordCall('trySwitchCourse', { courseCode: code, targetCode, preferredGroups: prefs });

    if (!this.isLoggedIn) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED, message: 'Hết phiên SSO.' };
    }
    if (this.consumeTransient503()) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: '503 khi chuyển lớp.',
      };
    }
    if (this.faults.uncertainOnSwitch) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.UNCERTAIN,
        message: 'DOM treo không cập nhật sau khi bấm chuyển lớp.',
      };
    }
    if (this.faults.alwaysFailSwitch || targetCode !== code) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.FAILED,
        message: 'Chức năng chuyển lớp tạm lỗi, vui lòng thử lại sau.',
      };
    }

    const c = this.catalog[code];
    const currentEntry = this.enrolled.find((e) => e.courseCode === code);
    if (!c || !currentEntry) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.NOT_FOUND, message: 'Không tìm thấy môn.' };
    }

    const matched = prefs
      .map((p) => c.groups.find((g) => g.groupCode.toUpperCase() === p.toUpperCase()))
      .filter(Boolean);

    if (matched.length === 0) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.NOT_FOUND, message: 'Không thấy nhóm ưu tiên.' };
    }

    const openGroup = matched.find((g) => g.groupCode !== currentEntry.groupCode && g.enrolledCount < g.maxSlots);
    if (!openGroup) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SLOT_FULL, message: 'Tất cả nhóm ưu tiên đã đầy.' };
    }

    const currentCourses = await this.getCurrentCourses();
    const conflict = findPreliminaryScheduleConflict(openGroup.schedules, currentCourses, code);
    if (conflict.conflict) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT,
        conflictCourseCode: conflict.withCourseCode,
        message: `Trùng lịch học với môn ${conflict.withCourseCode}.`,
      };
    }

    const oldGroup = c.groups.find((g) => g.groupCode === currentEntry.groupCode);
    if (oldGroup) oldGroup.enrolledCount = Math.max(0, oldGroup.enrolledCount - 1);
    openGroup.enrolledCount += 1;
    currentEntry.groupCode = openGroup.groupCode;

    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      appliedGroup: openGroup.groupCode,
      message: `Đã chuyển ${code} sang ${openGroup.groupCode}.`,
    };
  }

  async removeCourse(courseCode) {
    const code = courseCode.toUpperCase();
    this.recordCall('removeCourse', { courseCode: code });

    if (!this.isLoggedIn) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED, message: 'Hết phiên SSO.' };
    }
    if (this.consumeTransient503()) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: '503 khi xóa môn.',
      };
    }

    const idx = this.enrolled.findIndex((e) => e.courseCode === code);
    if (idx === -1) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.NOT_FOUND, message: 'Không thấy môn để xóa.' };
    }

    const removed = this.enrolled[idx];
    const g = this.catalog[code]?.groups.find((grp) => grp.groupCode === removed.groupCode);
    if (g) g.enrolledCount = Math.max(0, g.enrolledCount - 1);
    this.enrolled.splice(idx, 1);

    return { success: true, status: ADAPTER_ACTION_RESULTS.SUCCESS, message: `Đã xóa ${code}.` };
  }

  async searchAndAddCourse(courseCode, preferredGroups = []) {
    const code = courseCode.toUpperCase();
    this.recordCall('searchAndAddCourse', { courseCode: code, preferredGroups });

    if (!this.isLoggedIn) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SESSION_EXPIRED, message: 'Hết phiên SSO.' };
    }
    if (this.consumeTransient503()) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SERVER_ERROR,
        transientServerError: true,
        message: '503 khi đăng ký môn.',
      };
    }
    if (this.faults.failAddAfterRemove) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SLOT_FULL, message: 'Nhóm đã bị đầy đột ngột.' };
    }

    const c = this.catalog[code];
    if (!c) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.NOT_FOUND, message: 'Không tìm thấy môn.' };
    }

    const matched = preferredGroups
      .map((p) => c.groups.find((g) => g.groupCode.toUpperCase() === p.toUpperCase()))
      .filter(Boolean);

    const openGroup = matched.find((g) => g.enrolledCount < g.maxSlots);
    if (!openGroup) {
      return { success: false, status: ADAPTER_ACTION_RESULTS.SLOT_FULL, message: 'Hết chỗ.' };
    }

    const currentCourses = await this.getCurrentCourses();
    const conflict = findPreliminaryScheduleConflict(openGroup.schedules, currentCourses, null);
    if (conflict.conflict) {
      return {
        success: false,
        status: ADAPTER_ACTION_RESULTS.SCHEDULE_CONFLICT,
        conflictCourseCode: conflict.withCourseCode,
        message: `Trùng lịch với môn ${conflict.withCourseCode}.`,
      };
    }

    openGroup.enrolledCount += 1;
    this.enrolled.push({ courseCode: code, groupCode: openGroup.groupCode });

    return {
      success: true,
      status: ADAPTER_ACTION_RESULTS.SUCCESS,
      appliedGroup: openGroup.groupCode,
      message: `Đã đăng ký ${code} nhóm ${openGroup.groupCode}.`,
    };
  }

  async verifyCourseState(coursePlan, options = {}) {
    this.recordCall('verifyCourseState', { action: coursePlan.action, expectedGroup: options.expectedGroup || null });
    const courses = await this.getCurrentCourses();
    const currentCode = String(coursePlan.currentCourseCode || '').toUpperCase();
    const targetCode = String(coursePlan.targetCourseCode || '').toUpperCase();

    if (coursePlan.action === ACTIONS.REMOVE) {
      const rec = courses.find((c) => c.courseCode === currentCode) || null;
      return { verified: rec === null, status: rec === null ? ADAPTER_ACTION_RESULTS.SUCCESS : ADAPTER_ACTION_RESULTS.FAILED, currentRecord: rec, message: '' };
    }

    const code = targetCode || currentCode;
    const rec = courses.find((c) => c.courseCode === code) || null;
    if (!rec) {
      return { verified: false, status: ADAPTER_ACTION_RESULTS.FAILED, currentRecord: null, message: 'Không thấy môn.' };
    }

    const expected = options.expectedGroup ? options.expectedGroup.toUpperCase() : null;
    const prefs = (coursePlan.preferredGroups || []).map((g) => g.toUpperCase());
    const matches = expected ? rec.groupCode.toUpperCase() === expected : (prefs.length === 0 || prefs.includes(rec.groupCode.toUpperCase()));

    return {
      verified: matches,
      status: matches ? ADAPTER_ACTION_RESULTS.SUCCESS : ADAPTER_ACTION_RESULTS.FAILED,
      currentRecord: rec,
      message: '',
    };
  }
}

function createBaseCatalog() {
  return {
    CO2001: {
      courseCode: 'CO2001',
      courseName: 'Kỹ năng Chuyên nghiệp cho Kỹ sư',
      credits: 3,
      groups: [
        { groupCode: 'L01', enrolledCount: 36, maxSlots: 40, schedules: [{ day: 'Thứ 2', periods: [4, 5, 6], weeksText: '123456' }] },
        { groupCode: 'L02', enrolledCount: 25, maxSlots: 40, schedules: [{ day: 'Thứ 4', periods: [7, 8, 9], weeksText: '123456' }] },
        { groupCode: 'L03', enrolledCount: 40, maxSlots: 40, schedules: [{ day: 'Thứ 5', periods: [7, 8, 9], weeksText: '123456' }] },
        { groupCode: 'L04', enrolledCount: 39, maxSlots: 40, schedules: [{ day: 'Thứ 6', periods: [7, 8, 9], weeksText: '123456' }] },
        { groupCode: 'L05', enrolledCount: 37, maxSlots: 40, schedules: [{ day: 'Thứ 7', periods: [4, 5, 6], weeksText: '123456' }] },
      ],
    },
    SP1035: {
      courseCode: 'SP1035',
      courseName: 'Chủ nghĩa xã hội khoa học',
      credits: 2,
      groups: [
        { groupCode: 'L03', enrolledCount: 78, maxSlots: 140, schedules: [{ day: 'Thứ 3', periods: [8, 9], weeksText: '123456' }] },
      ],
    },
    IM1031: {
      courseCode: 'IM1031',
      courseName: 'Khởi nghiệp công nghệ',
      credits: 3,
      groups: [
        { groupCode: 'L07', enrolledCount: 32, maxSlots: 40, schedules: [{ day: 'Thứ 4', periods: [4, 5, 6], weeksText: '123456' }] },
        { groupCode: 'L05', enrolledCount: 25, maxSlots: 40, schedules: [{ day: 'Thứ 5', periods: [4, 5, 6], weeksText: '123456' }] },
        { groupCode: 'L08', enrolledCount: 22, maxSlots: 40, schedules: [{ day: 'Thứ 6', periods: [4, 5, 6], weeksText: '123456' }] },
      ],
    },
    MT2013: {
      courseCode: 'MT2013',
      courseName: 'Xác suất và Thống kê',
      credits: 4,
      groups: [
        { groupCode: 'L01', enrolledCount: 55, maxSlots: 60, schedules: [{ day: 'Thứ 5', periods: [4, 5, 6], weeksText: '123456' }] },
        { groupCode: 'L02', enrolledCount: 25, maxSlots: 60, schedules: [{ day: 'Thứ 2', periods: [2, 3], weeksText: '123456' }] },
      ],
    },
    CO2017: {
      courseCode: 'CO2017',
      courseName: 'Hệ điều hành',
      credits: 3,
      groups: [
        { groupCode: 'L01_L02', enrolledCount: 40, maxSlots: 40, schedules: [{ day: 'Thứ 6', periods: [4, 5, 6], weeksText: '123456' }] },
        { groupCode: 'L04_L04', enrolledCount: 30, maxSlots: 40, schedules: [{ day: 'Thứ 4', periods: [4, 5, 6], weeksText: '123456' }] },
      ],
    },
    CO3001: {
      courseCode: 'CO3001',
      courseName: 'Công nghệ Phần mềm',
      credits: 3,
      groups: [
        { groupCode: 'L01', enrolledCount: 25, maxSlots: 40, schedules: [{ day: 'Thứ 2', periods: [7, 8, 9], weeksText: '123456' }] },
        { groupCode: 'L02', enrolledCount: 40, maxSlots: 40, schedules: [{ day: 'Thứ 4', periods: [2, 3, 4], weeksText: '123456' }] },
      ],
    },
  };
}

function createBaseEnrolled() {
  return [
    { courseCode: 'CO2001', groupCode: 'L01' },
    { courseCode: 'SP1035', groupCode: 'L03' },
    { courseCode: 'IM1031', groupCode: 'L07' },
    { courseCode: 'MT2013', groupCode: 'L01' },
    { courseCode: 'CO2017', groupCode: 'L01_L02' },
  ];
}

// =============================================================================
// BỘ 15 TEST CASES ĐỘC LẬP CHO REGISTRATION ENGINE & SAFETY GUARDS (v1.0.0)
// =============================================================================

export const ENGINE_TESTS = [
  {
    id: 'T01',
    name: 'Test 1: Luồng chuẩn KEEP + REMOVE + SWITCH + ADD thành công & verify đúng',
    async run() {
      const adapter = new FakeRegistrationAdapter({ stage: PAGE_STAGES.PERIOD_LIST });
      const engine = new RegistrationEngine({
        adapter,
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'c1', action: ACTIONS.KEEP, currentCourseCode: 'IM1031' },
        { id: 'c2', action: ACTIONS.REMOVE, currentCourseCode: 'SP1035' },
        { id: 'c3', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'] },
        { id: 'c4', action: ACTIONS.ADD, targetCourseCode: 'CO3001', preferredGroups: ['L01'] },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan, periodCode: 'HK262_D2' });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.SKIPPED);
      assert.equal(res.courseStatuses.c2.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.c3.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.c3.resolvedGroup, 'L02');
      assert.equal(res.courseStatuses.c4.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.c4.resolvedGroup, 'L01');

      const finalCourses = await adapter.getCurrentCourses();
      assert.equal(finalCourses.some((c) => c.courseCode === 'SP1035'), false);
      assert.equal(finalCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L02');
      assert.equal(finalCourses.find((c) => c.courseCode === 'CO3001')?.groupCode, 'L01');
      assert.equal(adapter.calls.some((c) => c.method === 'navigateToAdjustmentView'), true);
    },
  },

  {
    id: 'T02',
    name: 'Test 2: Idempotency – nhóm ưu tiên 1 được bỏ qua; nhóm ưu tiên 2 thử nhóm 1 đầy thì giữ nguyên không xóa',
    async run() {
      const adapter = new FakeRegistrationAdapter();
      const engine = new RegistrationEngine({ adapter, sleepFn: async () => {} });

      const plan = [
        { id: 'c1', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L01', 'L02'], allowFallbackDeleteAndReadd: true },
        { id: 'c2', action: ACTIONS.SWITCH, currentCourseCode: 'MT2013', targetCourseCode: 'MT2013', preferredGroups: ['L99_FULL', 'L01'], allowFallbackDeleteAndReadd: true },
      ];

      adapter.catalog.MT2013.groups.push({
        groupCode: 'L99_FULL',
        enrolledCount: 60,
        maxSlots: 60,
        schedules: [{ day: 'Thứ 7', periods: [2, 3], weeksText: '123456' }],
      });

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.SKIPPED);
      assert.equal(res.courseStatuses.c2.status, COURSE_RESULTS.SKIPPED);
      assert.equal(res.courseStatuses.c2.resolvedGroup, 'L01');
      assert.equal(adapter.calls.filter((c) => c.method === 'removeCourse').length, 0);
      assert.equal(adapter.calls.filter((c) => c.method === 'trySwitchCourse' && c.args.courseCode === 'CO2001').length, 0);
    },
  },

  {
    id: 'T03',
    name: 'Test 3: Fallback an toàn thành công khi chuyển lớp FAILED, allowFallbackDelete=true, đủ >= N chỗ và không trùng lịch',
    async run() {
      const adapter = new FakeRegistrationAdapter({ faults: { alwaysFailSwitch: true } });
      const engine = new RegistrationEngine({
        adapter,
        settings: { minAvailableSlotsForFallback: 2 },
        sleepFn: async () => {},
      });

      const plan = [
        {
          id: 'c1',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'CO2001',
          targetCourseCode: 'CO2001',
          preferredGroups: ['L05'],
          allowFallbackDeleteAndReadd: true,
        },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.c1.resolvedGroup, 'L05');
      assert.equal(adapter.calls.some((c) => c.method === 'checkTargetAvailability'), true);
      assert.equal(adapter.calls.some((c) => c.method === 'removeCourse' && c.args.courseCode === 'CO2001'), true);
      assert.equal(adapter.calls.some((c) => c.method === 'searchAndAddCourse' && c.args.courseCode === 'CO2001'), true);
      const finalCourses = await adapter.getCurrentCourses();
      assert.equal(finalCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L05');
    },
  },

  {
    id: 'T04',
    name: 'Test 4: Chặn Fallback khi allowFallbackDelete = false (không bao giờ xóa môn cũ)',
    async run() {
      const adapter = new FakeRegistrationAdapter({ faults: { alwaysFailSwitch: true } });
      const engine = new RegistrationEngine({ adapter, sleepFn: async () => {} });

      const plan = [
        {
          id: 'c1',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'CO2001',
          targetCourseCode: 'CO2001',
          preferredGroups: ['L05'],
          allowFallbackDeleteAndReadd: false,
        },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.c1.reasonCode, 'FALLBACK_DISABLED');
      assert.equal(adapter.calls.some((c) => c.method === 'removeCourse'), false);
      const finalCourses = await adapter.getCurrentCourses();
      assert.equal(finalCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L01');
    },
  },

  {
    id: 'T05',
    name: 'Test 5: Chặn Fallback khi sĩ số trống < N (39/40 với N = 2)',
    async run() {
      const adapter = new FakeRegistrationAdapter({ faults: { alwaysFailSwitch: true } });
      const engine = new RegistrationEngine({
        adapter,
        settings: { minAvailableSlotsForFallback: 2 },
        sleepFn: async () => {},
      });

      const plan = [
        {
          id: 'c1',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'CO2001',
          targetCourseCode: 'CO2001',
          preferredGroups: ['L04'],
          allowFallbackDeleteAndReadd: true,
        },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.c1.reasonCode, 'INSUFFICIENT_SLOTS_FOR_FALLBACK');
      assert.equal(adapter.calls.some((c) => c.method === 'removeCourse'), false);
      const finalCourses = await adapter.getCurrentCourses();
      assert.equal(finalCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L01');
    },
  },

  {
    id: 'T06',
    name: 'Test 6: Multi-pass Deferral giải quyết phụ thuộc lịch (Lượt 1 hoãn A, chuyển B -> Lượt 2 chuyển A thành công)',
    async run() {
      const adapter = new FakeRegistrationAdapter();
      const engine = new RegistrationEngine({ adapter, sleepFn: async () => {} });

      const plan = [
        { id: 'a', action: ACTIONS.SWITCH, currentCourseCode: 'IM1031', targetCourseCode: 'IM1031', preferredGroups: ['L05'] },
        { id: 'b', action: ACTIONS.SWITCH, currentCourseCode: 'MT2013', targetCourseCode: 'MT2013', preferredGroups: ['L02'] },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.totalPasses, 2);
      assert.equal(res.courseStatuses.a.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.a.resolvedGroup, 'L05');
      assert.equal(res.courseStatuses.b.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.b.resolvedGroup, 'L02');
    },
  },

  {
    id: 'T07',
    name: 'Test 7: Phát hiện Deadlock vòng tròn -> dừng sau 1 lượt không tiến triển, báo SCHEDULE_CONFLICT_DEADLOCK, không xóa lớp',
    async run() {
      const adapter = new FakeRegistrationAdapter();
      const engine = new RegistrationEngine({ adapter, sleepFn: async () => {} });

      const plan = [
        { id: 'x', action: ACTIONS.SWITCH, currentCourseCode: 'IM1031', targetCourseCode: 'IM1031', preferredGroups: ['L08'], allowFallbackDeleteAndReadd: true },
        { id: 'y', action: ACTIONS.SWITCH, currentCourseCode: 'CO2017', targetCourseCode: 'CO2017', preferredGroups: ['L04_L04'], allowFallbackDeleteAndReadd: true },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.totalPasses, 1);
      assert.equal(res.courseStatuses.x.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.x.reasonCode, 'SCHEDULE_CONFLICT_DEADLOCK');
      assert.equal(res.courseStatuses.y.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.y.reasonCode, 'SCHEDULE_CONFLICT_DEADLOCK');
      assert.equal(adapter.calls.some((c) => c.method === 'removeCourse'), false);
    },
  },

  {
    id: 'T08',
    name: 'Test 8: Retry với exponential backoff + jitter khi gặp 503 tạm thời (2 lỗi -> thành công lần 3) & dừng khi quá maxRetries',
    async run() {
      const sleepsA = [];
      const adapterA = new FakeRegistrationAdapter({ faults: { server503Count: 2 } });
      const engineA = new RegistrationEngine({
        adapter: adapterA,
        settings: { maxRetriesOnServerError: 3, baseBackoffMs: 1000 },
        sleepFn: async (ms) => { sleepsA.push(ms); },
        randomFn: () => 0.5,
      });

      const plan = [
        { id: 'c1', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'] },
      ];

      const resA = await engineA.run({ mode: MODES.TEST_MOCK, coursePlan: plan });
      assert.equal(resA.runState, RUN_STATES.COMPLETED);
      assert.equal(resA.courseStatuses.c1.status, COURSE_RESULTS.SUCCESS);
      assert.deepEqual(sleepsA, [1250, 2250]);

      const sleepsB = [];
      const alertsB = [];
      const adapterB = new FakeRegistrationAdapter({ faults: { alwaysServer503: true } });
      const engineB = new RegistrationEngine({
        adapter: adapterB,
        settings: { maxRetriesOnServerError: 2, baseBackoffMs: 500, enableSoundAlert: true },
        callbacks: { onAlert: (type, msg) => alertsB.push({ type, msg }) },
        sleepFn: async (ms) => { sleepsB.push(ms); },
        randomFn: () => 0,
      });

      const resB = await engineB.run({ mode: MODES.TEST_MOCK, coursePlan: plan });
      assert.equal(resB.runState, RUN_STATES.ERROR);
      assert.equal(resB.abortReason, 'SERVER_ERROR');
      assert.deepEqual(sleepsB, [500, 1000]);
      assert.equal(alertsB.some((a) => a.type === 'ERROR'), true);
    },
  },

  {
    id: 'T09',
    name: 'Test 9: Gặp UNCERTAIN sau khi chuyển -> xác minh lại không rõ -> dừng toàn bộ chuỗi, không xóa môn và không chạy môn sau',
    async run() {
      const adapter = new FakeRegistrationAdapter({ faults: { uncertainOnSwitch: true } });
      const alerts = [];
      const engine = new RegistrationEngine({
        adapter,
        callbacks: { onAlert: (type, msg) => alerts.push({ type, msg }) },
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'c1', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'], allowFallbackDeleteAndReadd: true },
        { id: 'c2', action: ACTIONS.ADD, targetCourseCode: 'CO3001', preferredGroups: ['L01'] },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.ERROR);
      assert.equal(res.abortReason, 'UNCERTAIN');
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.UNCERTAIN);
      assert.equal(res.courseStatuses.c2.status, COURSE_RESULTS.STOPPED);
      assert.equal(adapter.calls.some((c) => c.method === 'removeCourse'), false);
      assert.equal(adapter.calls.some((c) => c.method === 'searchAndAddCourse'), false);
      assert.equal(alerts.some((a) => a.type === 'ERROR'), true);
    },
  },

  {
    id: 'T10',
    name: 'Test 10: Gặp SESSION_EXPIRED -> dừng ngay toàn bộ chuỗi và phát cảnh báo âm thanh',
    async run() {
      const adapter = new FakeRegistrationAdapter({
        stage: PAGE_STAGES.SESSION_EXPIRED,
        isLoggedIn: false,
      });
      const alerts = [];
      const engine = new RegistrationEngine({
        adapter,
        settings: { enableSoundAlert: true },
        callbacks: { onAlert: (type, msg) => alerts.push({ type, msg }) },
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'c1', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'] },
        { id: 'c2', action: ACTIONS.ADD, targetCourseCode: 'CO3001', preferredGroups: ['L01'] },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.ERROR);
      assert.equal(res.abortReason, 'SESSION_EXPIRED');
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.STOPPED);
      assert.equal(res.courseStatuses.c2.status, COURSE_RESULTS.STOPPED);
      assert.equal(adapter.calls.some((c) => c.method === 'trySwitchCourse'), false);
      assert.equal(alerts.some((a) => a.type === 'ERROR'), true);
    },
  },

  {
    id: 'T11',
    name: 'Test 11: Kích hoạt STOP giữa chừng -> hoàn tất an toàn, không bắt đầu môn kế tiếp, đánh dấu STOPPED',
    async run() {
      let stopFlag = false;
      const adapter = new FakeRegistrationAdapter({
        onAfterCall: (method, args) => {
          if (method === 'verifyCourseState' && args.expectedGroup === 'L02') {
            stopFlag = true;
          }
        },
      });

      const engine = new RegistrationEngine({
        adapter,
        callbacks: { shouldStop: () => stopFlag },
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'c1', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'] },
        { id: 'c2', action: ACTIONS.ADD, targetCourseCode: 'CO3001', preferredGroups: ['L01'] },
      ];

      const res = await engine.run({ mode: MODES.TEST_MOCK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.STOPPED);
      assert.equal(res.abortReason, 'USER_STOPPED');
      assert.equal(res.courseStatuses.c1.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.c2.status, COURSE_RESULTS.STOPPED);
      assert.equal(adapter.calls.some((c) => c.method === 'searchAndAddCourse'), false);
    },
  },

  {
    id: 'T12',
    name: 'Test 12: Chế độ DRY_RUN – tính toán kế hoạch nhưng đảm bảo 0 lệnh gọi trySwitchCourse / removeCourse / searchAndAddCourse',
    async run() {
      const adapter = new FakeRegistrationAdapter();
      const logs = [];
      const engine = new RegistrationEngine({
        adapter,
        logger: (entry) => logs.push(entry),
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'c1', action: ACTIONS.KEEP, currentCourseCode: 'IM1031' },
        { id: 'c2', action: ACTIONS.REMOVE, currentCourseCode: 'SP1035' },
        { id: 'c3', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'], allowFallbackDeleteAndReadd: false },
        { id: 'c4', action: ACTIONS.ADD, targetCourseCode: 'CO3001', preferredGroups: ['L01'] },
      ];

      const res = await engine.run({
        mode: MODES.DRY_RUN_MYBK,
        dryRun: true,
        coursePlan: plan,
      });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.dryRun, true);
      assert.equal(adapter.calls.some((c) => c.method === 'trySwitchCourse'), false, 'DRY_RUN không được gọi trySwitchCourse');
      assert.equal(adapter.calls.some((c) => c.method === 'removeCourse'), false, 'DRY_RUN không được gọi removeCourse');
      assert.equal(adapter.calls.some((c) => c.method === 'searchAndAddCourse'), false, 'DRY_RUN không được gọi searchAndAddCourse');
      assert.equal(adapter.calls.some((c) => c.method === 'getCurrentCourses'), true);
      assert.equal(adapter.calls.some((c) => c.method === 'checkTargetAvailability'), true);

      // Xác nhận dữ liệu gốc không hề thay đổi
      const afterCourses = await adapter.getCurrentCourses();
      assert.equal(afterCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L01');
      assert.equal(afterCourses.some((c) => c.courseCode === 'SP1035'), true);
      assert.equal(afterCourses.some((c) => c.courseCode === 'CO3001'), false);

      // Xác nhận log chứa nội dung [DRY-RUN] rõ ràng
      assert.ok(logs.some((l) => l.message.includes('[DRY-RUN]') && l.message.includes('CO2001')));
    },
  },

  {
    id: 'T13',
    name: 'Test 13: Chặn thực thi ở chế độ LIVE_MYBK và DRY_RUN_MYBK khi adapter chưa sẵn sàng (isImplemented === false)',
    async run() {
      const unimplementedAdapter = new FakeRegistrationAdapter({ isImplemented: false });
      assert.equal(unimplementedAdapter.isImplemented, false);

      const alerts = [];
      const engine = new RegistrationEngine({
        adapter: unimplementedAdapter,
        settings: { enableSoundAlert: true },
        callbacks: { onAlert: (type, msg) => alerts.push({ type, msg }) },
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'c1', action: ACTIONS.SWITCH, currentCourseCode: 'CO2001', targetCourseCode: 'CO2001', preferredGroups: ['L02'] },
      ];

      const liveRes = await engine.run({ mode: MODES.LIVE_MYBK, coursePlan: plan });
      assert.equal(liveRes.runState, RUN_STATES.ERROR);
      assert.equal(liveRes.abortReason, 'ADAPTER_NOT_IMPLEMENTED');
      assert.ok(liveRes.summaryMessage.includes('Milestone 4'));
      assert.equal(liveRes.courseStatuses.c1.status, COURSE_RESULTS.STOPPED);
      assert.equal(alerts.some((a) => a.type === 'ERROR'), true);

      const dryRes = await engine.run({ mode: MODES.DRY_RUN_MYBK, coursePlan: plan });
      assert.equal(dryRes.runState, RUN_STATES.ERROR);
      assert.equal(dryRes.abortReason, 'ADAPTER_NOT_IMPLEMENTED');
    },
  },

  {
    id: 'T14',
    name: 'Test 14: Khóa bảo vệ khi adapter có supportsVerifiedDelete === false -> chặn REMOVE & Fallback Delete (DELETE_NOT_VERIFIED, 0 lệnh xóa)',
    async run() {
      const guardedAdapter = new FakeRegistrationAdapter({
        supportsVerifiedDelete: false,
        faults: { alwaysFailSwitch: true },
      });
      assert.equal(guardedAdapter.supportsVerifiedDelete, false);

      const engine = new RegistrationEngine({
        adapter: guardedAdapter,
        settings: { minAvailableSlotsForFallback: 2 },
        sleepFn: async () => {},
      });

      const plan = [
        { id: 'r1', action: ACTIONS.REMOVE, currentCourseCode: 'SP1035' },
        {
          id: 's1',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'CO2001',
          targetCourseCode: 'CO2001',
          preferredGroups: ['L05'],
          allowFallbackDeleteAndReadd: true,
        },
      ];

      const res = await engine.run({ mode: MODES.LIVE_MYBK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.r1.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.r1.reasonCode, 'DELETE_NOT_VERIFIED');
      assert.equal(res.courseStatuses.s1.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.s1.reasonCode, 'DELETE_NOT_VERIFIED');
      assert.equal(
        guardedAdapter.calls.some((c) => c.method === 'removeCourse'),
        false,
        'Không được gọi removeCourse khi supportsVerifiedDelete === false',
      );

      const afterCourses = await guardedAdapter.getCurrentCourses();
      assert.equal(afterCourses.some((c) => c.courseCode === 'SP1035'), true);
      assert.equal(afterCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L01');
    },
  },

  {
    id: 'T15',
    name: 'Test 15: Milestone 5 (v1.0.0) – MyBKAdapter mở khóa supportsVerifiedDelete=true; REMOVE & Fallback 4 lớp chạy đúng và vẫn chặn nếu thiếu bất kỳ lớp bảo vệ nào',
    async run() {
      // 1. Xác nhận cờ sẵn sàng đầy đủ v1.0.0 của MyBKAdapter thật
      const realMyBkAdapter = new MyBKAdapter();
      assert.equal(MyBKAdapter.isImplemented, true, 'MyBKAdapter.isImplemented phải là true ở v1.0.0');
      assert.equal(realMyBkAdapter.isImplemented, true);
      assert.equal(MyBKAdapter.supportsVerifiedDelete, true, 'MyBKAdapter.supportsVerifiedDelete phải là true ở v1.0.0');
      assert.equal(realMyBkAdapter.supportsVerifiedDelete, true);

      // 2. Xác minh REMOVE & Fallback Delete 4 lớp khi supportsVerifiedDelete === true
      const liveAdapter = new FakeRegistrationAdapter({
        supportsVerifiedDelete: true,
        faults: { alwaysFailSwitch: true },
      });
      const engine = new RegistrationEngine({
        adapter: liveAdapter,
        settings: { minAvailableSlotsForFallback: 2 },
        sleepFn: async () => {},
      });

      const plan = [
        // Hợp lệ: REMOVE
        { id: 'r1', action: ACTIONS.REMOVE, currentCourseCode: 'SP1035' },
        // Hợp lệ cả 4 lớp: SWITCH CO2001 -> L05 (trống 3 >= 2, không trùng lịch, bật fallback)
        {
          id: 's_ok',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'CO2001',
          targetCourseCode: 'CO2001',
          preferredGroups: ['L05'],
          allowFallbackDeleteAndReadd: true,
        },
        // Thiếu lớp 1 (allowFallbackDelete = false) -> CHẶN xóa
        {
          id: 's_no_opt',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'MT2013',
          targetCourseCode: 'MT2013',
          preferredGroups: ['L02'],
          allowFallbackDeleteAndReadd: false,
        },
        // Thiếu lớp 4 (IM1031 L08 trùng lịch CO2017 Thứ 6 T4-5-6) -> CHẶN xóa, deadlock an toàn
        {
          id: 's_conflict',
          action: ACTIONS.SWITCH,
          currentCourseCode: 'IM1031',
          targetCourseCode: 'IM1031',
          preferredGroups: ['L08'],
          allowFallbackDeleteAndReadd: true,
        },
      ];

      const res = await engine.run({ mode: MODES.LIVE_MYBK, coursePlan: plan });

      assert.equal(res.runState, RUN_STATES.COMPLETED);
      assert.equal(res.courseStatuses.r1.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.s_ok.status, COURSE_RESULTS.SUCCESS);
      assert.equal(res.courseStatuses.s_ok.resolvedGroup, 'L05');
      assert.equal(res.courseStatuses.s_no_opt.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.s_no_opt.reasonCode, 'FALLBACK_DISABLED');
      assert.equal(res.courseStatuses.s_conflict.status, COURSE_RESULTS.FAILED);
      assert.equal(res.courseStatuses.s_conflict.reasonCode, 'SCHEDULE_CONFLICT_DEADLOCK');

      // Chỉ được phép xóa đúng 2 môn hợp lệ (SP1035 và CO2001), tuyệt đối không xóa MT2013 hay IM1031
      const removedCodes = liveAdapter.calls
        .filter((c) => c.method === 'removeCourse')
        .map((c) => c.args.courseCode);
      assert.deepEqual(removedCodes, ['SP1035', 'CO2001']);

      const finalCourses = await liveAdapter.getCurrentCourses();
      assert.equal(finalCourses.some((c) => c.courseCode === 'SP1035'), false);
      assert.equal(finalCourses.find((c) => c.courseCode === 'CO2001')?.groupCode, 'L05');
      assert.equal(finalCourses.find((c) => c.courseCode === 'MT2013')?.groupCode, 'L01');
      assert.equal(finalCourses.find((c) => c.courseCode === 'IM1031')?.groupCode, 'L07');
    },
  },
];

/**
 * Chạy toàn bộ bộ 15 bài kiểm thử và trả báo cáo có cấu trúc.
 * @param {{ onTestStart?: (test: object, idx: number) => void, onTestResult?: (result: object, idx: number) => void }} [hooks]
 */
export async function runEngineTestSuite(hooks = {}) {
  const suiteStart = Date.now();
  const results = [];
  let passed = 0;
  let failed = 0;

  for (let i = 0; i < ENGINE_TESTS.length; i += 1) {
    const test = ENGINE_TESTS[i];
    if (typeof hooks.onTestStart === 'function') {
      hooks.onTestStart(test, i);
    }

    const t0 = Date.now();
    try {
      await test.run();
      const durationMs = Date.now() - t0;
      passed += 1;
      const item = { id: test.id, name: test.name, ok: true, durationMs, error: null };
      results.push(item);
      if (typeof hooks.onTestResult === 'function') {
        hooks.onTestResult(item, i);
      }
    } catch (err) {
      const durationMs = Date.now() - t0;
      failed += 1;
      const item = {
        id: test.id,
        name: test.name,
        ok: false,
        durationMs,
        error: err?.stack || err?.message || String(err),
      };
      results.push(item);
      if (typeof hooks.onTestResult === 'function') {
        hooks.onTestResult(item, i);
      }
    }
  }

  return {
    total: ENGINE_TESTS.length,
    passed,
    failed,
    durationMs: Date.now() - suiteStart,
    results,
  };
}
