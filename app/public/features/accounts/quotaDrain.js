"use strict";

import { t } from "../../core/i18n.js";
import { postJson } from "../../core/apiClient.js";
import { emitAppEvent, state } from "../../core/appState.js";
import { $, ICON_EYE, ICON_EYE_OFF, setButtonLoading, showToast } from "../../core/dom.js";

const SWITCH_STEPS = ["draining", "logging_out", "waiting_login", "refreshing"];
const SWITCH_LABELS = {
  draining: "ui.drain_stage_draining",
  logging_out: "ui.drain_stage_logging_out",
  waiting_login: "ui.drain_stage_waiting_login",
  refreshing: "ui.drain_stage_refreshing"
};

let isEmailVisible = true;
let drainEventsBound = false;

export function formatEmailDisplay(email) {
  if (!email) return "";
  const str = String(email).trim();
  if (isEmailVisible) return str;
  const atIdx = str.indexOf("@");
  if (atIdx <= 0) return "••••••";
  const local = str.slice(0, atIdx);
  const domain = str.slice(atIdx);
  if (local.length >= 5) return `${local.slice(0, 2)}••••${local.slice(-2)}${domain}`;
  return local.length >= 2 ? `${local[0]}•••${domain}` : `•••${domain}`;
}

export function isCurrentEmailUnlinked() {
  if (!state.authSignedIn || !state.authEmail) return false;
  const target = String(state.authEmail).trim().toLowerCase();
  return !(state.config?.accounts || []).some((acc) => acc.email && String(acc.email).trim().toLowerCase() === target);
}

export function formatResetTime(raw) {
  if (raw === null || raw === undefined || raw === "") return t("ui.no_data");
  const normalized = typeof raw === "number"
    ? (raw < 1e12 ? raw * 1000 : raw)
    : (/^\d+$/.test(String(raw).trim()) ? (Number(raw) < 1e12 ? Number(raw) * 1000 : Number(raw)) : raw);
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return t("ui.refresh_at", { val: String(raw) });
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    const map = {};
    for (const part of parts) map[part.type] = part.value;
    const base = t("ui.refresh_at_fmt", { hour: map.hour, minute: map.minute, day: map.day, month: map.month });
    const diffMs = date.getTime() - Date.now();
    if (diffMs <= 0) return base;
    const mins = Math.round(diffMs / 60000);
    let rel;
    if (mins < 1) rel = t("ui.rel_lt_1m");
    else if (mins < 60) rel = t("ui.rel_m", { m: mins });
    else if (mins < 1440) {
      const h = Math.floor(mins / 60), m = mins % 60;
      rel = m ? t("ui.rel_hm", { h, m }) : t("ui.rel_h", { h });
    } else {
      const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60);
      rel = h ? t("ui.rel_dh", { d, h }) : t("ui.rel_d", { d });
    }
    return `${base} (${rel})`;
  } catch {
    return t("ui.refresh_at", { val: String(raw) });
  }
}

export function parsePct(str) {
  const n = parseFloat(String(str || "").replace("%", ""));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

export function renderQuota() {
  const authLabel = $("agy-auth-status");
  const authEmailEl = $("agy-auth-email");
  const toggleEmailBtn = $("btn-toggle-email");
  if (authLabel) {
    authLabel.textContent = t(state.authSignedIn ? "ui.signed_in" : "ui.not_signed_in");
    authLabel.classList.toggle("is-signed-in", Boolean(state.authSignedIn));
    authLabel.classList.toggle("is-signed-out", !state.authSignedIn);
  }
  if (authEmailEl && toggleEmailBtn) {
    if (state.authSignedIn && state.authEmail) {
      authEmailEl.textContent = formatEmailDisplay(state.authEmail);
      authEmailEl.classList.remove("hidden");
      toggleEmailBtn.classList.remove("hidden");
      toggleEmailBtn.innerHTML = isEmailVisible ? ICON_EYE_OFF : ICON_EYE;
      const lbl = t(isEmailVisible ? "ui.hide_email" : "ui.show_email");
      toggleEmailBtn.title = lbl;
      toggleEmailBtn.setAttribute("aria-label", lbl);
    } else {
      authEmailEl.classList.add("hidden");
      toggleEmailBtn.classList.add("hidden");
    }
  }
  const quickSaveBanner = $("quick-save-banner");
  if (quickSaveBanner) {
    const showQuick = isCurrentEmailUnlinked();
    if (showQuick && $("quick-save-email")) $("quick-save-email").textContent = formatEmailDisplay(state.authEmail);
    quickSaveBanner.classList.toggle("hidden", !showQuick);
  }
  const g = state.usage?.gemini || {};
  const fh = g.fiveHour, wk = g.weekly;
  const pct5h = fh?.remaining ? parsePct(fh.remaining) : null;
  const pctWk = wk?.remaining ? parsePct(wk.remaining) : null;
  if ($("quota-5h-reset")) $("quota-5h-reset").textContent = formatResetTime(fh?.resetAt);
  if ($("quota-week-reset")) $("quota-week-reset").textContent = formatResetTime(wk?.resetAt);
  const barColor = (p) => (p === null ? "#475569" : p <= 10 ? "#ef4444" : p <= 25 ? "#f59e0b" : "#22d3ee");
  const setBar = (valId, barId, raw, pct) => {
    const v = $(valId), b = $(barId);
    if (v) v.textContent = raw || "—";
    if (b) { b.style.width = `${pct ?? 0}%`; b.style.backgroundColor = barColor(pct); }
  };
  setBar("quota-5h-value", "quota-5h-bar", fh?.remaining, pct5h);
  setBar("quota-week-value", "quota-week-bar", wk?.remaining, pctWk);
}

export function renderDrainGate() {
  const panel = $("drain-gate");
  if (!panel) return;
  if (state.switchState === "idle") { panel.classList.add("hidden"); return; }
  panel.classList.remove("hidden");
  const extra = state.switchState === "draining" ? t("ui.drain_active_runs", { count: state.activeRuns }) : "";
  if ($("drain-stage-text")) $("drain-stage-text").textContent = `${SWITCH_LABELS[state.switchState] ? t(SWITCH_LABELS[state.switchState]) : state.switchState}${extra}`;
  const curIdx = SWITCH_STEPS.indexOf(state.switchState);
  panel.querySelectorAll(".drain-step").forEach((el) => {
    const idx = SWITCH_STEPS.indexOf(el.dataset.step);
    el.classList.toggle("is-active", idx === curIdx);
    el.classList.toggle("is-done", idx >= 0 && idx < curIdx);
  });
}

export function formatAccQuota(q) {
  if (!q?.gemini) return "";
  const parts = [];
  if (q.gemini.fiveHour?.remaining) parts.push(`5G: ${q.gemini.fiveHour.remaining}`);
  if (q.gemini.weekly?.remaining) parts.push(t("ui.quota_week_short", { val: q.gemini.weekly.remaining }));
  return parts.join("  ·  ");
}

export function buildMiniCoreMarkup(badgeText, gem, pct5h, pctWk) {
  const wVal = pctWk === null ? 0 : Math.max(0, Math.min(100, pctWk));
  const hVal = pct5h === null ? 0 : Math.max(0, Math.min(100, pct5h));
  const C_OUT = 2 * Math.PI * 22, C_IN = 2 * Math.PI * 17;
  const wrap = document.createElement("div");
  wrap.className = "mini-core";
  wrap.innerHTML = `<svg viewBox="0 0 52 52" aria-hidden="true">
    <g class="mini-orbit-cw"><circle cx="26" cy="26" r="24.5" fill="none" stroke="${gem.glow}" stroke-width="1" stroke-dasharray="2 5"/></g>
    <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="2.6"/>
    <circle cx="26" cy="26" r="22" fill="none" stroke="${gem.main}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="${C_OUT.toFixed(1)}" stroke-dashoffset="${(C_OUT * (1 - wVal / 100)).toFixed(1)}" transform="rotate(-90 26 26)"/>
    <g class="mini-orbit-ccw"><circle cx="26" cy="9" r="1.5" fill="${gem.soft}"/></g>
    <circle cx="26" cy="26" r="17" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="2.4"/>
    <circle cx="26" cy="26" r="17" fill="none" stroke="${gem.soft}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="${C_IN.toFixed(1)}" stroke-dashoffset="${(C_IN * (1 - hVal / 100)).toFixed(1)}" transform="rotate(-90 26 26)"/>
  </svg>`;
  const label = document.createElement("span");
  label.className = "mini-core-id";
  label.textContent = badgeText;
  wrap.appendChild(label);
  return wrap;
}

export function buildMeterRow(label, dotColor, fillClass, pctNum, valColor) {
  const row = document.createElement("div");
  row.className = "meter-row";
  const lbl = document.createElement("span");
  lbl.className = "meter-label";
  lbl.innerHTML = `<span class="meter-dot" style="background:${dotColor};"></span>`;
  lbl.append(label);
  const track = document.createElement("div");
  track.className = "meter-track";
  const fill = document.createElement("div");
  fill.className = `meter-fill ${fillClass}`;
  fill.style.width = `${pctNum === null ? 0 : Math.max(0, Math.min(100, pctNum))}%`;
  const orb = document.createElement("span");
  orb.className = "meter-orb";
  orb.style.color = dotColor;
  fill.appendChild(orb);
  track.appendChild(fill);
  const val = document.createElement("span");
  val.className = "meter-val";
  val.style.color = valColor;
  val.textContent = pctNum === null ? "--" : `${Math.round(pctNum)}%`;
  row.append(lbl, track, val);
  return row;
}

export function initDrainEvents() {
  if (drainEventsBound) return;
  drainEventsBound = true;
  $("btn-toggle-email")?.addEventListener("click", () => {
    isEmailVisible = !isEmailVisible;
    renderQuota();
    emitAppEvent("usage");
  });
  $("btn-cancel-switch")?.addEventListener("click", async () => {
    const btn = $("btn-cancel-switch");
    setButtonLoading(btn, true);
    try {
      await postJson("/api/accounts/cancel-switch");
      showToast(t("ui.acc_toast_switch_cancelled"), "warn");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}
