<div align="center">
  <img src="app/public/logo.png" alt="Antigravity CLI Control Logo" width="96" height="96" />
  <h1>Antigravity CLI Control — Cyberpunk Edition</h1>
  <p><strong>Cầu nối MCP cục bộ, Dashboard PWA giao diện Galaxy Aurora Cyan và Chrome Extension MV3 giúp Chatbot Web tự động hóa điều khiển Antigravity CLI.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-v1.0.0-00e5ff?style=flat-square" alt="v1.0.0" />
    <img src="https://img.shields.io/badge/edition-Cyberpunk-7c3aed?style=flat-square" alt="Cyberpunk" />
    <img src="https://img.shields.io/badge/Node.js-v24.x-339933?style=flat-square" alt="Node.js v24.x" />
    <img src="https://img.shields.io/badge/platform-Windows-0078D6?style=flat-square" alt="Windows" />
  </p>
</div>

> **Hệ sinh thái dùng chung với Antigravity CLI Control:**
> - **[Zalo-bot-AI-Gemini-to-CLI](https://github.com/Vestormer/Zalo-bot-AI-Gemini-to-CLI)** — Tiện ích Zalo Bot chạy kèm Antigravity CLI Control: gửi thông báo tức thì, chụp màn hình và kiểm tra trạng thái từ xa.
> - **[Language-Installer-VES](https://github.com/Vestormer/Language-Installer-VES)** — Công cụ cài đặt & chuyển đổi đa ngôn ngữ cho phần mềm, hỗ trợ dịch sang nhiều ngôn ngữ (tích hợp sẵn 42 gói ngôn ngữ cho Antigravity CLI Control).

---

## Tính năng nổi bật

- **Chatbot Web tự động hóa điều khiển CLI:** Kết nối trực tiếp Gemini Web với Antigravity CLI qua giao thức MCP cục bộ (`agy_run`, `agy_plan`, `agy_sessions_list`, `agy_sessions_clean`, `agy_usage`).
- **Extension Chrome MV3 thông minh:** Tự động bấm xác nhận hộp thoại Cho phép (có bộ lọc lệnh nhạy cảm), tự động gửi `"Tiếp tục"` theo mốc tiến độ, nhận diện trạng thái `Chờ lệnh` / `Hoàn thành` kèm HUD đếm ngược và âm báo đồng bộ.
- **4 ô tệp `.md` thông minh tiết kiệm token:** Đính kèm nhanh các tệp quy trình/ngữ cảnh `.md` chỉ bằng một cú bấm ngay trên Gemini Web, giúp điều phối Chatbot làm đầu não tư duy và giảm tối đa quota gọi CLI.
- **Dashboard Cyberpunk — Galaxy Aurora Cyan:** Giao diện quản trị trực quan tích hợp bảng cài đặt đồ họa 3 mức (`Tắt` / `Đẹp` / `Sống động`), 6 công tắc hiệu ứng độc lập và tối ưu hiệu năng khi ẩn tab.
- **Quản trị toàn diện & cục bộ an toàn:** Quản lý phiên CLI (Auto-Clean), tài khoản, policy model, log thời gian thực (SSE), khay hệ thống Windows và hệ thống plugin mở rộng — chỉ lắng nghe cục bộ (`127.0.0.1:50101`).

---

## Bắt đầu nhanh

1. **Cài đặt phụ thuộc (Windows, Node.js `v24.x`):**
   ```powershell
   git clone https://github.com/Vestormer/Antigravity-CLI-Control.git
   cd Antigravity-CLI-Control
   npm --prefix app install
   ```
2. **Khởi chạy:** Mở **`Antigravity CLI Control Cyberpunk.exe`** (hoặc `npm --prefix app start`).
3. **Nạp Extension:** Vào `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục **`extension/`** rồi tải lại tab `gemini.google.com`.
4. **Mở rộng tùy chọn:** Cài thêm [Zalo-bot-AI-Gemini-to-CLI](https://github.com/Vestormer/Zalo-bot-AI-Gemini-to-CLI) để giám sát qua Zalo và [Language-Installer-VES](https://github.com/Vestormer/Language-Installer-VES) để chuyển ngôn ngữ giao diện.
