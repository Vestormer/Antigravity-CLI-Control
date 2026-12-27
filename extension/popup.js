const t = (...a) => globalThis.__AGY_EXT_I18N__.t(...a), getPhrase = () => globalThis.__AGY_EXT_I18N__.getMeta().continue_phrase || "Tiếp tục";
const CFG_KEY = "accCfg", STATE_KEY = "accState";
const DEF_CFG = { enabled: true, autoAllow: true, autoAllowDanger: false, autoContinue: true, soundMuted: false, hudPinned: false, hudPos: null };
const DEF_STATE = { pending: {}, totalClicks: 0, logs: [], serverOnline: null, tabs: {} };
const getStatusMap = () => ({
  CLICKED: { cls: "clicked", text: t("ext.pop_st_clicked") },
  MANUAL: { cls: "manual", text: t("ext.pop_st_manual") },
  FAILED: { cls: "failed", text: t("ext.pop_st_failed") },
  CONTINUE: { cls: "continue", text: t("ext.pop_st_continue") },
  WAIT: { cls: "manual", text: t("ext.pop_st_wait") },
  DONE: { cls: "done", text: t("ext.pop_st_done") }
});
const $ = (id) => document.getElementById(id);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtTime = (ts) => new Date(ts || Date.now()).toLocaleTimeString("vi-VN", { hour12: false });
let cfg = { ...DEF_CFG }, state = { ...DEF_STATE }, activeTabId = null, cdTimer = null;
const getActiveTab = () => { const tabs = state.tabs || {}; return (activeTabId != null && tabs[activeTabId]) || Object.values(tabs).find((t) => t?.allowWait || t?.workflow) || null; };

function syncCdTimer(active) {
  if (active && !cdTimer) cdTimer = setInterval(renderCountdowns, 200);
  else if (!active && cdTimer) { clearInterval(cdTimer); cdTimer = null; }
}

function renderCountdowns() {
  const now = Date.now();
  let needTick = false;

  const ts = getActiveTab(), aw = ts?.allowWait, awCard = $("allowCard");
  if (aw && aw.dueAt && now - aw.dueAt < 1500 && cfg.enabled !== false) {
    const rem = Math.max(0, aw.dueAt - now);
    awCard.hidden = false;
    awCard.className = "card card-allow" + (aw.stage === "retry" ? " is-retry" : "");
    $("allowTitle").textContent = aw.stage === "retry" ? t("ext.pop_allow_retry") : t("ext.pop_allow_soon");
    $("allowCd").textContent = `${(rem / 1000).toFixed(1)}s`;
    $("allowLabel").textContent = t("ext.hud_auto_confirm_tip", { tool: aw.tool || "MCP" });
    if (rem > 0) needTick = true;
  } else awCard.hidden = true;

  const wf = ts?.workflow, wfCard = $("workflowCard");
  if (!wf || !wf.total) {
    wfCard.hidden = true;
  } else {
    const pct = Math.max(0, Math.min(100, Math.round((Number(wf.step || 0) / Number(wf.total || 1)) * 100)));
    wfCard.hidden = false;
    wfCard.className = "card card-wf" + (wf.phase === "done" ? " is-done" : wf.phase === "failed" ? " is-failed" : (wf.phase === "paused" || wf.phase === "awaiting") ? " is-paused" : "");
    $("wfTitle").textContent = wf.phase === "done" ? t("ext.pop_wf_done") : wf.phase === "failed" ? t("ext.pop_wf_failed") : wf.phase === "awaiting" ? t("ext.pop_wf_awaiting") : wf.phase === "paused" ? t("ext.pop_wf_paused") : wf.phase === "retrying" ? t("ext.pop_wf_retrying") : t("ext.pop_wf_running");
    $("wfStep").textContent = wf.phase === "done" ? t("ext.bg_done_log", { step: wf.step, total: wf.total }) : t("ext.ac_step_done_label", { step: wf.step, total: wf.total });
    $("wfFill").style.width = pct + "%";
    if ((wf.phase === "waiting" || wf.phase === "retrying") && wf.dueAt) {
      const rem = Math.max(0, wf.dueAt - now);
      $("wfLabel").textContent = wf.phase === "retrying"
        ? t("ext.pop_wf_retry_in", { sec: (rem / 1000).toFixed(1) })
        : (wf.label ? t("ext.pop_wf_label_in", { label: wf.label, sec: Math.ceil(rem / 1000) }) : t("ext.pop_wf_send_in", { sec: Math.ceil(rem / 1000), phrase: getPhrase() }));
      if (rem > 0) needTick = true;
    } else $("wfLabel").textContent = wf.label || "";
  }
  syncCdTimer(needTick);
}

function render() {
  const on = cfg.enabled !== false, allow = cfg.autoAllow !== false;
  $("enabledToggle").checked = on;
  $("autoAllowToggle").checked = allow;
  $("autoAllowToggle").disabled = !on;
  $("autoAllowDangerToggle").checked = cfg.autoAllowDanger === true;
  $("autoAllowDangerToggle").disabled = !on || !allow;
  $("dangerRow").classList.toggle("is-disabled", !on || !allow);
  $("autoContinueToggle").checked = cfg.autoContinue !== false;
  $("autoContinueToggle").disabled = !on;
  $("continueRow").classList.toggle("is-disabled", !on);
  const pinned = Boolean(cfg.hudPinned);
  $("pinHudBtn").setAttribute("aria-pressed", String(pinned));
  $("pinHudBtn").textContent = t("ext.pop_pin_btn");
  $("pinHudBtn").title = pinned ? t("ext.pop_pinned_tip") : t("ext.pop_unpinned_tip");
  $("muteBtn").setAttribute("aria-pressed", String(!cfg.soundMuted));
  $("muteBtn").textContent = cfg.soundMuted ? "🔕" : "🔔";
  $("muteBtn").title = cfg.soundMuted ? t("ext.pop_sound_off") : t("ext.pop_sound_on");
  const srvDot = $("srvDot");
  if (state.serverOnline === true) { srvDot.className = "srv-dot online"; srvDot.title = t("ext.pop_srv_online"); }
  else if (state.serverOnline === false) { srvDot.className = "srv-dot offline"; srvDot.title = t("ext.pop_srv_offline"); }
  else { srvDot.className = "srv-dot"; srvDot.title = t("ext.pop_srv_checking"); }

  renderCountdowns();

  const pend = Object.values(state.pending || {}).filter((p) => p?.status === "MANUAL" || p?.status === "FAILED");
  $("pendingCard").hidden = pend.length === 0;
  $("pendingCount").textContent = String(pend.length);
  const statusMap = getStatusMap();
  $("pendingList").innerHTML = pend.map((p) => {
    const st = statusMap[p.status] || statusMap.MANUAL;
    const dTag = p.danger ? t("ext.pop_danger_tag") : "";
    return `<li class="pending-item"><div class="item-meta"><span class="item-tool">${esc(p.tool || "MCP")}</span><span class="item-status">${esc(st.text + dTag)}</span></div><button class="btn-open" type="button" data-tab="${Number(p.tabId)}">${esc(t("ext.pop_open_tab"))}</button></li>`;
  }).join("");

  $("clicksBadge").textContent = t("ext.pop_clicks_count", { count: Number(state.totalClicks || 0) });
  const logs = Array.isArray(state.logs) ? state.logs : [];
  $("logsList").innerHTML = logs.length
    ? logs.map((l) => {
        const st = statusMap[l.status] || { cls: "manual", text: l.status };
        return `<li class="log-item"><span class="log-time">${esc(fmtTime(l.ts))}</span><span class="log-tag ${st.cls}">${esc(st.text)}</span><span class="log-tool">${esc(l.tool || "MCP")}</span></li>`;
      }).join("")
    : `<li class="empty">${esc(t("ext.pop_logs_empty"))}</li>`;
}

async function saveCfg(patch) { cfg = { ...cfg, ...patch }; await chrome.storage.local.set({ [CFG_KEY]: cfg }); render(); }
$("enabledToggle").addEventListener("change", (e) => saveCfg({ enabled: e.target.checked }));
$("autoAllowToggle").addEventListener("change", (e) => saveCfg({ autoAllow: e.target.checked }));
$("autoAllowDangerToggle").addEventListener("change", (e) => saveCfg({ autoAllowDanger: e.target.checked }));
$("autoContinueToggle").addEventListener("change", (e) => saveCfg({ autoContinue: e.target.checked }));
$("pinHudBtn").addEventListener("click", () => saveCfg({ hudPinned: !cfg.hudPinned }));
$("muteBtn").addEventListener("click", () => saveCfg({ soundMuted: !cfg.soundMuted }));
$("reloadConnBtn").addEventListener("click", async () => {
  const btn = $("reloadConnBtn");
  btn.classList.add("is-busy"); btn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: "RELOAD_CONN" });
    if (typeof res?.serverOnline === "boolean") { state.serverOnline = res.serverOnline; render(); }
  } catch {} finally { btn.classList.remove("is-busy"); btn.disabled = false; }
});
$("clearLogsBtn").addEventListener("click", () => chrome.runtime.sendMessage({ type: "CLEAR_LOGS" }).catch(() => {}));
$("pendingList").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (btn) chrome.runtime.sendMessage({ type: "FOCUS_TAB", tabId: Number(btn.dataset.tab) }).catch(() => {});
});
window.addEventListener("unload", () => syncCdTimer(false));
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch[CFG_KEY]?.newValue) cfg = { ...DEF_CFG, ...ch[CFG_KEY].newValue };
  if (ch[STATE_KEY]?.newValue) state = { ...DEF_STATE, ...ch[STATE_KEY].newValue };
  render();
});
globalThis.__AGY_EXT_I18N__.ready.then(() => {
  globalThis.__AGY_EXT_I18N__.applyDom(document);
  chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => { activeTabId = tab?.id ?? null; render(); }).catch(() => {});
  chrome.storage.local.get([CFG_KEY, STATE_KEY]).then((res) => {
    if (res[CFG_KEY]) cfg = { ...DEF_CFG, ...res[CFG_KEY] };
    if (res[STATE_KEY]) state = { ...DEF_STATE, ...res[STATE_KEY] };
    render();
    chrome.runtime.sendMessage({ type: "PING_SERVER" }).then((r) => {
      if (typeof r?.serverOnline === "boolean" && state.serverOnline !== r.serverOnline) { state.serverOnline = r.serverOnline; render(); }
    }).catch(() => {});
  });
});
