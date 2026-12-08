/**
 * Trình nạp chuẩn Manifest V3 (Classic Script) cho Content Script ES Module trên mybk.hcmut.edu.vn.
 * - Tự chống nạp trùng bằng cờ cục bộ trên globalThis.
 * - Hoàn toàn thụ động: chỉ nạp content/content.js và để content.js lắng nghe message từ background.js.
 */
(function initMybkContentLoader() {
  if (globalThis.__MYBK_AUTO_REGISTER_CONTENT_LOADED__) {
    return;
  }
  globalThis.__MYBK_AUTO_REGISTER_CONTENT_LOADED__ = true;

  const moduleUrl = chrome.runtime.getURL('content/content.js');
  import(moduleUrl).catch((err) => {
    globalThis.__MYBK_AUTO_REGISTER_CONTENT_LOADED__ = false;
    console.error('[MyBK Auto Register] Không thể nạp content/content.js:', err);
  });
})();
