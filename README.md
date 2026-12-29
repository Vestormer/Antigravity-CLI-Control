# Antigravity CLI Control Cyberpunk — Chatbot to CLI

**🇺🇸 English** | [🇻🇳 Tiếng Việt](./README.vi.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Version: v1.0.1](https://img.shields.io/badge/Version-v1.0.1-00E5FF.svg)
![Edition: Cyberpunk](https://img.shields.io/badge/Edition-Cyberpunk-7C3AED.svg)
![Platform: Windows](https://img.shields.io/badge/Platform-Windows-0078D6.svg)
![Node.js: v24.x](https://img.shields.io/badge/Node.js-v24.x-22C55E.svg)

<p align="center">
  <img src="./assets/banner.png" width="760" alt="Antigravity CLI Control — Cyberpunk Edition" />
</p>

A 100% local **MCP Bridge**, **Cyberpunk Galaxy Aurora Cyan Dashboard PWA**, and **Chrome MV3 Extension** enabling Chatbot Web to automate and control **Antigravity CLI** on Windows.

> **Companion Ecosystem (Works Together with Antigravity CLI Control):**
> - **[Zalo-bot-AI-Gemini-to-CLI](https://github.com/Vestormer/Zalo-bot-AI-Gemini-to-CLI)** — Companion Zalo Bot add-on requiring Antigravity CLI Control: instant status notifications, desktop screenshot capture, and remote status checks.
> - **[Language-Installer-VES](https://github.com/Vestormer/Language-Installer-VES)** — Multi-language installer & translator for software, shipping with **42 ready-to-use language packs** for Antigravity CLI Control.

---

## ✨ Key Features

- **Chatbot Web to CLI Automation (MCP Bridge):** Connects Gemini Web directly to Antigravity CLI through 5 local MCP tools (`agy_run`, `agy_plan`, `agy_sessions_list`, `agy_sessions_clean`, `agy_usage`).
- **Smart Chrome MV3 Extension:** Auto-confirms permission prompts (with a built-in sensitive-command safety filter), auto-sends `"Continue"` by workflow progress markers, detects `Awaiting Command` & `100% Completed` states, and provides a live countdown HUD with synchronized server audio alerts.
- **4 Quick `.md` Slots to Save Tokens & Quota:** One-click attachment of structured `.md` workflow/context files right inside Gemini Web, keeping the Chatbot as the reasoning brain while minimizing CLI calls and token usage.
- **Cyberpunk Edition — Galaxy Aurora Cyan UI:** Lightweight Vanilla HTML/CSS/ESM dashboard featuring 3 graphics presets (`Off` / `Beautiful` / `Vivid`), 6 independent visual toggles (`ambient`, `particles`, `energy`, `starRing`, `blur`, `neon`), and automatic animation pause when hidden.
- **Complete Local Management:** Manage CLI sessions (Auto-Clean), accounts, model policy, real-time SSE logs, plugin slots, and Windows system tray lifecycle.

---

## 💻 System Requirements

- **OS:** Windows 10 / 11 (64-bit)
- **Runtime:** Node.js **`v24.x`** (ESM)
- **Browser:** Chromium-based browser (Chrome / Edge / Brave) for Extension MV3
- **CLI:** Antigravity CLI (`agy`)

---

## 🚀 Quick Start (Windows)

1. **Clone & install dependencies:**
   ```powershell
   git clone https://github.com/Vestormer/Antigravity-CLI-Control.git
   cd Antigravity-CLI-Control
   npm --prefix app install
   ```
2. **Launch:** Run **`Antigravity CLI Control Cyberpunk.exe`** (or `npm --prefix app start`).
3. **Load Chrome Extension MV3:**
   - Open `chrome://extensions` and enable **Developer mode**.
   - Click **Load unpacked** → select the **`extension/`** folder, then reload `gemini.google.com`.
4. **Optional Add-ons:** Pair with **[Zalo-bot-AI-Gemini-to-CLI](https://github.com/Vestormer/Zalo-bot-AI-Gemini-to-CLI)** for Zalo monitoring and **[Language-Installer-VES](https://github.com/Vestormer/Language-Installer-VES)** for multi-language UI packs.

---

## 🔒 Security & Privacy

- **100% Local-Only Loopback:** Backend & MCP run strictly on `127.0.0.1:50101` (Hub on `4430`).
- **Zero Secret Tracking:** Runtime data (`app/data/`), `app/node_modules/`, `Backup/`, `.env*`, and keys/certificates are excluded via `.gitignore`.
- **Scoped Extension Permissions:** The Chrome Extension only requests host permissions for `gemini.google.com` and `127.0.0.1:50101`.

---

## ☕ Support the Author

If this free open-source tool saves you time or helps your daily workflow, you can support the author by starring ⭐ the repository or buying me a coffee:

<details>
<summary><strong>☕ Buy Me a Coffee (Vietnam Bank / VietQR)</strong></summary>

<p align="center">
  <br />
  <img src="./assets/qr-donate.jpg" width="240" alt="Support Vestormer via VietQR" />
  <br />
  <sub>Scan with any Vietnamese banking app (VietQR). Every coffee helps keep these tools free &amp; actively maintained — thank you! ❤️</sub>
</p>

</details>

---

## 📜 Credits & License

- **License:** [MIT License](./LICENSE) — `Copyright (c) 2026 Vestormer`
- **Architecture:** Built for **Antigravity CLI MCP Bridge, Dashboard PWA & Chrome MV3 Extension** (`127.0.0.1` local-only).
- **Third-Party Open Source Libraries:** Built with [`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk) and [`zod`](https://www.npmjs.com/package/zod).
- **Disclaimer & Trademarks:** Independent community open-source project; not affiliated with, endorsed by, or sponsored by Google or Antigravity. Provided **"AS IS"** under the MIT License. *Google, Gemini, Antigravity, Chrome, and Windows are trademarks of their respective owners.*

<p align="center">
  <img src="./assets/logo.png" width="96" alt="Vestormer Logo" />
  <br />
  <sub>Built with passion by Vestormer · MIT License</sub>
</p>
