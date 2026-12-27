import { postJson } from "../../core/apiClient.js";
import { onAppEvent, state } from "../../core/appState.js";
import { t } from "../../core/i18n.js";

const LEGACY_KEY = "agy_cyber_gfx_v1";

const ITEMS = [
  { key: "ambient", attr: "data-gfx-ambient", tier: "vhigh", tierLabel: t("cyber.tier_vhigh"), title: t("cyber.gfx_ambient_title"), desc: t("cyber.gfx_ambient_desc") },
  { key: "particles", attr: "data-gfx-particles", tier: "high", tierLabel: t("cyber.tier_high"), title: t("cyber.gfx_particles_title"), desc: t("cyber.gfx_particles_desc") },
  { key: "energy", attr: "data-gfx-energy", tier: "med", tierLabel: t("cyber.tier_med"), title: t("cyber.gfx_energy_title"), desc: t("cyber.gfx_energy_desc") },
  { key: "starRing", attr: "data-gfx-star-ring", tier: "med", tierLabel: t("cyber.tier_med"), title: t("cyber.gfx_starring_title"), desc: t("cyber.gfx_starring_desc") },
  { key: "blur", attr: "data-gfx-blur", tier: "med", tierLabel: t("cyber.tier_med"), title: t("cyber.gfx_blur_title"), desc: t("cyber.gfx_blur_desc") },
  { key: "neon", attr: "data-gfx-neon", tier: "med", tierLabel: t("cyber.tier_med"), title: t("cyber.gfx_neon_title"), desc: t("cyber.gfx_neon_desc") },
];

const PRESETS = [
  { id: 0, name: t("cyber.preset_off_name"), sub: t("cyber.tier_low"), desc: t("cyber.preset_off_desc"), items: { ambient: false, particles: false, energy: false, starRing: false, blur: false, neon: false } },
  { id: 1, name: t("cyber.preset_med_name"), sub: t("cyber.tier_med"), desc: t("cyber.preset_med_desc"), items: { ambient: false, particles: false, energy: true, starRing: true, blur: true, neon: true } },
  { id: 2, name: t("cyber.preset_high_name"), sub: t("cyber.tier_high"), desc: t("cyber.preset_high_desc"), items: { ambient: true, particles: true, energy: true, starRing: true, blur: true, neon: true } },
];

const defaultPrefs = () => ({ master: false, items: { ...PRESETS[0].items }, tourDone: false });

let prefs = defaultPrefs(), initialized = false, syncedServer = false, pendingSaves = 0, saveChain = Promise.resolve();
let tourStep = 0, els = null, scrimEl = null, beaconEl = null, tipEl = null, tourBtnEl = null;

function normalizePrefs(raw) {
  const base = defaultPrefs();
  if (!raw || typeof raw !== "object") return base;
  if (typeof raw.tourDone === "boolean") base.tourDone = raw.tourDone;
  if (raw.master === true && raw.items && typeof raw.items === "object") {
    for (const it of ITEMS) if (typeof raw.items[it.key] === "boolean") base.items[it.key] = raw.items[it.key];
    base.master = ITEMS.some((it) => base.items[it.key]);
  }
  return base;
}

function savePrefs() {
  const snap = { master: Boolean(prefs.master), items: { ...prefs.items }, tourDone: Boolean(prefs.tourDone) };
  pendingSaves++;
  saveChain = saveChain.then(() => postJson("/api/cyber/gfx", snap)).catch(() => {}).finally(() => { pendingSaves = Math.max(0, pendingSaves - 1); });
}

function applyPrefs() {
  const body = document.body;
  const effective = { master: Boolean(prefs.master) };
  if (body) body.setAttribute("data-gfx-master", effective.master ? "on" : "off");
  for (const it of ITEMS) {
    const on = Boolean(prefs.master && prefs.items[it.key]);
    effective[it.key] = on;
    if (body) body.setAttribute(it.attr, on ? "on" : "off");
  }
  window.__CYBER_GFX__ = { ...effective, raw: { master: prefs.master, items: { ...prefs.items }, tourDone: prefs.tourDone } };
  window.dispatchEvent(new CustomEvent("cyber-gfx-change", { detail: window.__CYBER_GFX__ }));
}

const detectPreset = () => PRESETS.findIndex((p) => ITEMS.every((it) => Boolean(prefs.items[it.key]) === p.items[it.key]));

function applyPreset(idx) {
  const p = PRESETS[idx];
  if (!p) return;
  prefs.items = { ...p.items }; prefs.master = idx > 0; savePrefs(); applyPrefs(); syncModalUi();
}

function syncModalUi() {
  if (!els) return;
  const onCount = ITEMS.reduce((n, it) => n + (prefs.items[it.key] ? 1 : 0), 0);
  const pIdx = detectPreset();
  const sliderVal = pIdx >= 0 ? pIdx : (onCount === 0 ? 0 : (prefs.items.ambient || prefs.items.particles ? 2 : 1));
  els.range.value = String(sliderVal);
  els.range.style.setProperty("--gfx-pct", `${sliderVal * 50}%`);
  els.range.classList.toggle("is-custom", pIdx < 0);
  els.pill.textContent = pIdx >= 0 ? t("cyber.gfx_pill_preset", { name: PRESETS[pIdx].name, count: onCount }) : t("cyber.gfx_pill_custom", { count: onCount });
  els.pill.classList.toggle("is-on", onCount > 0);
  els.presetDesc.textContent = pIdx >= 0 ? PRESETS[pIdx].desc : t("cyber.gfx_custom_desc");
  for (const b of els.stops) b.classList.toggle("is-active", Number(b.dataset.gfxPreset) === pIdx);
  for (const it of ITEMS) els.checks[it.key].checked = Boolean(prefs.items[it.key]);
}

function positionTourUi() {
  if (!scrimEl || !beaconEl || !tipEl || !tourBtnEl) return;
  const r = tourBtnEl.getBoundingClientRect(), pad = 4;
  const l = Math.max(0, Math.floor(r.left - pad)), t = Math.max(0, Math.floor(r.top - pad));
  const ri = Math.min(window.innerWidth, Math.ceil(r.right + pad)), b = Math.min(window.innerHeight, Math.ceil(r.bottom + pad));
  scrimEl.style.clipPath = `polygon(0 0, 0 100%, ${l}px 100%, ${l}px ${t}px, ${ri}px ${t}px, ${ri}px ${b}px, ${l}px ${b}px, ${l}px 100%, 100% 100%, 100% 0)`;
  Object.assign(beaconEl.style, { left: `${l}px`, top: `${t}px`, width: `${Math.max(0, ri - l)}px`, height: `${Math.max(0, b - t)}px` });
  const tw = tipEl.offsetWidth || 300, th = tipEl.offsetHeight || 80, below = r.bottom + 12;
  tipEl.style.left = `${Math.max(12, Math.min(r.right - tw, window.innerWidth - tw - 12))}px`;
  tipEl.style.top = `${below + th <= window.innerHeight - 12 ? below : Math.max(12, r.top - th - 12)}px`;
}

function clearTourStep1() {
  scrimEl?.remove(); beaconEl?.remove(); tipEl?.remove();
  scrimEl = beaconEl = tipEl = tourBtnEl = null;
  window.removeEventListener("resize", positionTourUi);
  window.removeEventListener("scroll", positionTourUi, true);
}

function startTourStep1() {
  const btn = document.getElementById("btn-open-settings");
  if (!btn || tourStep === 1) return;
  tourStep = 1; tourBtnEl = btn;
  scrimEl = document.createElement("div"); scrimEl.className = "gfx-tour-scrim";
  scrimEl.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
  beaconEl = document.createElement("div"); beaconEl.className = "gfx-tour-beacon";
  tipEl = document.createElement("div"); tipEl.className = "gfx-tour-tip";
  tipEl.textContent = t("cyber.gfx_tour_tip");
  document.body.append(scrimEl, beaconEl, tipEl);
  positionTourUi(); requestAnimationFrame(positionTourUi);
  window.addEventListener("resize", positionTourUi);
  window.addEventListener("scroll", positionTourUi, true);
}

function finishTourIfNeeded() {
  if (tourStep !== 2 && prefs.tourDone) return;
  tourStep = 0; prefs.tourDone = true; savePrefs(); applyPrefs();
  if (els) { els.banner.classList.add("hidden"); els.panel.classList.remove("is-tour-highlight"); }
}

function ensureDom() {
  if (els) return els;
  const backdrop = document.createElement("div");
  backdrop.className = "gfx-modal-backdrop hidden";
  backdrop.id = "gfx-settings-modal";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", t("ui.settings_gfx_title"));
  const rows = ITEMS.map((it) => `<div class="gfx-item-row"><div class="gfx-item-text"><div class="gfx-item-head"><span class="gfx-item-title">${it.title}</span><span class="gfx-tier is-${it.tier}">${it.tierLabel}</span></div><p class="gfx-desc">${it.desc}</p></div><label class="gfx-switch" aria-label="${it.title}"><input type="checkbox" data-gfx-key="${it.key}"><span class="gfx-slider"></span></label></div>`).join("");
  backdrop.innerHTML = `<div class="gfx-modal-panel">
    <div class="gfx-header"><h2 class="gfx-title">${t("ui.settings")}</h2><button type="button" class="gfx-close" data-gfx-close aria-label="${t("ui.close")}">&times;</button></div>
    <div class="gfx-body">
      <aside class="gfx-sidebar"><button type="button" class="gfx-nav-item is-active">${t("cyber.gfx_nav_graphics")}</button></aside>
      <div class="gfx-content">
        <div class="gfx-tour-banner hidden" data-gfx-banner>
          <span>${t("cyber.gfx_tour_banner")}</span>
          <button type="button" class="gfx-tour-ack" data-gfx-ack>${t("cyber.gfx_tour_ack")}</button>
        </div>
        <div class="gfx-master-card">
          <div class="gfx-master-top">
            <div class="gfx-master-meta"><span>${t("cyber.gfx_level_label")}</span><span class="gfx-pill" data-gfx-pill></span></div>
          </div>
          <div class="gfx-range-wrap">
            <input type="range" id="gfx-preset-range" class="gfx-range" min="0" max="2" step="1" aria-label="${t("cyber.gfx_level_label")}">
            <div class="gfx-stops">${PRESETS.map((p) => `<button type="button" class="gfx-stop" data-gfx-preset="${p.id}"><strong>${p.name}</strong><span>${p.sub}</span></button>`).join("")}</div>
          </div>
          <p class="gfx-desc" data-gfx-preset-desc></p>
        </div>
        <div class="gfx-items-list">${rows}</div>
      </div>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  const checks = Object.fromEntries(ITEMS.map((it) => [it.key, backdrop.querySelector(`input[data-gfx-key="${it.key}"]`)]));
  els = {
    backdrop, checks,
    panel: backdrop.querySelector(".gfx-modal-panel"),
    banner: backdrop.querySelector("[data-gfx-banner]"),
    ackBtn: backdrop.querySelector("[data-gfx-ack]"),
    closeBtn: backdrop.querySelector("[data-gfx-close]"),
    range: backdrop.querySelector("#gfx-preset-range"),
    stops: [...backdrop.querySelectorAll("[data-gfx-preset]")],
    presetDesc: backdrop.querySelector("[data-gfx-preset-desc]"),
    pill: backdrop.querySelector("[data-gfx-pill]"),
  };
  els.range.addEventListener("input", () => applyPreset(Number(els.range.value)));
  for (const btn of els.stops) btn.addEventListener("click", () => applyPreset(Number(btn.dataset.gfxPreset)));
  for (const it of ITEMS) {
    checks[it.key].addEventListener("change", () => {
      prefs.items[it.key] = checks[it.key].checked;
      prefs.master = ITEMS.some((x) => prefs.items[x.key]);
      savePrefs(); applyPrefs(); syncModalUi();
    });
  }
  els.ackBtn.addEventListener("click", finishTourIfNeeded);
  els.closeBtn.addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
  return els;
}

function openModal() {
  ensureDom();
  if (tourStep === 1) { clearTourStep1(); tourStep = 2; }
  const showBanner = tourStep === 2;
  els.banner.classList.toggle("hidden", !showBanner);
  els.panel.classList.toggle("is-tour-highlight", showBanner);
  syncModalUi();
  els.backdrop.classList.remove("hidden");
  document.body.classList.add("is-gfx-modal-open"); window.dispatchEvent(new Event("cyber-modal-pause"));
}

function closeModal() {
  if (!els || els.backdrop.classList.contains("hidden")) return;
  finishTourIfNeeded();
  els.backdrop.classList.add("hidden");
  document.body.classList.remove("is-gfx-modal-open"); window.SpiritWingsAPI?.wake?.(); window.ControlPanelAPI?.wake?.();
}

function syncFromServer(cfg) {
  if (!cfg?.autoToken || pendingSaves > 0) return;
  if (!syncedServer) { syncedServer = true; try { localStorage.removeItem(LEGACY_KEY); } catch {} }
  prefs = normalizePrefs(cfg.cyberGfx);
  applyPrefs();
  syncModalUi();
  if (!prefs.tourDone && tourStep === 0 && (!els || els.backdrop.classList.contains("hidden"))) startTourStep1();
  else if (prefs.tourDone && tourStep === 1) { clearTourStep1(); tourStep = 0; }
}

export function initGfxSettings() {
  if (initialized) return;
  initialized = true;
  applyPrefs();
  window.openCyberGfxSettings = openModal;
  document.getElementById("btn-open-settings")?.addEventListener("click", openModal);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && tourStep !== 1) closeModal(); });
  onAppEvent("state", (st) => syncFromServer(st?.config));
  syncFromServer(state.config);
}
