"use strict";

import { postJson } from "../../core/apiClient.js";
import { patchState, state } from "../../core/appState.js";
import { $, setButtonLoading, showToast } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import {
  EFFORTS,
  buildGroupedModelCatalog,
  buildModelSelectOptions,
  formatModelName
} from "./modelCatalog.js";

let modelsSaving = false;
let stdPortalEl = null;
let stdOpenTrigger = null;
let modelsEventsReady = false;

export function closeStdPortal() {
  if (!stdPortalEl) return;
  stdPortalEl.classList.remove("is-open");
  if (stdOpenTrigger) {
    stdOpenTrigger.setAttribute("aria-expanded", "false");
    stdOpenTrigger = null;
  }
}

function syncStdSelectTriggers() {
  document.querySelectorAll(".std-select-trigger").forEach((btn) => {
    const sel = $(btn.dataset.for);
    const lbl = btn.querySelector(".std-trigger-label");
    if (!sel || !lbl) return;
    const chosen = sel.options[sel.selectedIndex];
    lbl.textContent = chosen
      ? chosen.textContent
      : (sel.value ? formatModelName(sel.value, "") : "—");
  });
}

async function saveInlineModels() {
  if (modelsSaving) return;
  const payload = { fast: {}, advanced: {} };
  for (const tier of ["fast", "advanced"]) {
    for (const eff of EFFORTS) {
      const el = $(`inline-${tier}-${eff}`);
      if (el) payload[tier][eff] = el.value;
    }
  }
  modelsSaving = true;
  try {
    const next = await postJson("/api/models/save", { models: payload });
    patchState(next);
    showToast(t("ui.models_applied"), "success");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    modelsSaving = false;
    renderModels();
  }
}

function openStdPortal(trigger) {
  if (stdOpenTrigger === trigger && stdPortalEl?.classList.contains("is-open")) {
    closeStdPortal();
    return;
  }
  closeStdPortal();
  const sel = $(trigger.dataset.for);
  if (!sel) return;
  if (!stdPortalEl) {
    stdPortalEl = document.createElement("div");
    stdPortalEl.className = "std-portal-backdrop";
    const panelEl = document.createElement("div");
    panelEl.className = "std-portal-panel";
    panelEl.setAttribute("role", "listbox");
    stdPortalEl.appendChild(panelEl);
    stdPortalEl.addEventListener("click", (e) => {
      if (e.target === stdPortalEl) closeStdPortal();
    });
    document.body.appendChild(stdPortalEl);
  }
  const panel = stdPortalEl.querySelector(".std-portal-panel");
  panel.innerHTML = "";

  const hdr = document.createElement("div");
  hdr.className = "std-portal-header";
  const hdrTitle = document.createElement("span");
  hdrTitle.textContent = trigger.dataset.title || t("ui.models_option_default");
  const hdrTag = document.createElement("span");
  hdrTag.textContent = "MODEL";
  hdr.append(hdrTitle, hdrTag);
  panel.appendChild(hdr);

  const groups = buildGroupedModelCatalog(state.availableModels || [], sel.value);
  for (const grp of groups) {
    const gEl = document.createElement("div");
    const cls = grp.label.includes("NEON") ? "is-neon"
      : grp.label.includes("CARBON") ? "is-carbon"
        : grp.label.includes("HYDROGEN") ? "is-hydrogen"
          : grp.label.includes("HELIUM") ? "is-helium"
            : grp.label.includes("CLAUDE") ? "is-claude" : "";
    gEl.className = `std-portal-group ${cls}`.trim();
    if (!cls) {
      let h = 0;
      for (const ch of grp.label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      gEl.style.color = ["#38bdf8", "#34d399", "#c084fc", "#f472b6", "#fbbf24"][h % 5];
    }
    gEl.textContent = grp.label;
    panel.appendChild(gEl);

    for (const item of grp.items) {
      const optEl = document.createElement("div");
      optEl.className = "std-portal-option";
      optEl.setAttribute("role", "option");
      optEl.setAttribute("aria-selected", item.slug === sel.value ? "true" : "false");

      const nameEl = document.createElement("span");
      nameEl.className = "std-opt-name";
      nameEl.textContent = item.display;

      const tagEl = document.createElement("span");
      tagEl.className = "std-opt-tag";
      tagEl.textContent = item.tag;

      optEl.append(nameEl, tagEl);
      optEl.addEventListener("click", () => {
        const changed = sel.value !== item.slug;
        sel.value = item.slug;
        syncStdSelectTriggers();
        closeStdPortal();
        if (changed) saveInlineModels();
      });
      panel.appendChild(optEl);
    }
  }

  stdOpenTrigger = trigger;
  trigger.setAttribute("aria-expanded", "true");
  stdPortalEl.classList.add("is-open");
  const r = trigger.getBoundingClientRect();
  const pw = Math.max(r.width, 300);
  const clampedW = Math.min(pw, window.innerWidth - 16);
  panel.style.width = `${clampedW}px`;
  const ph = Math.min(330, panel.scrollHeight || 300);
  const openUp = (window.innerHeight - r.bottom) < ph + 16 && r.top > ph + 16;
  panel.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - clampedW - 8))}px`;
  panel.style.top = `${openUp ? Math.max(8, r.top - ph - 6) : Math.min(window.innerHeight - ph - 8, r.bottom + 6)}px`;
}

export function renderModels() {
  const models = state.config?.models || { fast: {}, advanced: {} };
  const all = state.availableModels || [];

  for (const tier of ["fast", "advanced"]) {
    for (const eff of EFFORTS) {
      const el = $(`inline-${tier}-${eff}`);
      if (el) buildModelSelectOptions(el, models[tier]?.[eff] || "", all);
    }
  }
  syncStdSelectTriggers();
}

export function initModelsEvents() {
  if (modelsEventsReady) return;
  modelsEventsReady = true;

  for (const tier of ["fast", "advanced"]) {
    for (const eff of EFFORTS) {
      $(`inline-${tier}-${eff}`)?.addEventListener("change", saveInlineModels);
    }
  }

  document.querySelectorAll(".std-select-trigger").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openStdPortal(btn);
    });
  });

  window.addEventListener("resize", closeStdPortal);
  $("cli-main-pane")?.addEventListener("scroll", closeStdPortal, { passive: true });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeStdPortal();
  });

  $("btn-scan-models")?.addEventListener("click", async () => {
    const btn = $("btn-scan-models");
    setButtonLoading(btn, true);
    try {
      await postJson("/api/models/scan");
      showToast(t("ui.models_scanned"), "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}
