import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const TRAY_SCRIPT = path.resolve(import.meta.dirname, "..", "tray.ps1");

export function focusAppWindow() {
  if (process.platform !== "win32" || process.env.NO_TUNNEL === "1") return;
  if (!existsSync(TRAY_SCRIPT)) return;
  try {
    spawn("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", TRAY_SCRIPT, "-FocusOnly"], {
      windowsHide: true,
      detached: true,
      stdio: "ignore"
    }).unref();
  } catch {}
}

export function closeAppBrowserWindow() {
  if (process.platform !== "win32" || process.env.NO_TUNNEL === "1") return Promise.resolve();
  const cs = `using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class WinClose {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  public static int Run() {
    int count = 0;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var cls = new StringBuilder(64); GetClassName(h, cls, 64);
      if (cls.ToString() != "Chrome_WidgetWin_1") return true;
      var txt = new StringBuilder(256); GetWindowText(h, txt, 256);
      string t = txt.ToString(); if (t != "Antigravity CLI Control Cyberpunk" && t != "Antigravity CLI Control") return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      try {
        string pn = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant();
        if (pn == "msedge" || pn == "chrome") { count++; PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); }
      } catch {}
      return true;
    }, IntPtr.Zero);
    return count;
  }
}`;
  const ps = `try {\n  Add-Type -TypeDefinition @'\n${cs}\n'@ -ErrorAction Stop\n  if ([WinClose]::Run() -gt 0) { Start-Sleep -Milliseconds 120; [void][WinClose]::Run() }\n} catch {}`;
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const timer = setTimeout(finish, 1200);
    try {
      const enc = Buffer.from(ps, "utf16le").toString("base64");
      const child = spawn("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-EncodedCommand", enc], { windowsHide: true, stdio: "ignore" });
      child.once("error", () => { clearTimeout(timer); finish(); });
      child.once("close", () => { clearTimeout(timer); finish(); });
    } catch { clearTimeout(timer); finish(); }
  });
}
