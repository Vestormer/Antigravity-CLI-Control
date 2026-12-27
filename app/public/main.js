"use strict";

import { fetchState, onAppEvent } from "./core/appState.js";
import { initModalBindings } from "./core/dom.js";
import { initI18n } from "./core/i18n.js";
import { initShellTabs } from "./core/shellTabs.js";
import { connectSse } from "./core/sseClient.js";
import { initTunnelEvents, renderTunnel } from "./features/tunnel/tunnelView.js";
import { initDrainEvents, renderDrainGate, renderQuota } from "./features/accounts/quotaDrain.js";
import { initAccountsEvents, renderAccounts } from "./features/accounts/accountsView.js";
import { initModelsEvents, renderModels } from "./features/models/modelsView.js";
import {
  fetchCliSessions,
  initSessionsEvents,
  renderAutoCleanSessions,
  renderCliSessions,
  setCliSessionsData
} from "./features/sessions/sessionsView.js";
import { renderLogs } from "./features/logs/logsView.js";

let renderScheduled = false;
let cyberMod = null;

function renderAll() {
  renderTunnel();
  renderQuota();
  renderDrainGate();
  renderAccounts();
  renderModels();
  renderAutoCleanSessions();
  renderCliSessions();
  renderLogs();
  try { cyberMod?.renderCyberAll?.(); } catch {}
}

function scheduleRenderAll() {
  if (renderScheduled) return;
  renderScheduled = true;
  queueMicrotask(() => {
    renderScheduled = false;
    renderAll();
  });
}

async function loadOptional(specifier) {
  try {
    return await import(specifier);
  } catch (err) {
    console.warn(`[main] Optional module unavailable: ${specifier}`, err?.message || err);
    return null;
  }
}

async function bootstrap() {
  await initI18n();
  initShellTabs();
  initModalBindings();
  initTunnelEvents();
  initDrainEvents();
  initAccountsEvents();
  initModelsEvents();
  initSessionsEvents();

  for (const eventName of ["state", "tunnel", "usage", "switch", "models", "log"]) {
    onAppEvent(eventName, scheduleRenderAll);
  }

  const syncVisibleSessions = () => {
    if (!document.hidden) {
      fetchCliSessions(true).catch(() => {});
    }
  };
  window.addEventListener("cli-tab-active", syncVisibleSessions);
  onAppEvent("tab-visible", syncVisibleSessions);

  const [hubMod, pluginsMod, loadedCyber] = await Promise.all([
    loadOptional("./features/hub/hubView.js"),
    loadOptional("./features/plugins/pluginsView.js"),
    loadOptional("./features/cyberpunk/cyberBridge.js")
  ]);
  cyberMod = loadedCyber;

  try {
    hubMod?.initHubView?.();
  } catch (err) {
    console.warn("[main] initHubView failed:", err?.message || err);
  }

  try {
    pluginsMod?.initPluginsView?.();
  } catch (err) {
    console.warn("[main] initPluginsView failed:", err?.message || err);
  }

  try { cyberMod?.initCyberBridge?.(); } catch (err) { console.warn("[main] initCyberBridge failed:", err?.message || err); }

  renderAll();
  fetchState().catch(() => {});
  fetchCliSessions(true).catch(() => {});

  connectSse({
    onHubEvent: typeof hubMod?.syncHubStatus === "function" ? (data) => hubMod.syncHubStatus(data) : undefined,
    onPluginsEvent: typeof pluginsMod?.setPlugins === "function" ? (data) => pluginsMod.setPlugins(data) : undefined,
    onSessionsEvent: (data) => {
      if (data) setCliSessionsData(data);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bootstrap().catch((err) => console.warn("[main] bootstrap error:", err?.message || err));
});
