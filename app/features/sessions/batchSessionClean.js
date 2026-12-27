import { acquireRun, getSwitchState, isShuttingDown, releaseRun, runAgy } from "../../core/agyRunner.js";
import { addLog, broadcast } from "../../core/sseLog.js";
import { activeSessionIds, fetchCliSessionsRaw, runInCleanQueue, syncHubAfterClean } from "./cliSessions.js";
import { t } from "../../i18n/t.js";

const shortErr = (s, max = 160) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

export async function cleanIdleCliSessions() {
  acquireRun();
  try {
    return await runInCleanQueue(async () => {
      const before = await fetchCliSessionsRaw();
      const idleIds = before.sessions.filter((s) => s.status === "idle" && !activeSessionIds.has(s.id)).map((s) => s.id);
      const activeProtectedCount = before.sessions.length - idleIds.length;
      const deletedIds = [];
      const failed = [];
      const deleteOne = async (id) => {
        if (isShuttingDown() || getSwitchState() !== "idle" || activeSessionIds.has(id)) {
          failed.push({ id, error: t("backend.sess_active_or_busy") });
          return;
        }
        try {
          const { code, stdout, stderr } = await runAgy(["conversations", "clean", "--yes", id], { timeoutMs: 20000 });
          const errMsg = code === 0 ? "" : shortErr(stderr || stdout || `exit ${code}`, 120);
          if (code === 0 || /not found/i.test(errMsg)) deletedIds.push(id);
          else failed.push({ id, error: errMsg });
        } catch (err) {
          failed.push({ id, error: shortErr(err?.message || err, 120) });
        }
      };
      for (let i = 0; i < idleIds.length; i += 45) {
        const batch = idleIds.slice(i, i + 45).filter((id) => !activeSessionIds.has(id));
        if (!batch.length) continue;
        let batchErr = "";
        let batchOk = false;
        try {
          const { code, stdout, stderr } = await runAgy(["conversations", "clean", "--yes", ...batch], { timeoutMs: 60000 });
          batchOk = code === 0;
          if (!batchOk) batchErr = shortErr(stderr || stdout || `exit ${code}`, 120);
        } catch (err) {
          batchErr = shortErr(err?.message || err, 120);
        }
        if (batchOk) { deletedIds.push(...batch); continue; }
        if (batch.length === 1) { if (/not found/i.test(batchErr)) deletedIds.push(batch[0]); else failed.push({ id: batch[0], error: batchErr }); continue; }
        let remaining = null;
        try { remaining = new Set((await fetchCliSessionsRaw()).sessions.map((s) => s.id)); } catch {}
        for (const id of batch) {
          if (remaining && !remaining.has(id)) deletedIds.push(id);
          else await deleteOne(id);
        }
      }
      let after = null, refreshError = "";
      try {
        after = await fetchCliSessionsRaw();
        broadcast("sessions", after);
      } catch (err) {
        refreshError = shortErr(err?.message || err, 160);
      }
      const deletedCount = deletedIds.length;
      const failedCount = failed.length;
      if (deletedCount > 0 || failedCount > 0) {
        const detail = failed.slice(0, 3).map((f) => `${f.id.slice(0, 8)}: ${f.error}`).join("; ");
        addLog("sessions", failedCount
          ? t("backend.sess_batch_partial", { deleted: deletedCount, total: idleIds.length, failed: failedCount, protected: activeProtectedCount })
          : t("backend.sess_batch_ok", { deleted: deletedCount, protected: activeProtectedCount }), detail);
      }
      if (deletedCount > 0) syncHubAfterClean();
      const error = failedCount
        ? t("backend.sess_batch_failed_msg", { failed: failedCount, detail: failed[0]?.error ? `: ${failed[0].error}` : "" })
        : (refreshError ? t("backend.sess_refresh_after_del_err", { err: refreshError }) : "");
      return { ok: failedCount === 0 && !refreshError, deletedCount, failedCount, failed, activeProtectedCount, error, ...(after || {}) };
    });
  } finally { releaseRun(); }
}
