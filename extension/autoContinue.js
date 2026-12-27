(() => {
  if (window.top !== window.self || window.__AGY_AUTO_CONTINUE__) return;
  window.__AGY_AUTO_CONTINUE__ = true;
  const t = (...a) => (globalThis.__AGY_EXT_I18N__ ? globalThis.__AGY_EXT_I18N__.t(...a) : a[0]), getPhrase = () => globalThis.__AGY_EXT_I18N__?.getMeta?.().continue_phrase || "Tiếp tục";
  const STATE_KEY = "accState";
  const STEP_RE = /^\s*(?:[▸▶►▹‣•*-]\s*)?(?:Tiến độ tự động|Auto-Progress):\s*(\d+)\s*\/\s*(\d+)\s*[—–-]\s*(Tiếp tục|Chờ lệnh|Hoàn thành|Continue|Awaiting command|Awaiting input|Completed)\s*$/gim;
  const STOP_BTN_SEL = 'input-area-v2 button[aria-label*="Dừng"], input-area-v2 button[aria-label*="Stop"], input-area-v2 button[data-test-id*="stop"], input-area-v2 button.stop-button, input-area-v2 button:has(mat-icon[fonticon="stop"]), input-area-v2 button:has(mat-icon[data-mat-icon-name="stop"])';
  const FOOTER_BTN_SEL = 'copy-button button, button[data-test-id*="copy"], button[aria-label*="Sao chép"], button[aria-label*="Copy"], button[aria-label*="Câu trả lời tốt"], button[aria-label*="Good response"], button[mattooltip*="Sao chép"], button[mattooltip*="Copy"], button:has(mat-icon[fonticon="content_copy"]), button:has(mat-icon[fonticon="thumb_up"]), message-actions copy-button button';
  const EDITOR_SEL = 'input-area-v2 rich-textarea .ql-editor[contenteditable="true"]';
  const SEND_BTN_SEL = 'input-area-v2 button[aria-label="Gửi tin nhắn"], input-area-v2 button[aria-label="Send message"], input-area-v2 button.send-button, input-area-v2 button[data-test-id*="send"], input-area-v2 button:has(mat-icon[fonticon="send"]), input-area-v2 button:has(mat-icon[data-mat-icon-name="send"])';

  const handledSigs = new Set(), handledEls = new WeakMap();
  let observer = null, checkTimer = null, pollTimer = null, myTabId = null, activeTurnBase = null, donePending = false, awaitPending = false, sendingPending = false, sentTurnBase = null, armed = false, lastPath = location.pathname, lastSubmitAt = 0;
  const arm = () => { armed = true; lastSubmitAt = Date.now(); };
  const tabWf = (s) => (myTabId != null ? s?.tabs?.[myTabId]?.workflow : null);
  const syncPhase = (wf) => { const ph = wf?.phase; donePending = ph === "done"; awaitPending = ph === "awaiting"; sendingPending = ph === "sending"; };

  const stopAll = () => {
    if (observer) { observer.disconnect(); observer = null; }
    clearTimeout(checkTimer); checkTimer = null;
    clearInterval(pollTimer); pollTimer = null;
  };
  const getEditor = () => document.querySelector(EDITOR_SEL);
  const stripZero = (s = "") => String(s).replace(/[\u200B\uFEFF\u00A0\s]+/g, "");
  const isEditorEmpty = (ce) => !ce || ce.classList.contains("ql-blank") || !stripZero(ce.innerText);
  const isContinueText = (ce) => { const s = (ce?.innerText || "").replace(/[\u200B\uFEFF\u00A0\s]+/g, " ").trim().toLowerCase(); return s === "tiếp tục" || s === "continue"; };
  const getSendBtn = () => [...document.querySelectorAll(SEND_BTN_SEL)].find((b) => !b.matches(STOP_BTN_SEL) && b.getBoundingClientRect().width > 0) || document.querySelector(SEND_BTN_SEL);
  const getTurnsCount = () => document.querySelectorAll("user-query, model-response").length;
  const isGenerating = () => [...document.querySelectorAll(STOP_BTN_SEL)].some((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });

  function clickSendBtn(btn, hard) {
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

  function rememberSig(sig, el) {
    handledSigs.add(sig);
    if (el) handledEls.set(el, sig);
    while (handledSigs.size > 50) handledSigs.delete(handledSigs.values().next().value);
  }

  function getFinishedLastModel() {
    const turns = document.querySelectorAll("user-query, model-response");
    if (!turns.length) return null;
    const last = turns[turns.length - 1];
    if (last.tagName !== "MODEL-RESPONSE") return null;
    if (isGenerating()) return null;
    if (!last.querySelector(FOOTER_BTN_SEL)) return null;
    return { el: last, turnCount: turns.length };
  }

  function extractStep(modelEl, turnCount) {
    const msgs = [...modelEl.querySelectorAll("message-content")].filter((n) => !n.closest("model-thoughts"));
    const nodes = msgs.length ? msgs : [modelEl];
    let clean = "";
    for (const src of nodes) {
      const clone = src.cloneNode(true);
      clone.querySelectorAll("model-thoughts, pre, code, blockquote").forEach((n) => n.remove());
      clone.querySelectorAll("p, div, li, br, hr, h1, h2, h3, h4, h5, h6").forEach((n) => { n.before("\n"); n.after("\n"); });
      clean += "\n" + (clone.textContent || "");
    }
    clean = clean.replace(/[\u200B\uFEFF]/g, "");
    const matches = [...clean.matchAll(STEP_RE)];
    if (!matches.length) return null;
    const m = matches[matches.length - 1];
    const step = Number(m[1]), total = Number(m[2]), action = m[3];
    if (!Number.isFinite(step) || !Number.isFinite(total) || total <= 0 || step < 0 || step > total) return null;
    const sig = `${location.pathname}|${turnCount}|${step}/${total}|${action.toLowerCase()}`;
    return { step, total, action, sig };
  }

  function checkDoneAck() {
    if ((!donePending && !awaitPending) || !chrome?.runtime?.id) return;
    const ce = getEditor();
    if (!ce || !(document.activeElement === ce || ce.contains(document.activeElement))) return;
    if (isEditorEmpty(ce)) return;
    const type = donePending ? "WORKFLOW_DONE_ACK" : "WORKFLOW_AWAIT_ACK";
    donePending = false;
    awaitPending = false;
    activeTurnBase = null;
    try { chrome.runtime.sendMessage({ type })?.catch?.(() => {}); } catch {}
  }

  function checkProgress() {
    if (!chrome?.runtime?.id) { stopAll(); return; }
    if (location.pathname !== lastPath) {
      const keep = isGenerating() || (Date.now() - lastSubmitAt < 8000 && /\/app\/?$/i.test(lastPath));
      lastPath = location.pathname;
      if (!keep) { armed = false; sentTurnBase = null; activeTurnBase = null; }
    }
    if (isGenerating() || window.__AGY_HAS_APPROVAL__?.()) armed = true;
    if (activeTurnBase !== null && (getTurnsCount() > activeTurnBase || isGenerating())) {
      activeTurnBase = null;
      awaitPending = false;
      try { chrome.runtime.sendMessage({ type: "WORKFLOW_USER_ACTIVITY" })?.catch?.(() => {}); } catch {}
    }
    const last = getFinishedLastModel();
    if (!last) return;
    const info = extractStep(last.el, last.turnCount);
    if (!info) {
      if (sentTurnBase !== null) {
        if (last.turnCount > sentTurnBase && !window.__AGY_HAS_APPROVAL__?.()) {
          sentTurnBase = null;
          sendingPending = false;
          const awaitSig = `await|${location.pathname}|${last.turnCount}`;
          if (!handledSigs.has(awaitSig) && handledEls.get(last.el) !== awaitSig) {
            rememberSig(awaitSig, last.el);
            awaitPending = true;
            activeTurnBase = last.turnCount;
            try { chrome.runtime.sendMessage({ type: "WORKFLOW_AWAIT_USER", turnCount: last.turnCount })?.catch?.(() => {}); } catch {}
          }
        }
      } else if (sendingPending && !window.__AGY_HAS_APPROVAL__?.()) {
        sendingPending = false;
        try { chrome.runtime.sendMessage({ type: "WORKFLOW_SENDING_CLEAR" })?.catch?.(() => {}); } catch {}
      }
      return;
    }
    sentTurnBase = null;
    if (handledSigs.has(info.sig) || handledEls.get(last.el) === info.sig) {
      if (sentTurnBase === null && sendingPending) {
        sendingPending = false;
        try { chrome.runtime.sendMessage({ type: "WORKFLOW_SENDING_CLEAR" })?.catch?.(() => {}); } catch {}
      }
      return;
    }
    if (window.__AGY_HAS_APPROVAL__?.()) return;
    if (!armed) { rememberSig(info.sig, last.el); if (sendingPending) { sendingPending = false; try { chrome.runtime.sendMessage({ type: "WORKFLOW_SENDING_CLEAR" })?.catch?.(() => {}); } catch {} } return; }
    rememberSig(info.sig, last.el);
    const kind = /Chờ lệnh|Awaiting/i.test(info.action) ? "await" : (/Hoàn thành|Completed/i.test(info.action) || info.step >= info.total ? "done" : "next");
    activeTurnBase = kind === "done" ? null : last.turnCount;
    donePending = kind === "done";
    awaitPending = kind === "await";
    sendingPending = false;
    const label = kind === "done" ? t("ext.ac_done_label", { step: info.step, total: info.total }) : kind === "await" ? t("ext.ac_await_label", { step: info.step, total: info.total }) : t("ext.ac_step_done_label", { step: info.step, total: info.total });
    try {
      chrome.runtime.sendMessage({ type: "WORKFLOW_STEP", step: info.step, total: info.total, kind, sig: info.sig, label })?.catch?.(() => {});
    } catch { stopAll(); }
  }

  const scheduleCheck = () => {
    if (checkTimer) return;
    checkTimer = setTimeout(() => { checkTimer = null; checkProgress(); }, 150);
  };

  chrome.runtime?.onMessage?.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "FILL_CONTINUE") {
      if (window.__AGY_HAS_APPROVAL__?.()) { sendResponse({ ok: true, ready: false, skipAlert: true, reason: t("ext.ac_err_approval_open") }); return false; }
      const last = getFinishedLastModel();
      if (!last) { sendResponse({ ok: true, ready: false, reason: t("ext.ac_err_not_finished") }); return false; }
      const ce = getEditor();
      if (!ce) { sendResponse({ ok: true, ready: false, reason: t("ext.ac_err_no_input") }); return false; }
      const empty = isEditorEmpty(ce), ownRetry = Boolean(msg.isRetry) && isContinueText(ce);
      if (!empty && !ownRetry) { sendResponse({ ok: true, ready: false, skipAlert: true, reason: t("ext.ac_err_user_typing") }); return false; }
      if (!ownRetry) {
        const phrase = getPhrase(); ce.focus();
        document.execCommand("selectAll", false, null);
        document.execCommand("insertText", false, phrase);
        ce.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: phrase }));
      }
      sendResponse({ ok: true, ready: true, prevTurns: last.turnCount });
      return false;
    }
    if (msg?.type === "CLICK_CONTINUE") {
      if (window.__AGY_HAS_APPROVAL__?.()) { sendResponse({ ok: true, clicked: false, skipAlert: true, reason: t("ext.ac_err_approval_open") }); return false; }
      const btn = getSendBtn();
      if (!btn || btn.disabled || btn.getAttribute("aria-disabled") === "true") { sendResponse({ ok: true, clicked: false, reason: t("ext.ac_err_no_send_btn") }); return false; }
      activeTurnBase = null;
      clickSendBtn(btn, Boolean(msg.hard));
      sendResponse({ ok: true, clicked: true });
      return false;
    }
    if (msg?.type === "VERIFY_CONTINUE") {
      const sent = Boolean(isGenerating()) || getTurnsCount() > Number(msg.prevTurns || 0) || isEditorEmpty(getEditor());
      if (sent) { sentTurnBase = Number(msg.prevTurns || 0); arm(); }
      if (!sent) activeTurnBase = Number(msg.prevTurns || 0);
      sendResponse({ ok: true, sent });
      return false;
    }
    return false;
  });

  chrome.storage?.onChanged?.addListener((ch, area) => {
    if (area === "local" && ch[STATE_KEY]?.newValue) syncPhase(tabWf(ch[STATE_KEY].newValue));
  });

  function init() {
    if (!chrome?.runtime?.id) return;
    const last = getFinishedLastModel();
    if (last) {
      const info = extractStep(last.el, last.turnCount);
      if (info) rememberSig(info.sig, last.el);
    }
    Promise.all([
      chrome.runtime.sendMessage({ type: "GET_TAB_ID" }).catch(() => null),
      chrome.storage.local.get(STATE_KEY).catch(() => null)
    ]).then(([idRes, r]) => {
      myTabId = idRes?.tabId ?? null;
      syncPhase(tabWf(r?.[STATE_KEY]));
      if (awaitPending && activeTurnBase === null) {
        const cur = getFinishedLastModel();
        if (cur) activeTurnBase = cur.turnCount;
      }
    }).catch(() => {});
    if (isGenerating() || window.__AGY_HAS_APPROVAL__?.()) armed = true;
    for (const ev of ["input", "keyup"]) document.addEventListener(ev, checkDoneAck, { capture: true, passive: true });
    document.addEventListener("click", (e) => { if (e.target?.closest?.(SEND_BTN_SEL)) arm(); }, { capture: true, passive: true });
    document.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && getEditor()?.contains(e.target)) arm(); }, { capture: true, passive: true });
    observer = new MutationObserver(scheduleCheck);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled", "aria-disabled", "class", "hidden"] });
    pollTimer = setInterval(() => { if (!document.hidden) checkProgress(); }, 2000);
  }

  init();
})();