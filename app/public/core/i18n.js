const state = {
  locale: "vi",
  data: { ui: {}, cyber: {} },
  loaded: false,
};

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

export function t(key, vars, fallback) {
  if (typeof vars === "string" && fallback === undefined) {
    fallback = vars;
    vars = null;
  }
  const raw = lookup(state.data, key);
  const out = raw !== undefined ? raw : (fallback !== undefined ? fallback : String(key));
  return fmt(out, vars);
}

export function getLocale() {
  return state.locale;
}

export function applyI18nDom(root = document) {
  if (!root || !root.querySelectorAll) return;
  for (const el of root.querySelectorAll("[data-i18n]")) {
    const val = lookup(state.data, el.getAttribute("data-i18n"));
    if (val !== undefined) el.textContent = val;
  }
  for (const el of root.querySelectorAll("[data-i18n-html]")) {
    const val = lookup(state.data, el.getAttribute("data-i18n-html"));
    if (val !== undefined) el.innerHTML = val;
  }
  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
    const val = lookup(state.data, el.getAttribute("data-i18n-placeholder"));
    if (val !== undefined) el.setAttribute("placeholder", val);
  }
  for (const el of root.querySelectorAll("[data-i18n-title]")) {
    const val = lookup(state.data, el.getAttribute("data-i18n-title"));
    if (val !== undefined) el.setAttribute("title", val);
  }
  for (const el of root.querySelectorAll("[data-i18n-aria]")) {
    const val = lookup(state.data, el.getAttribute("data-i18n-aria"));
    if (val !== undefined) el.setAttribute("aria-label", val);
  }
}

export async function initI18n() {
  try {
    const res = await fetch("/api/i18n", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json === "object") {
        state.data = json;
        state.locale = json.locale || "vi";
        state.loaded = true;
      }
    }
  } catch { /* fallback to built-in strings */ }
  document.documentElement.lang = state.locale;
  const pageTitle = lookup(state.data, "ui.page_title");
  if (pageTitle) document.title = pageTitle;
  applyI18nDom(document);
  window.dispatchEvent(new CustomEvent("agy-i18n-ready", { detail: { locale: state.locale } }));
  return state.data;
}

window.__AGY_T__ = t;
window.__AGY_I18N__ = { t, getLocale, applyI18nDom, initI18n };
