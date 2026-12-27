import { promises as fsp } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { loadConfig } from "../core/configStore.js";
import { acquireRun, releaseRun, runAgy } from "../core/agyRunner.js";
import { addLog } from "../core/sseLog.js";
import { resolveModel } from "../features/models/modelPolicy.js";
import { isSessionActive, promoteCliSessionToHub, refreshSessionsBroadcast, runInCleanQueue, syncHubAfterClean, trackSessionEnd, trackSessionStart } from "../features/sessions/cliSessions.js";
import { cancelDeferredClean, runAutoCleanWithRetry, scheduleDeferredClean } from "../features/sessions/deferredClean.js";
import { t } from "../i18n/t.js";

const ok = (text) => ({ content: [{ type: "text", text: text || "(no output)" }] });
const fail = (text) => ({ isError: true, content: [{ type: "text", text: String(text ?? "") }] });

function extractSessionId(rawStdout, fallbackId) {
  try {
    const obj = JSON.parse(rawStdout);
    return typeof obj?.conversation_id === "string" && obj.conversation_id ? obj.conversation_id : (fallbackId || null);
  } catch {
    return fallbackId || null;
  }
}

function extractCleanableSession(rawStdout, fallbackId) {
  let obj;
  try { obj = JSON.parse(rawStdout); }
  catch { return { id: null, skipReason: t("backend.mcp_stdout_not_json") }; }
  if (obj?.status !== "SUCCESS") return { id: null, skipReason: `status=${obj?.status || "unknown"}` };
  if (Array.isArray(obj.denied_actions) && obj.denied_actions.length > 0) return { id: null, skipReason: t("backend.mcp_denied_actions", { count: obj.denied_actions.length }) };
  return { id: (typeof obj.conversation_id === "string" && obj.conversation_id) ? obj.conversation_id : (fallbackId || null), skipReason: null };
}

async function execTool(tool, info, args, opts) {
  const t0 = Date.now();
  addLog("mcp", `${tool} started`, info);
  try {
    const { code, stdout, stderr } = await runAgy(args, opts);
    const ms = Date.now() - t0;
    try { opts?.onStdout?.(stdout, code); } catch {}
    if (code !== 0) {
      addLog("mcp", `${tool} error (${code}, ${ms}ms)`, info);
      return fail(stderr || stdout || `agy exited with code ${code}`);
    }
    addLog("mcp", `${tool} done (${ms}ms)`, info);
    return ok(stdout || stderr);
  } catch (err) {
    addLog("mcp", `${tool} failed (${Date.now() - t0}ms)`, err.message);
    return fail(err.message);
  }
}

async function execPromptTool(toolName, { cwd, prompt, tier, effort, mode, conversation_id, timeout_sec, cleanup_after, signal = null }) {
  if (signal?.aborted) return fail("Request aborted");
  try { if (!(await fsp.stat(cwd)).isDirectory()) return fail(`Directory does not exist: ${cwd}`); }
  catch { return fail(`Directory does not exist: ${cwd}`); }
  try { acquireRun({ tier, effort }); } catch (err) { return fail(err.message); }
  trackSessionStart(conversation_id);
  cancelDeferredClean(conversation_id);
  let cleanId = null;
  let cleanSkipReason = null;
  let completedId = null;
  let failedId = null;
  try {
    const model = resolveModel(tier, effort);
    const args = ["-p", prompt, "--model", model, "--mode", mode, "--output-format", "json", "--print-timeout", `${timeout_sec}s`];
    if (conversation_id) args.push("--conversation", conversation_id);
    return await execTool(toolName, `model=${model} mode=${mode}`, args, {
      cwd,
      timeoutMs: (timeout_sec + 15) * 1000,
      signal,
      onStdout: (raw, code) => {
        if (code === 0) {
          completedId = extractSessionId(raw, conversation_id);
          if (cleanup_after !== false && loadConfig().autoCleanSessions === true) {
            const res = extractCleanableSession(raw, conversation_id);
            cleanId = res.id;
            cleanSkipReason = res.skipReason;
          }
        } else {
          failedId = extractSessionId(raw, conversation_id);
        }
      }
    });
  } finally {
    trackSessionEnd(conversation_id);
    releaseRun();
    const autoCleanOn = loadConfig().autoCleanSessions === true;
    const targetId = cleanId || completedId || failedId || conversation_id || null;
    const shortId = (targetId || "?").slice(0, 8);
    if (autoCleanOn) {
      if (cleanup_after === false) {
        addLog("sessions", t("backend.sess_skip_autoclean_id", { id: shortId }), t("backend.mcp_skip_cleanup_false_detail"));
        if (targetId) scheduleDeferredClean(targetId, t("backend.mcp_skip_cleanup_false"));
        if (completedId && !signal?.aborted) promoteCliSessionToHub(completedId).catch(() => {});
        else refreshSessionsBroadcast();
      } else if (signal?.aborted) {
        addLog("sessions", t("backend.sess_skip_autoclean_id", { id: shortId }), t("backend.mcp_skip_aborted_detail"));
        if (targetId) scheduleDeferredClean(targetId, t("backend.mcp_skip_aborted"));
        refreshSessionsBroadcast();
      } else if (!cleanId) {
        const reason = cleanSkipReason || t("backend.mcp_run_not_ok");
        addLog("sessions", t("backend.sess_skip_autoclean_id", { id: shortId }), t("backend.mcp_skip_reason_5m", { reason }));
        if (targetId) scheduleDeferredClean(targetId, reason);
        if (completedId) promoteCliSessionToHub(completedId).catch(() => {});
        else refreshSessionsBroadcast();
      } else {
        runAutoCleanWithRetry(cleanId).catch(() => {});
      }
    } else if (completedId && !signal?.aborted) {
      promoteCliSessionToHub(completedId).catch(() => {});
    } else {
      refreshSessionsBroadcast();
    }
  }
}

export function createMcpServer(signal = null) {
  const server = new McpServer({ name: "Antigravity CLI Control", title: "Antigravity CLI Control", version: "1.0.0" });
  const cleanupSchema = z.boolean().optional().describe("Optional. When Auto-Clean is enabled in CLI Control, completed CLI sessions are deleted in background automatically by default unless set to false to keep the session for follow-up turns (omit or set true on the final turn to auto-delete). Ignored when Auto-Clean is disabled.");

  server.registerTool("agy_run", {
    description: "Run a prompt through Antigravity CLI (agy) with whitelisted model policy.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      cwd: z.string().min(1),
      prompt: z.string().min(1),
      tier: z.enum(["fast", "advanced"]).default("fast"),
      effort: z.enum(["low", "medium", "high", "xhigh"]).default("medium"),
      mode: z.enum(["plan", "accept-edits", "auto"]).default("plan"),
      conversation_id: z.string().min(1).optional(),
      timeout_sec: z.number().int().positive().default(300),
      cleanup_after: cleanupSchema
    }
  }, async ({ cwd, prompt, tier, effort, mode, conversation_id, timeout_sec, cleanup_after }) =>
    execPromptTool("agy_run", { cwd, prompt, tier, effort, mode, conversation_id, timeout_sec, cleanup_after, signal })
  );

  server.registerTool("agy_plan", {
    description: "Run a read-only inspection/planning prompt through Antigravity CLI (agy) locked to mode=plan.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      cwd: z.string().min(1),
      prompt: z.string().min(1),
      tier: z.enum(["fast", "advanced"]).default("fast"),
      effort: z.enum(["medium", "high", "xhigh"]).default("medium"),
      conversation_id: z.string().min(1).optional(),
      timeout_sec: z.number().int().positive().default(300),
      cleanup_after: cleanupSchema
    }
  }, async ({ cwd, prompt, tier, effort, conversation_id, timeout_sec, cleanup_after }) =>
    execPromptTool("agy_plan", { cwd, prompt, tier, effort, mode: "plan", conversation_id, timeout_sec, cleanup_after, signal })
  );

  server.registerTool("agy_sessions_list", {
    description: "List Antigravity CLI conversations.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {}
  }, async () => {
    try { acquireRun({ tier: "fast", effort: "low" }); } catch (err) { return fail(err.message); }
    try { return await execTool("agy_sessions_list", "", ["conversations", "list"], { signal }); }
    finally { releaseRun(); }
  });

  server.registerTool("agy_sessions_clean", {
    description: "Clean Antigravity CLI conversations.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      ids: z.array(z.string().min(1)).optional(),
      keep_recent: z.number().int().nonnegative().optional(),
      older_than: z.string().min(1).optional(),
      dry_run: z.boolean().default(false)
    }
  }, async ({ ids, keep_recent, older_than, dry_run }) => {
    try { acquireRun({ tier: "fast", effort: "low" }); } catch (err) { return fail(err.message); }
    let deletedOk = false;
    try {
      const skipped = [];
      let targetIds = ids;
      if (!dry_run && ids?.length) {
        targetIds = ids.filter((id) => {
          if (isSessionActive(id)) { skipped.push(id); return false; }
          return true;
        });
        if (!targetIds.length) return fail(`All requested sessions are active and protected: ${skipped.join(", ")}`);
      }
      const args = ["conversations", "clean", dry_run ? "--dry-run" : "--yes"];
      if (keep_recent !== undefined) args.push("--keep-recent", String(keep_recent));
      if (older_than) args.push("--older-than", older_than);
      if (targetIds?.length) args.push(...targetIds);
      const runClean = () => execTool("agy_sessions_clean", `dry_run=${dry_run}`, args, { signal });
      const res = dry_run ? await runClean() : await runInCleanQueue(runClean);
      deletedOk = !res?.isError;
      if (skipped.length && res?.content?.[0]?.type === "text") {
        res.content[0].text += `\nSkipped active sessions: ${skipped.join(", ")}`;
      }
      return res;
    } finally {
      releaseRun();
      if (!dry_run) {
        refreshSessionsBroadcast();
        if (deletedOk) syncHubAfterClean();
      }
    }
  });

  server.registerTool("agy_usage", {
    description: "Check Antigravity CLI usage.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {}
  }, async () => {
    try { acquireRun({ tier: "fast", effort: "low" }); } catch (err) { return fail(err.message); }
    try { return await execTool("agy_usage", "", ["usage"], { signal }); }
    finally { releaseRun(); }
  });

  return server;
}
