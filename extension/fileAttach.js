(() => {
  "use strict";
  if (window.top !== window.self || window.__AGY_FILE_ATTACH__) return;
  window.__AGY_FILE_ATTACH__ = true;

  const PREVIEW_SEL = [
    "uploader-file-preview",
    "file-preview-chip",
    '[data-test-id*="file-preview"]',
    '[data-test-id*="attachment"]',
    ".file-preview-container",
    "xap-attachments-file-uploader img",
    'input-area-v2 [aria-label*="Xóa"]',
    'input-area-v2 [aria-label*="Loại bỏ"]',
    'input-area-v2 [aria-label*="Remove"]',
    'input-area-v2 [aria-label*="Delete"]',
    'uploader-file-preview button:has(mat-icon[fonticon="close"])',
    'xap-attachments-file-uploader button:has(mat-icon[fonticon="close"])',
    '[data-test-id*="remove-file"]'
  ].join(", ");

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let attaching = false;

  function getAreaText() {
    const area = document.querySelector("input-area-v2") || document.querySelector("xap-attachments-file-uploader");
    if (!area) return "";
    const clone = area.cloneNode(true);
    clone.querySelectorAll(".ql-editor, rich-textarea, [contenteditable]").forEach((n) => n.remove());
    return (clone.textContent || "").replace(/\s+/g, " ").toLowerCase();
  }

  const countHits = (txt, sub) => (sub ? txt.split(sub).length - 1 : 0);

  function snapState(probe) {
    const txt = getAreaText();
    return { previews: document.querySelectorAll(PREVIEW_SEL).length, hits: countHits(txt, probe), len: txt.length };
  }

  async function waitAttached(before, probe, timeoutMs = 650) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await wait(50);
      const cur = snapState(probe);
      if (cur.previews > before.previews) return true;
      if (probe.length >= 2 && cur.hits > before.hits) return true;
      if (probe.length === 1 && cur.len > before.len && cur.hits > before.hits) return true;
    }
    return false;
  }

  function makeTransfer(file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    return dt;
  }

  function findDropzone() {
    return (
      document.querySelector("[xapfileselectordropzone]") ||
      document.querySelector("xap-attachments-file-uploader") ||
      document.querySelector("input-area-v2") ||
      document.querySelector("main") ||
      document.body
    );
  }

  async function attachMarkdownFile(msg) {
    if (attaching) return { ok: true, skipped: true };
    attaching = true;
    try {
      const name = String(msg.name || "file.md");
      const file = new File([String(msg.content ?? "")], name, { type: "text/markdown;charset=utf-8" });
      const probe = name.replace(/\.md$/i, "").trim().slice(0, 6).toLowerCase();
      const editor =
        document.querySelector('input-area-v2 rich-textarea .ql-editor[contenteditable="true"]') ||
        document.querySelector('[contenteditable="true"]');
      if (editor) editor.focus();

      const before = snapState(probe);

      // Tầng 1: ClipboardEvent paste
      try {
        const pasteTarget = editor || document.activeElement || document.body;
        pasteTarget.dispatchEvent(
          new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: makeTransfer(file) })
        );
        if (await waitAttached(before, probe)) return { ok: true, method: "paste" };
      } catch {}

      // Tầng 2: <input type="file"> ẩn nếu có sẵn trong DOM
      try {
        const inp = Array.from(document.querySelectorAll('input[type="file"]')).find((el) => !el.disabled);
        if (inp) {
          inp.files = makeTransfer(file).files;
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          inp.dispatchEvent(new Event("change", { bubbles: true }));
          if (await waitAttached(before, probe)) return { ok: true, method: "input" };
        }
      } catch {}

      // Tầng 3: DragEvent vào dropzone thật của Gemini
      const zone = findDropzone();
      const opts = { bubbles: true, cancelable: true, dataTransfer: makeTransfer(file) };
      zone.dispatchEvent(new DragEvent("dragenter", opts));
      zone.dispatchEvent(new DragEvent("dragover", opts));
      zone.dispatchEvent(new DragEvent("drop", opts));
      await waitAttached(before, probe, 300);
      return { ok: true, method: "drop" };
    } finally {
      attaching = false;
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== "ATTACH_MD_FILE") return false;
    attachMarkdownFile(msg)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, reason: String(err?.message || err) }));
    return true;
  });
})();
