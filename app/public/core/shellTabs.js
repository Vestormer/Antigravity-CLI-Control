import { t } from "./i18n.js";
let activeMode = "cli";
let activePluginId = null;
let initialized = false;
let hubHooks = null;
let pluginHooks = null;
const els = {};

const $ = (sel) => document.querySelector(sel);

function cacheEls() {
  Object.assign(els, {
    cliTab: $("#tab-cli"),
    hubTab: $("#tab-hub"),
    cliPane: $("#cli-main-pane"),
    hubPane: $("#hub-host-pane"),
    pluginPane: $("#plugin-host-pane"),
    reloadBtn: $("#btn-plugin-reload"),
    retryBtn: $("#btn-plugin-retry"),
  });
}

function safeCall(fn, ...args) {
  if (typeof fn !== "function") return;
  try {
    fn(...args);
  } catch {}
}

function setReloadButton(visible, title) {
  if (!els.reloadBtn) return;
  els.reloadBtn.classList.toggle("hidden", !visible);
  if (title) {
    els.reloadBtn.title = title;
    els.reloadBtn.setAttribute("aria-label", title);
  }
}

export function registerHubHooks(hooks = {}) {
  hubHooks = hooks && typeof hooks === "object" ? hooks : null;
}

export function registerPluginHooks(hooks = {}) {
  pluginHooks = hooks && typeof hooks === "object" ? hooks : null;
}

export function getActiveTab() {
  return { mode: activeMode, pluginId: activePluginId };
}

export function syncActiveNav() {
  if (els.cliTab) {
    const on = activeMode === "cli";
    els.cliTab.classList.toggle("is-active", on);
    els.cliTab.setAttribute("aria-selected", String(on));
  }
  if (els.hubTab) {
    const on = activeMode === "hub";
    els.hubTab.classList.toggle("is-active", on);
    els.hubTab.setAttribute("aria-selected", String(on));
  }
  safeCall(pluginHooks?.syncPluginNav, activeMode, activePluginId);
}

export function selectCli() {
  const wasHub = activeMode === "hub";
  activeMode = "cli";
  activePluginId = null;
  if (wasHub) safeCall(hubHooks?.close);
  safeCall(pluginHooks?.onLeave);
  els.hubPane?.classList.add("hidden");
  els.pluginPane?.classList.add("hidden");
  els.cliPane?.classList.remove("hidden");
  setReloadButton(false);
  syncActiveNav();
  window.dispatchEvent(new CustomEvent("cli-tab-active"));
}

export function selectHub() {
  if (activeMode === "hub") return;
  activeMode = "hub";
  activePluginId = null;
  safeCall(pluginHooks?.onLeave);
  els.cliPane?.classList.add("hidden");
  els.pluginPane?.classList.add("hidden");
  els.hubPane?.classList.remove("hidden");
  setReloadButton(true, t("ui.reload_chat"));
  syncActiveNav();
  safeCall(hubHooks?.open);
}

export function activatePluginPane(id) {
  if (!id) return selectCli();
  if (activeMode === "hub") safeCall(hubHooks?.close);
  activeMode = "plugin";
  activePluginId = id;
  els.cliPane?.classList.add("hidden");
  els.hubPane?.classList.add("hidden");
  els.pluginPane?.classList.remove("hidden");
  setReloadButton(true, t("ui.reload_plugin"));
  syncActiveNav();
}

export async function reloadActive() {
  if (activeMode === "hub") {
    safeCall(hubHooks?.reload);
    return;
  }
  if (activeMode === "plugin" && activePluginId) {
    try {
      await pluginHooks?.onReload?.(activePluginId);
    } catch {}
  }
}

export function initShellTabs() {
  cacheEls();
  if (!initialized) {
    initialized = true;
    els.cliTab?.addEventListener("click", selectCli);
    els.hubTab?.addEventListener("click", selectHub);
    els.reloadBtn?.addEventListener("click", reloadActive);
    els.retryBtn?.addEventListener("click", reloadActive);
  }
  selectCli();
}
