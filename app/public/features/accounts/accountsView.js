"use strict";

import { t } from "../../core/i18n.js";
import { postJson } from "../../core/apiClient.js";
import { state } from "../../core/appState.js";
import {
  $, ICON_EYE, ICON_EYE_OFF, copyText, hideBanner, openConfirmModal,
  setButtonLoading, showBanner, showToast
} from "../../core/dom.js";
import { formatAccQuota, formatEmailDisplay } from "./quotaDrain.js";
import { initAccountModalEvents, openAddAccountModal, openRenameModal } from "./accountModals.js";

const ICON_COPY = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"/></svg>`;

const revealedAccountIds = new Set();
const expandedLinkIds = new Set();

function makeBtn(cls, text, onClick, disabled = false) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = cls;
  btn.textContent = text;
  btn.disabled = disabled;
  btn.addEventListener("click", () => onClick(btn));
  return btn;
}

function buildAccountActions(acc, isActive, isDisabled) {
  const label = acc.name || t("ui.acc_default_label_lower");
  const actions = document.createElement("div");
  actions.className = "account-actions";

  if (!isActive) {
    actions.appendChild(makeBtn("btn btn-primary btn-xs", t("ui.acc_btn_switch"), async (btn) => {
      setButtonLoading(btn, true);
      try {
        hideBanner();
        await postJson("/api/accounts/switch", { accountId: acc.id });
        showToast(t("ui.acc_toast_switching", { label }), "info");
      } catch (err) {
        showToast(err.message, "error");
        showBanner(err.message);
      } finally { setButtonLoading(btn, false); }
    }, state.switchState !== "idle" || isDisabled));
  }

  actions.appendChild(makeBtn("btn btn-secondary btn-xs", t("ui.acc_btn_rename"), () => openRenameModal(acc)));

  actions.appendChild(makeBtn("btn btn-secondary btn-xs", t("ui.acc_btn_rotate"), async (btn) => {
    const ok = await openConfirmModal({
      title: t("ui.acc_confirm_rotate_title"),
      message: t("ui.acc_confirm_rotate_msg", { label }),
      confirmText: t("ui.acc_btn_rotate"), severity: "warning"
    });
    if (!ok) return;
    setButtonLoading(btn, true);
    try {
      await postJson("/api/accounts", { action: "rotate", id: acc.id });
      showToast(t("ui.acc_toast_rotated"), "success");
    } catch (err) { showToast(err.message, "error"); } finally { setButtonLoading(btn, false); }
  }));

  actions.appendChild(makeBtn("btn btn-secondary btn-xs", isDisabled ? t("ui.acc_btn_enable") : t("ui.acc_btn_disable"), async (btn) => {
    setButtonLoading(btn, true);
    try {
      await postJson("/api/accounts", { action: "toggle", id: acc.id });
      showToast(t(isDisabled ? "ui.acc_toast_enabled" : "ui.acc_toast_disabled"), "success");
    } catch (err) { showToast(err.message, "error"); } finally { setButtonLoading(btn, false); }
  }));

  actions.appendChild(makeBtn("btn btn-danger btn-xs btn-delete-right", t("ui.delete"), async (btn) => {
    const ok = await openConfirmModal({
      title: t("ui.acc_confirm_del_title", { label }),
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
    } catch (err) { showToast(err.message, "error"); } finally { setButtonLoading(btn, false); }
  }));

  return actions;
}

function buildAccountLinkDrawer(acc, isRevealed) {
  const realLink = state.tunnelUrl ? `${state.tunnelUrl}/mcp/${acc.token}` : `.../mcp/${acc.token}`;
  const maskedLink = state.tunnelUrl ? `${state.tunnelUrl}/mcp/••••••••••••` : `.../mcp/••••••••••••`;
  const drawer = document.createElement("div");
  drawer.className = "account-link-drawer";

  const head = document.createElement("div");
  head.className = "account-link-drawer-head";
  const title = document.createElement("strong");
  title.className = "caption-2";
  title.textContent = t("ui.acc_private_link_title", { name: acc.name || t("ui.acc_default_label") });
  head.append(title, makeBtn("btn btn-secondary btn-xs", t("ui.close"), () => {
    expandedLinkIds.delete(acc.id);
    renderAccounts();
  }));

  const box = document.createElement("div");
  box.className = "mini-link-box";
  const code = document.createElement("code");
  code.className = "mono link-text";
  code.textContent = isRevealed ? realLink : maskedLink;

  const miniActions = document.createElement("div");
  miniActions.className = "mini-link-actions";
  const btnEye = document.createElement("button");
  btnEye.type = "button";
  btnEye.className = "icon-btn";
  btnEye.innerHTML = isRevealed ? ICON_EYE_OFF : ICON_EYE;
  const eyeLabel = t(isRevealed ? "ui.acc_hide_token" : "ui.acc_show_token");
  btnEye.title = eyeLabel;
  btnEye.setAttribute("aria-label", eyeLabel);
  btnEye.addEventListener("click", () => {
    if (revealedAccountIds.has(acc.id)) revealedAccountIds.delete(acc.id);
    else revealedAccountIds.add(acc.id);
    renderAccounts();
  });

  const btnCopy = document.createElement("button");
  btnCopy.type = "button";
  btnCopy.className = "icon-btn";
  btnCopy.innerHTML = ICON_COPY;
  btnCopy.title = t("ui.copy_mcp_link");
  btnCopy.setAttribute("aria-label", t("ui.copy_mcp_link"));
  btnCopy.disabled = !state.tunnelUrl;
  btnCopy.addEventListener("click", () => {
    copyText(`${state.tunnelUrl}/mcp/${acc.token}`, btnCopy, null, t("ui.copied"), t("ui.acc_toast_copied_link", { label: acc.name || t("ui.acc_default_label_lower") }));
  });

  miniActions.append(btnEye, btnCopy);
  box.append(code, miniActions);
  const hint = document.createElement("span");
  hint.className = "caption-5 muted-text";
  hint.textContent = t("ui.acc_private_link_hint");
  drawer.append(head, box, hint);
  return drawer;
}

export function renderAccounts() {
  const listEl = $("accounts-list");
  if (!listEl) return;
  const accounts = state.config?.accounts || [];
  if ($("accounts-count")) $("accounts-count").textContent = t("ui.accounts_count", { count: accounts.length });
  listEl.innerHTML = "";
  if (!accounts.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const msg = document.createElement("p");
    msg.className = "body-5";
    msg.textContent = t("ui.accounts_empty");
    empty.appendChild(msg);
    listEl.appendChild(empty);
    return;
  }

  for (const acc of accounts) {
    const isActive = state.config.activeAccountId === acc.id;
    const isDisabled = acc.enabled === false;
    const isLinkOpen = expandedLinkIds.has(acc.id);
    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    };
    const card = el("article", `account-card${isActive ? " is-active" : ""}${isDisabled ? " is-disabled" : ""}`);
    const top = el("div", "account-top");
    const identity = el("div", "account-identity");
    const avatar = el("div", "account-avatar", (acc.name || acc.email || "G").trim().slice(0, 2).toUpperCase());
    const meta = el("div", "account-meta");
    const titleRow = el("div", "account-title-row");
    const nameEl = el("span", "account-name", acc.name || t("ui.acc_default_label"));
    nameEl.title = nameEl.textContent;
    titleRow.appendChild(nameEl);
    if (isActive) {
      const b = el("span", "badge badge-active");
      b.innerHTML = `<span class="pulse-dot" aria-hidden="true"></span><span>${t("ui.in_use")}</span>`;
      titleRow.appendChild(b);
    }
    if (isDisabled) titleRow.appendChild(el("span", "badge badge-disabled", t("ui.status_off")));
    const emailEl = el("span", "account-email caption-5", acc.email ? formatEmailDisplay(acc.email) : t("ui.email_unlinked"));
    meta.append(titleRow, emailEl);
    identity.append(avatar, meta);
    top.appendChild(identity);

    const infoBar = el("div", "account-info-bar");
    const qText = formatAccQuota(acc.lastQuota);
    const qSpan = el("span", `account-quota-row mono${qText ? "" : " is-empty"}`, qText || t("ui.quota_unupdated"));
    infoBar.append(qSpan, makeBtn("account-link-trigger", t(isLinkOpen ? "ui.hide_link" : "ui.private_link"), () => {
      if (expandedLinkIds.has(acc.id)) expandedLinkIds.delete(acc.id);
      else expandedLinkIds.add(acc.id);
      renderAccounts();
    }));

    card.append(top, infoBar, buildAccountActions(acc, isActive, isDisabled));
    if (isLinkOpen) card.appendChild(buildAccountLinkDrawer(acc, revealedAccountIds.has(acc.id)));
    listEl.appendChild(card);
  }
}

export function initAccountsEvents() { initAccountModalEvents(); }
export { openAddAccountModal, openRenameModal };
