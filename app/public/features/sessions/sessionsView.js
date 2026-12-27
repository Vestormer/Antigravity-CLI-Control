"use strict";

import { fetchJson, postJson } from "../../core/apiClient.js";
import { state } from "../../core/appState.js";
import { $, copyText, showToast, openConfirmModal } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
let cliSessionsData = null;
let cliSessionsBusy = false;
let cliSessionsCleaning = false;
let cliSessionsFilter = "all";
let cliSessionsQuery = "";
let cliAutoCleanSaving = false;
let fetchAbortCtrl = null;
let lastListSig = "";
let sessionsEventsReady = false;
const makeEl = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

function buildSessionsSig(d) {
  const list = Array.isArray(d?.sessions) ? d.sessions : [];
  const key = (s) => (s ? `${s.id || ""}:${s.status || ""}:${s.modified || ""}:${s.size || ""}:${s.title || ""}` : "");
  return [d ? 1 : 0, d?.total ?? "", d?.activeCount ?? "", d?.idleCount ?? "", d?.totalSize ?? "", list.length, key(list[0]), key(list[list.length - 1]), cliSessionsFilter, cliSessionsQuery.trim().toLowerCase(), cliSessionsBusy ? 1 : 0].join("|");
}

function buildSessionRow(s) {
  const active = s.status === "active";
  const row = makeEl("div", `cli-session-row${active ? " is-active" : " is-idle"}`);
  const main = makeEl("div", "cli-session-main");
  const title = makeEl("span", "cli-session-title", s.title || t("ui.sess_untitled"));
  const meta = makeEl("div", "cli-session-meta mono");
  const badge = makeEl("span", `cli-session-badge is-${active ? "active" : "idle"}`, active ? "active" : "idle");
  const idEl = makeEl("span", "cli-session-id", s.id ? `${s.id.slice(0, 8)}…` : "—");
  idEl.title = s.id || "";
  meta.append(badge, idEl, makeEl("span", "", s.modified || "—"), makeEl("span", "", s.size || "—"));
  main.append(title, meta);

  const actions = makeEl("div", "cli-session-actions");
  const copyBtn = makeEl("button", "btn btn-secondary btn-xs", "Copy ID");
  copyBtn.type = "button";
  copyBtn.addEventListener("click", () => copyText(s.id || "", copyBtn, null, t("ui.copied"), t("ui.sess_copied_id", { id: String(s.id || "").slice(0, 8) })));
  actions.appendChild(copyBtn);

  if (!active) {
    const delBtn = makeEl("button", "btn btn-danger btn-xs", t("ui.delete"));
    delBtn.type = "button";
    delBtn.disabled = cliSessionsBusy || !s.id;
    delBtn.title = t("ui.sess_del_single_title");
    delBtn.addEventListener("click", () => handleCleanOneSession(s));
    actions.appendChild(delBtn);
  }
  row.append(main, actions);
  return row;
}

export function setCliSessionsData(data) {
  cliSessionsData = data || null;
  renderCliSessions();
}

export function renderAutoCleanSessions() {
  const btn = $("btn-toggle-auto-clean-sessions"), txt = $("txt-auto-clean-sessions");
  if (!btn || !txt) return;
  const on = Boolean(state?.config?.autoCleanSessions);
  btn.classList.toggle("is-active", on);
  btn.setAttribute("aria-pressed", String(on));
  btn.disabled = cliAutoCleanSaving;
  txt.textContent = t(cliAutoCleanSaving ? "ui.saving" : (on ? "ui.auto_clean_on" : "ui.auto_clean_off"));
}

async function handleToggleAutoCleanSessions() {
  if (cliAutoCleanSaving) return;
  const next = !Boolean(state?.config?.autoCleanSessions);
  cliAutoCleanSaving = true;
  renderAutoCleanSessions();
  try {
    const data = await postJson("/api/sessions/auto-clean", { enabled: next });
    if (state?.config) state.config.autoCleanSessions = Boolean(data.autoCleanSessions);
    showToast(t(data.autoCleanSessions ? "ui.sess_toast_autoclean_on" : "ui.sess_toast_autoclean_off"), "success");
  } catch (err) { showToast(err.message || t("ui.sess_autoclean_update_err"), "error"); }
  finally {
    cliAutoCleanSaving = false;
    renderAutoCleanSessions();
  }
}

export function renderCliSessions() {
  const d = cliSessionsData;
  if ($("cli-sessions-idle")) $("cli-sessions-idle").textContent = d ? (d.idleCount ?? "—") : "—";
  if ($("cli-sessions-active")) $("cli-sessions-active").textContent = d ? (d.activeCount ?? "—") : "—";
  if ($("cli-sessions-total")) $("cli-sessions-total").textContent = d ? (d.total ?? "—") : "—";
  if ($("cli-sessions-size")) $("cli-sessions-size").textContent = d?.totalSize || "—";
  if ($("btn-refresh-cli-sessions")) $("btn-refresh-cli-sessions").disabled = cliSessionsBusy;
  const cleanBtn = $("btn-clean-idle-sessions");
  if (cleanBtn) {
    cleanBtn.disabled = cliSessionsBusy || !d || !d.idleCount;
    cleanBtn.textContent = t(cliSessionsCleaning ? "ui.deleting" : "ui.clean_all_idle");
  }

  const listEl = $("cli-sessions-list"), countEl = $("cli-sessions-visible-count");
  if (!listEl) return;
  const sig = buildSessionsSig(d);
  if (sig === lastListSig) return;
  lastListSig = sig;
  listEl.textContent = "";

  if (!d) {
    if (countEl) countEl.textContent = "—";
    listEl.appendChild(makeEl("div", "cli-sessions-empty", t(cliSessionsBusy ? "ui.sess_loading_list" : "ui.sess_no_data")));
    return;
  }

  const all = Array.isArray(d.sessions) ? d.sessions : [];
  const q = cliSessionsQuery.trim().toLowerCase();
  const filtered = all.filter((s) => (cliSessionsFilter === "all" || s.status === cliSessionsFilter) && (!q || String(s.title || "").toLowerCase().includes(q) || String(s.id || "").toLowerCase().includes(q)));
  if (countEl) countEl.textContent = filtered.length === all.length ? t("ui.sessions_count", { count: all.length }) : t("ui.sessions_count_filtered", { shown: filtered.length, total: all.length });
  if (!filtered.length) {
    listEl.appendChild(makeEl("div", "cli-sessions-empty", t(all.length ? "ui.sess_no_match" : "ui.sess_empty")));
    return;
  }

  const frag = document.createDocumentFragment();
  for (const s of filtered) frag.appendChild(buildSessionRow(s));
  listEl.appendChild(frag);
}

export async function fetchCliSessions(silent = true, force = false) {
  if (silent && !force && document.hidden) return;
  if (cliSessionsBusy && !force) return;
  fetchAbortCtrl?.abort();
  const ctrl = new AbortController();
  fetchAbortCtrl = ctrl;
  cliSessionsBusy = true;
  renderCliSessions();
  try {
    cliSessionsData = await fetchJson("/api/sessions", { signal: ctrl.signal });
  } catch (err) {
    if (err?.name === "AbortError") return;
    if (!silent) showToast(err.message || t("ui.sess_load_err"), "error");
  } finally {
    if (fetchAbortCtrl === ctrl) {
      fetchAbortCtrl = null;
      cliSessionsBusy = false;
      renderCliSessions();
    }
  }
}

async function handleCleanOneSession(s) {
  const id = typeof s?.id === "string" ? s.id : "";
  if (cliSessionsBusy || !id || s?.status === "active") return;
  const shortId = id.slice(0, 8);
  const label = s.title ? `"${s.title.slice(0, 60)}" (${shortId}…)` : `${shortId}…`;
  const ok = await openConfirmModal({ title: t("ui.sess_confirm_del_title"), message: t("ui.sess_confirm_del_msg", { label }), confirmText: t("ui.sess_confirm_del_btn"), cancelText: t("ui.cancel"), severity: "danger" });
  if (!ok || cliSessionsBusy) return;
  cliSessionsBusy = true;
  let needRefetch = false;
  renderCliSessions();
  try {
    const data = await postJson("/api/sessions/clean-one", { id });
    if (Array.isArray(data.sessions)) cliSessionsData = data;
    else needRefetch = true;
    if (data.error) showToast(data.error, "warn");
    else showToast(t(data.notFound ? "ui.sess_toast_gone" : "ui.sess_toast_deleted", { id: shortId }), "success");
  } catch (err) {
    showToast(err.message || t("ui.sess_del_err", { id: shortId }), "error");
    needRefetch = true;
  } finally {
    cliSessionsBusy = false;
    if (needRefetch) await fetchCliSessions(true, true);
    else renderCliSessions();
  }
}

async function handleCleanIdleSessions() {
  if (cliSessionsBusy || !cliSessionsData?.idleCount) return;
  const ok = await openConfirmModal({ title: t("ui.sess_confirm_clean_idle_title"), message: t("ui.sess_confirm_clean_idle_msg", { idle: cliSessionsData.idleCount, active: cliSessionsData.activeCount }), confirmText: t("ui.sess_confirm_clean_idle_btn"), cancelText: t("ui.cancel"), severity: "danger" });
  if (!ok) return;
  cliSessionsBusy = true;
  cliSessionsCleaning = true;
  let needRefetch = false;
  renderCliSessions();
  try {
    const data = await postJson("/api/sessions/clean-idle", {});
    if (Array.isArray(data.sessions)) cliSessionsData = data;
    else needRefetch = true;
    if (data.failedCount > 0) showToast(t("ui.sess_toast_clean_partial", { deleted: data.deletedCount ?? 0, failed: data.failedCount, err: data.error ? ` (${data.error})` : "" }), "error");
    else if (data.error) showToast(data.error, "warn");
    else showToast(t("ui.sess_toast_clean_ok", { deleted: data.deletedCount, protected: data.activeProtectedCount }), "success");
  } catch (err) {
    showToast(err.message || t("ui.sess_clean_idle_err"), "error");
    needRefetch = true;
  } finally {
    cliSessionsBusy = false;
    cliSessionsCleaning = false;
    if (needRefetch) await fetchCliSessions(true, true);
    else renderCliSessions();
  }
}

export function initSessionsEvents() {
  if (sessionsEventsReady) return;
  sessionsEventsReady = true;

  $("btn-toggle-auto-clean-sessions")?.addEventListener("click", () => handleToggleAutoCleanSessions());
  $("btn-refresh-cli-sessions")?.addEventListener("click", () => fetchCliSessions(false, true));
  $("btn-clean-idle-sessions")?.addEventListener("click", () => handleCleanIdleSessions());
  $("cli-sessions-search")?.addEventListener("input", (e) => { cliSessionsQuery = e.target.value || ""; renderCliSessions(); });
  document.querySelectorAll("[data-cli-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      cliSessionsFilter = btn.dataset.cliFilter || "all";
      document.querySelectorAll("[data-cli-filter]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderCliSessions();
    });
  });
}
