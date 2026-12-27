import { randomBytes } from "node:crypto";
import { EFFORTS, loadConfig, saveConfig } from "./configStore.js";
import { getActiveRuns, getRunStatus, getSwitchState } from "./agyRunner.js";
import { addLog, addSseClient, broadcast, getLogs } from "./sseLog.js";
import { readBody, sendJson } from "./httpJson.js";
import { getAvailableModels, scanModels } from "../features/models/modelPolicy.js";
import {
  getTunnelInfo,
  getTunnelUrl,
  restartTunnel,
  setupNamedTunnel,
  startCloudflareLogin,
  switchToQuickTunnel
} from "../features/tunnel/tunnelManager.js";
import { getAuthState, handleAccountAction } from "../features/accounts/accountManager.js";
import { cancelAccountSwitch, startAccountSwitch } from "../features/accounts/accountSwitch.js";
import { cleanIdleCliSessions } from "../features/sessions/batchSessionClean.js";
import {
  cleanOneIdleCliSession,
  getActiveSessionCount,
  listCliSessions
} from "../features/sessions/cliSessions.js";
import { clearDeferredCleans } from "../features/sessions/deferredClean.js";
import { cancelApprovalAlert, playSfx, startApprovalAlert } from "./sfxPlayer.js";
import { pickMarkdownFile } from "./mdFilePicker.js";
import { getLocaleBundle, t } from "../i18n/t.js";

const APP_SIG = "A5G8K2M7X4";
const GFX_KEYS = ["ambient", "particles", "energy", "starRing", "blur", "neon"];
const extTelemetry = { extSeenAt: 0, geminiSeenAt: 0, version: "" };

export function getState() {
  const { usage, authSignedIn, authEmail } = getAuthState();
  const { switchState, activeRuns, activeRunSlot } = getRunStatus();
  return {
    tunnelUrl: getTunnelUrl(),
    tunnelInfo: getTunnelInfo(),
    config: loadConfig(),
    availableModels: getAvailableModels(),
    usage,
    authSignedIn,
    authEmail,
    switchState,
    activeRuns,
    activeRunSlot,
    logs: getLogs()
  };
}

export function broadcastState() {
  broadcast("state", getState());
}

async function probePluginUrl(urlStr, timeoutMs = 1500) {
  try {
    const res = await fetch(urlStr, { signal: AbortSignal.timeout(timeoutMs) });
    return { ok: res.status >= 200 && res.status < 400, status: res.status || 0 };
  } catch {
    return { ok: false, status: 0 };
  }
}

export function createApiHandler({ getHub, getPlugins, onShutdown } = {}) {
  const safeHub = () => { try { return typeof getHub === "function" ? getHub() : null; } catch { return null; } };
  const safePlugins = () => { try { return typeof getPlugins === "function" ? getPlugins() : null; } catch { return null; } };
  const loadPluginList = () => {
    const reg = safePlugins();
    if (!reg?.loadPlugins) return [];
    try { return reg.loadPlugins() || []; } catch { return []; }
  };

  return async function handleApi(req, res, pathname) {
    if (req.method === "GET" && pathname === "/api/ping") {
      const now = Date.now();
      const q = new URL(req.url || "/api/ping", "http://localhost").searchParams;
      if (q.get("src") === "ext") {
        extTelemetry.extSeenAt = now;
        extTelemetry.version = (q.get("v") || "").slice(0, 24);
        if (q.get("gemini") === "1") extTelemetry.geminiSeenAt = now;
      }
      const payload = { ok: true, app: "antigravity-cli-control", sig: APP_SIG };
      if (q.get("detail") === "1") {
        const lastSeenMs = extTelemetry.extSeenAt ? Math.max(0, now - extTelemetry.extSeenAt) : null;
        const geminiLastSeenMs = extTelemetry.geminiSeenAt ? Math.max(0, now - extTelemetry.geminiSeenAt) : null;
        payload.ext = {
          connected: lastSeenMs !== null && lastSeenMs < 70000,
          lastSeenMs,
          geminiActive: geminiLastSeenMs !== null && geminiLastSeenMs < 45000,
          geminiLastSeenMs,
          version: extTelemetry.version
        };
      }
      return sendJson(res, 200, payload);
    }
    if (req.method === "GET" && pathname === "/api/state") return sendJson(res, 200, getState());
    if (req.method === "GET" && pathname === "/api/i18n") return sendJson(res, 200, getLocaleBundle());
    if (req.method === "GET" && pathname === "/api/plugins") {
      return sendJson(res, 200, { plugins: loadPluginList() });
    }
    if (req.method === "GET" && pathname === "/api/plugins/health") {
      const list = loadPluginList();
      if (!list.length) return sendJson(res, 200, { health: {} });
      const entries = await Promise.all(list.map(async (p) => [p.id, await probePluginUrl(p.url, 1500)]));
      return sendJson(res, 200, { health: Object.fromEntries(entries) });
    }
    if (req.method === "GET" && pathname === "/api/events") {
      addSseClient(req, res, getState());
      if (!res.writableEnded && !res.destroyed) {
        res.write(`event: plugins\ndata: ${JSON.stringify({ plugins: loadPluginList() })}\n\n`);
      }
      return;
    }
    if (req.method === "GET" && pathname === "/api/sessions") return sendJson(res, 200, await listCliSessions());
    if (req.method === "GET" && pathname === "/api/hub/status") {
      const hub = safeHub();
      if (!hub) {
        return sendJson(res, 200, { running: false, managed: false, available: false, error: "Hub module unavailable" });
      }
      return sendJson(res, 200, await hub.getHubStatus());
    }
    if (req.method === "POST" && pathname === "/api/ext/pick-md") {
      const r = await pickMarkdownFile();
      return sendJson(res, 200, r);
    }
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });

    const body = await readBody(req);
    if (pathname === "/api/models/scan") return sendJson(res, 200, await scanModels(broadcastState));
    if (pathname === "/api/sessions/clean-idle") return sendJson(res, 200, await cleanIdleCliSessions());
    if (pathname === "/api/sessions/clean-one") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      const { statusCode = 200, ...payload } = await cleanOneIdleCliSession(id);
      return sendJson(res, statusCode, payload);
    }
    if (pathname === "/api/sessions/auto-clean") {
      const enabled = Boolean(body.enabled);
      const cfg = saveConfig({ autoCleanSessions: enabled });
      if (!enabled) clearDeferredCleans(t("backend.sess_autoclean_off"));
      addLog("sessions", t("backend.sess_autoclean_toggle", { state: enabled ? t("backend.common_on") : t("backend.common_off") }));
      broadcastState();
      return sendJson(res, 200, { ok: true, autoCleanSessions: cfg.autoCleanSessions });
    }
    if (pathname === "/api/models/save") {
      const validTier = (t) => t && typeof t === "object" && EFFORTS.every((e) => typeof t[e] === "string" && t[e].trim().length > 0);
      if (!validTier(body.models?.fast) || !validTier(body.models?.advanced)) {
        return sendJson(res, 400, { error: t("backend.models_invalid_cfg") });
      }
      saveConfig({ models: body.models });
      broadcastState();
      return sendJson(res, 200, getState());
    }
    if (pathname === "/api/tokens/rotate-auto") {
      const cfg = saveConfig({ autoToken: randomBytes(24).toString("hex") });
      broadcastState();
      return sendJson(res, 200, { autoToken: cfg.autoToken });
    }
    if (pathname === "/api/accounts") {
      const { statusCode = 200, payload } = await handleAccountAction(body);
      return sendJson(res, statusCode, payload);
    }
    if (pathname === "/api/accounts/switch") {
      if (getSwitchState() !== "idle") {
        return sendJson(res, 409, { error: t("backend.acc_switch_in_progress") });
      }
      startAccountSwitch(body).catch((e) => addLog("account", "Switch failed", e.message));
      return sendJson(res, 202, { ok: true });
    }
    if (pathname === "/api/accounts/cancel-switch") {
      cancelAccountSwitch();
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/api/tunnel/restart") {
      restartTunnel();
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/api/tunnel/cf-login") return sendJson(res, 200, await startCloudflareLogin());
    if (pathname === "/api/tunnel/setup-named") return sendJson(res, 200, await setupNamedTunnel(body));
    if (pathname === "/api/tunnel/use-quick") return sendJson(res, 200, switchToQuickTunnel());
    if (pathname === "/api/hub/start" || pathname === "/api/hub/stop" || pathname === "/api/hub/restart") {
      const hub = safeHub();
      if (!hub) return sendJson(res, 503, { error: "Hub module unavailable" });
      if (pathname === "/api/hub/start") return sendJson(res, 200, await hub.startHub());
      if (pathname === "/api/hub/stop") return sendJson(res, 200, await hub.stopHub());
      const syncDaemon = body.syncDaemon !== false;
      const st = await hub.restartHub({
        syncDaemon,
        isBusy: () => getActiveRuns() > 0 || getActiveSessionCount() > 0,
        onRestarting: (s) => broadcast("hub", s)
      });
      if (!st?.skipped) broadcast("hub", st);
      return sendJson(res, 200, st);
    }
    if (pathname === "/api/sfx/play") {
      const ok = playSfx(String(body.key || ""), Number(body.repeat) || 1, body.tag || null);
      return sendJson(res, ok ? 200 : 400, { ok });
    }
    if (pathname === "/api/sfx/alert") {
      if (body.action === "start") startApprovalAlert(body.key);
      else cancelApprovalAlert(body.key || null);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/api/cyber/gfx") {
      const items = Object.fromEntries(GFX_KEYS.map((k) => [k, Boolean(body.items?.[k])]));
      const cyberGfx = { master: Boolean(body.master) && GFX_KEYS.some((k) => items[k]), items, tourDone: Boolean(body.tourDone) };
      saveConfig({ cyberGfx });
      broadcastState();
      return sendJson(res, 200, { ok: true, cyberGfx });
    }
    if (pathname === "/api/shutdown") {
      sendJson(res, 200, { ok: true });
      setTimeout(() => onShutdown?.(true), 20);
      return;
    }
    return sendJson(res, 404, { error: "Not found" });
  };
}
