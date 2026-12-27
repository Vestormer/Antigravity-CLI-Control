import { activatePluginPane, getActiveTab, registerPluginHooks, selectCli } from "../../core/shellTabs.js";
import { t } from "../../core/i18n.js";

const PROBE_TIMEOUT_MS = 2500;
const $ = (s) => document.querySelector(s);
let plugins = [];
let probeSeq = 0;
const statusMap = new Map();
const frameMap = new Map();
const els = {};

function cacheEls() {
  Object.assign(els, {
    extBtn: $("#btn-plugin-external"), pluginTabs: $("#shell-plugin-tabs"),
    framesHost: $("#plugin-frames"), overlay: $("#plugin-overlay"), overlayMsg: $("#plugin-overlay-msg"),
  });
}

const monogramText = (p) => ((p && (p.badge || p.name)) || "PL").trim().slice(0, 2).toUpperCase() || "PL";

function createIconEl(p) {
  const mkMono = () => Object.assign(document.createElement("span"), { className: "shell-tab-monogram", textContent: monogramText(p) });
  if (!p?.icon) return mkMono();
  const img = Object.assign(document.createElement("img"), { className: "shell-tab-icon", src: p.icon, alt: "" });
  img.addEventListener("error", () => img.replaceWith(mkMono()), { once: true });
  return img;
}

function buildEmbedUrl(rawUrl, bust) {
  try {
    const u = new URL(rawUrl, location.origin);
    u.searchParams.set("embed", "cli-control");
    u.searchParams.set("theme", "dark");
    u.searchParams.set("backdrop", "galaxy-glass");
    if (bust) u.searchParams.set("_r", String(Date.now()));
    return u.toString();
  } catch { return rawUrl || ""; }
}

function setDotStatus(id, status) {
  statusMap.set(id, status);
  const btn = els.pluginTabs?.querySelector(`[data-plugin-id="${CSS.escape(id)}"]`);
  const dot = btn?.querySelector(".tab-dot");
  if (dot) dot.className = `tab-dot is-${status}`;
  if (status === "online" && btn) {
    const p = plugins.find((x) => x.id === id);
    const mono = btn.querySelector(".shell-tab-monogram");
    if (mono && p?.icon) mono.replaceWith(createIconEl(p));
  }
}

function syncPluginNav(mode, pluginId) {
  els.pluginTabs?.querySelectorAll(".shell-tab[data-plugin-id]").forEach((el) => {
    const on = mode === "plugin" && el.dataset.pluginId === pluginId;
    el.classList.toggle("is-active", on);
    el.setAttribute("aria-selected", String(on));
  });
}

function syncVisibleFrame() {
  const { mode, pluginId } = getActiveTab();
  for (const [id, frame] of frameMap.entries()) frame.classList.toggle("hidden", mode !== "plugin" || id !== pluginId);
}

function renderTabs() {
  if (!els.pluginTabs) return;
  const { mode, pluginId } = getActiveTab();
  els.pluginTabs.innerHTML = "";
  for (const p of plugins) {
    const btn = Object.assign(document.createElement("button"), {
      type: "button", role: "tab",
      className: "shell-tab" + (mode === "plugin" && p.id === pluginId ? " is-active" : ""),
    });
    btn.dataset.pluginId = p.id;
    const lbl = Object.assign(document.createElement("span"), { textContent: p.name || p.id });
    const dot = Object.assign(document.createElement("span"), { className: `tab-dot is-${statusMap.get(p.id) || p.status || "online"}` });
    btn.append(createIconEl(p), lbl, dot);
    btn.addEventListener("click", () => selectPlugin(p.id));
    els.pluginTabs.appendChild(btn);
  }
}

async function probeAllHealth() {
  try {
    const res = await fetch("/api/plugins/health", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data?.health && typeof data.health === "object") {
        for (const [id, h] of Object.entries(data.health)) setDotStatus(id, h?.ok ? "online" : "offline");
        return data.health;
      }
    }
  } catch {}
  return null;
}

async function probePlugin(p) {
  const health = await probeAllHealth();
  if (health && Object.prototype.hasOwnProperty.call(health, p.id)) return Boolean(health[p.id]?.ok);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try { await fetch(p.url, { mode: "no-cors", cache: "no-store", signal: ctrl.signal }); return true; }
  catch { return false; } finally { clearTimeout(timer); }
}

function getOrCreateFrame(p) {
  let frame = frameMap.get(p.id);
  if (!frame) {
    frame = Object.assign(document.createElement("iframe"), { className: "plugin-frame hidden", title: p.name || p.id });
    frame.dataset.pluginId = p.id;
    frameMap.set(p.id, frame);
    els.framesHost?.appendChild(frame);
  }
  return frame;
}

async function loadPluginFrame(p, bust) {
  try {
    const seq = ++probeSeq;
    const existing = frameMap.get(p.id);
    const curSrc = existing?.getAttribute("src");
    if (!bust && existing?.dataset.baseUrl === p.url && curSrc && curSrc !== "about:blank") {
      els.overlay?.classList.add("hidden");
      syncVisibleFrame();
      probePlugin(p).then((ok) => { if (seq === probeSeq) setDotStatus(p.id, ok ? "online" : "offline"); });
      return;
    }
    setDotStatus(p.id, "loading");
    const ok = await probePlugin(p);
    if (seq !== probeSeq || getActiveTab().pluginId !== p.id) return;
    if (ok) {
      setDotStatus(p.id, "online");
      els.overlay?.classList.add("hidden");
      const frame = getOrCreateFrame(p);
      frame.dataset.baseUrl = p.url; frame.src = buildEmbedUrl(p.url, bust);
      syncVisibleFrame();
    } else {
      setDotStatus(p.id, "offline"); existing?.classList.add("hidden");
      if (els.overlayMsg) els.overlayMsg.textContent = t("ui.plugin_offline_named", { name: p.name || p.id });
      if (els.extBtn) { els.extBtn.href = p.url; els.extBtn.classList.remove("hidden"); }
      els.overlay?.classList.remove("hidden");
    }
  } catch {}
}

function selectPlugin(id, bust = false) {
  const p = plugins.find((x) => x.id === id);
  if (!p) return selectCli();
  activatePluginPane(p.id);
  loadPluginFrame(p, bust);
}

function onLeave() { probeSeq++; syncVisibleFrame(); }

async function onReload(id) {
  const targetId = id || getActiveTab().pluginId;
  if (!targetId) return;
  await refreshPlugins();
  if (plugins.some((p) => p.id === targetId)) selectPlugin(targetId, true);
}

async function preloadOnlinePlugins() {
  try {
    const health = await probeAllHealth();
    if (!health) return;
    for (const p of plugins) {
      if (!health[p.id]?.ok) continue;
      const existing = frameMap.get(p.id);
      const curSrc = existing?.getAttribute("src");
      if (existing && existing.dataset.baseUrl === p.url && curSrc && curSrc !== "about:blank") continue;
      const frame = getOrCreateFrame(p);
      frame.dataset.baseUrl = p.url;
      frame.src = buildEmbedUrl(p.url, false);
    }
  } catch {}
}

export function setPlugins(payload) {
  try {
    const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.plugins) ? payload.plugins : []);
    plugins = list.filter((p) => p && p.id);
    const validIds = new Set(plugins.map((p) => p.id));
    for (const [id, frame] of frameMap.entries()) if (!validIds.has(id)) { frame.remove(); frameMap.delete(id); }
    for (const p of plugins) {
      const frame = frameMap.get(p.id);
      if (frame?.dataset.baseUrl && frame.dataset.baseUrl !== p.url) { frame.src = "about:blank"; delete frame.dataset.baseUrl; }
      if (p.status) statusMap.set(p.id, p.status);
    }
    renderTabs();
    const { mode, pluginId } = getActiveTab();
    syncPluginNav(mode, pluginId); preloadOnlinePlugins();
    if (pluginId) {
      const cur = plugins.find((p) => p.id === pluginId);
      if (!cur) return selectCli();
      const frame = frameMap.get(cur.id);
      loadPluginFrame(cur, Boolean(frame?.dataset.baseUrl && frame.dataset.baseUrl !== cur.url));
    }
  } catch {}
}

export async function refreshPlugins() {
  try {
    const res = await fetch("/api/plugins", { cache: "no-store" });
    if (res.ok) setPlugins(await res.json());
  } catch {}
}

export function initPluginsView() {
  try {
    cacheEls();
    registerPluginHooks({ onLeave, onReload, syncPluginNav });
    window.CLIPlugins = { setPlugins, selectPlugin, selectCli, refresh: refreshPlugins };
    refreshPlugins();
  } catch {}
}
