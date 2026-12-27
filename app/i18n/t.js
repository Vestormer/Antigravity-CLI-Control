import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LANG_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "lang.json");
let cache = { mtimeMs: -1, data: { schema_version: 1, locale: "vi", name: "Tiếng Việt", backend: {}, ui: {}, cyber: {}, ps: {} } };

function loadData() {
  try {
    const st = fs.statSync(LANG_PATH);
    if (st.mtimeMs !== cache.mtimeMs) {
      const parsed = JSON.parse(fs.readFileSync(LANG_PATH, "utf8"));
      if (parsed && typeof parsed === "object") cache = { mtimeMs: st.mtimeMs, data: parsed };
    }
  } catch { /* keep last good bundle */ }
  return cache.data;
}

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

export function getLocaleBundle() {
  return loadData();
}

export function t(key, vars, fallback) {
  if (typeof vars === "string" && fallback === undefined) {
    fallback = vars;
    vars = null;
  }
  const raw = lookup(loadData(), key);
  const out = raw !== undefined ? raw : (fallback !== undefined ? fallback : String(key));
  return fmt(out, vars);
}
