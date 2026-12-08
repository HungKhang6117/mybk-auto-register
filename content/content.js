import {
  LOG_LEVELS,
  MESSAGE_TYPES,
  MYBK_HOST_PREFIX,
  RUN_STATES,
} from '../core/constants.js';
import { RegistrationEngine } from '../core/registration-engine.js';
import { MockAdapter } from './adapters/mock-adapter.js';
import { MyBKAdapter } from './adapters/mybk-adapter.js';

/**
 * Cầu nối Content Script cho MyBK Auto Register (Milestone 2 – Pre-M4).
 * - Tự động nhận diện trang đang chạy là trang giả lập Mock hay cổng MyBK thật
 *   để chọn adapter tương ứng (MockAdapter hoặc MyBKAdapter).
 * - Ở trạng thái nạp mặc định hoàn toàn thụ động: KHÔNG chèn UI, KHÔNG tự sửa DOM.
 * - Phát âm thanh cảnh báo gọn nhẹ bằng Web Audio API (không cần file âm thanh ngoài).
 */

const HANDLED_MESSAGE_TYPES = new Set([
  MESSAGE_TYPES.INSPECT_MOCK_PAGE,
  MESSAGE_TYPES.NAVIGATE_MOCK_STAGE,
  MESSAGE_TYPES.CLICK_PORTAL_ENTRY,
  MESSAGE_TYPES.MEASURE_SERVER_CLOCK,
  MESSAGE_TYPES.START_EXECUTION,
  MESSAGE_TYPES.STOP_EXECUTION,
  MESSAGE_TYPES.PLAY_SOUND_ALERT,
  MESSAGE_TYPES.KEEP_ALIVE_PING,
]);

let activeAdapter = null;
let isEngineRunning = false;
let stopRequestedFlag = false;
let activeRunId = null;

/**
 * Tạo danh sách ưu tiên các URL tài nguyên tĩnh siêu nhẹ cùng origin MyBK
 * để đo header Date qua HTTP HEAD (tránh gửi HEAD vào trang động dangKyMonHocForm.action vốn tải nặng).
 * @returns {string[]}
 */
function buildSameOriginClockCandidates() {
  const origin = window.location.origin;
  const candidates = [];
  const seen = new Set();

  const pushIfSameOrigin = (rawUrl) => {
    if (!rawUrl) return;
    try {
      const parsed = new URL(rawUrl, window.location.href);
      if (parsed.origin !== origin) return;
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
      const href = parsed.href;
      if (!seen.has(href)) {
        seen.add(href);
        candidates.push(href);
      }
    } catch {
      // Bỏ qua URL không hợp lệ
    }
  };

  // 1. Ưu tiên CSS / icon / JS / ảnh tĩnh đang nạp sẵn trên chính trang MyBK
  const staticSelectors = [
    'link[rel="stylesheet"][href]',
    'link[rel*="icon"][href]',
    'script[src]',
    'img[src]',
  ];
  for (const sel of staticSelectors) {
    const nodes = document.querySelectorAll(sel);
    for (const node of nodes) {
      const attr = node.getAttribute('href') || node.getAttribute('src') || '';
      if (!attr || attr.startsWith('data:') || attr.startsWith('blob:')) continue;
      pushIfSameOrigin(attr);
      if (candidates.length >= 3) break;
    }
    if (candidates.length >= 3) break;
  }

  // 2. Dự phòng /favicon.ico cùng origin
  pushIfSameOrigin(`${origin}/favicon.ico`);
  // 3. Cuối cùng mới rơi về URL hiện tại
  pushIfSameOrigin(window.location.href);

  return candidates;
}

/**
 * Cầu nối One-Shot Confirm Guard truyền từ content.js vào MyBKAdapter.
 */
const confirmGuardBridge = {
  async arm(courseCode, timeoutMs = 4000) {
    return chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.ARM_ONE_SHOT_CONFIRM,
      payload: { courseCode, timeoutMs },
    });
  },
  async disarm() {
    return chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.DISARM_ONE_SHOT_CONFIRM,
    });
  },
};

/**
 * Tự động chọn adapter phù hợp theo nguồn trang đang chạy.
 * - Trang Mock nội bộ (`chrome-extension://.../mock/mock-mybk.html` có `[data-mybk-portal="true"]`): MockAdapter.
 * - Trang MyBK thật (`https://mybk.hcmut.edu.vn/*`): MyBKAdapter (v1.0.0 kèm One-Shot Confirm Guard).
 */
function getOrCreateAdapter() {
  if (activeAdapter) return activeAdapter;

  const isExtensionPage = location.protocol === 'chrome-extension:';
  const isMockPortal = isExtensionPage && Boolean(document.querySelector('[data-mybk-portal="true"]'));
  if (isMockPortal) {
    activeAdapter = new MockAdapter();
    return activeAdapter;
  }

  if (location.href.startsWith(MYBK_HOST_PREFIX)) {
    activeAdapter = new MyBKAdapter({ confirmGuard: confirmGuardBridge });
    return activeAdapter;
  }

  return null;
}

/**
 * Tạo âm thanh cảnh báo bằng Web Audio API (không phụ thuộc tài nguyên ngoài).
 * Tự bắt lỗi an toàn nếu trình duyệt chặn autoplay trước khi người dùng tương tác.
 * @param {'SUCCESS' | 'WARN' | 'ERROR'} alertType
 */
function playSoundAlert(alertType = 'INFO') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq, startOffset, duration, gainLevel = 0.14, wave = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainLevel, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (alertType === 'SUCCESS') {
      playTone(523.25, 0.0, 0.14, 0.12, 'sine');
      playTone(783.99, 0.15, 0.22, 0.14, 'sine');
    } else if (alertType === 'WARN') {
      playTone(440.0, 0.0, 0.14, 0.12, 'triangle');
      playTone(440.0, 0.18, 0.14, 0.12, 'triangle');
    } else {
      playTone(349.23, 0.0, 0.16, 0.15, 'sawtooth');
      playTone(261.63, 0.19, 0.16, 0.15, 'sawtooth');
      playTone(220.0, 0.38, 0.26, 0.16, 'sawtooth');
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Bỏ qua lỗi khi chính sách autoplay của trình duyệt chặn Web Audio
  }
}

/**
 * Gửi tiến trình thực thi hoặc bản ghi log về background.js để lưu bền vững vào chrome.storage.local.
 * @param {object} payload
 */
async function reportExecutionProgress(payload) {
  try {
    await chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.EXECUTION_PROGRESS,
      payload,
    });
  } catch (err) {
    console.warn('[MyBK Content] Không gửi được EXECUTION_PROGRESS:', err);
  }
}

/**
 * Khởi chạy RegistrationEngine bất đồng bộ và truyền tiến trình về background.js.
 * @param {object} adapter
 * @param {object} payload
 */
function launchEngineAsync(adapter, payload) {
  const {
    runId,
    mode,
    dryRun = false,
    coursePlan = [],
    safetySettings = {},
    periodCode = '',
    previousStatuses = {},
  } = payload || {};

  isEngineRunning = true;
  stopRequestedFlag = false;
  activeRunId = runId || `run_${Date.now()}`;

  const engine = new RegistrationEngine({
    adapter,
    settings: safetySettings,
    logger: async (logEntry) => {
      await reportExecutionProgress({
        runId: activeRunId,
        logEntry,
      });
    },
    callbacks: {
      shouldStop: () => stopRequestedFlag,
      onProgress: async (snapshot) => {
        await reportExecutionProgress({
          runId: activeRunId,
          snapshot,
        });
      },
      onAlert: async (alertType) => {
        playSoundAlert(alertType);
      },
    },
  });

  engine
    .run({
      mode,
      dryRun: Boolean(dryRun),
      coursePlan,
      periodCode,
      previousStatuses,
    })
    .then(async (finalResult) => {
      let finalInspection = null;
      if (adapter.isImplemented) {
        try {
          const readiness = await adapter.checkPageReady();
          const courses = await adapter.getCurrentCourses();
          finalInspection = {
            readiness,
            courses,
            inspectedAt: new Date().toISOString(),
          };
        } catch {
          // Không làm hỏng báo cáo cuối nếu đọc lại DOM gặp lỗi
        }
      }

      await reportExecutionProgress({
        runId: activeRunId,
        completed: true,
        finalResult,
        finalInspection,
      });
    })
    .catch(async (err) => {
      const errorMsg = `Lỗi ngoại lệ khi chạy RegistrationEngine: ${err?.message ?? String(err)}`;
      console.error('[MyBK Content]', errorMsg, err);
      if (safetySettings.enableSoundAlert) {
        playSoundAlert('ERROR');
      }
      await reportExecutionProgress({
        runId: activeRunId,
        completed: true,
        logEntry: {
          level: LOG_LEVELS.ERROR,
          action: 'ENGINE_EXCEPTION',
          status: RUN_STATES.ERROR,
          message: errorMsg,
        },
        finalResult: {
          runState: RUN_STATES.ERROR,
          abortReason: 'UNHANDLED_EXCEPTION',
          summaryMessage: errorMsg,
        },
      });
    })
    .finally(() => {
      isEngineRunning = false;
      activeRunId = null;
    });
}

async function handleContentMessage(message) {
  const adapter = getOrCreateAdapter();

  if (message.type === MESSAGE_TYPES.PLAY_SOUND_ALERT) {
    playSoundAlert(message.payload?.alertType || 'INFO');
    return { ok: true };
  }

  if (message.type === MESSAGE_TYPES.STOP_EXECUTION) {
    stopRequestedFlag = true;
    return {
      ok: true,
      wasRunning: isEngineRunning,
      runId: activeRunId,
    };
  }

  if (message.type === MESSAGE_TYPES.MEASURE_SERVER_CLOCK) {
    if (!location.href.startsWith(MYBK_HOST_PREFIX)) {
      return {
        ok: false,
        error: 'Tab hiện tại không thuộc nguồn gốc https://mybk.hcmut.edu.vn/.',
      };
    }

    const totalBudgetMs = 8000;
    const startedAllAt = Date.now();
    const candidates = buildSameOriginClockCandidates();
    let lastError = 'không nhận được header Date hợp lệ từ máy chủ MyBK';

    for (const targetUrl of candidates) {
      const remainingMs = totalBudgetMs - (Date.now() - startedAllAt);
      if (remainingMs <= 300) {
        lastError = 'hết thời gian chờ (8s)';
        break;
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), Math.min(remainingMs, 5000));
      const t0 = Date.now();

      try {
        const response = await fetch(targetUrl, {
          method: 'HEAD',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        const t1 = Date.now();
        window.clearTimeout(timeoutId);

        const rttMs = Math.max(0, t1 - t0);
        const localMidMs = Math.round((t0 + t1) / 2);
        const dateHeader = response.headers.get('date');
        const measuredPath = (() => {
          try {
            return new URL(targetUrl).pathname;
          } catch {
            return targetUrl;
          }
        })();

        if (!dateHeader) {
          lastError = `HTTP ${response.status} (${measuredPath}) không trả header Date`;
          continue;
        }

        const serverTimeMs = Date.parse(dateHeader);
        if (!Number.isFinite(serverTimeMs)) {
          lastError = `Header Date từ ${measuredPath} không hợp lệ`;
          continue;
        }

        return {
          ok: true,
          serverTimeMs,
          localMidMs,
          rttMs,
          httpStatus: response.status,
          measuredPath,
        };
      } catch (err) {
        window.clearTimeout(timeoutId);
        lastError = err?.name === 'AbortError'
          ? 'hết thời gian chờ (8s)'
          : (err?.message || 'lỗi mạng khi gửi yêu cầu HEAD cùng nguồn gốc');
      }
    }

    return {
      ok: false,
      error: lastError,
    };
  }

  if (!adapter) {
    return {
      ok: false,
      error: 'Không phát hiện khu vực MyBK hoặc trang mô phỏng hợp lệ trên tab này.',
    };
  }

  // Bảo vệ chặt: nếu là MyBKAdapter chưa tích hợp DOM thật (M4) thì trả thông báo sạch
  if (adapter.isImplemented !== true && message.type !== MESSAGE_TYPES.START_EXECUTION) {
    return {
      ok: false,
      adapterImplemented: false,
      error: `${adapter.adapterName} chưa được tích hợp DOM thật – vui lòng hoàn thiện Milestone 4.`,
    };
  }

  switch (message.type) {
    case MESSAGE_TYPES.INSPECT_MOCK_PAGE: {
      const readiness = await adapter.checkPageReady();
      const courses = await adapter.getCurrentCourses();
      return {
        ok: true,
        adapterName: adapter.adapterName,
        adapterImplemented: adapter.isImplemented,
        supportsVerifiedDelete: adapter.supportsVerifiedDelete,
        readiness,
        courses,
        inspectedAt: new Date().toISOString(),
      };
    }

    case MESSAGE_TYPES.CLICK_PORTAL_ENTRY: {
      const clickResult = await adapter.clickPortalEntry();
      return {
        ok: Boolean(clickResult?.success),
        clickResult,
        clickedAt: new Date().toISOString(),
      };
    }

    case MESSAGE_TYPES.KEEP_ALIVE_PING: {
      const readiness = await adapter.checkPageReady();
      return {
        ok: true,
        readiness,
        pingedAt: new Date().toISOString(),
      };
    }

    case MESSAGE_TYPES.NAVIGATE_MOCK_STAGE: {
      const periodCode = message.payload?.periodCode || '';
      const navResult = await adapter.navigateToAdjustmentView(periodCode);
      const readiness = await adapter.checkPageReady();
      const courses = await adapter.getCurrentCourses();
      return {
        ok: navResult.success,
        navResult,
        readiness,
        courses,
        inspectedAt: new Date().toISOString(),
      };
    }

    case MESSAGE_TYPES.START_EXECUTION: {
      if (isEngineRunning) {
        return {
          ok: false,
          error: 'Đang có một phiên chạy RegistrationEngine hoạt động trên tab này.',
        };
      }
      launchEngineAsync(adapter, message.payload);
      return {
        ok: true,
        started: true,
        runId: activeRunId,
      };
    }

    default:
      return { ok: false, error: `Lệnh không hỗ trợ: ${String(message.type)}` };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!HANDLED_MESSAGE_TYPES.has(message?.type)) {
    return false;
  }

  handleContentMessage(message)
    .then((response) => sendResponse(response))
    .catch((err) => {
      console.error('[MyBK Content] Lỗi xử lý thông điệp:', err);
      sendResponse({
        ok: false,
        error: err?.message || 'Lỗi nội bộ tại content script.',
      });
    });

  return true;
});
