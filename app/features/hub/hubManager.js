import { readFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  ensureCliDaemon,
  getCliDaemonInfo,
  killTree,
  runAgyQuick,
  spawnAgy,
  stopCliDaemon,
} from "./cliDaemon.js";
import { t } from "../../i18n/t.js";

export { ensureCliDaemon, getCliDaemonInfo, stopCliDaemon };

export const HUB_PORT = 4430;
export const HUB_HOST = "127.0.0.1";

const DAEMON_DIR = path.join(os.homedir(), ".gemini", "antigravity-cli", "daemon");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let hubProc = null, managed = false, starting = false, stopping = false, restarting = false, lastError = null;
let bootId = 0, opChain = Promise.resolve();

const enqueue = (fn) => {
  const next = opChain.then(fn, fn);
  opChain = next.catch(() => {});
  return next;
};

export function getHubCsrfToken() {
  try {
    const token = JSON.parse(readFileSync(path.join(DAEMON_DIR, `hub_${HUB_PORT}.json`), "utf8"))?.csrfToken;
    return typeof token === "string" ? token : "";
  } catch { return ""; }
}

const statusObj = (running) => ({
  running: restarting ? false : running, managed, port: HUB_PORT,
  pid: managed && hubProc ? hubProc.pid ?? null : null,
  starting: starting || restarting, error: lastError, bootId, proxyPath: "/hub-app/",
});

function probeHub(timeoutMs = 500) {
  return new Promise((resolve) => {
    const req = http.get({ host: HUB_HOST, port: HUB_PORT, path: "/", timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

export const getHubStatus = async () => statusObj(restarting ? false : await probeHub(500));

async function _startInternal() {
  if (await probeHub(500)) {
    if (!managed) lastError = null;
    return statusObj(true);
  }
  starting = true; lastError = null;
  await ensureCliDaemon().catch(() => {});
  if (await probeHub(500)) {
    starting = false;
    if (!managed) lastError = null;
    return statusObj(true);
  }
  let proc;
  try { proc = spawnAgy(["--hub", "--hub-port", String(HUB_PORT)]); }
  catch (err) {
    starting = false;
    lastError = t("backend.hub_spawn_err", { err: err.message });
    return statusObj(false);
  }

  hubProc = proc;
  bootId++;
  let exited = false, spawnErr = "", stderrTail = "";
  proc.stderr?.on("data", (c) => { stderrTail = (stderrTail + c.toString("utf8")).slice(-400); });
  proc.on("error", (err) => { spawnErr = err.message; exited = true; });
  proc.on("close", (code) => {
    exited = true;
    if (hubProc === proc) {
      hubProc = null; managed = false;
      if (!stopping && !starting && code && code !== 0) {
        const msg = stderrTail.trim();
        lastError = t("backend.hub_unexpected_exit", { code, detail: msg ? `: ${msg}` : "." });
      }
    }
  });

  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && !exited) {
    if (await probeHub(400)) {
      const tokenWait = Date.now() + 2000;
      while (!getHubCsrfToken() && Date.now() < tokenWait && !exited) await sleep(100);
      managed = true; starting = false; return statusObj(true);
    }
    await sleep(250);
  }

  await killTree(proc);
  if (hubProc === proc) hubProc = null;
  managed = false; starting = false;
  const detail = spawnErr || stderrTail.trim();
  lastError = detail ? t("backend.hub_start_failed", { detail }) : t("backend.hub_start_timeout");
  return statusObj(false);
}

async function _stopInternal() {
  if (!managed || !hubProc) return getHubStatus();
  stopping = true;
  const proc = hubProc;
  const deadline = Date.now() + 2000;
  await killTree(proc);
  while (Date.now() < deadline) {
    if ((proc.exitCode !== null || proc.signalCode !== null) && !(await probeHub(250))) break;
    await sleep(150);
  }
  if (hubProc === proc) hubProc = null;
  managed = false; stopping = false; lastError = null;
  return getHubStatus();
}

export const startHub = () => enqueue(_startInternal);
export const stopHub = () => enqueue(_stopInternal);
export const restartHub = ({ syncDaemon = false, isBusy = null, onRestarting = null } = {}) => enqueue(async () => {
  if (!managed && await probeHub(500)) {
    return { ...statusObj(true), error: t("backend.hub_unmanaged_restart") };
  }
  if (typeof isBusy === "function" && isBusy()) {
    return { ...statusObj(await probeHub(500)), skipped: true, reason: "busy" };
  }
  const daemonInfo = syncDaemon ? await getCliDaemonInfo() : { active: false, activeTurns: 0 };
  if (syncDaemon && daemonInfo.activeTurns !== null && daemonInfo.activeTurns > 0) {
    return { ...statusObj(await probeHub(500)), skipped: true, reason: "active_turns" };
  }
  restarting = true;
  if (typeof onRestarting === "function") {
    try { onRestarting(statusObj(false)); } catch {}
  }
  try {
    if (managed && hubProc) await _stopInternal();
    if (syncDaemon && process.env.NO_TUNNEL !== "1" && daemonInfo.active === true && daemonInfo.activeTurns === 0) {
      if (typeof isBusy === "function" && isBusy()) {
        const st0 = await _startInternal();
        return { ...st0, skipped: true, reason: "busy", running: Boolean(managed && !st0.error), starting: false };
      }
      // Without --force, agy server restart refuses to interrupt active turns.
      await runAgyQuick(["server", "restart"], 12000);
    }
    const st = await _startInternal();
    return { ...st, running: Boolean(managed && !st.error), starting: false };
  } finally {
    restarting = false;
  }
});
