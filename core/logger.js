import { LOG_LEVELS, MAX_LOG_ENTRIES, STORAGE_KEYS } from './constants.js';

/**
 * Hàng đợi tuần tự hóa các thao tác ghi log vào chrome.storage.local
 * nhằm tránh ghi đè lẫn nhau khi nhiều sự kiện phát sinh gần nhau.
 */
let writeQueue = Promise.resolve();

/**
 * Tạo ID duy nhất cho mỗi bản ghi log.
 * @returns {string}
 */
function generateLogId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Chuẩn hóa mức độ log hợp lệ.
 * @param {string} level
 * @returns {string}
 */
function normalizeLevel(level) {
  if (Object.values(LOG_LEVELS).includes(level)) {
    return level;
  }
  return LOG_LEVELS.INFO;
}

/**
 * Đọc toàn bộ danh sách log từ chrome.storage.local.
 * @param {{ newestFirst?: boolean, limit?: number }} [options]
 * @returns {Promise<Array<{
 *   id: string,
 *   timestamp: string,
 *   level: string,
 *   courseCode: string | null,
 *   action: string | null,
 *   status: string | null,
 *   message: string
 * }>>}
 */
export async function getLogs(options = {}) {
  const { newestFirst = true, limit = MAX_LOG_ENTRIES } = options;
  const result = await chrome.storage.local.get(STORAGE_KEYS.LOGS);
  const rawLogs = Array.isArray(result[STORAGE_KEYS.LOGS]) ? result[STORAGE_KEYS.LOGS] : [];

  const ordered = newestFirst ? [...rawLogs].reverse() : [...rawLogs];
  if (typeof limit === 'number' && limit > 0) {
    return ordered.slice(0, limit);
  }
  return ordered;
}

/**
 * Ghi một bản ghi log có cấu trúc vào chrome.storage.local.
 * Tự động cắt giữ tối đa MAX_LOG_ENTRIES (200) bản ghi gần nhất.
 *
 * @param {{
 *   level?: string,
 *   courseCode?: string | null,
 *   action?: string | null,
 *   status?: string | null,
 *   message: string
 * }} entry
 * @returns {Promise<{
 *   id: string,
 *   timestamp: string,
 *   level: string,
 *   courseCode: string | null,
 *   action: string | null,
 *   status: string | null,
 *   message: string
 * }>}
 */
export function addLog(entry) {
  const logItem = {
    id: generateLogId(),
    timestamp: new Date().toISOString(),
    level: normalizeLevel(entry?.level),
    courseCode: entry?.courseCode ? String(entry.courseCode).trim() : null,
    action: entry?.action ? String(entry.action).trim() : null,
    status: entry?.status ? String(entry.status).trim() : null,
    message: String(entry?.message ?? '').trim() || '(Không có nội dung)',
  };

  const task = writeQueue.then(async () => {
    const result = await chrome.storage.local.get(STORAGE_KEYS.LOGS);
    const existing = Array.isArray(result[STORAGE_KEYS.LOGS]) ? result[STORAGE_KEYS.LOGS] : [];
    existing.push(logItem);
    const trimmed = existing.length > MAX_LOG_ENTRIES
      ? existing.slice(existing.length - MAX_LOG_ENTRIES)
      : existing;
    await chrome.storage.local.set({ [STORAGE_KEYS.LOGS]: trimmed });
    return logItem;
  });

  // Giữ chuỗi queue không bị kẹt nếu một lần ghi gặp lỗi
  writeQueue = task.catch(() => {});
  return task;
}

/**
 * Xóa toàn bộ log khỏi chrome.storage.local.
 * @returns {Promise<void>}
 */
export function clearLogs() {
  const task = writeQueue.then(async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.LOGS]: [] });
  });
  writeQueue = task.catch(() => {});
  return task;
}

export function logInfo(message, meta = {}) {
  return addLog({ ...meta, level: LOG_LEVELS.INFO, message });
}

export function logWarn(message, meta = {}) {
  return addLog({ ...meta, level: LOG_LEVELS.WARN, message });
}

export function logError(message, meta = {}) {
  return addLog({ ...meta, level: LOG_LEVELS.ERROR, message });
}

export function logSuccess(message, meta = {}) {
  return addLog({ ...meta, level: LOG_LEVELS.SUCCESS, message });
}
