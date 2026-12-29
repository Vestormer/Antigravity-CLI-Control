importScripts("i18n.js"); const t = (...a) => globalThis.__AGY_EXT_I18N__.t(...a), getPhrase = () => globalThis.__AGY_EXT_I18N__.getMeta().continue_phrase || "Tiếp tục"; const CFG_KEY = "accCfg", STATE_KEY = "accState", MAX_LOGS = 20;
const LEGACY_KEYS = ["busRelayCfg", "busRelayState", "hudPrefs"];
const DEF_CFG = { enabled: true, autoAllow: true, autoAllowDanger: false, autoContinue: true, soundMuted: false, hudPinned: false, hudPos: null };
const PING_URL = "http://127.0.0.1:50101/api/ping", APP_ID = "antigravity-cli-control", APP_SIG = "A5G8K2M7X4", ALARM_NAME = "accSrvCheck";
const API_BASE = PING_URL.replace(/\/ping$/, ""), SFX_PLAY_URL = `${API_BASE}/sfx/play`, SFX_ALERT_URL = `${API_BASE}/sfx/alert`;
const getTab = (state, id) => (state.tabs[id] ||= { workflow: null, allowWait: null, lastWfSig: null });
const isGeminiUrl = (u = "") => /^https:\/\/gemini\.google\.com(\/|$)/i.test(u);

let chain = Promise.resolve(), lastCheckTs = 0, lastGeminiAt = 0, lastInstantPingAt = 0;
const queued = (fn) => (chain = chain.then(fn, fn));
const continueTimers = new Map(), rescanTimers = new Map();
const clearMapTimer = (m, id) => { if (id != null) { clearTimeout(m.get(id)); m.delete(id); return; } for (const t of m.values()) clearTimeout(t); m.clear(); };
const clearTabTimers = (id) => { clearMapTimer(continueTimers, id); clearMapTimer(rescanTimers, id); };
const setMapTimer = (m, id, ms, fn) => { clearMapTimer(m, id); m.set(id, setTimeout(() => { m.delete(id); fn(); }, ms)); };
const randMs = (min, span) => min + Math.floor(Math.random() * (span + 1));
const postSfx = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(2000) }).catch(() => {});
const keepTabAlive = (id) => { if (id > 0) chrome.tabs.update(id, { autoDiscardable: false }).catch(() => {}); };
const WF_CLEAR_PHASES = { WORKFLOW_DONE_ACK: ["done", "done_"], WORKFLOW_AWAIT_ACK: ["awaiting", "wait_"], WORKFLOW_SENDING_CLEAR: ["sending", null] };
const startAlertSfx = (cfg, key) => { if (cfg.enabled !== false && !cfg.soundMuted) postSfx(SFX_ALERT_URL, { action: "start", key: String(key) }); };
const clearAlertSfx = (key = null) => postSfx(SFX_ALERT_URL, { action: "clear", key: key != null ? String(key) : null });
const clearWfSfx = (id) => { clearAlertSfx(`wf_${id}`); clearAlertSfx(`done_${id}`); clearAlertSfx(`wait_${id}`); };
const playDoneSfx = (cfg, id) => { if (cfg.enabled !== false && !cfg.soundMuted) postSfx(SFX_PLAY_URL, { key: "done", repeat: 3, tag: `done_${id}` }); };
const playWaitSfx = (cfg, id) => { if (cfg.enabled !== false && !cfg.soundMuted) postSfx(SFX_PLAY_URL, { key: "alert12", repeat: 1, tag: `wait_${id}` }); };
const mkWf = (tabId, step, total, phase, label, dueAt = null) => ({ tabId, step, total, phase, label, dueAt, ts: Date.now() });
const enterAwaiting = (cfg, state, tabId, step, total, label, logTxt) => { getTab(state, tabId).workflow = mkWf(tabId, step, total, "awaiting", label); pushLog(state, "WAIT", logTxt, false); playWaitSfx(cfg, tabId); };
const saveState = (state) => chrome.storage.local.set({ [STATE_KEY]: state });
const sendTab = (id, msg) => chrome.tabs.sendMessage(id, msg).catch(() => null);
let bootChecked = false;
const freshState = () => ({ pending: {}, totalClicks: 0, logs: [], serverOnline: null, tabs: {} });
const resetSessionState = async () => { clearMapTimer(continueTimers); clearMapTimer(rescanTimers); clearAlertSfx(null); const s = freshState(); await saveState(s); return s; };
async function ensureFreshBoot() {
  if (bootChecked) return; bootChecked = true;
  if (!chrome.storage?.session) return;
  const ss = await chrome.storage.session.get("accBoot").catch(() => ({ accBoot: true }));
  if (ss?.accBoot) return;
  await chrome.storage.session.set({ accBoot: true }).catch(() => {});
  await resetSessionState();
}
async function loadData() {
  await globalThis.__AGY_EXT_I18N__.ready; await ensureFreshBoot(); const res = await chrome.storage.local.get([CFG_KEY, STATE_KEY]), raw = res[STATE_KEY] || {};
  return {
    cfg: { ...DEF_CFG, ...(res[CFG_KEY] || {}) },
    state: { pending: { ...(raw.pending || {}) }, totalClicks: Number(raw.totalClicks || 0), logs: Array.isArray(raw.logs) ? raw.logs.slice(0, MAX_LOGS) : [], serverOnline: typeof raw.serverOnline === "boolean" ? raw.serverOnline : null, tabs: raw.tabs && typeof raw.tabs === "object" ? { ...raw.tabs } : {} }
  };
}

function updateBadge(cfg, state) {
  if (cfg.enabled === false) { chrome.action.setBadgeText({ text: "" }); return; }
  const pend = Object.values(state.pending || {}).filter((p) => p?.status === "MANUAL" || p?.status === "FAILED").length;
  const wfs = Object.values(state.tabs || {}).map((t) => t?.workflow);
  const count = pend + wfs.filter((w) => w?.phase === "failed").length;
  if (count > 0) { chrome.action.setBadgeText({ text: count === 1 ? "?" : String(count) }); chrome.action.setBadgeBackgroundColor({ color: "#ef4444" }); return; }
  if (wfs.some((w) => w?.phase === "awaiting")) { chrome.action.setBadgeText({ text: "!" }); chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" }); return; }
  chrome.action.setBadgeText({ text: "" });
}
const pushLog = (state, status, tool, danger) => { state.logs = [{ ts: Date.now(), status, tool: String(tool || "MCP").slice(0, 40), danger: Boolean(danger) }, ...state.logs].slice(0, MAX_LOGS); };

const clearTabPending = (tabId) => {
  clearTabTimers(tabId); clearAlertSfx(tabId); clearWfSfx(tabId);
  return queued(async () => {
    const { cfg, state } = await loadData(); let dirty = false;
    if (state.pending[tabId]) { delete state.pending[tabId]; dirty = true; }
    if (state.tabs[tabId]) { delete state.tabs[tabId]; dirty = true; }
    if (dirty) { await saveState(state); updateBadge(cfg, state); }
  });
};

async function reinjectGeminiTabs() {
  try {
    for (const t of await chrome.tabs.query({ url: "https://gemini.google.com/*" }))
      if (t?.id && !t.discarded) { keepTabAlive(t.id); chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["i18n.js", "content.js", "autoContinue.js", "hud.js", "fileAttach.js"] }).catch(() => {}); }
  } catch {}
}

async function checkServer() {
  lastCheckTs = Date.now(); let online = false;
  try {
    const geminiOn = lastGeminiAt && Date.now() - lastGeminiAt < 45000 ? 1 : 0, ver = chrome.runtime.getManifest?.().version || "";
    const res = await fetch(`${PING_URL}?src=ext&gemini=${geminiOn}&v=${encodeURIComponent(ver)}`, { cache: "no-store", signal: AbortSignal.timeout(1500) });
    if (res.ok) { const d = await res.json(); online = d?.ok === true && d?.app === APP_ID && d?.sig === APP_SIG; }
  } catch {}
  await queued(async () => { const { state } = await loadData(); if (state.serverOnline !== online) { state.serverOnline = online; await saveState(state); } });
  return online;
}

const ensureAlarm = () => { try { chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 }); } catch {} };

async function failContinue(tabId, step, total, attempt, reason) {
  await queued(async () => {
    const { cfg, state } = await loadData();
    if (cfg.enabled === false || cfg.autoContinue === false) return;
    const nextStep = Math.min(total, Number(step) + 1), tab = getTab(state, tabId);
    if (attempt === 1) {
      const ms = randMs(1000, 500); tab.workflow = mkWf(tabId, step, total, "retrying", t("ext.bg_retry_send", { phrase: getPhrase(), next: nextStep, total }), Date.now() + ms);
      await saveState(state); setMapTimer(continueTimers, tabId, ms, () => runContinueAttempt(tabId, step, total, 2)); return;
    }
    tab.workflow = mkWf(tabId, step, total, "failed", reason || t("ext.bg_fail_send_default"));
    pushLog(state, "FAILED", t("ext.bg_fail_log", { step, total, next: nextStep }), false); startAlertSfx(cfg, `wf_${tabId}`); await saveState(state); updateBadge(cfg, state);
  });
}

function runContinueAttempt(tabId, step, total, attempt) {
  queued(async () => {
    const { cfg, state } = await loadData(), tab = getTab(state, tabId);
    if (cfg.enabled === false || cfg.autoContinue === false) { tab.workflow = mkWf(tabId, step, total, "paused", t("ext.bg_auto_cont_off")); await saveState(state); return; }
    if (state.pending[tabId]) { tab.workflow = mkWf(tabId, step, total, "paused", t("ext.bg_wait_manual")); await saveState(state); return; }
    const fill = await sendTab(tabId, { type: "FILL_CONTINUE", isRetry: attempt > 1 });
    if (fill?.skipAlert) { tab.workflow = mkWf(tabId, step, total, "paused", fill.reason || t("ext.bg_paused_auto")); await saveState(state); return; }
    if (!fill?.ready) { failContinue(tabId, step, total, attempt, fill?.reason || t("ext.bg_fill_err")); return; }
    setMapTimer(continueTimers, tabId, 180, async () => {
      const clk = await sendTab(tabId, { type: "CLICK_CONTINUE", hard: attempt > 1 });
      if (clk?.skipAlert) { queued(async () => { const { state: s } = await loadData(); getTab(s, tabId).workflow = mkWf(tabId, step, total, "paused", clk.reason || t("ext.bg_paused")); await saveState(s); }); return; }
      if (!clk?.clicked) { failContinue(tabId, step, total, attempt, clk?.reason || t("ext.bg_click_send_err")); return; }
      setMapTimer(continueTimers, tabId, 500, async () => {
        const ver = await sendTab(tabId, { type: "VERIFY_CONTINUE", prevTurns: fill.prevTurns });
        if (ver?.sent === true) {
          clearAlertSfx(`wf_${tabId}`);
          queued(async () => {
            const { cfg: c, state: s } = await loadData();
            const nextStep = Math.min(total, Number(step) + 1), logTxt = t("ext.bg_step_transition", { step, total, next: nextStep });
            getTab(s, tabId).workflow = mkWf(tabId, step, total, "sending", t("ext.bg_sent_continue", { phrase: getPhrase(), detail: logTxt }));
            s.totalClicks += 1; pushLog(s, "CONTINUE", logTxt, false); await saveState(s); updateBadge(c, s);
          });
        } else failContinue(tabId, step, total, attempt, t("ext.bg_send_missed"));
      });
    });
  });
}

chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); queued(async () => { await chrome.storage.local.remove(LEGACY_KEYS); const { cfg, state } = await loadData(); await chrome.storage.local.set({ [CFG_KEY]: cfg, [STATE_KEY]: state }); updateBadge(cfg, state); await reinjectGeminiTabs(); }).finally(() => checkServer()); });
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); queued(async () => { bootChecked = true; await chrome.storage?.session?.set?.({ accBoot: true }).catch(() => {}); const state = await resetSessionState(); const { cfg } = await loadData(); updateBadge(cfg, state); }).finally(() => checkServer()); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm?.name === ALARM_NAME) checkServer(); });
chrome.tabs.onActivated.addListener(({ tabId }) => { if (Date.now() - lastCheckTs >= 5000) chrome.tabs.get(tabId).then((t) => { if (isGeminiUrl(t?.url)) checkServer(); }).catch(() => {}); });
chrome.storage.onChanged.addListener((ch, area) => {
  const nc = area === "local" ? ch[CFG_KEY]?.newValue : null; if (!nc) return;
  if (nc.soundMuted === true || nc.enabled === false) clearAlertSfx(null);
  if (nc.enabled === false || nc.autoContinue === false) clearMapTimer(continueTimers);
  queued(async () => {
    const { cfg, state } = await loadData();
    if (nc.enabled === false) {
      let dirty = false;
      for (const tab of Object.values(state.tabs)) if (tab?.allowWait) { tab.allowWait = null; dirty = true; }
      if (dirty) await saveState(state);
    }
    updateBadge(cfg, state);
  });
});
chrome.tabs.onRemoved.addListener((tabId) => { clearTabPending(tabId); });
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.discarded === true || (info.url !== undefined && !isGeminiUrl(info.url))) clearTabPending(tabId); });

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender?.tab?.id;
  if (msg?.type === "GET_TAB_ID") { sendResponse({ tabId: tabId ?? null }); return false; }
  if (msg?.type === "APPROVAL_EVENT" && tabId) {
    keepTabAlive(tabId);
    queued(async () => {
      const { cfg, state } = await loadData();
      const status = msg.status, tool = String(msg.tool || "MCP").slice(0, 40), danger = Boolean(msg.danger);
      if (status !== "PENDING" && state.tabs[tabId]?.allowWait) state.tabs[tabId].allowWait = null;
      if (status === "CLICKED") { delete state.pending[tabId]; clearMapTimer(rescanTimers, tabId); clearAlertSfx(tabId); state.totalClicks += 1; pushLog(state, "CLICKED", tool, danger); }
      else if (status === "MANUAL" || status === "FAILED") {
        const prev = state.pending[tabId], changed = !prev || prev.status !== status || prev.tool !== tool || Boolean(prev.danger) !== danger;
        state.pending[tabId] = { tabId, title: sender.tab.title || "Gemini", tool, danger, status, ts: Date.now() };
        if (changed) { pushLog(state, status, tool, danger); startAlertSfx(cfg, tabId); }
      } else if (status === "PENDING" || status === "CLEAR") { delete state.pending[tabId]; clearAlertSfx(tabId); }
      await saveState(state); updateBadge(cfg, state); sendResponse({ ok: true });
    }); return true;
  }
  if (msg?.type === "CLEAR_ALERT" && tabId) {
    clearMapTimer(rescanTimers, tabId); clearAlertSfx(tabId); clearAlertSfx(`wf_${tabId}`); clearAlertSfx(`wait_${tabId}`);
    queued(async () => { const { cfg, state } = await loadData(); delete state.pending[tabId]; if (state.tabs[tabId]?.allowWait) state.tabs[tabId].allowWait = null; await saveState(state); updateBadge(cfg, state); sendResponse({ ok: true }); }); return true;
  }
  if (msg?.type === "SCHEDULE_RESCAN" && tabId) {
    const ms = Math.max(150, Math.min(2000, Number(msg.delayMs) || 450));
    if (msg.stage === "wait" || msg.stage === "retry") { const tool = String(msg.tool || "MCP").slice(0, 40); queued(async () => { const { state } = await loadData(); getTab(state, tabId).allowWait = { tabId, tool, stage: msg.stage, dueAt: Date.now() + ms, ts: Date.now() }; await saveState(state); }); }
    setMapTimer(rescanTimers, tabId, ms, () => { sendTab(tabId, { type: "TRIGGER_SCAN" }); }); sendResponse({ ok: true }); return false;
  }
  if (msg?.type === "WORKFLOW_STEP" && tabId) {
    keepTabAlive(tabId); const { step, total, kind, sig } = msg;
    queued(async () => {
      const { cfg, state } = await loadData(), tab = getTab(state, tabId);
      const wfKey = sig ? `${tabId}|${sig}` : null;
      if (wfKey && tab.lastWfSig === wfKey) { sendResponse({ ok: true, dup: true }); return; }
      tab.lastWfSig = wfKey; clearMapTimer(continueTimers, tabId); clearWfSfx(tabId);
      const tot = Math.max(1, Number(total) || 1), doneStep = Math.max(0, Math.min(tot, Number(step) || 0));
      if (kind === "done") { tab.workflow = mkWf(tabId, doneStep, tot, "done", t("ext.bg_done_banner", { step: doneStep, total: tot })); pushLog(state, "DONE", t("ext.bg_done_log", { step: doneStep, total: tot }), false); playDoneSfx(cfg, tabId); }
      else if (kind === "await") enterAwaiting(cfg, state, tabId, doneStep, tot, t("ext.bg_await_banner", { step: doneStep, total: tot }), t("ext.bg_await_log", { step: doneStep, total: tot }));
      else if (kind === "next") {
        const nextStep = Math.min(tot, doneStep + 1);
        if (cfg.enabled === false || cfg.autoContinue === false) tab.workflow = mkWf(tabId, doneStep, tot, "paused", t("ext.bg_auto_cont_off"));
        else if (state.pending[tabId]) tab.workflow = mkWf(tabId, doneStep, tot, "paused", t("ext.bg_wait_manual"));
        else { const ms = randMs(10000, 5000); tab.workflow = mkWf(tabId, doneStep, tot, "waiting", t("ext.bg_step_transition", { step: doneStep, total: tot, next: nextStep }), Date.now() + ms); setMapTimer(continueTimers, tabId, ms, () => runContinueAttempt(tabId, doneStep, tot, 1)); }
      }
      await saveState(state); updateBadge(cfg, state); sendResponse({ ok: true });
    }); return true;
  }
  const wfClr = WF_CLEAR_PHASES[msg?.type];
  if (wfClr && tabId) {
    if (wfClr[1]) clearAlertSfx(`${wfClr[1]}${tabId}`);
    queued(async () => { const { cfg, state } = await loadData(), tab = state.tabs[tabId]; if (tab?.workflow?.phase === wfClr[0]) { tab.workflow = null; await saveState(state); updateBadge(cfg, state); } sendResponse({ ok: true }); }); return true;
  }
  if (msg?.type === "WORKFLOW_AWAIT_USER" && tabId) {
    queued(async () => {
      const { cfg, state } = await loadData(), wf = state.tabs[tabId]?.workflow;
      if (wf?.phase === "sending") { enterAwaiting(cfg, state, tabId, wf.step, wf.total, t("ext.bg_await_banner", { step: wf.step, total: wf.total }), t("ext.bg_await_after_log", { step: wf.step, total: wf.total })); await saveState(state); updateBadge(cfg, state); }
      sendResponse({ ok: true });
    }); return true;
  }
  if (msg?.type === "WORKFLOW_USER_ACTIVITY" && tabId) {
    clearMapTimer(continueTimers, tabId); clearAlertSfx(`wf_${tabId}`); clearAlertSfx(`wait_${tabId}`);
    queued(async () => { const { cfg, state } = await loadData(), tab = state.tabs[tabId]; if (tab?.workflow && tab.workflow.phase !== "sending" && tab.workflow.phase !== "done") { tab.workflow = null; await saveState(state); updateBadge(cfg, state); } sendResponse({ ok: true }); }); return true;
  }
  if (msg?.type === "FOCUS_TAB") {
    const id = Number(msg.tabId); if (!Number.isFinite(id) || id <= 0) { sendResponse({ ok: false }); return false; }
    chrome.tabs.update(id, { active: true }).then((t) => (t?.windowId ? chrome.windows.update(t.windowId, { focused: true }) : null)).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false })); return true;
  }
  if (msg?.type === "EXT_GEMINI_ALIVE") { keepTabAlive(tabId); const now = Date.now(); lastGeminiAt = now; if (now - lastInstantPingAt >= 3000) { lastInstantPingAt = now; checkServer(); } sendResponse({ ok: true }); return false; }
  if (msg?.type === "PING_SERVER") { checkServer().then((serverOnline) => sendResponse({ ok: true, serverOnline })); return true; }
  if (msg?.type === "RELOAD_CONN") { Promise.all([checkServer(), reinjectGeminiTabs()]).then(([serverOnline]) => sendResponse({ ok: true, serverOnline })); return true; }
  if (msg?.type === "PICK_MD_SLOT") {
    const idx = Number(msg.index);
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) { sendResponse({ ok: false, error: t("ext.bg_invalid_slot") }); return false; }
    fetch(`${API_BASE}/ext/pick-md`, { method: "POST", signal: AbortSignal.timeout(125000) }).then((r) => r.json()).then(async (d) => {
      if (d?.ok && d.name) {
        const res = await chrome.storage.local.get("accMdSlots"), slots = Array.isArray(res.accMdSlots) ? res.accMdSlots.slice(0, 4) : [];
        while (slots.length < 4) slots.push(null);
        slots[idx] = { name: d.name, size: Number(d.size || 0), content: String(d.content ?? ""), updatedAt: Date.now() };
        await chrome.storage.local.set({ accMdSlots: slots, accMdSlotsSeededV1: true }); sendResponse({ ok: true, name: d.name });
      } else sendResponse(d?.canceled ? { ok: false, canceled: true } : { ok: false, error: d?.error || t("ext.bg_local_server_err") });
    }).catch(() => sendResponse({ ok: false, error: t("ext.bg_local_server_err") }));
    return true;
  }
  if (msg?.type === "CLEAR_LOGS") { queued(async () => { const { state } = await loadData(); state.logs = []; state.totalClicks = 0; await saveState(state); sendResponse({ ok: true }); }); return true; }
  return false;
});