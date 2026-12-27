import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const LOCAL_AGY = path.join(process.env.LOCALAPPDATA || "", "agy", "bin", "agy.exe");
const AGY_BIN = existsSync(LOCAL_AGY) ? LOCAL_AGY : "agy";
const DAEMON_DIR = path.join(os.homedir(), ".gemini", "antigravity-cli", "daemon");
const DAEMON_HOST = "127.0.0.1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let daemonPromise = null;

export const spawnAgy = (args, stdio = ["ignore", "ignore", "pipe"]) => {
  const direct = existsSync(LOCAL_AGY) || process.platform !== "win32";
  const cmd = direct ? AGY_BIN : (process.env.ComSpec || "cmd.exe");
  const cmdArgs = direct ? args : ["/d", "/s", "/c", AGY_BIN, ...args];
  return spawn(cmd, cmdArgs, { cwd: os.homedir(), windowsHide: true, shell: false, stdio });
};

export function killTree(proc) {
  if (!proc) return Promise.resolve();
  if (process.platform === "win32" && proc.pid) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(t); resolve(); } };
      const t = setTimeout(finish, 1500);
      try {
        const tk = spawn("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { windowsHide: true, shell: false, stdio: "ignore" });
        tk.on("exit", finish);
        tk.on("error", () => { try { proc.kill("SIGTERM"); } catch {} finish(); });
      } catch { try { proc.kill("SIGTERM"); } catch {} finish(); }
    });
  }
  try { proc.kill("SIGTERM"); } catch {}
  return Promise.resolve();
}

export function runAgyQuick(args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let out = "", settled = false, child;
    const finish = (ok) => { if (!settled) { settled = true; clearTimeout(t); resolve({ ok, out }); } };
    try { child = spawnAgy(args, ["ignore", "pipe", "pipe"]); } catch { return resolve({ ok: false, out: "" }); }
    const t = setTimeout(() => { killTree(child); finish(false); }, timeoutMs);
    child.stdout?.on("data", (d) => { out += d; });
    child.stderr?.on("data", (d) => { out += d; });
    child.on("error", () => finish(false));
    child.on("close", (code) => finish(code === 0));
  });
}

async function isCliHttpReady() {
  try {
    const files = readdirSync(DAEMON_DIR).filter((f) => /^cli_.*\.json$/i.test(f));
    for (const f of files) {
      try {
        const d = JSON.parse(readFileSync(path.join(DAEMON_DIR, f), "utf8"));
        const port = d?.httpPort || d?.port;
        if (!port || !d?.pid) continue;
        try { process.kill(Number(d.pid), 0); } catch (e) { if (e?.code !== "EPERM") continue; }
        const ok = await new Promise((resolve) => {
          const req = http.request({
            host: DAEMON_HOST, port, path: "/exa.language_server_pb.LanguageServerService/GetUserStatus",
            method: "POST", timeout: 700,
            headers: { "Content-Type": "application/json", "x-codeium-csrf-token": d.csrfToken || "" }
          }, (r) => { r.resume(); resolve(r.statusCode === 200); });
          req.on("error", () => resolve(false));
          req.on("timeout", () => { req.destroy(); resolve(false); });
          req.end('{"metadata":{"ideName":"antigravity","extensionName":"antigravity","locale":"en"}}');
        });
        if (ok) return true;
      } catch {}
    }
  } catch {}
  return false;
}

export function ensureCliDaemon() {
  if (daemonPromise) return daemonPromise;
  daemonPromise = (async () => {
    try {
      if (await isCliHttpReady()) return;
      await runAgyQuick(["server", "start"], 8000);
      const deadline = Date.now() + 7500;
      while (Date.now() < deadline) {
        if (await isCliHttpReady()) break;
        await sleep(150);
      }
    } catch {} finally { daemonPromise = null; }
  })();
  return daemonPromise;
}

export async function getCliDaemonInfo() {
  if (process.env.NO_TUNNEL === "1") return { active: false, activeTurns: 0 };
  const st = await runAgyQuick(["server", "status"], 4000);
  if (!st.ok) return { active: null, activeTurns: null };
  const m = st.out.match(/Active turns:\s*(\d+)\b/i);
  if (m) return { active: true, activeTurns: Number(m[1]) };
  if (/Status:\s*inactive\b/i.test(st.out)) return { active: false, activeTurns: 0 };
  if (/Status:\s*running\b/i.test(st.out)) return { active: true, activeTurns: null };
  return { active: null, activeTurns: null };
}

export async function stopCliDaemon() {
  if (process.env.NO_TUNNEL === "1") return;
  try { await runAgyQuick(["server", "stop"], 5000); } catch {}
}
