# MyBK Auto Register v1.0.0 (Chrome Extension – Manifest V3)

Chrome Extension gọn nhẹ (100% JavaScript/HTML/CSS thuần, 0 thư viện npm ngoài, 0 backend, 0 thu thập dữ liệu cá nhân) hỗ trợ tự động điều chỉnh đăng ký môn học đợt 2 trên hệ thống **MyBK – HCMUT**.

> **Phiên bản phát hành `v1.0.0` (Milestone 1 – Milestone 5 hoàn tất):** Tích hợp đầy đủ DOM thật của cổng MyBK – HCMUT (bao gồm cả thao tác xóa môn an toàn bằng **One-Shot Confirm Guard**), Canh cổng có kiểm soát & Tab Handoff, Clock Sync siêu nhẹ cùng origin, Xuất/Nhập kế hoạch JSON, Sao chép/Xuất nhật ký `.txt` và bộ **15 bài Unit Test** chạy trực tiếp trên Chrome.

---

## 1. Kiến trúc thư mục

```text
mybk-auto-register/
├── manifest.json                   # MV3 v1.0.0 (storage, alarms, tabs, scripting; host_permissions: mybk.hcmut.edu.vn)
├── background.js                   # Service Worker: alarms + Clock Sync, Gate-Entry Retrier & Tab Handoff, One-Shot Confirm Guard
├── core/
│   ├── constants.js                # Hằng số lõi (ACTIONS, RUN_STATES, MODES, PAGE_STAGES, MESSAGE_TYPES...)
│   ├── state-manager.js            # Lưu trữ bền vững chrome.storage.local, validate, clockSync, gateEntryState & saveMode
│   ├── logger.js                   # Nhật ký có cấu trúc (tối đa 200 bản ghi gần nhất)
│   └── registration-engine.js      # State Machine độc lập DOM (Multi-pass Deferral, Deadlock, Fallback 4 lớp, Backoff 503, DRY-RUN)
├── popup/
│   ├── popup.html                  # Giao diện popup (420px, 0 vi phạm MV3 CSP)
│   ├── popup.css                   # Style hiện đại, responsive gọn gàng
│   └── popup.js                    # Controller ES Module + Xuất/Nhập JSON + Sao chép/Xuất log (.txt)
├── content/
│   ├── content-loader.js           # Classic MV3 content script có cờ chống nạp trùng, gọi import(content/content.js)
│   ├── content.js                  # Cầu nối ES Module thụ động khi nạp, Clock Sync tài nguyên tĩnh, âm thanh Web Audio
│   └── adapters/
│       ├── base-adapter.js         # Hợp đồng BaseRegistrationAdapter (isImplemented, supportsVerifiedDelete, clickPortalEntry)
│       ├── mock-adapter.js         # MockAdapter (isImplemented = true, supportsVerifiedDelete = true)
│       └── mybk-adapter.js         # MyBKAdapter thật v1.0.0 (isImplemented = true, supportsVerifiedDelete = true)
├── mock/
│   ├── mock-mybk.html              # Trang giả lập MyBK 3 màn hình + Simulation Control Panel tách biệt
│   ├── mock-mybk.css               # Bố cục mô phỏng sát HCMUT MyBK
│   └── mock-mybk.js                # Logic mô phỏng khép kín
├── tests/
│   ├── engine-test-suite.js        # Bộ 15 bài kiểm thử thuần JS (0 node:* dependency, chạy trên Chrome & Node)
│   ├── test-runner.html            # Trình chạy 15 bài Unit Test trực tiếp trên Chrome
│   ├── test-runner.css             # Style trình chạy test
│   ├── test-runner.js              # Controller trình chạy test
│   ├── engine.test.mjs             # Entrypoint chạy bộ 15 bài trên Node.js (`node tests/engine.test.mjs`)
│   └── test-cases.md               # Ma trận kịch bản kiểm thử thủ công trên Chrome
└── README.md
```

---

## 2. Cơ chế One-Shot Confirm Guard cho thao tác Xóa môn (`window.confirm`)

Trên MyBK thật, khi bấm nút thùng rác màu đỏ (`xoaKetQuaDangKy`), trình duyệt hiển thị hộp thoại `window.confirm("Bạn chắc chắn muốn hủy đăng ký <MÃ MÔN>?")`. Để xử lý an toàn mà **không** ghi đè vĩnh viễn `window.confirm` và **không** vi phạm CSP MV3:

1. Trước khi bấm nút thùng rác, `MyBKAdapter.removeCourse(courseCode)` xác nhận có **duy nhất 1 thẻ môn** khớp `courseCode`, chờ loading tắt rồi gửi `ARM_ONE_SHOT_CONFIRM` về `background.js`.
2. `background.js` chỉ chấp nhận yêu cầu từ tab đang mở đúng `https://mybk.hcmut.edu.vn/dkmh/` và dùng `chrome.scripting.executeScript({ world: 'MAIN' })` bọc `window.confirm` tạm thời (tối đa `4000ms`, không bọc chồng nhiều lớp).
3. Hàm bọc chỉ tự trả `true` cho **duy nhất 1 lần gọi** khi nội dung chuẩn hóa NFC khớp chính xác ranh giới mã môn `courseCode` kèm ngữ cảnh hủy/xóa đăng ký, đồng thời **khôi phục ngay lập tức `window.confirm` gốc** trước khi trả về. Nếu hộp thoại không khớp mã môn, hàm lập tức khôi phục và chuyển tiếp `originalConfirm` cho người dùng tự quyết định.
4. Khối `finally` luôn gửi `DISARM_ONE_SHOT_CONFIRM` để dọn sạch trạng thái và bộ hẹn giờ. Sau đó adapter chờ `MutationObserver` xác nhận thẻ môn biến mất khỏi `#divKetQuaDangKyResponse` và đọc lại độc lập Phiếu đăng ký.

---

## 3. Hướng dẫn cài đặt & vận hành an toàn

### A. Cài đặt Extension trên Chrome
1. Mở `chrome://extensions/` → bật **Developer mode** (góc trên bên phải).
2. Bấm **Load unpacked** và chọn thư mục `mybk-auto-register/` (hoặc bấm **Reload ↻** sau khi cập nhật).
3. Mở Popup extension → xác nhận thẻ trạng thái hiển thị **`MyBK v1.0: Sẵn sàng đầy đủ`** và chế độ mặc định đang khóa an toàn ở **`TEST_MOCK`**.

### B. Chạy thử chỉ đọc trên MyBK thật (`DRY_RUN_MYBK`)
1. Đăng nhập tài khoản MyBK thật trên Chrome (trang cổng có nút *"Đăng ký Môn học"* hoặc trang `/dkmh/dangKyMonHocForm.action`).
2. Trong Popup, chọn **`DRY_RUN_MYBK`** (màu xanh dương – **0 thao tác ghi/xóa**).
3. Bấm **`Đo lệch giờ`** (mục 2) để đo độ lệch đồng hồ máy chủ MyBK qua tài nguyên tĩnh cùng origin (tránh CORS & timeout).
4. Bấm **`Kiểm tra trang MyBK`** để kiểm tra nhận diện màn hình, số tín chỉ, nhóm lớp và sĩ số trống.
5. Nhập kế hoạch môn học (hoặc dùng **`Xuất JSON` / `Nhập JSON`** để lưu/nạp nhanh danh sách môn) rồi bấm **`▶ Chạy nháp trên MyBK (DRY-RUN)`** để kiểm chứng trọn luồng tự điều hướng A → B → C và tìm kiếm 2 bước.

### C. Quy tắc an toàn bắt buộc khi mở khóa `LIVE_MYBK`
- Chế độ **`LIVE_MYBK`** luôn bị khóa mặc định; chỉ mở khi người dùng tick cam kết rủi ro và gõ đúng cụm từ `XAC NHAN CHAY THAT`.
- Nhánh **Xóa & Đăng ký lại dự phòng** (Fallback) mặc định **TẮT** trên từng môn; khi bật chỉ thực thi nếu thỏa mãn đồng thời **4 lớp bảo vệ**: (1) bật trên chính môn đó, (2) xác định duy nhất môn nguồn, (3) nhóm đích còn tối thiểu `N` chỗ trống (mặc định `N = 2`), (4) kiểm tra sơ bộ không trùng lịch với các môn khác.
- Khi lập lịch qua `chrome.alarms`, giữ Chrome đang mở, máy tính không ngủ (Sleep) và đăng nhập sẵn MyBK. Nút **`DỪNG KHẨN CẤP (STOP)`** dừng tức thời cả Gate-Entry Retrier lẫn `RegistrationEngine`.
- Sau giờ G, có thể dùng **`Sao chép log`** hoặc **`Xuất log (.txt)`** để đối chiếu chi tiết từng thao tác.

---

## 4. Đóng gói bản phát hành `.zip` sạch

Trước khi chia sẻ hoặc lưu trữ bản phát hành `v1.0.0`, chạy bộ **15 bài Unit Test** trong Popup (`🧪 Mở trình chạy Unit Test (15 bài)` → xác nhận **15/15 PASS**), sau đó nén trực tiếp các file trong thư mục `mybk-auto-register/` (loại trừ `.git`, file tạm hoặc dữ liệu ngoài dự án) bằng PowerShell:

```powershell
Compress-Archive -Path "f:\Khang\mybk-auto-register\*" -DestinationPath "f:\Khang\mybk-auto-register-v1.0.0.zip" -Force
```
