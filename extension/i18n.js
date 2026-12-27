(() => {
  if (globalThis.__AGY_EXT_I18N__) return;
  let data = { schema_version: 1, locale: "vi", meta: {}, ext: {} };

  function lookup(obj, key) {
    const parts = String(key || "").split(".");
    let cur = obj;
    for (const p of parts) {
      if (!cur || typeof cur !== "object" || !(p in cur)) return undefined;
      cur = cur[p];
    }
    return typeof cur === "string" ? cur : undefined;
  }

  function fmt(tpl, vars) {
    if (!vars || typeof tpl !== "string") return tpl;
    return tpl.replace(/\{([a-z0-9_]+)\}/gi, (m, k) => (k in vars ? String(vars[k]) : m));
  }

  function t(key, vars, fallback) {
    if (typeof vars === "string" && fallback === undefined) {
      fallback = vars;
      vars = null;
    }
    const raw = lookup(data, key) ?? lookup(data.ext, key);
    const out = raw !== undefined ? raw : (fallback !== undefined ? fallback : String(key));
    return fmt(out, vars);
  }

  function applyDom(root = typeof document !== "undefined" ? document : null) {
    if (!root || !root.querySelectorAll) return;
    if (root.documentElement && data.locale) root.documentElement.lang = data.locale;
    for (const el of root.querySelectorAll("[data-i18n]")) {
      const v = lookup(data, el.getAttribute("data-i18n")) ?? lookup(data.ext, el.getAttribute("data-i18n"));
      if (v !== undefined) el.textContent = v;
    }
    for (const el of root.querySelectorAll("[data-i18n-title]")) {
      const v = lookup(data, el.getAttribute("data-i18n-title")) ?? lookup(data.ext, el.getAttribute("data-i18n-title"));
      if (v !== undefined) el.setAttribute("title", v);
    }
    for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
      const v = lookup(data, el.getAttribute("data-i18n-placeholder")) ?? lookup(data.ext, el.getAttribute("data-i18n-placeholder"));
      if (v !== undefined) el.setAttribute("placeholder", v);
    }
  }

  const ready = (async () => {
    try {
      const url = chrome.runtime.getURL("i18n/lang.json");
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json === "object") data = json;
      }
    } catch { /* fallback */ }
    return data;
  })();

  globalThis.__AGY_EXT_I18N__ = {
    ready,
    t,
    applyDom,
    getData: () => data,
    getMeta: () => data.meta || {},
    getLocale: () => data.locale || "vi",
  };
})();
