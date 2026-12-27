(() => {
  if (window.top !== window.self || window.__AGY_CONFIRM_HUD__) return;
  window.__AGY_CONFIRM_HUD__ = true;
  const t = (...a) => (globalThis.__AGY_EXT_I18N__ ? globalThis.__AGY_EXT_I18N__.t(...a) : a[0]);

  const CFG_KEY = "accCfg", STATE_KEY = "accState";
  const DEF_CFG = { enabled: true, autoAllow: true, autoAllowDanger: false, autoContinue: true, soundMuted: false, hudPinned: false, hudPos: null };
  const DEF_STATE = { pending: {}, totalClicks: 0, logs: [], serverOnline: null, tabs: {} };
  let cfg = { ...DEF_CFG }, state = { ...DEF_STATE }, myTabId = null, dismissedCount = 0, prevPinned = false, cdTimer = null;
  const getTabState = () => (myTabId != null ? state.tabs?.[myTabId] : null);
  const syncCd = (on) => { if (on && !cdTimer) cdTimer = setInterval(render, 200); else if (!on && cdTimer) { clearInterval(cdTimer); cdTimer = null; } };
  const drop = () => { syncCd(false); host.remove(); };

  document.querySelectorAll("#agy-confirm-hud-host").forEach((el) => el.remove());
  const host = document.createElement("div");
  host.id = "agy-confirm-hud-host";
  host.hidden = true;
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>
    :host{all:initial;position:fixed;z-index:2147483645;right:16px;bottom:16px;font-family:-apple-system,"Segoe UI",sans-serif}
    :host([hidden]){display:none!important}
    .bar{width:262px;background:rgba(7,12,27,.92);color:#eef6ff;border:1px solid rgba(56,189,248,.42);border-radius:12px;box-shadow:0 10px 28px rgba(0,0,0,.55),0 0 18px rgba(56,189,248,.16);backdrop-filter:blur(8px);overflow:hidden}
    .hd{display:flex;align-items:center;gap:6px;padding:7px 9px;background:linear-gradient(90deg,rgba(15,23,48,.92),rgba(24,20,56,.88));cursor:grab;user-select:none;font-size:12px;font-weight:700}
    .hd:active{cursor:grabbing}.dot{width:8px;height:8px;border-radius:50%;background:#64748b;flex-shrink:0}
    .dot.on{background:#22d3ee;box-shadow:0 0 8px rgba(34,211,238,.7)}.dot.wait{background:#ef4444}.ttl{flex:1;white-space:nowrap}
    .st{font-size:10.5px;font-weight:600;color:#8ea7c7;white-space:nowrap;flex-shrink:0}.st.wait{color:#fca5a5}.dot.srv-off{background:#f59e0b}.st.srv-off{color:#fde68a}
    .x{border:0;background:0;color:#8ea7c7;cursor:pointer;font-size:14px;line-height:1;padding:0 2px}.x:hover{color:#fff}
    .bd{display:flex;gap:6px;padding:8px 9px}
    .tgl{flex:1;padding:5px 4px;border-radius:7px;border:1px solid rgba(56,189,248,.28);background:rgba(5,8,18,.68);color:#9fb8d4;font-size:11px;font-weight:600;cursor:pointer}
    .tgl.on{border-color:#22d3ee;background:rgba(34,211,238,.22);color:#cffafe}
    .tgl.warn.on{border-color:#fbbf24;background:rgba(251,191,36,.22);color:#fde68a}
    .tgl.cont.on{border-color:#818cf8;background:rgba(129,140,248,.24);color:#e0e7ff}
    .tgl:disabled{opacity:.42;cursor:not-allowed}
    @media(prefers-reduced-motion:reduce){.bar,.tgl{transition:none}}
  </style><div class="bar"><div class="hd" id="hd"><span class="dot" id="dot"></span><span class="ttl">Auto Confirm</span><span class="st" id="st"></span><button class="x" id="close" title="${t("ext.hud_unpin")}">×</button></div><div class="bd"><button class="tgl" id="bAllow">${t("ext.hud_btn_allow")}</button><button class="tgl warn" id="bDanger">${t("ext.hud_btn_danger")}</button><button class="tgl cont" id="bCont">${t("ext.hud_btn_cont")}</button></div></div>`;

  const $ = (id) => shadow.getElementById(id);
  const getPend = () => Object.values(state.pending || {}).filter((p) => p?.status === "MANUAL" || p?.status === "FAILED").length;
  const getAlerts = () => { const wf = getTabState()?.workflow; return getPend() + (wf?.phase === "failed" ? 1 : 0) + (wf?.phase === "done" ? 1 : 0) + (wf?.phase === "awaiting" ? 1 : 0); };
  const saveCfg = (patch) => {
    if (!chrome?.runtime?.id) { drop(); return; }
    cfg = { ...cfg, ...patch };
    prevPinned = Boolean(cfg.hudPinned);
    chrome.storage.local.set({ [CFG_KEY]: cfg }).catch(() => { if (!chrome?.runtime?.id) drop(); });
    render();
  };
  function applyPos(pos) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    const x = Math.max(8, Math.min(window.innerWidth - 270, pos.x));
    const y = Math.max(8, Math.min(window.innerHeight - 82, pos.y));
    host.style.left = `${x}px`; host.style.top = `${y}px`; host.style.right = "auto"; host.style.bottom = "auto";
  }
  function render() {
    if (!chrome?.runtime?.id) { drop(); return; }
    const pend = getPend(), ts = getTabState(), wf = ts?.workflow || null, aw = ts?.allowWait || null, now = Date.now();
    const wfFailed = wf?.phase === "failed", wfDone = wf?.phase === "done", wfAwait = wf?.phase === "awaiting", alerts = pend + (wfFailed ? 1 : 0) + (wfDone ? 1 : 0) + (wfAwait ? 1 : 0);
    if (alerts === 0) dismissedCount = 0;
    const shouldHide = !cfg.hudPinned && (cfg.enabled === false || alerts === 0 || alerts <= dismissedCount);
    host.hidden = shouldHide;
    host.style.display = shouldHide ? "none" : "";
    const on = cfg.enabled !== false && cfg.autoAllow !== false;
    const dot = $("dot"), st = $("st");
    let needTick = false;
    if (pend > 0) {
      dot.className = "dot wait"; st.className = "st wait"; st.textContent = t("ext.hud_pending_short", { count: pend });
      dot.title = st.title = t("ext.hud_pending_title", { count: pend });
    } else if (wfFailed) {
      dot.className = "dot wait"; st.className = "st wait"; st.textContent = t("ext.hud_err_short", { step: wf.step, total: wf.total });
      dot.title = st.title = wf.label || t("ext.hud_err_title");
    } else if (wfAwait) {
      dot.className = "dot srv-off"; st.className = "st srv-off"; st.textContent = t("ext.hud_await_short", { step: wf.step, total: wf.total });
      dot.title = st.title = wf.label || t("ext.hud_await_title");
    } else if (wfDone) {
      dot.className = "dot on"; st.className = "st"; st.textContent = `${wf.step}/${wf.total} ✓`;
      dot.title = st.title = wf.label || t("ext.hud_done_title");
    } else if (aw && aw.dueAt && now - aw.dueAt < 1200 && on) {
      const r = aw.stage === "retry";
      dot.className = `dot ${r ? "srv-off" : "on"}`; st.className = r ? "st srv-off" : "st";
      st.textContent = `${r ? t("ext.hud_retry_word") : t("ext.hud_click_word")} ${(Math.max(0, aw.dueAt - now) / 1000).toFixed(1)}s`;
      dot.title = st.title = t("ext.hud_auto_confirm_tip", { tool: aw.tool || "MCP" });
      needTick = aw.dueAt > now;
    } else if (state.serverOnline === false) {
      dot.className = "dot srv-off"; st.className = "st srv-off"; st.textContent = t("ext.hud_disconnected");
      dot.title = st.title = t("ext.hud_disconnected_tip");
    } else if (wf && (wf.phase === "waiting" || wf.phase === "retrying" || wf.phase === "sending" || wf.phase === "paused")) {
      const r = wf.phase === "retrying";
      dot.className = `dot ${r ? "srv-off" : wf.phase === "paused" ? "" : on ? "on" : ""}`;
      st.className = r ? "st srv-off" : "st";
      if (wf.phase === "waiting" && wf.dueAt) { st.textContent = `${wf.step}/${wf.total} · ${Math.max(0, Math.ceil((wf.dueAt - now) / 1000))}s`; needTick = wf.dueAt > now; }
      else if (r && wf.dueAt) { st.textContent = `${t("ext.hud_retry_word")} ${(Math.max(0, wf.dueAt - now) / 1000).toFixed(1)}s`; needTick = wf.dueAt > now; }
      else st.textContent = `${wf.step}/${wf.total} ${wf.phase === "paused" ? "⏸" : "▶"}`;
      dot.title = st.title = wf.label || "";
    } else if (on) {
      dot.className = "dot on"; st.className = "st"; st.textContent = t("ext.hud_on");
      dot.title = st.title = state.serverOnline === true ? t("ext.hud_on_online_tip") : t("ext.hud_on_checking_tip");
    } else {
      dot.className = "dot"; st.className = "st"; st.textContent = t("ext.hud_off");
      dot.title = st.title = "";
    }
    syncCd(!shouldHide && needTick);
    $("bAllow").className = `tgl ${cfg.autoAllow !== false ? "on" : ""}`;
    $("bAllow").disabled = cfg.enabled === false;
    $("bDanger").className = `tgl warn ${cfg.autoAllowDanger === true ? "on" : ""}`;
    $("bDanger").disabled = !on;
    $("bCont").className = `tgl cont ${cfg.autoContinue !== false ? "on" : ""}`;
    $("bCont").disabled = cfg.enabled === false;
    if (cfg.hudPos) applyPos(cfg.hudPos);
  }
  $("bAllow").onclick = () => saveCfg({ autoAllow: cfg.autoAllow === false });
  $("bDanger").onclick = () => saveCfg({ autoAllowDanger: cfg.autoAllowDanger !== true });
  $("bCont").onclick = () => saveCfg({ autoContinue: cfg.autoContinue === false });
  $("close").onclick = () => { dismissedCount = getAlerts(); saveCfg({ hudPinned: false }); };
  let drag = null;
  $("hd").onpointerdown = (e) => {
    if (e.target.closest("button")) return;
    const r = host.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    $("hd").setPointerCapture(e.pointerId);
  };
  $("hd").onpointermove = (e) => { if (drag) applyPos({ x: e.clientX - drag.dx, y: e.clientY - drag.dy }); };
  $("hd").onpointerup = () => {
    if (!drag) return; drag = null;
    const r = host.getBoundingClientRect();
    saveCfg({ hudPos: { x: Math.round(r.left), y: Math.round(r.top) } });
  };
  window.addEventListener("resize", () => { if (!host.hidden && cfg.hudPos) applyPos(cfg.hudPos); });
  chrome.storage?.onChanged?.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch[STATE_KEY]?.newValue) state = { ...DEF_STATE, ...ch[STATE_KEY].newValue };
    if (ch[CFG_KEY]?.newValue) {
      const nextCfg = { ...DEF_CFG, ...ch[CFG_KEY].newValue };
      if (prevPinned && !nextCfg.hudPinned) dismissedCount = getAlerts();
      cfg = nextCfg;
      prevPinned = Boolean(cfg.hudPinned);
    }
    render();
  });
  document.documentElement.appendChild(host);
  globalThis.__AGY_EXT_I18N__?.ready?.then(() => {
    $("close").title = t("ext.hud_unpin");
    $("bAllow").textContent = t("ext.hud_btn_allow");
    $("bDanger").textContent = t("ext.hud_btn_danger");
    $("bCont").textContent = t("ext.hud_btn_cont");
    render();
  });
  chrome.runtime.sendMessage({ type: "GET_TAB_ID" }).then((r) => { myTabId = r?.tabId ?? null; render(); }).catch(() => {});
  chrome.storage.local.get([CFG_KEY, STATE_KEY]).then((res) => {
    if (!chrome?.runtime?.id) { drop(); return; }
    if (res[CFG_KEY]) cfg = { ...DEF_CFG, ...res[CFG_KEY] };
    prevPinned = Boolean(cfg.hudPinned);
    if (res[STATE_KEY]) state = { ...DEF_STATE, ...res[STATE_KEY] };
    render();
  }).catch(() => drop());
})();
