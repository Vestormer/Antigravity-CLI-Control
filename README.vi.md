# Antigravity CLI Control Cyberpunk — Chatbot to CLI

[🇺🇸 English](./README.md) | **🇻🇳 Tiếng Việt**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Version: v1.0.0](https://img.shields.io/badge/Version-v1.0.0-00E5FF.svg)
![Edition: Cyberpunk](https://img.shields.io/badge/Edition-Cyberpunk-7C3AED.svg)
![Platform: Windows](https://img.shields.io/badge/Platform-Windows-0078D6.svg)
![Node.js: v24.x](https://img.shields.io/badge/Node.js-v24.x-22C55E.svg)

<p align="center">
  <img src="./assets/banner.png" width="760" alt="Antigravity CLI Control — Phiên Bản Cyberpunk" />
</p>

**Cầu nối MCP cục bộ 100%**, **Dashboard PWA giao diện Galaxy Aurora Cyan** và **Chrome Extension MV3** giúp Chatbot Web tự động hóa điều khiển **Antigravity CLI** trên Windows.

> **Hệ sinh thái dùng chung với Antigravity CLI Control:**
> - **[Zalo-bot-AI-Gemini-to-CLI](https://github.com/Vestormer/Zalo-bot-AI-Gemini-to-CLI)** — Tiện ích Zalo Bot chạy kèm bắt buộc với Antigravity CLI Control: nhận thông báo tức thì, chụp màn hình và kiểm tra trạng thái từ xa.
> - **[Language-Installer-VES](https://github.com/Vestormer/Language-Installer-VES)** — Công cụ cài đặt & chuyển đổi đa ngôn ngữ cho phần mềm, tích hợp sẵn **42 gói ngôn ngữ** cho Antigravity CLI Control.

---

## ✨ Tính Năng Nổi Bật

- **Chatbot Web tự động hóa điều khiển CLI (Cầu nối MCP):** Kết nối trực tiếp Gemini Web với Antigravity CLI qua 5 công cụ MCP cục bộ (`agy_run`, `agy_plan`, `agy_sessions_list`, `agy_sessions_clean`, `agy_usage`).
- **Extension Chrome MV3 thông minh:** Tự động bấm xác nhận hộp thoại Cho phép (có bộ lọc lệnh nhạy cảm), tự gửi `"Tiếp tục"` theo mốc tiến độ, nhận diện `Chờ lệnh` & `Hoàn thành 100%` kèm HUD đếm ngược và âm báo đồng bộ server.
- **4 ô tệp `.md` thông minh tiết kiệm token & quota:** Đính kèm nhanh các tệp quy trình/ngữ cảnh `.md` chỉ bằng 1 cú bấm ngay trên Gemini Web, giúp Chatbot làm đầu não tư duy và giảm tối đa số lượt gọi CLI.
- **Phiên bản Cyberpunk — Giao diện Galaxy Aurora Cyan:** Dashboard thuần HTML/CSS/ESM nhẹ mượt với bảng Cài đặt đồ họa 3 mức (`Tắt` / `Đẹp` / `Sống động`), 6 công tắc hiệu ứng độc lập (`ambient`, `particles`, `energy`, `starRing`, `blur`, `neon`) và tự dừng hiệu ứng khi ẩn tab.
- **Quản trị cục bộ toàn diện:** Quản lý phiên CLI (Auto-Clean), tài khoản, policy model, log SSE thời gian thực, khe cắm plugin và khay hệ thống Windows.

---

## 💻 Yêu Cầu Hệ Thống

- **Hệ điều hành:** Windows 10 / 11 (64-bit)
- **Môi trường:** Node.js **`v24.x`** (ESM)
- **Trình duyệt:** Nhân Chromium (Chrome / Edge / Brave) cho Extension MV3
- **CLI:** Antigravity CLI (`agy`)

---

## 🚀 Bắt Đầu Nhanh (Windows)

1. **Tải mã nguồn & cài phụ thuộc:**
   ```powershell
   git clone https://github.com/Vestormer/Antigravity-CLI-Control.git
   cd Antigravity-CLI-Control
   npm --prefix app install
   ```
2. **Khởi chạy:** Mở **`Antigravity CLI Control Cyberpunk.exe`** (hoặc `npm --prefix app start`).
3. **Nạp Chrome Extension MV3:**
   - Mở `chrome://extensions` và bật **Developer mode**.
   - Chọn **Load unpacked** → trỏ tới thư mục **`extension/`**, sau đó tải lại tab `gemini.google.com`.
4. **Mở rộng tùy chọn:** Cài thêm **[Zalo-bot-AI-Gemini-to-CLI](https://github.com/Vestormer/Zalo-bot-AI-Gemini-to-CLI)** để giám sát qua Zalo và **[Language-Installer-VES](https://github.com/Vestormer/Language-Installer-VES)** để chuyển ngôn ngữ giao diện.

---

## 🔒 Bảo Mật & Quyền Riêng Tư

- **100% Cục Bộ (`127.0.0.1`):** Backend & MCP chỉ lắng nghe trên `127.0.0.1:50101` (Hub `4430`).
- **Không theo dõi tệp nhạy cảm:** Dữ liệu runtime (`app/data/`), `app/node_modules/`, `Backup/`, `.env*` và khóa/chứng chỉ đều được loại trừ qua `.gitignore`.
- **Quyền Extension giới hạn chặt:** Extension chỉ yêu cầu quyền trên `gemini.google.com` và `127.0.0.1:50101`.

---

## ☕ Ủng Hộ Tác Giả

Nếu phần mềm mã nguồn mở miễn phí này giúp ích cho công việc hằng ngày của bạn, hãy tặng dự án một ngôi sao ⭐ hoặc mời tác giả một ly cà phê để tiếp thêm động lực duy trì và cập nhật nhé:

<details>
<summary><strong>☕ Mời tác giả ly cà phê (Quét mã VietQR)</strong></summary>

<p align="center">
  <br />
  <img src="./assets/qr-donate.jpg" width="240" alt="Ủng hộ Vestormer qua VietQR" />
  <br />
  <sub>Quét bằng ứng dụng ngân hàng bất kỳ (VietQR). Mọi sự ủng hộ dù nhỏ đều là nguồn động lực rất lớn — cảm ơn bạn thật nhiều! ❤️</sub>
</p>

</details>

---

## 📜 Ghi Nhận & Bản Quyền

- **Bản quyền:** [MIT License](./LICENSE) — `Copyright (c) 2026 Vestormer`
- **Kiến trúc:** Được xây dựng độc lập cho **Antigravity CLI MCP Bridge, Dashboard PWA & Chrome MV3 Extension** (`127.0.0.1` cục bộ).
- **Thư viện mã nguồn mở sử dụng:** [`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk) và [`zod`](https://www.npmjs.com/package/zod).
- **Tuyên bố miễn trừ & Thương hiệu:** Dự án mã nguồn mở cộng đồng độc lập, không trực thuộc, không liên kết và không được bảo trợ bởi Google hoặc Antigravity. Được cung cấp theo nguyên trạng (**"AS IS"**) dưới giấy phép MIT. *Google, Gemini, Antigravity, Chrome và Windows là thương hiệu thuộc chủ sở hữu tương ứng.*

<p align="center">
  <img src="./assets/logo.png" width="96" alt="Vestormer Logo" />
  <br />
  <sub>Built with passion by Vestormer · MIT License</sub>
</p>
