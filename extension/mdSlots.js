(() => {
  "use strict";

  const listEl = document.getElementById("mdSlotsList");
  if (!listEl) return;
  const t = (...a) => (globalThis.__AGY_EXT_I18N__ ? globalThis.__AGY_EXT_I18N__.t(...a) : a[0]);

  const DEFAULT_SLOT1_NAME = "Kinh nghiệm - (Bản Chatbot MCP )Tiết kiệm tài nguyên Quota AI Agent.md";
  const STORAGE_KEY = "accMdSlots", SEEDED_KEY = "accMdSlotsSeededV1", DEF_SIG_KEY = "accMdDefaultSig";
  const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return `${s.length}:${(h >>> 0).toString(36)}`; };
  const SLOT_COUNT = 4, MAX_BYTES = 1048576, SVG_NS = "http://www.w3.org/2000/svg";
  const SWAP_ICON = "M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16M16 16h5v5";
  const DL_ICON = "M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2";
  const DEL_ICON = "M3 6h18M8 6V4h8v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6";

  let slots = new Array(SLOT_COUNT).fill(null), menuIdx = -1, attachBusy = false;
  const flashState = new Array(SLOT_COUNT).fill(null), flashTimers = new Array(SLOT_COUNT).fill(null);

  const normalizeSlots = (raw) => {
    const arr = Array.isArray(raw) ? raw.slice(0, SLOT_COUNT) : [];
    while (arr.length < SLOT_COUNT) arr.push(null);
    return arr;
  };

  function makeSvg(pathD, size = "13") {
    const svg = document.createElementNS(SVG_NS, "svg");
    const attrs = { viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
    Object.entries(attrs).forEach(([k, v]) => svg.setAttribute(k, v));
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", pathD);
    svg.appendChild(path);
    return svg;
  }

  function flash(idx, cls) {
    flashState[idx] = cls;
    const tile = listEl.children[idx];
    if (tile) { tile.classList.remove("is-ok", "is-err"); tile.classList.add(cls); }
    clearTimeout(flashTimers[idx]);
    flashTimers[idx] = setTimeout(() => {
      flashState[idx] = null;
      listEl.children[idx]?.classList.remove("is-ok", "is-err");
    }, 1200);
  }

  async function pickSlot(idx) {
    try {
      const res = await chrome.runtime.sendMessage({ type: "PICK_MD_SLOT", index: idx });
      if (res?.ok) flash(idx, "is-ok");
      else if (!res?.canceled) flash(idx, "is-err");
    } catch { flash(idx, "is-err"); }
  }

  function downloadSlot(slot) {
    if (!slot) return;
    const url = URL.createObjectURL(new Blob([String(slot.content ?? "")], { type: "text/markdown;charset=utf-8" }));
    const filename = String(slot.name || "file.md").replace(/[\\/:*?"<>|]+/g, "_");
    chrome.downloads.download({ url, filename, saveAs: false, conflictAction: "uniquify" });
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  const isGeminiUrl = (u = "") => /^https:\/\/gemini\.google\.com(\/|$)/i.test(u);
  async function resolveTargetGeminiTab() {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.id && !activeTab.discarded && isGeminiUrl(activeTab.url)) return activeTab;
    const winTabs = await chrome.tabs.query({ currentWindow: true, url: "https://gemini.google.com/*" });
    return winTabs.find((t) => t.active && !t.discarded) || winTabs.find((t) => !t.discarded) || winTabs[0] || null;
  }

  async function attachToGemini(idx, slot) {
    if (attachBusy) return;
    attachBusy = true;
    try {
      const targetTab = await resolveTargetGeminiTab();
      if (!targetTab?.id) { flash(idx, "is-err"); return; }
      const payload = { type: "ATTACH_MD_FILE", name: slot.name, content: slot.content };
      let res;
      try {
        res = await chrome.tabs.sendMessage(targetTab.id, payload);
      } catch {
        await chrome.scripting.executeScript({ target: { tabId: targetTab.id }, files: ["fileAttach.js"] });
        res = await chrome.tabs.sendMessage(targetTab.id, payload);
      }
      flash(idx, res?.ok ? "is-ok" : "is-err");
    } catch { flash(idx, "is-err"); } finally { attachBusy = false; }
  }

  async function handleDropFile(idx, file) {
    if (!file || !/\.md$/i.test(file.name) || file.size > MAX_BYTES) { flash(idx, "is-err"); return; }
    try {
      const content = await file.text();
      const size = file.size || new TextEncoder().encode(content).byteLength;
      if (size > MAX_BYTES) { flash(idx, "is-err"); return; }
      slots[idx] = { name: file.name, size, content, updatedAt: Date.now() };
      await chrome.storage.local.set({ [STORAGE_KEY]: slots, [SEEDED_KEY]: true });
      render(); flash(idx, "is-ok");
    } catch { flash(idx, "is-err"); }
  }

  async function clearSlot(idx) {
    try {
      const res = await chrome.storage.local.get(STORAGE_KEY);
      const next = normalizeSlots(res[STORAGE_KEY]);
      next[idx] = null;
      await chrome.storage.local.set({ [STORAGE_KEY]: next, [SEEDED_KEY]: true });
      flash(idx, "is-ok");
    } catch { flash(idx, "is-err"); }
  }

  function makeMenuItem(act, iconD, text, cls) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = `slot-ctx-item${cls ? ` ${cls}` : ""}`;
    btn.setAttribute("role", "menuitem"); btn.dataset.act = act;
    const label = document.createElement("span"); label.textContent = text;
    btn.append(makeSvg(iconD, "14"), label);
    btn.addEventListener("click", () => {
      const idx = menuIdx; hideMenu();
      if (idx < 0 || idx >= SLOT_COUNT) return;
      if (act === "swap") pickSlot(idx);
      else if (act === "dl") downloadSlot(slots[idx]);
      else if (act === "del") clearSlot(idx);
    });
    return { btn, label };
  }

  const menuEl = document.createElement("div");
  menuEl.id = "mdSlotMenu"; menuEl.className = "slot-ctx-menu"; menuEl.setAttribute("role", "menu"); menuEl.hidden = true;
  const miSwap = makeMenuItem("swap", SWAP_ICON, t("ext.md_pick_file"));
  const miDl = makeMenuItem("dl", DL_ICON, t("ext.md_download"));
  const miDel = makeMenuItem("del", DEL_ICON, t("ext.md_remove_file"), "is-danger");
  menuEl.append(miSwap.btn, miDl.btn, miDel.btn);
  document.body.appendChild(menuEl);

  function hideMenu() {
    if (menuIdx >= 0) listEl.children[menuIdx]?.classList.remove("is-menu-open");
    menuIdx = -1; menuEl.hidden = true;
  }

  function openMenu(idx, x, y) {
    hideMenu();
    const tile = listEl.children[idx];
    if (!tile) return;
    menuIdx = idx; tile.classList.add("is-menu-open");
    const hasFile = Boolean(slots[idx]?.name);
    miSwap.label.textContent = hasFile ? t("ext.md_replace_file") : t("ext.md_pick_file");
    miDl.btn.disabled = miDel.btn.disabled = !hasFile;
    if (x === 0 && y === 0) { const r = tile.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    menuEl.hidden = false;
    menuEl.style.left = `${Math.max(6, Math.min(x, window.innerWidth - menuEl.offsetWidth - 6))}px`;
    menuEl.style.top = `${Math.max(6, Math.min(y, window.innerHeight - menuEl.offsetHeight - 6))}px`;
  }

  function render() {
    hideMenu();
    listEl.innerHTML = "";
    slots.forEach((slot, idx) => {
      const num = idx + 1, hasFile = Boolean(slot?.name);
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `slot-tile${hasFile ? " is-filled" : ""}${flashState[idx] ? ` ${flashState[idx]}` : ""}`;
      tile.title = hasFile ? slot.name : t("ext.md_empty_slot_title", { num });
      tile.addEventListener("click", () => (hasFile ? attachToGemini(idx, slot) : pickSlot(idx)));
      tile.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); openMenu(idx, e.clientX, e.clientY); });

      const onDrag = (e) => { e.preventDefault(); e.stopPropagation(); tile.classList.add("is-dragover"); };
      tile.addEventListener("dragenter", onDrag);
      tile.addEventListener("dragover", onDrag);
      tile.addEventListener("dragleave", (e) => { if (!tile.contains(e.relatedTarget)) tile.classList.remove("is-dragover"); });
      tile.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); tile.classList.remove("is-dragover"); handleDropFile(idx, e.dataTransfer?.files?.[0]); });

      const nameSpan = document.createElement("span");
      nameSpan.className = "slot-name";
      nameSpan.textContent = hasFile ? slot.name.replace(/\.md$/i, "") : t("ext.md_empty_slot_label", { num });
      tile.appendChild(nameSpan);
      listEl.appendChild(tile);
    });
  }

  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => e.preventDefault());
  document.addEventListener("pointerdown", (e) => { if (!menuEl.hidden && !menuEl.contains(e.target)) hideMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menuEl.hidden) hideMenu(); });
  window.addEventListener("blur", hideMenu);
  window.addEventListener("resize", hideMenu);

  async function init() {
    await globalThis.__AGY_EXT_I18N__?.ready;
    miDl.label.textContent = t("ext.md_download"); miDel.label.textContent = t("ext.md_remove_file");
    const meta = globalThis.__AGY_EXT_I18N__?.getMeta?.() || {};
    const defName = meta.default_slot1_name || DEFAULT_SLOT1_NAME;
    const knownNames = Array.isArray(meta.known_default_slot1_names) ? meta.known_default_slot1_names : [DEFAULT_SLOT1_NAME];
    const res = await chrome.storage.local.get([STORAGE_KEY, SEEDED_KEY, DEF_SIG_KEY]);
    slots = normalizeSlots(res[STORAGE_KEY]);
    const needSeed = !res[SEEDED_KEY] && !slots[0], isDefSlot1 = Boolean(slots[0]?.name && knownNames.includes(slots[0].name));
    if (needSeed || isDefSlot1) {
      try {
        const r = await fetch(chrome.runtime.getURL("default-slot-1.md"));
        if (r.ok) {
          const content = await r.text(), sig = hashStr(content);
          if (needSeed || slots[0].name !== defName || (res[DEF_SIG_KEY] !== sig && slots[0].content !== content)) {
            const size = new TextEncoder().encode(content).byteLength;
            slots[0] = { name: defName, size, content, updatedAt: Date.now() };
            await chrome.storage.local.set({ [STORAGE_KEY]: slots, [SEEDED_KEY]: true, [DEF_SIG_KEY]: sig });
          } else if (res[DEF_SIG_KEY] !== sig) {
            await chrome.storage.local.set({ [DEF_SIG_KEY]: sig });
          }
        }
      } catch {}
    }
    render();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[STORAGE_KEY]) { slots = normalizeSlots(changes[STORAGE_KEY].newValue); render(); }
  });

  init();
})();
