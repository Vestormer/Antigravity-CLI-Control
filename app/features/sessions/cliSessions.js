import { acquireRun, getSwitchState, isShuttingDown, releaseRun, runAgy } from "../../core/agyRunner.js";
import { addLog, broadcast } from "../../core/sseLog.js";
import { AGY_CLI_DIR, promoteCliSessionToHubDb } from "./hubSessionSync.js";
import { t } from "../../i18n/t.js";

const SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{7,127}$/;
const CLEAN_GRACE_MS = 350;
const shortErr = (s, max = 160) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

export const activeSessionIds = new Map();
let sessionsRefreshTimer = null;
let sessionsFetchInFlight = false;
let sessionsRefreshPending = false;
let cleanChain = Promise.resolve();
let hubSyncTimer = null;

export function configureSessionHubSync() {}

function parseCliSessions(stdout) {
  const totalSize = (stdout.match(/Saved conversations:\s*\d+\s*\(total\s+([^)]+)\)/i)?.[1] || "0 B").trim();
  const rowRe = /^([a-f0-9-]{8,})\s{2,}(.+?)\s{2,}(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s{2,}(\S+)(?:\s{2,}(.*))?$/;
  const sessions = [];
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const m = line.trimEnd().match(rowRe);
    if (m) sessions.push({ id: m[1], size: m[2].trim(), modified: m[3], status: m[4], title: (m[5] || "").trim() });
  }
  const activeCount = sessions.filter((s) => s.status === "active").length;
  const idleCount = sessions.filter((s) => s.status === "idle").length;
  return { total: sessions.length, activeCount, idleCount, totalSize, sessions };
}

export async function fetchCliSessionsRaw() {
  const { code, stdout, stderr } = await runAgy(["conversations", "list", "--limit", "0"], { timeoutMs: 30000 });
  if (code !== 0) throw new Error((stderr || stdout || t("backend.sess_list_load_err")).trim());
  return parseCliSessions(stdout);
}

export async function listCliSessions() {
  acquireRun();
  try { return await fetchCliSessionsRaw(); } finally { releaseRun(); }
}

export function getActiveSessionCount() { return activeSessionIds.size; }
export function isSessionActive(id) { return typeof id === "string" && activeSessionIds.has(id); }
export function runInCleanQueue(fn) {
  const next = cleanChain.then(fn, fn);
  cleanChain = next.catch(() => {});
  return next;
}
export function trackSessionStart(id) {
  if (typeof id !== "string" || !SESSION_ID_RE.test(id)) return;
  activeSessionIds.set(id, (activeSessionIds.get(id) || 0) + 1);
}
export function trackSessionEnd(id) {
  if (typeof id !== "string" || !activeSessionIds.has(id)) return;
  const n = activeSessionIds.get(id) - 1;
  if (n <= 0) activeSessionIds.delete(id);
  else activeSessionIds.set(id, n);
}

function flushSessionsBroadcast() {
  if (isShuttingDown()) return;
  if (sessionsFetchInFlight) { sessionsRefreshPending = true; return; }
  sessionsFetchInFlight = true;
  sessionsRefreshPending = false;
  fetchCliSessionsRaw()
    .then((d) => { if (!isShuttingDown()) broadcast("sessions", d); })
    .catch(() => {})
    .finally(() => {
      sessionsFetchInFlight = false;
      if (sessionsRefreshPending && !isShuttingDown()) {
        sessionsRefreshPending = false;
        refreshSessionsBroadcast();
      }
    });
}
export function refreshSessionsBroadcast() {
  if (isShuttingDown() || sessionsRefreshTimer) return;
  sessionsRefreshTimer = setTimeout(() => { sessionsRefreshTimer = null; flushSessionsBroadcast(); }, 600);
}

export function promoteCliSessionToHub(id, { cliDir = AGY_CLI_DIR, graceMs = CLEAN_GRACE_MS } = {}) {
  if (typeof id !== "string" || !SESSION_ID_RE.test(id)) return Promise.resolve(false);
  return runInCleanQueue(async () => {
    if (isShuttingDown() || getSwitchState() !== "idle" || activeSessionIds.has(id)) return false;
    if (graceMs > 0) await new Promise((r) => setTimeout(r, graceMs));
    if (isShuttingDown() || getSwitchState() !== "idle" || activeSessionIds.has(id)) return false;
    const updated = promoteCliSessionToHubDb(id, { cliDir });
    refreshSessionsBroadcast();
    if (updated) syncHubAfterClean();
    return updated;
  });
}

function cleanSkipReason(id) {
  if (isShuttingDown()) return t("backend.sess_reason_shutting_down");
  const st = getSwitchState();
  if (st !== "idle") return t("backend.sess_reason_switching", { state: st });
  return activeSessionIds.has(id) ? t("backend.sess_reason_active") : "";
}
export function cleanCliSessionById(id, { retrySuffix = "" } = {}) {
  if (typeof id !== "string" || !SESSION_ID_RE.test(id)) {
    addLog("sessions", t("backend.sess_skip_autoclean_title"), t("backend.sess_reason_invalid_id"));
    return Promise.resolve({ deleted: false, notFound: true, reason: t("backend.sess_reason_invalid_id") });
  }
  return runInCleanQueue(async () => {
    const delays = [CLEAN_GRACE_MS, 1200, 2500];
    let lastErr = "";
    for (const delay of delays) {
      let reason = cleanSkipReason(id);
      if (reason) { addLog("sessions", t("backend.sess_skip_autoclean_id", { id: id.slice(0, 8) }), reason + retrySuffix); return { deleted: false, reason }; }
      await new Promise((r) => setTimeout(r, delay));
      reason = cleanSkipReason(id);
      if (reason) { addLog("sessions", t("backend.sess_skip_autoclean_id", { id: id.slice(0, 8) }), reason + retrySuffix); return { deleted: false, reason }; }
      try {
        const { code, stdout, stderr } = await runAgy(["conversations", "clean", "--yes", id], { timeoutMs: 20000 });
        if (code === 0) {
          addLog("sessions", t("backend.sess_autoclean_done", { id: id.slice(0, 8) }));
          refreshSessionsBroadcast();
          syncHubAfterClean();
          return { deleted: true };
        }
        if (/not found/i.test(`${stderr || ""}\n${stdout || ""}`)) {
          addLog("sessions", t("backend.sess_skip_autoclean_id", { id: id.slice(0, 8) }), t("backend.sess_reason_not_found"));
          refreshSessionsBroadcast();
          return { deleted: false, notFound: true };
        }
        lastErr = shortErr(stderr || stdout || `exit ${code}`);
      } catch (err) {
        lastErr = shortErr(err?.message || err);
      }
    }
    addLog("sessions", t("backend.sess_autoclean_err", { id: id.slice(0, 8) }), `${lastErr}${retrySuffix}`);
    return { deleted: false, reason: lastErr };
  });
}

export async function cleanOneIdleCliSession(id) {
  if (typeof id !== "string" || !SESSION_ID_RE.test(id)) return { ok: false, statusCode: 400, error: t("backend.sess_invalid_id_err") };
  try { acquireRun(); } catch (err) { return { ok: false, statusCode: 409, error: shortErr(err?.message || err, 160) }; }
  try {
    return await runInCleanQueue(async () => {
      if (isShuttingDown() || getSwitchState() !== "idle") return { ok: false, statusCode: 409, error: t("backend.sess_busy_retry") };
      if (activeSessionIds.has(id)) return { ok: false, statusCode: 409, protected: true, error: t("backend.sess_protected_active") };
      let before;
      try { before = await fetchCliSessionsRaw(); } catch (err) { return { ok: false, statusCode: 500, error: shortErr(err?.message || err, 160) }; }
      const target = before.sessions.find((s) => s.id === id);
      if (!target) {
        broadcast("sessions", before);
        return { ok: true, deletedCount: 0, failedCount: 0, notFound: true, error: "", ...before };
      }
      if (target.status !== "idle" || activeSessionIds.has(id)) return { ok: false, statusCode: 409, protected: true, error: t("backend.sess_protected_active"), ...before };
      if (isShuttingDown() || getSwitchState() !== "idle") return { ok: false, statusCode: 409, error: t("backend.sess_busy_retry"), ...before };
      let errMsg = "", notFound = false;
      try {
        const { code, stdout, stderr } = await runAgy(["conversations", "clean", "--yes", id], { timeoutMs: 20000 });
        if (code !== 0) {
          errMsg = shortErr(stderr || stdout || `exit ${code}`, 120);
          if (/not found/i.test(errMsg)) { notFound = true; errMsg = ""; }
        }
      } catch (err) { errMsg = shortErr(err?.message || err, 120); }
      let after = null, refreshError = "";
      try { after = await fetchCliSessionsRaw(); broadcast("sessions", after); } catch (err) { refreshError = shortErr(err?.message || err, 160); }
      if (errMsg) {
        addLog("sessions", t("backend.sess_del_err", { id: id.slice(0, 8) }), errMsg);
        return { ok: false, statusCode: 500, deletedCount: 0, failedCount: 1, error: errMsg, ...(after || before) };
      }
      addLog("sessions", t(notFound ? "backend.sess_not_found_log" : "backend.sess_del_ok", { id: id.slice(0, 8) }));
      syncHubAfterClean();
      const error = refreshError ? t("backend.sess_refresh_after_del_err", { err: refreshError }) : "";
      return { ok: !refreshError, deletedCount: notFound ? 0 : 1, failedCount: 0, notFound, error, ...(after || {}) };
    });
  } finally { releaseRun(); }
}

export function syncHubAfterClean({ debounceMs = 300 } = {}) {
  if (isShuttingDown()) return;
  clearTimeout(hubSyncTimer);
  hubSyncTimer = setTimeout(() => {
    hubSyncTimer = null;
    if (!isShuttingDown()) broadcast("hub", { stale: true });
  }, Math.max(0, debounceMs));
  hubSyncTimer.unref?.();
}

export function stopSessions() {
  clearTimeout(sessionsRefreshTimer);
  sessionsRefreshTimer = null;
  clearTimeout(hubSyncTimer);
  hubSyncTimer = null;
}
