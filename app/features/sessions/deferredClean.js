import { loadConfig } from "../../core/configStore.js";
import { getSwitchState, isShuttingDown, runAgy } from "../../core/agyRunner.js";
import { addLog } from "../../core/sseLog.js";
import { activeSessionIds, cleanCliSessionById, refreshSessionsBroadcast, runInCleanQueue, syncHubAfterClean } from "./cliSessions.js";
import { t } from "../../i18n/t.js";

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const RETRY_5M_MS = 5 * 60 * 1000;
const HARD_10M_MS = 10 * 60 * 1000;
const SHUTDOWN_CHUNK = 45;
const shortErr = (s, max = 140) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

const pending = new Map();
const cancelAllTimers = () => { for (const entry of pending.values()) clearTimeout(entry.timer); };

export function cancelDeferredClean(id) {
  const entry = pending.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(id);
}

export function clearDeferredCleans(reason = t("backend.sess_autoclean_off")) {
  cancelAllTimers();
  const n = pending.size;
  pending.clear();
  if (n > 0) addLog("sessions", t("backend.sess_cancel_deferred", { count: n }), reason);
}

export function stopDeferredCleans() {
  cancelAllTimers();
  pending.clear();
}

function scheduleStage(id, stage, delayMs, runner, reason = "") {
  cancelDeferredClean(id);
  if (isShuttingDown()) { pending.set(id, { stage, timer: null, reason }); return; }
  const timer = setTimeout(() => { runner(id).catch(() => {}); }, delayMs);
  timer.unref?.();
  pending.set(id, { stage, timer, reason });
}

export function scheduleDeferredClean(id, reason = "") {
  if (typeof id !== "string" || !SESSION_ID_RE.test(id)) return;
  scheduleStage(id, "5m", RETRY_5M_MS, runStage5m, reason);
}

const scheduleHardClean10m = (id, reason = "") => scheduleStage(id, "10m", HARD_10M_MS, runHardClean10m, reason);

function abortIfDisabled(id, label) {
  if (loadConfig().autoCleanSessions === true) return false;
  pending.delete(id);
  addLog("sessions", label, t("backend.sess_autoclean_off"));
  return true;
}

async function cleanOnce(ids, timeoutMs = 20000) {
  try {
    const { code, stdout, stderr } = await runAgy(["conversations", "clean", "--yes", ...(Array.isArray(ids) ? ids : [ids])], { timeoutMs });
    if (code === 0) return { ok: true };
    if (/not found/i.test(`${stderr || ""}\n${stdout || ""}`)) return { notFound: true };
    return { errMsg: shortErr(stderr || stdout || `exit ${code}`) };
  } catch (err) {
    return { errMsg: shortErr(err?.message || err) };
  }
}

async function runStage5m(id) {
  if (!pending.has(id) || isShuttingDown()) return;
  const shortId = id.slice(0, 8), label = t("backend.sess_cancel_5m_label", { id: shortId });
  if (abortIfDisabled(id, label)) return;
  await runInCleanQueue(async () => {
    if (!pending.has(id) || isShuttingDown() || abortIfDisabled(id, label)) return;
    const st = getSwitchState();
    const skip = st !== "idle" ? t("backend.sess_reason_switching", { state: st }) : (activeSessionIds.has(id) ? t("backend.sess_reason_active") : "");
    const defer = (msg) => { addLog("sessions", t("backend.sess_fail_5m_title", { id: shortId }), t("backend.sess_fail_5m_detail", { msg })); scheduleHardClean10m(id, msg); };
    if (skip) return defer(skip);
    const res = await cleanOnce(id);
    if (!res.ok && !res.notFound) return defer(res.errMsg);
    pending.delete(id);
    addLog("sessions", t(res.ok ? "backend.sess_retry_5m_ok" : "backend.sess_retry_5m_gone", { id: shortId }));
    refreshSessionsBroadcast();
    if (res.ok) syncHubAfterClean();
  });
}

async function runHardClean10m(id) {
  if (!pending.has(id) || isShuttingDown()) return;
  const shortId = id.slice(0, 8), label = t("backend.sess_cancel_10m_label", { id: shortId });
  if (abortIfDisabled(id, label)) return;
  await runInCleanQueue(async () => {
    if (!pending.has(id) || isShuttingDown() || abortIfDisabled(id, label)) return;
    let lastErr = "";
    for (let i = 0; i < 2; i++) {
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 800));
        if (!pending.has(id) || isShuttingDown() || abortIfDisabled(id, label)) return;
      }
      const res = await cleanOnce(id);
      if (res.ok || res.notFound) {
        pending.delete(id);
        addLog("sessions", t(res.ok ? "backend.sess_hard_10m_ok" : "backend.sess_hard_10m_gone", { id: shortId }));
        refreshSessionsBroadcast();
        if (res.ok) syncHubAfterClean();
        return;
      }
      lastErr = res.errMsg;
    }
    pending.delete(id);
    addLog("sessions", t("backend.sess_hard_10m_fail", { id: shortId }), lastErr);
    refreshSessionsBroadcast();
  });
}

export async function runAutoCleanWithRetry(id) {
  const res = await cleanCliSessionById(id, { retrySuffix: t("backend.sess_retry_5m_suffix") });
  if (!res.deleted && !res.notFound) scheduleDeferredClean(id, res.reason || t("backend.sess_first_del_failed"));
  return res;
}

export async function flushDeferredCleansOnShutdown() {
  cancelAllTimers();
  const ids = [...new Set([...pending.keys(), ...activeSessionIds.keys()])].filter((id) => SESSION_ID_RE.test(id));
  pending.clear();
  if (!ids.length || loadConfig().autoCleanSessions !== true) return { deleted: 0, skipped: true };
  addLog("sessions", t("backend.sess_shutdown_hard_start", { count: ids.length }));
  const deadline = Date.now() + 4000;
  let deleted = 0, failed = 0, lastErr = "";
  for (let i = 0; i < ids.length; i += SHUTDOWN_CHUNK) {
    const rem = deadline - Date.now();
    if (rem <= 100) { failed += ids.length - i; lastErr = lastErr || t("backend.sess_shutdown_timeout"); break; }
    const batch = ids.slice(i, i + SHUTDOWN_CHUNK);
    const res = await cleanOnce(batch, Math.min(3500, rem));
    if (res.ok || res.notFound) deleted += batch.length;
    else { failed += batch.length; lastErr = res.errMsg; }
  }
  if (failed === 0) addLog("sessions", t("backend.sess_shutdown_hard_ok", { count: deleted }));
  else addLog("sessions", t("backend.sess_shutdown_hard_partial", { deleted, total: ids.length }), t("backend.sess_shutdown_hard_fail_detail", { failed, err: lastErr }));
  return { deleted, failed, skipped: false };
}
