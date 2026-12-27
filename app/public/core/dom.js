"use strict";

import { t } from "./i18n.js";
export const ICON_EYE = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.75"/></svg>`;
export const ICON_EYE_OFF = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.5 0-10-7-10-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"/><line x1="2" y1="2" x2="22" y2="22" stroke="currentColor" stroke-linecap="round" stroke-width="1.75"/></svg>`;
export const ICON_CHECK = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>`;
export const ICON_WARN = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"/><line x1="12" y1="9" x2="12" y2="13" stroke="currentColor" stroke-linecap="round" stroke-width="1.75"/><circle cx="12" cy="17" r="0.8" fill="currentColor"/></svg>`;
export const ICON_DANGER = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.75"/><line x1="12" y1="8" x2="12" y2="12.5" stroke="currentColor" stroke-linecap="round" stroke-width="1.75"/><circle cx="12" cy="16" r="0.8" fill="currentColor"/></svg>`;
const ICON_INFO = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.75"/><line x1="12" y1="11" x2="12" y2="16" stroke="currentColor" stroke-linecap="round" stroke-width="1.75"/><circle cx="12" cy="8" r="0.8" fill="currentColor"/></svg>`;

let confirmResolver = null;
let modalBindingsReady = false;

export const $ = (id) => document.getElementById(id);

export function showBanner(msg, type = "error") {
  const el = $("alert-banner");
  if (!el) return;
  el.textContent = msg;
  el.className = `banner ${type === "ok" ? "banner-ok" : type === "warn" ? "banner-warn" : ""}`;
  el.classList.remove("hidden");
  if (type === "ok") setTimeout(() => el.classList.add("hidden"), 4000);
}

export function hideBanner() {
  $("alert-banner")?.classList.add("hidden");
}

export function showToast(message, type = "info") {
  const container = $("toast-container");
  if (!container || !message) return;
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");

  const iconWrap = document.createElement("span");
  iconWrap.className = "toast-icon";
  iconWrap.innerHTML = type === "success" ? ICON_CHECK : type === "error" ? ICON_DANGER : type === "warn" ? ICON_WARN : ICON_INFO;

  const body = document.createElement("span");
  body.className = "toast-body";
  body.textContent = message;
  toast.append(iconWrap, body);
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 220);
  }, 2800);
}

export function setButtonLoading(btn, loading) {
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle("is-loading", loading);
}

export async function copyText(text, btn, labelEl, doneText = t("ui.copied"), toastMsg = t("ui.copied_mcp_link")) {
  if (!text) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      tmp.setAttribute("readonly", "");
      tmp.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
    if (labelEl) {
      const prev = labelEl.textContent;
      labelEl.textContent = doneText;
      setTimeout(() => { labelEl.textContent = prev; }, 1800);
    } else if (btn?.classList.contains("icon-btn")) {
      const prevHtml = btn.innerHTML;
      btn.innerHTML = ICON_CHECK;
      setTimeout(() => { btn.innerHTML = prevHtml; }, 1600);
    } else if (btn) {
      const prev = btn.textContent;
      btn.textContent = doneText;
      setTimeout(() => { btn.textContent = prev; }, 1800);
    }
    showToast(toastMsg, "success");
  } catch {
    showToast(t("ui.copy_failed"), "error");
  }
}

export function openModal(id) {
  $(id)?.classList.remove("hidden");
}

export function closeConfirmModal(result) {
  $("confirm-modal")?.classList.add("hidden");
  if (!confirmResolver) return;
  const resolve = confirmResolver;
  confirmResolver = null;
  resolve(Boolean(result));
}

export function closeModal(id) {
  if (id === "confirm-modal") return closeConfirmModal(false);
  $(id)?.classList.add("hidden");
}

export function openConfirmModal({
  title = t("ui.confirm_action"),
  message = "",
  confirmText = t("ui.confirm"),
  cancelText = t("ui.cancel"),
  severity = "warning"
}) {
  return new Promise((resolve) => {
    if (confirmResolver) confirmResolver(false);
    confirmResolver = resolve;

    const titleEl = $("confirm-title");
    const messageEl = $("confirm-message");
    const cancelBtn = $("confirm-cancel-btn");
    const okBtn = $("confirm-ok-btn");
    const iconWrap = $("confirm-icon-wrap");

    if (titleEl) titleEl.textContent = title;
    if (messageEl) messageEl.textContent = message;
    if (cancelBtn) cancelBtn.textContent = cancelText;
    if (okBtn) {
      okBtn.textContent = confirmText;
      okBtn.className = `btn button-md ${severity === "danger" ? "btn-danger-solid" : "btn-warning"}`;
    }
    if (iconWrap) {
      iconWrap.className = `confirm-icon ${severity === "danger" ? "confirm-icon-danger" : "confirm-icon-warning"}`;
      iconWrap.innerHTML = severity === "danger" ? ICON_DANGER : ICON_WARN;
    }

    openModal("confirm-modal");
    okBtn?.focus();
  });
}

export function initModalBindings() {
  if (modalBindingsReady) return;
  modalBindingsReady = true;

  document.querySelectorAll(".close-modal").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach((m) => closeModal(m.id));
  });
  $("confirm-ok-btn")?.addEventListener("click", () => closeConfirmModal(true));
  $("confirm-cancel-btn")?.addEventListener("click", () => closeConfirmModal(false));
}
