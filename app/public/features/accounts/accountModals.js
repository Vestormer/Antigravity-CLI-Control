"use strict";

import { t } from "../../core/i18n.js";
import { postJson } from "../../core/apiClient.js";
import { state } from "../../core/appState.js";
import { $, closeModal, openModal, setButtonLoading, showToast } from "../../core/dom.js";
import { isCurrentEmailUnlinked } from "./quotaDrain.js";

let renameTargetId = null;
let accountModalEventsBound = false;

function syncAddAccountModeUI() {
  const checked = document.querySelector('input[name="addMode"]:checked');
  const mode = checked?.value || "login_now";

  document.querySelectorAll("#form-add-account .option-card").forEach((card) => {
    const radio = card.querySelector('input[name="addMode"]');
    card.classList.toggle("is-selected", Boolean(radio && radio.checked));
  });

  const emailInput = $("acc-email-input");
  const emailHint = $("acc-email-hint");
  const submitBtn = $("btn-submit-account");

  if (!emailInput || !emailHint || !submitBtn) return;

  if (mode === "link_current") {
    emailInput.value = state.authEmail || "";
    emailInput.readOnly = true;
    emailHint.classList.remove("hidden");
    submitBtn.textContent = t("ui.save_profile_now");
  } else {
    if (emailInput.readOnly) {
      emailInput.value = "";
    }
    emailInput.readOnly = false;
    emailHint.classList.add("hidden");
    submitBtn.textContent = mode === "profile_only" ? t("ui.create_profile") : t("ui.continue");
  }
}

export function openAddAccountModal(defaultMode = null) {
  $("form-add-account")?.reset();
  $("add-acc-error")?.classList.add("hidden");

  const canLinkCurrent = isCurrentEmailUnlinked();
  $("option-link-current")?.classList.toggle("hidden", !canLinkCurrent);
  $("badge-login-recommended")?.classList.toggle("hidden", canLinkCurrent);

  const targetMode = defaultMode === "link_current" && canLinkCurrent
    ? "link_current"
    : (canLinkCurrent && !defaultMode ? "link_current" : "login_now");

  const targetRadio = document.querySelector(`input[name="addMode"][value="${targetMode}"]`);
  if (targetRadio) targetRadio.checked = true;

  syncAddAccountModeUI();
  openModal("modal-add-account");
  $("acc-name-input")?.focus();
}

export function openRenameModal(acc) {
  renameTargetId = acc.id;
  $("rename-acc-error")?.classList.add("hidden");
  const input = $("rename-acc-input");
  if (input) {
    input.value = acc.name || "";
  }
  openModal("modal-rename-account");
  input?.focus();
  input?.select();
}

export function initAccountModalEvents() {
  if (accountModalEventsBound) return;
  accountModalEventsBound = true;

  $("btn-open-add-account")?.addEventListener("click", () => openAddAccountModal());
  $("btn-quick-save")?.addEventListener("click", () => openAddAccountModal("link_current"));

  document.querySelectorAll('input[name="addMode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      $("add-acc-error")?.classList.add("hidden");
      syncAddAccountModeUI();
    });
  });

  $("form-add-account")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const mode = document.querySelector('input[name="addMode"]:checked')?.value || "login_now";
    const nameInput = $("acc-name-input");
    const emailInput = $("acc-email-input");
    const name = nameInput?.value.trim() || "";
    const rawEmail = emailInput?.value.trim() || "";
    const email = rawEmail || null;
    const errEl = $("add-acc-error");
    const submitBtn = $("btn-submit-account");
    errEl?.classList.add("hidden");

    if (!name) {
      if (errEl) {
        errEl.textContent = t("ui.acc_err_name_req");
        errEl.classList.remove("hidden");
      }
      nameInput?.focus();
      return;
    }

    if (mode !== "link_current" && rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      if (errEl) {
        errEl.textContent = t("ui.acc_err_email_invalid");
        errEl.classList.remove("hidden");
      }
      emailInput?.focus();
      return;
    }

    setButtonLoading(submitBtn, true);
    try {
      if (mode === "link_current") {
        await postJson("/api/accounts", { action: "link_current", name, email });
        closeModal("modal-add-account");
        showToast(t("ui.acc_toast_saved_current"), "success");
      } else if (mode === "login_now") {
        await postJson("/api/accounts/switch", { name, email });
        closeModal("modal-add-account");
        showToast(t("ui.acc_toast_login_started"), "info");
      } else {
        await postJson("/api/accounts", { action: "add", name, email });
        closeModal("modal-add-account");
        showToast(t("ui.acc_toast_created_reserve"), "success");
      }
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  $("form-rename-account")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("rename-acc-error");
    const saveBtn = $("btn-save-rename");
    const input = $("rename-acc-input");
    const name = input?.value.trim() || "";
    errEl?.classList.add("hidden");

    if (!name) {
      if (errEl) {
        errEl.textContent = t("ui.acc_err_new_name_req");
        errEl.classList.remove("hidden");
      }
      input?.focus();
      return;
    }

    setButtonLoading(saveBtn, true);
    try {
      await postJson("/api/accounts", { action: "rename", id: renameTargetId, name });
      closeModal("modal-rename-account");
      showToast(t("ui.acc_toast_renamed"), "success");
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    } finally {
      setButtonLoading(saveBtn, false);
    }
  });
}
