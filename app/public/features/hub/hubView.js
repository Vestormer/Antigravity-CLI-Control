import { t } from "../../core/i18n.js";
import { registerHubHooks } from "../../core/shellTabs.js";

const getSyncWaitMsg = () => t("ui.hub_sync_wait");
let dotEl, iframeEl, overlayEl, overlayMsgEl, actionsEl, startBtnEl, restartBtnEl, extLinkEl;
let iframeLoadedUrl = "", loadedBootId = null, syncWatchTimer = null;
let busy = false, isStarting = false, reloadChecking = false, initialized = false, hubStale = false, isHubActive = false;

function syncStaleUi() {
  const btn = document.getElementById("btn-plugin-reload");
  const show = hubStale && isHubActive;
  if (btn) {
    btn.classList.toggle("is-stale", show);
    if (isHubActive) {
      const tip = t(show ? "ui.reload_chat_dirty" : "ui.reload_chat");
      btn.title = tip;
      btn.setAttribute("aria-label", tip);
    }
  }
  dotEl?.classList.toggle("is-stale", hubStale);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const buildHubUrl = (st) => st?.proxyPath || "/hub-app/";

function clearSyncWatch() {
  if (syncWatchTimer) { clearInterval(syncWatchTimer); syncWatchTimer = null; }
}

function startSyncWatch() {
  if (syncWatchTimer || busy || document.hidden) return;
  let ticks = 0;
  syncWatchTimer = setInterval(async () => {
    try {
      if (document.hidden || busy || ++ticks > 50) { clearSyncWatch(); return; }
      const st = await fetchStatus();
      isStarting = Boolean(st?.starting && !st?.running);
      if (st.running || !st.starting) { clearSyncWatch(); finishReady(st, false, t("ui.hub_not_ready")); }
    } catch { clearSyncWatch(); }
  }, 700);
}

async function onVisibilityChange() {
  try {
    if (document.hidden) { clearSyncWatch(); return; }
    if (isStarting && !busy) {
      const st = await fetchStatus();
      isStarting = Boolean(st?.starting && !st?.running);
      if (st.running || !st.starting) finishReady(st, false, t("ui.hub_not_ready"));
      else startSyncWatch();
    }
  } catch {}
}

function showOverlay(msg, showStart, showRestart, hubUrl) {
  const hasActions = Boolean(showStart || showRestart);
  if (hasActions) clearSyncWatch();
  if (overlayMsgEl) overlayMsgEl.textContent = msg || "";
  actionsEl?.classList.toggle("hidden", !hasActions);
  startBtnEl?.classList.toggle("hidden", !showStart);
  restartBtnEl?.classList.toggle("hidden", !showRestart);
  if (extLinkEl) {
    extLinkEl.href = hubUrl || "/hub-app/";
    extLinkEl.classList.toggle("hidden", !hasActions);
  }
  overlayEl?.classList.remove("hidden");
}

const hideOverlay = () => { clearSyncWatch(); overlayEl?.classList.add("hidden"); };

function updateDot(st) {
  if (!dotEl) return;
  dotEl.classList.remove("is-online", "is-starting", "is-error");
  if (st?.running) {
    dotEl.classList.add("is-online");
    dotEl.title = t("ui.hub_running_dot", { port: st.port ? ` (:${st.port})` : "" });
  } else if (st?.starting) {
    dotEl.classList.add("is-starting");
    dotEl.title = t("ui.hub_starting_dot");
  } else if (st?.error) {
    dotEl.classList.add("is-error");
    dotEl.title = t("ui.hub_error_dot", { err: st.error });
  } else dotEl.title = t("ui.hub_stopped_dot");
}

async function fetchStatus() {
  try {
    const res = await fetch("/api/hub/status", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const st = await res.json();
    updateDot(st);
    return st;
  } catch (err) {
    const st = { running: false, managed: false, port: null, pid: null, starting: false, error: err?.message || t("ui.conn_err") };
    updateDot(st);
    return st;
  }
}

function loadIframe(st, force) {
  if (!iframeEl || !st?.running) return;
  const url = buildHubUrl(st);
  const curSrc = iframeEl.getAttribute("src") || "";
  const bootChanged = loadedBootId !== null && st.bootId !== undefined && st.bootId !== loadedBootId;
  hideOverlay();
  if (!force && !bootChanged && iframeLoadedUrl && curSrc && curSrc !== "about:blank") return;
  loadedBootId = st.bootId ?? null;
  const nextUrl = force || bootChanged ? `${url}?_b=${st.bootId ?? Date.now()}` : url;
  iframeLoadedUrl = nextUrl;
  iframeEl.src = nextUrl;
  hubStale = false; syncStaleUi();
}

async function pollUntilReady(maxTries = 45, delayMs = 600) {
  let st = null;
  for (let i = 0; i < maxTries; i++) {
    await sleep(delayMs);
    st = await fetchStatus();
    if (st.running || (!st.starting && st.error)) return st;
  }
  return st || { running: false, starting: false, error: t("ui.timeout_err") };
}

function finishReady(st, forceLoad, fallbackMsg) {
  isStarting = Boolean(st?.starting && !st?.running);
  if (st?.running) loadIframe(st, forceLoad);
  else showOverlay(st?.error || fallbackMsg, true, true, buildHubUrl(st));
}

async function runHubAction(endpoint, waitMsg, forceLoad, failMsg, body = null) {
  if (busy) return;
  busy = true;
  isStarting = true;
  showOverlay(waitMsg, false, false, "/hub-app/");
  try {
    const init = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method: "POST" };
    const res = await fetch(endpoint, init);
    let st = await res.json().catch(() => ({}));
    if (!res.ok && !st.error) st.error = `HTTP ${res.status}`;
    updateDot(st);
    if (st.starting && !st.running) st = await pollUntilReady();
    finishReady(st, forceLoad, failMsg);
  } catch (err) {
    isStarting = false;
    showOverlay(err?.message || failMsg, true, true, "/hub-app/");
  } finally { busy = false; }
}

const startHub = (forceLoad = false) => runHubAction("/api/hub/start", getSyncWaitMsg(), forceLoad, t("ui.hub_start_err"));
const restartHub = () => runHubAction("/api/hub/restart", getSyncWaitMsg(), true, t("ui.hub_restart_err"));

async function ensureReady(forceLoad = false) {
  try {
    if (iframeLoadedUrl && !forceLoad) hideOverlay();
    const st = await fetchStatus();
    isStarting = Boolean(st?.starting && !st?.running);
    if (st.running) return finishReady(st, forceLoad, t("ui.hub_not_ready"));
    if (iframeLoadedUrl && !st.starting && !forceLoad) {
      return showOverlay(st.error || t("ui.hub_stopped_msg"), true, true, buildHubUrl(st));
    }
    if (st.starting) {
      showOverlay(getSyncWaitMsg(), false, false, buildHubUrl(st));
      return finishReady(await pollUntilReady(), forceLoad, t("ui.hub_not_ready"));
    }
    await startHub(forceLoad);
  } catch {}
}

const open = () => { isHubActive = true; syncStaleUi(); return ensureReady(false); };
const close = () => { isHubActive = false; document.getElementById("btn-plugin-reload")?.classList.remove("is-stale"); };

async function reload() {
  if (busy || reloadChecking) return;
  reloadChecking = true;
  let st;
  try { st = await fetchStatus(); } finally { reloadChecking = false; }
  await (st?.running && st?.managed
    ? runHubAction("/api/hub/restart", getSyncWaitMsg(), true, t("ui.hub_resync_err"), { syncDaemon: false })
    : ensureReady(true));
  hubStale = false; syncStaleUi();
}

export function syncHubStatus(st) {
  try {
    if (!st) return;
    if (st.stale === true) { hubStale = true; syncStaleUi(); return; }
    isStarting = Boolean(st.starting && !st.running);
    updateDot(st);
    if (st.running) loadIframe(st, false);
    else if (st.starting) { showOverlay(getSyncWaitMsg(), false, false, buildHubUrl(st)); startSyncWatch(); }
    else if (iframeLoadedUrl || (overlayEl && !overlayEl.classList.contains("hidden"))) {
      showOverlay(st.error || t("ui.hub_stopped_msg"), true, true, buildHubUrl(st));
    }
  } catch {}
}

export function initHubView() {
  try {
    [dotEl, iframeEl, overlayEl, overlayMsgEl, startBtnEl, restartBtnEl, extLinkEl] =
      ["hub-status-dot", "hub-iframe", "hub-overlay", "hub-overlay-msg", "btn-hub-start", "btn-hub-restart", "btn-hub-open-external"]
        .map((id) => document.getElementById(id));
    actionsEl = overlayEl ? overlayEl.querySelector(".hub-overlay-actions") : null;
    registerHubHooks({ open, close, reload });
    window.CLIHub = { open, close, reload, start: startHub, restart: restartHub, getStatus: fetchStatus, syncStatus: syncHubStatus };
    if (!initialized) {
      initialized = true;
      iframeEl?.addEventListener("load", () => {
        if (busy) return;
        const src = iframeEl.getAttribute("src") || "";
        if (src && src !== "about:blank") hideOverlay();
      });
      iframeEl?.addEventListener("error", () => showOverlay(t("ui.hub_iframe_err"), true, true, iframeLoadedUrl || "/hub-app/"));
      startBtnEl?.addEventListener("click", () => startHub(false));
      restartBtnEl?.addEventListener("click", () => restartHub());
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    ensureReady(false);
  } catch {}
}
