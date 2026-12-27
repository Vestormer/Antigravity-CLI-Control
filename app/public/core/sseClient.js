import { t } from "./i18n.js";
import { state, emitAppEvent, patchState, fetchState } from "./appState.js";
import { hideBanner, showBanner, showToast } from "./dom.js";

const RETRY_DELAY_MS = 3000;
const VISIBLE_THROTTLE_MS = 2000;

let sseSource = null, sseRetryTimer = null, cleanupVisibility = null;
let activeHooks = {}, isDisconnected = false, lastVisibleEmitAt = 0;

const parseData = (e) => { try { return JSON.parse(e.data); } catch { return null; } };
const safeCall = (fn, arg) => { if (typeof fn === "function") try { fn(arg); } catch {} };

function setSseBadge(cls, label) {
  const badge = document.querySelector("#sse-badge");
  const text = document.querySelector("#sse-status-text");
  if (badge) badge.className = cls;
  if (text) text.textContent = label;
}

function openStream() {
  if (isDisconnected) return;
  if (sseSource) { sseSource.close(); sseSource = null; }
  setSseBadge("badge badge-connecting", t("ui.sse_connecting"));

  const src = new EventSource("/api/events");
  sseSource = src;

  src.onopen = () => {
    setSseBadge("badge badge-online", t("ui.sse_online"));
    if (typeof hideBanner === "function") hideBanner("sse-error");
  };

  src.addEventListener("state", (e) => {
    const data = parseData(e);
    if (data) { patchState(data); emitAppEvent("state", data); }
  });
  src.addEventListener("tunnel", (e) => {
    const data = parseData(e);
    if (!data) return;
    patchState({ tunnelUrl: data.tunnelUrl, tunnelError: false, ...(data.tunnelInfo ? { tunnelInfo: data.tunnelInfo } : {}) });
    emitAppEvent("tunnel", data);
  });
  src.addEventListener("models", (e) => {
    const data = parseData(e);
    if (data != null) { patchState({ availableModels: data }); emitAppEvent("models", data); }
  });
  src.addEventListener("usage", (e) => {
    const data = parseData(e);
    if (!data) return;
    patchState({ authSignedIn: Boolean(data.authSignedIn), authEmail: data.authEmail || null, usage: data.usage || null, ...(data.config ? { config: data.config } : {}) });
    emitAppEvent("usage", data);
  });

  for (const [name, hookKey] of [["plugins", "onPluginsEvent"], ["sessions", "onSessionsEvent"], ["hub", "onHubEvent"]]) {
    src.addEventListener(name, (e) => {
      const data = parseData(e);
      safeCall(activeHooks[hookKey], data);
      emitAppEvent(name, data);
    });
  }

  src.addEventListener("switch", (e) => {
    const data = parseData(e);
    if (!data) return;
    const prev = state?.switchState;
    patchState({ switchState: data.switchState, activeRuns: data.activeRuns });
    emitAppEvent("switch", data);
    if (prev !== "idle" && data.switchState === "idle") fetchState?.();
  });
  src.addEventListener("switch_error", (e) => {
    const data = parseData(e);
    const msg = data?.message || t("ui.switch_failed_generic");
    showBanner(msg, "error");
    showToast(msg, "error");
    emitAppEvent("switch_error", data);
  });
  src.addEventListener("log", (e) => {
    const entry = parseData(e);
    if (!entry) return;
    const next = { logs: [...(state?.logs || []), entry].slice(-100) };
    if (entry.type === "tunnel" && /error/i.test(entry.summary || "")) next.tunnelError = true;
    patchState(next);
    safeCall(activeHooks.onLogEvent, entry);
    emitAppEvent("log", entry);
  });

  src.onerror = () => {
    if (isDisconnected) return;
    setSseBadge("badge badge-error", t("ui.sse_reconnecting"));
    src.close();
    if (sseSource === src) sseSource = null;
    clearTimeout(sseRetryTimer);
    sseRetryTimer = setTimeout(openStream, RETRY_DELAY_MS);
  };
}

function bindVisibilityHandlers() {
  const onVisible = () => {
    if (isDisconnected || document.hidden) return;
    const now = Date.now();
    if (now - lastVisibleEmitAt < VISIBLE_THROTTLE_MS) return;
    lastVisibleEmitAt = now;
    emitAppEvent("tab-visible");
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
  };
}

export function disconnectSse() {
  isDisconnected = true;
  clearTimeout(sseRetryTimer);
  sseRetryTimer = null;
  if (sseSource) { sseSource.close(); sseSource = null; }
  if (cleanupVisibility) { cleanupVisibility(); cleanupVisibility = null; }
}

export function connectSse({ onHubEvent, onPluginsEvent, onSessionsEvent, onLogEvent } = {}) {
  disconnectSse();
  isDisconnected = false;
  activeHooks = { onHubEvent, onPluginsEvent, onSessionsEvent, onLogEvent };
  cleanupVisibility = bindVisibilityHandlers();
  openStream();
  return disconnectSse;
}
