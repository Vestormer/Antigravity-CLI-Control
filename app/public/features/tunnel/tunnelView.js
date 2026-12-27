"use strict";

import { postJson } from "../../core/apiClient.js";
import { state, uiState, emitAppEvent } from "../../core/appState.js";
import { $, ICON_EYE, ICON_EYE_OFF, copyText, showToast, setButtonLoading, openModal, closeModal, openConfirmModal } from "../../core/dom.js";
import { t } from "../../core/i18n.js";

let tunnelError = false;
let tunnelEventsReady = false;

function setBadgeState(badgeId, textId, className, label) {
  const b = $(badgeId), t = $(textId);
  if (b) b.className = className;
  if (t) t.textContent = label;
}

function showTunnelError(msg) {
  const errEl = $("tunnel-cfg-error");
  if (!errEl) return;
  errEl.textContent = msg;
  errEl.classList.remove("hidden");
}

function tryCloseWindow(onBlocked) {
  try { window.open("", "_self"); } catch {}
  window.close();
  setTimeout(() => { if (!window.closed) onBlocked(); }, 150);
}

export function renderTunnelModal() {
  const info = state.tunnelInfo || {};
  const certEl = $("cf-cert-status");
  if (certEl) {
    certEl.textContent = info.loginActive ? t("ui.cf_waiting_auth") : (info.hasCert ? (info.zone ? t("ui.cf_verified_zone", { zone: info.zone }) : t("ui.cf_has_cert")) : t("ui.not_signed_in"));
    certEl.className = `badge-pill${info.hasCert ? " is-ok" : ""}`;
  }
  const loginBtn = $("btn-cf-login");
  if (loginBtn) {
    loginBtn.disabled = Boolean(info.loginActive);
    loginBtn.textContent = t(info.loginActive ? "ui.cf_opening_browser" : (info.hasCert ? "ui.cf_relogin_btn" : "ui.cf_login_btn"));
  }
  const subInput = $("tunnel-sub-input");
  const zoneSuffix = $("tunnel-zone-suffix");
  const submitBtn = $("btn-save-tunnel-named");
  const canBind = Boolean(info.hasCert && info.zone);
  if (zoneSuffix) zoneSuffix.textContent = info.zone ? `.${info.zone}` : ".vestormer.vn";
  if (subInput) {
    subInput.disabled = !canBind;
    if (canBind && !subInput.value.trim()) {
      subInput.value = info.hostname && info.hostname.endsWith(`.${info.zone}`) ? info.hostname.slice(0, -info.zone.length - 1) : "mcp";
    }
  }
  if (submitBtn) submitBtn.disabled = !canBind;
  $("btn-tunnel-use-quick")?.classList.toggle("hidden", info.mode !== "named");
  if ($("tunnel-cfg-data-dir")) $("tunnel-cfg-data-dir").textContent = info.dataDir || "";
  if ($("tunnel-cfg-cf-dir")) $("tunnel-cfg-cf-dir").textContent = info.cloudflaredDir || "";
}

export function renderTunnel() {
  const badge = $("tunnel-badge"), text = $("tunnel-status-text");
  const urlEl = $("auto-link-url"), copyBtn = $("btn-copy-auto"), eyeBtn = $("btn-toggle-auto-link");
  const modePill = $("tunnel-mode-pill"), info = state.tunnelInfo || {};
  if (modePill) {
    modePill.textContent = info.mode === "named" && info.hostname ? t("ui.tunnel_mode_named", { hostname: info.hostname }) : t("ui.tunnel_mode_quick");
    modePill.className = `badge-pill${info.mode === "named" ? " is-ok" : ""}`;
  }
  renderTunnelModal();
  if (!badge || !text || !urlEl || !copyBtn || !eyeBtn) return;

  if (state.tunnelUrl && state.config?.autoToken) {
    tunnelError = false;
    badge.className = "badge badge-online";
    text.textContent = t("ui.tunnel_online");
    urlEl.textContent = uiState.revealAutoLink ? `${state.tunnelUrl}/mcp/${state.config.autoToken}` : `${state.tunnelUrl}/mcp/••••••••••••••••••••••••`;
    copyBtn.disabled = false;
    eyeBtn.disabled = false;
    eyeBtn.innerHTML = uiState.revealAutoLink ? ICON_EYE_OFF : ICON_EYE;
    const label = t(uiState.revealAutoLink ? "ui.hide_token" : "ui.show_token");
    eyeBtn.title = label;
    eyeBtn.setAttribute("aria-label", label);
  } else if (tunnelError || state.tunnelError) {
    badge.className = "badge badge-error";
    text.textContent = t("ui.tunnel_error");
    urlEl.textContent = t("ui.tunnel_connect_err");
    copyBtn.disabled = true;
    eyeBtn.disabled = true;
    eyeBtn.innerHTML = ICON_EYE;
  } else {
    badge.className = "badge badge-connecting";
    text.textContent = t("ui.tunnel_connecting");
    urlEl.textContent = t("ui.tunnel_waiting_url");
    copyBtn.disabled = true;
    eyeBtn.disabled = true;
    eyeBtn.innerHTML = ICON_EYE;
  }
}

export function initTunnelEvents() {
  if (tunnelEventsReady) return;
  tunnelEventsReady = true;

  $("btn-copy-auto")?.addEventListener("click", () => {
    if (!state.tunnelUrl || !state.config?.autoToken) return;
    copyText(`${state.tunnelUrl}/mcp/${state.config.autoToken}`, $("btn-copy-auto"), $("copy-auto-label"), t("ui.copied"), t("ui.tunnel_copied_auto"));
  });

  $("btn-toggle-auto-link")?.addEventListener("click", () => {
    uiState.revealAutoLink = !uiState.revealAutoLink;
    renderTunnel();
  });

  $("btn-rotate-auto")?.addEventListener("click", async () => {
    const btn = $("btn-rotate-auto");
    const ok = await openConfirmModal({ title: t("ui.tunnel_confirm_rotate_title"), message: t("ui.tunnel_confirm_rotate_msg"), confirmText: t("ui.rotate_token"), severity: "warning" });
    if (!ok) return;
    setButtonLoading(btn, true);
    try {
      await postJson("/api/tokens/rotate-auto");
      showToast(t("ui.tunnel_toast_rotated"), "success");
    } catch (err) { showToast(err.message, "error"); }
    finally { setButtonLoading(btn, false); }
  });

  $("btn-restart-tunnel")?.addEventListener("click", async () => {
    const btn = $("btn-restart-tunnel");
    setButtonLoading(btn, true);
    try {
      tunnelError = false;
      state.tunnelUrl = null;
      renderTunnel();
      await postJson("/api/tunnel/restart");
      showToast(t("ui.tunnel_toast_restarting"), "info");
    } catch (err) {
      tunnelError = true;
      renderTunnel();
      showToast(err.message, "error");
    } finally { setButtonLoading(btn, false); }
  });

  $("btn-minimize-tray")?.addEventListener("click", () => {
    window.close();
    setTimeout(() => { if (!window.closed) showToast(t("ui.tray_close_tab_hint"), "info"); }, 150);
  });

  $("btn-shutdown")?.addEventListener("click", async () => {
    const btn = $("btn-shutdown");
    const ok = await openConfirmModal({ title: t("ui.shutdown_confirm_title"), message: t("ui.shutdown_confirm_msg"), confirmText: t("ui.shutdown_confirm_btn"), severity: "danger" });
    if (!ok) return;
    emitAppEvent("shutdown");
    setButtonLoading(btn, true);
    await postJson("/api/shutdown").catch(() => null);
    setButtonLoading(btn, false);
    setBadgeState("tunnel-badge", "tunnel-status-text", "badge badge-error", t("ui.status_stopped"));
    setBadgeState("sse-badge", "sse-status-text", "badge badge-error", t("ui.status_stopped"));
    try { window.open("", "_self"); } catch {}
    window.close();
    setTimeout(() => { if (!window.closed) $("shutdown-overlay")?.classList.remove("hidden"); }, 1600);
  });

  $("btn-close-window")?.addEventListener("click", () => {
    tryCloseWindow(() => {
      const msg = $("shutdown-overlay-msg");
      if (msg) msg.textContent = t("ui.shutdown_browser_blocked");
    });
  });

  $("btn-open-tunnel-cfg")?.addEventListener("click", () => {
    $("tunnel-cfg-error")?.classList.add("hidden");
    const subInput = $("tunnel-sub-input"), info = state.tunnelInfo || {};
    if (subInput && info.zone && info.hostname && info.hostname.endsWith(`.${info.zone}`)) {
      subInput.value = info.hostname.slice(0, -info.zone.length - 1);
    }
    renderTunnelModal();
    openModal("modal-tunnel-cfg");
  });

  $("btn-cf-login")?.addEventListener("click", async () => {
    $("tunnel-cfg-error")?.classList.add("hidden");
    try {
      const res = await postJson("/api/tunnel/cf-login");
      if (res.tunnelInfo) state.tunnelInfo = res.tunnelInfo;
      renderTunnelModal();
      showToast(t("ui.cf_toast_login_opened"), "info");
    } catch (err) { showTunnelError(err.message); }
  });

  $("form-tunnel-named")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("btn-save-tunnel-named");
    const zone = state.tunnelInfo?.zone || "";
    const sub = $("tunnel-sub-input")?.value.trim().toLowerCase() || "";
    $("tunnel-cfg-error")?.classList.add("hidden");
    if (!zone) return showTunnelError(t("ui.cf_err_step1_first"));
    if (!sub) return showTunnelError(t("ui.cf_err_prefix_req"));
    setButtonLoading(btn, true);
    try {
      tunnelError = false;
      await postJson("/api/tunnel/setup-named", { subdomain: sub });
      closeModal("modal-tunnel-cfg");
      showToast(t("ui.cf_toast_named_saved", { host: `${sub}.${zone}` }), "success");
    } catch (err) { showTunnelError(err.message); }
    finally { setButtonLoading(btn, false); }
  });

  $("btn-tunnel-use-quick")?.addEventListener("click", async () => {
    const btn = $("btn-tunnel-use-quick");
    setButtonLoading(btn, true);
    try {
      tunnelError = false;
      await postJson("/api/tunnel/use-quick");
      closeModal("modal-tunnel-cfg");
      showToast(t("ui.cf_toast_quick_switched"), "info");
    } catch (err) { showToast(err.message, "error"); }
    finally { setButtonLoading(btn, false); }
  });
}
