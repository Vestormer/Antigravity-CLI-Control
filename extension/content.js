(() => {
  if (window.top !== window.self || window.__AGY_ACC_CONTENT__) return;
  window.__AGY_ACC_CONTENT__ = true;

  const CFG_KEY = "accCfg";
  const DEF_CFG = { enabled: true, autoAllow: true, autoAllowDanger: false };
  const APPROVAL_ALLOW_RE = /^(Cho phép|Cho phép một lần|Luôn cho phép|Allow|Allow once|Always allow|Permitir|Permitir una vez|Permitir siempre|Siempre permitir|Autoriser|Autoriser une fois|Toujours autoriser|Zulassen|Einmal zulassen|Immer zulassen|Consenti|Consenti una volta|Consenti sempre|Toestaan|Eenmalig toestaan|Altijd toestaan|Разрешить|Разрешить один раз|Всегда разрешать|Дозволити|Zezwól|Povolit|Tillåt|Tillad|Salli|İzin ver|Her zaman izin ver|許可|1回許可|常に許可|허용|한 번 허용|항상 허용|允许|允许一次|始终允许|允許|允許一次|始終允許|السماح|السماح مرة واحدة|السماح دائماً|อนุญาต|อนุญาตครั้งนี้|อนุญาตเสมอ|Izinkan|Izinkan sekali|Selalu izinkan|Benarkan|अनुमति दें)$/i;
  const APPROVAL_ALWAYS_RE = /^(Luôn cho phép|Always allow|Permitir siempre|Toujours autoriser|Immer zulassen|Consenti sempre|Altijd toestaan|Всегда разрешать|Siempre permitir|常に許可|항상 허용|始终允许|始終允許|السماح دائماً|อนุญาตเสมอ|Selalu izinkan|Her zaman izin ver)$/i;
  const APPROVAL_DENY_RE = /^(Không cho phép|Từ chối|Deny|Don't allow|Cancel|No permitir|Rechazar|Cancelar|Refuser|Annuler|Ablehnen|Nicht zulassen|Abbrechen|Rifiuta|Annulla|Weigeren|Annuleren|Отклонить|Запретить|Отмена|Відхилити|Скасувати|Odrzuć|Anuluj|Odmítnout|Zrušit|Avbryt|Neka|Avslå|Peruuta|Estä|Reddet|İptal|拒否|許可しない|キャンセル|거부|취소|拒绝|不允许|取消|拒絕|不允許|رفض|إلغاء|ปฏิเสธ|ยกเลิก|Tolak|Batal|अस्वीकार)$/i;
  const CONTEXT_RE = /Antigravity CLI Control|Cho phép Gemini sử dụng|Let Gemini use|\bagy[\s_-]*(?:plan|run|sessions[\s_-]*(?:list|clean)|usage)\b/i;
  const DANGER_TOOL_RE = /\bagy[\s_-]*(run|sessions[\s_-]*clean)\b/i;
  const TOOL_NAME_RE = /(?:Cho phép Gemini sử dụng|Let Gemini use)\s+(?:["“]([^"”]+)["”]|([^?\n\r]+?)(?:\s+(?:từ|from)\b|[?\n\r]|$))|Tool:\s*([^\n\r]+)|\b(agy[\s_-]*(?:plan|run|sessions[\s_-]*(?:list|clean)|usage))\b/i;

  const btnTxt = (b) => (b?.innerText || b?.textContent || "").trim();
  const isAllowed = (c, a) => c.enabled !== false && c.autoAllow !== false && (!a.danger || c.autoAllowDanger === true);
  const randClickMs = () => 1000 + Math.floor(Math.random() * 501);

  let cfg = { ...DEF_CFG }, lastKey = "IDLE", scanQueued = false;
  let observer = null, pollTimer = null, aliveTimer = null;
  let didClickSig = null, lastClickedAppr = null;
  const clickState = new Map(), failedAppr = new Set();

  const stopAll = () => {
    if (observer) { observer.disconnect(); observer = null; }
    clearInterval(pollTimer); clearInterval(aliveTimer);
    pollTimer = aliveTimer = null;
  };

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden";
  }

  function isBtnClickable(b) {
    if (!isVisible(b) || b.disabled === true || b.hasAttribute("disabled") || b.getAttribute("aria-disabled") === "true") return false;
    if (b.closest("[disabled], [aria-disabled='true'], .mat-mdc-button-disabled, .mdc-button--disabled")) return false;
    const cs = getComputedStyle(b);
    return cs.pointerEvents !== "none" && parseFloat(cs.opacity || "1") > 0.05;
  }

  function detectApprovalPrompt() {
    for (const b of document.querySelectorAll("button")) {
      if (!isBtnClickable(b) || b.closest("pre, code, blockquote") || !APPROVAL_ALLOW_RE.test(btnTxt(b))) continue;
      let el = b.parentElement;
      for (let i = 0; i < 10 && el; i++, el = el.parentElement) {
        if (el.closest("pre, code, blockquote")) break;
        const txt = el.innerText || "";
        if (el.tagName === "MAIN" || el === document.body || txt.length >= 25000) break;
        if (!CONTEXT_RE.test(txt)) continue;
        const btns = Array.from(el.querySelectorAll("button")).filter((x) => isBtnClickable(x) && !x.closest("pre, code, blockquote"));
        if (!btns.some((d) => d !== b && APPROVAL_DENY_RE.test(btnTxt(d)))) continue;
        const allowBtns = btns.filter((x) => APPROVAL_ALLOW_RE.test(btnTxt(x)));
        const pick = allowBtns.find((x) => APPROVAL_ALWAYS_RE.test(btnTxt(x))) || allowBtns[0] || b;
        const tm = txt.match(TOOL_NAME_RE);
        const tool = (tm?.[1] || tm?.[2] || tm?.[3] || tm?.[4] || "MCP").trim().slice(0, 40);
        const sig = `${tool}|${txt.slice(0, 40).replace(/\s+/g, " ").trim()}`;
        return { tool, danger: DANGER_TOOL_RE.test(`${tool} ${txt}`), sig, btn: pick };
      }
    }
    return null;
  }

  window.__AGY_HAS_APPROVAL__ = () => Boolean(detectApprovalPrompt());

  function clickAllowBtn(btn, hard) {
    if (!btn || !btn.isConnected) return;
    try { btn.scrollIntoView({ block: "center" }); btn.focus({ preventScroll: true }); } catch {}
    if (hard) {
      const r = btn.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, buttons: 1 };
      for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
        const Ev = t.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
        try { btn.dispatchEvent(new Ev(t, opts)); } catch {}
      }
    }
    btn.click();
  }

  function requestWake(delayMs, appr, stage) {
    if (!chrome?.runtime?.id) { stopAll(); return; }
    try {
      chrome.runtime.sendMessage({ type: "SCHEDULE_RESCAN", delayMs, tool: appr?.tool || "MCP", stage })?.catch?.(() => {});
    } catch { stopAll(); }
  }

  function emitEvent(status, appr) {
    if (!chrome?.runtime?.id) { stopAll(); return; }
    if (status === "CLEAR") {
      if (lastKey === "IDLE") return;
      const skipSend = lastKey.startsWith("CLICKED|");
      lastKey = "IDLE";
      if (skipSend) return;
    } else {
      const key = `${status}|${appr?.sig || ""}`;
      if (key === lastKey) return;
      lastKey = key;
    }
    const payload = { type: "APPROVAL_EVENT", status };
    if (appr) { payload.tool = appr.tool; payload.danger = Boolean(appr.danger); }
    try { chrome.runtime.sendMessage(payload)?.catch?.(() => {}); } catch { stopAll(); }
  }

  function scan() {
    if (!chrome?.runtime?.id) { stopAll(); return; }
    if (cfg.enabled === false) { clickState.clear(); failedAppr.clear(); didClickSig = lastClickedAppr = null; emitEvent("CLEAR"); return; }
    const appr = detectApprovalPrompt();
    if (!appr) {
      clickState.clear(); failedAppr.clear();
      if (didClickSig) { const clicked = lastClickedAppr; didClickSig = lastClickedAppr = null; emitEvent("CLICKED", clicked); }
      else emitEvent("CLEAR");
      return;
    }
    if (!isAllowed(cfg, appr)) { clickState.delete(appr.sig); emitEvent("MANUAL", appr); return; }
    if (failedAppr.has(appr.sig)) { emitEvent("FAILED", appr); return; }
    const st = clickState.get(appr.sig);
    if (!st) {
      clickState.set(appr.sig, { stage: "wait", ready: false });
      emitEvent("PENDING", appr);
      requestWake(randClickMs(), appr, "wait");
      return;
    }
    if (!st.ready) return;
    if (st.stage === "wait") {
      clickAllowBtn(appr.btn, false);
      didClickSig = appr.sig;
      lastClickedAppr = { tool: appr.tool, danger: appr.danger, sig: appr.sig };
      st.stage = "verify1"; st.ready = false; requestWake(350, appr, "verify");
    } else if (st.stage === "verify1") {
      st.stage = "retry1"; st.ready = false; requestWake(randClickMs(), appr, "retry");
    } else if (st.stage === "retry1") {
      clickAllowBtn(appr.btn, true);
      st.stage = "verify2"; st.ready = false; requestWake(450, appr, "verify");
    } else { clickState.delete(appr.sig); failedAppr.add(appr.sig); emitEvent("FAILED", appr); }
  }

  const scheduleScan = () => {
    if (scanQueued) return;
    scanQueued = true;
    queueMicrotask(() => { scanQueued = false; scan(); });
  };

  async function readCfg() {
    try { cfg = { ...DEF_CFG, ...((await chrome.storage.local.get(CFG_KEY))?.[CFG_KEY] || {}) }; }
    catch { stopAll(); }
    return cfg;
  }

  chrome.runtime?.onMessage?.addListener((msg) => {
    if (msg?.type !== "TRIGGER_SCAN") return;
    for (const st of clickState.values()) st.ready = true;
    scan();
  });

  chrome.storage?.onChanged?.addListener((ch, area) => {
    if (area !== "local" || !ch[CFG_KEY]?.newValue) return;
    cfg = { ...DEF_CFG, ...ch[CFG_KEY].newValue };
    scheduleScan();
  });

  document.addEventListener("click", (e) => {
    const b = e.target?.closest?.("button");
    if (!b) return;
    const t = btnTxt(b);
    if (APPROVAL_ALLOW_RE.test(t) || APPROVAL_DENY_RE.test(t)) {
      if (e.isTrusted) {
        clickState.clear(); failedAppr.clear();
        try { chrome.runtime.sendMessage({ type: "CLEAR_ALERT" })?.catch?.(() => {}); } catch {}
      }
      setTimeout(scan, 400);
    }
  }, { passive: true, capture: true });

  const sendAlive = () => {
    if (!chrome?.runtime?.id) { stopAll(); return; }
    try { chrome.runtime.sendMessage({ type: "EXT_GEMINI_ALIVE" })?.catch?.(() => {}); } catch {}
  };
  aliveTimer = setInterval(sendAlive, 5000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sendAlive(); });
  sendAlive();

  readCfg().then(() => {
    if (!chrome?.runtime?.id) return;
    observer = new MutationObserver(scheduleScan);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "aria-disabled", "class", "hidden"] });
    pollTimer = setInterval(scan, 5000);
    scan();
  });
})();
