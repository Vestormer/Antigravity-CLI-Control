"use strict";

import { postJson } from "../../core/apiClient.js";
import { onAppEvent, patchState, state } from "../../core/appState.js";
import { $, copyText, hideBanner, openConfirmModal, setButtonLoading, showBanner, showToast } from "../../core/dom.js";
import { formatEmailDisplay, parsePct } from "../accounts/quotaDrain.js";
import { openAddAccountModal, openRenameModal } from "../accounts/accountModals.js";
import { formatModelName } from "../models/modelCatalog.js";
import { initGfxSettings } from "./gfxSettings.js";
import { t } from "../../core/i18n.js";

const SLOT_MAP = [
  ["fast", "low", "left-low"], ["fast", "medium", "left-medium"], ["fast", "high", "left-high"], ["fast", "xhigh", "left-extra-high"],
  ["advanced", "low", "right-low"], ["advanced", "medium", "right-medium"], ["advanced", "high", "right-high"], ["advanced", "xhigh", "right-extra-high"]
];

const revealedAccountIds = new Set();
const expandedLinkIds = new Set();
let modelsSaving = false;
let bridgeReady = false;

const safe = (fn) => { try { fn(); } catch {} };

function renderCyberQuota() {
  if (!window.SpiritWingsAPI) return;
  const g = state.usage?.gemini || {};
  const pct5h = g.fiveHour?.remaining ? parsePct(g.fiveHour.remaining) : null;
  const pctWk = g.weekly?.remaining ? parsePct(g.weekly.remaining) : null;
  const activeAcc = (state.config?.accounts || []).find((a) => a.id === state.config?.activeAccountId);
  const label = activeAcc?.name
    ? `${activeAcc.name}${state.authEmail ? ` (${formatEmailDisplay(state.authEmail)})` : ""}`
    : (state.authSignedIn ? formatEmailDisplay(state.authEmail || t("ui.signed_in")) : t("ui.not_signed_in_google"));
  window.SpiritWingsAPI.setQuota({
    week: pctWk === null ? 100 : pctWk, fiveHour: pct5h === null ? 100 : pct5h,
    accountName: label, signedIn: Boolean(state.authSignedIn)
  });
  if (pctWk === null) { if ($("coreWeekVal")) $("coreWeekVal").textContent = "--%"; if ($("pillWeekVal")) $("pillWeekVal").textContent = "--%"; }
  if (pct5h === null) { if ($("coreHourVal")) $("coreHourVal").textContent = "--%"; if ($("pillHourVal")) $("pillHourVal").textContent = "--%"; }
}

function renderCyberAccounts() {
  if (!window.ControlPanelAPI) return;
  const mapped = (state.config?.accounts || []).map((acc) => {
    const g = acc.lastQuota?.gemini || {};
    return {
      id: acc.id, name: acc.name || "", email: acc.email || "", token: acc.token || "",
      quota5h: g.fiveHour?.remaining ? parsePct(g.fiveHour.remaining) : null,
      quotaWeek: g.weekly?.remaining ? parsePct(g.weekly.remaining) : null,
      enabled: acc.enabled !== false, raw: acc
    };
  });
  window.ControlPanelAPI.setAccounts(mapped, state.config?.activeAccountId || null, {
    switchState: state.switchState,
    tunnelUrl: state.tunnelUrl,
    openLinks: expandedLinkIds,
    revealedIds: revealedAccountIds,
    formatEmail: formatEmailDisplay
  });
}

async function saveCyberModels() {
  if (modelsSaving) return;
  const payload = { fast: {}, advanced: {} };
  for (const [tier, eff, slot] of SLOT_MAP) {
    const sel = document.querySelector(`#stage .model-card[data-slot="${slot}"] .sr-only-select`);
    if (sel) payload[tier][eff] = sel.value;
  }
  modelsSaving = true;
  try {
    const next = await postJson("/api/models/save", { models: payload });
    patchState(next);
    safe(() => window.SpiritWingsAPI?.triggerPulse("week", { withArc: true }));
    showToast(t("ui.models_applied"), "success");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    modelsSaving = false;
    safe(renderCyberModels);
  }
}

function renderCyberModels() {
  if (!window.SpiritWingsAPI) return;
  window.SpiritWingsAPI.setModelCatalog({
    models: state.config?.models || { fast: {}, advanced: {} },
    allModels: state.availableModels || [],
    formatName: formatModelName,
    onChange: () => saveCyberModels()
  });
}

export function renderCyberAll() {
  safe(renderCyberQuota);
  safe(renderCyberAccounts);
  safe(renderCyberModels);
}

export function initCyberBridge() {
  if (bridgeReady) return;
  bridgeReady = true;
  safe(() => initGfxSettings());

  safe(() => window.ControlPanelAPI?.setActionHandlers({
    onAdd: () => openAddAccountModal(),
    onSwitch: async (acc, btn) => {
      const prevId = state.config?.activeAccountId;
      setButtonLoading(btn, true);
      try {
        hideBanner();
        safe(() => window.ControlPanelAPI?.launchTransfer(prevId, acc.id));
        await postJson("/api/accounts/switch", { accountId: acc.id });
        showToast(t("ui.acc_toast_switching", { label: acc.name || t("ui.acc_default_label_lower") }), "info");
      } catch (err) {
        showToast(err.message, "error");
        showBanner(err.message);
      } finally { setButtonLoading(btn, false); }
    },
    onRename: (acc) => openRenameModal(acc),
    onRotate: async (acc, btn) => {
      const ok = await openConfirmModal({
        title: t("ui.acc_confirm_rotate_title"),
        message: t("ui.acc_confirm_rotate_msg", { label: acc.name || t("ui.acc_default_label_lower") }),
        confirmText: t("ui.acc_btn_rotate"), severity: "warning"
      });
      if (!ok) return;
      setButtonLoading(btn, true);
      try {
        await postJson("/api/accounts", { action: "rotate", id: acc.id });
        safe(() => window.ControlPanelAPI?.triggerTokenVortex(acc.id));
        showToast(t("ui.acc_toast_rotated"), "success");
      } catch (err) { showToast(err.message, "error"); }
      finally { setButtonLoading(btn, false); }
    },
    onToggle: async (acc, btn) => {
      setButtonLoading(btn, true);
      try {
        const wasDisabled = acc.enabled === false;
        await postJson("/api/accounts", { action: "toggle", id: acc.id });
        showToast(t(wasDisabled ? "ui.acc_toast_enabled" : "ui.acc_toast_disabled"), "success");
      } catch (err) { showToast(err.message, "error"); }
      finally { setButtonLoading(btn, false); }
    },
    onToggleLink: (acc) => {
      if (expandedLinkIds.has(acc.id)) expandedLinkIds.delete(acc.id); else expandedLinkIds.add(acc.id);
      safe(renderCyberAccounts);
    },
    onToggleReveal: (acc) => {
      if (revealedAccountIds.has(acc.id)) revealedAccountIds.delete(acc.id); else revealedAccountIds.add(acc.id);
      safe(renderCyberAccounts);
    },
    onCopyLink: (acc, btn) => {
      if (!state.tunnelUrl) return;
      copyText(`${state.tunnelUrl}/mcp/${acc.token}`, btn, null, t("ui.copied"), t("ui.acc_toast_copied_link", { label: acc.name || t("ui.acc_default_label_lower") }));
    },
    onDelete: async (acc, btn) => {
      const ok = await openConfirmModal({
        title: t("ui.acc_confirm_del_title", { label: acc.name || t("ui.acc_default_label_lower") }),
        message: t("ui.acc_confirm_del_msg"),
        confirmText: t("ui.acc_confirm_del_btn"), severity: "danger"
      });
      if (!ok) return;
      setButtonLoading(btn, true);
      try {
        await postJson("/api/accounts", { action: "delete", id: acc.id });
        revealedAccountIds.delete(acc.id);
        expandedLinkIds.delete(acc.id);
        showToast(t("ui.acc_toast_deleted"), "success");
      } catch (err) { showToast(err.message, "error"); }
      finally { setButtonLoading(btn, false); }
    }
  }));

  onAppEvent("switch", (data) => {
    const isRunning = (state.activeRuns || 0) > 0;
    safe(() => window.SpiritWingsAPI?.setRunningSlot?.(isRunning ? (data?.activeRunSlot || null) : null));
    safe(() => window.SpiritWingsAPI?.setAutoPulse(isRunning));
  });

  onAppEvent("log", (entry) => {
    if (entry?.type === "mcp") safe(() => window.SpiritWingsAPI?.triggerPulse("auto", { withArc: true }));
  });

  const cliPane = $("cli-main-pane");
  if (cliPane && typeof MutationObserver !== "undefined") {
    const syncBodyPane = () => {
      const onCli = !cliPane.classList.contains("hidden");
      document.body.classList.toggle("spirit-cli-active", onCli);
      if (onCli) { safe(() => window.SpiritWingsAPI?.wake?.()); safe(() => window.ControlPanelAPI?.wake?.()); }
    };
    new MutationObserver(syncBodyPane).observe(cliPane, { attributes: true, attributeFilter: ["class"] });
    syncBodyPane();
  }

  document.addEventListener("visibilitychange", () => {
    document.documentElement.classList.toggle("is-tab-hidden", document.hidden);
    if (!document.hidden) { safe(() => window.SpiritWingsAPI?.wake?.()); safe(() => window.ControlPanelAPI?.wake?.()); }
  });
}
