import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { broadcast } from "./sseLog.js";

export const LOCAL_AGY = path.join(process.env.LOCALAPPDATA || "", "agy", "bin", "agy.exe");
export const AGY_BIN = existsSync(LOCAL_AGY) ? LOCAL_AGY : "agy";

let shuttingDown = false;
let switchState = "idle";
let activeRuns = 0;
let activeRunSlot = null;
let drainResolvers = [];
let drainCancelFns = [];
const idleDrainHooks = [];

export const isShuttingDown = () => shuttingDown;
export const markShuttingDown = () => { shuttingDown = true; };
export const getSwitchState = () => switchState;
export const getActiveRuns = () => activeRuns;
export const getRunStatus = () => ({ switchState, activeRuns, activeRunSlot });
export const registerOnIdleDrain = (fn) => { if (typeof fn === "function") idleDrainHooks.push(fn); };

export function setSwitchState(next) {
  switchState = next;
  broadcast("switch", getRunStatus());
}

export function acquireRun(meta = null) {
  if (switchState !== "idle") throw new Error(`Account switch in progress (${switchState}). Retry shortly.`);
  activeRuns++;
  if (meta?.tier || meta?.effort) {
    const side = meta.tier === "advanced" ? "right" : "left";
    const eff = meta.effort === "xhigh" ? "extra-high" : (meta.effort || "medium");
    activeRunSlot = `${side}-${eff}`;
  }
  broadcast("switch", getRunStatus());
}

export function releaseRun() {
  activeRuns = Math.max(0, activeRuns - 1);
  if (activeRuns === 0) activeRunSlot = null;
  broadcast("switch", getRunStatus());
  if (activeRuns === 0) {
    drainResolvers.splice(0).forEach((fn) => fn());
    for (const fn of idleDrainHooks) {
      try { fn(); } catch {}
    }
  }
}

export function waitForDrain() {
  if (activeRuns === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      drainResolvers = drainResolvers.filter((fn) => fn !== onResolve);
      drainCancelFns = drainCancelFns.filter((fn) => fn !== onCancel);
    };
    const onResolve = () => { cleanup(); resolve(); };
    const onCancel = () => { cleanup(); reject(new Error("Switch cancelled")); };
    drainResolvers.push(onResolve);
    drainCancelFns.push(onCancel);
  });
}

export const cancelDrain = () => { drainCancelFns.splice(0).forEach((fn) => fn()); };

export function killProc(proc) {
  if (!proc?.pid) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => {});
    } catch {}
  } else {
    try { proc.kill("SIGTERM"); } catch {}
  }
}

export function runCmd(cmd, args, { cwd = process.cwd(), timeoutMs = 120000, signal = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error(`${cmd} aborted`));
    const child = spawn(cmd, args, { cwd, shell: false, windowsHide: true });
    let stdout = "", stderr = "", settled = false;
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      fn(val);
    };
    const onAbort = () => { killProc(child); done(reject, new Error(`${cmd} aborted (client disconnected)`)); };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => { killProc(child); done(reject, new Error(`${cmd} timed out`)); }, timeoutMs);
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", (err) => done(reject, err));
    child.on("close", (code) => done(resolve, { code, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}

export const runAgy = (args, opts) => runCmd(AGY_BIN, args, opts);
