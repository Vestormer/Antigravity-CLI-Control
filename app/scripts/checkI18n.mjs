import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT_DIR = path.resolve(APP_DIR, "..");
const strict = process.argv.includes("--strict");
const cmpIdx = process.argv.indexOf("--compare");
const cmpApp = cmpIdx > -1 ? process.argv[cmpIdx + 1] : null;
const cmpExt = cmpIdx > -1 ? process.argv[cmpIdx + 2] : null;

const KEY_RE = /^[a-z0-9_]+$/;
const PLACEHOLDER_RE = /\{([a-z0-9_]+)\}/gi;
const errors = [];

function flattenKeys(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (!KEY_RE.test(k)) errors.push(`Invalid key name (must be lowercase snake_case): ${prefix}${k}`);
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flattenKeys(v, full, out);
    else if (typeof v === "string") out[full] = v;
  }
  return out;
}

function getVars(str) {
  return [...new Set([...String(str).matchAll(PLACEHOLDER_RE)].map((m) => m[1]))].sort().join(",");
}

function loadFlat(filePath, skipMeta = true) {
  const json = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const clone = { ...json };
  delete clone.schema_version;
  delete clone.locale;
  delete clone.name;
  if (skipMeta) delete clone.meta;
  return flattenKeys(clone);
}

const appLangPath = path.join(APP_DIR, "i18n", "lang.json");
const extLangPath = path.join(ROOT_DIR, "extension", "i18n", "lang.json");
const appFlat = loadFlat(appLangPath);
const extFlat = loadFlat(extLangPath);

function compareMaps(label, baseMap, otherMap) {
  for (const k of Object.keys(baseMap)) {
    if (!(k in otherMap)) errors.push(`[${label}] Missing key in target: ${k}`);
    else if (getVars(baseMap[k]) !== getVars(otherMap[k])) {
      errors.push(`[${label}] Placeholder mismatch for ${k}: (${getVars(baseMap[k])}) vs (${getVars(otherMap[k])})`);
    }
  }
  for (const k of Object.keys(otherMap)) {
    if (!(k in baseMap)) errors.push(`[${label}] Extra key in target: ${k}`);
  }
}

if (cmpApp && cmpExt) {
  compareMaps("app", appFlat, loadFlat(cmpApp));
  compareMaps("ext", extFlat, loadFlat(cmpExt));
}

function walk(dir, exts, list = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "data", "Backup", "i18n"].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, exts, list);
    else if (exts.some((e) => ent.name.endsWith(e))) list.push(full);
  }
  return list;
}

const codeFiles = [
  ...walk(APP_DIR, [".js", ".mjs", ".html", ".ps1"]),
  ...walk(path.join(ROOT_DIR, "extension"), [".js", ".html"]),
];

const usedApp = new Set();
const usedExt = new Set();
for (const file of codeFiles) {
  const rel = path.relative(ROOT_DIR, file).replace(/\\/g, "/");
  const isExt = rel.startsWith("extension/");
  const isPs = rel.endsWith(".ps1");
  const txt = fs.readFileSync(file, "utf8");
  const patterns = isPs
    ? [/\bT\s+["']([a-z0-9_]+)["']/g]
    : [/\b(?:__AGY_T__|__AGY_EXT_I18N__\.t|t)\(\s*["']([a-z0-9_.]+)["']/g, /data-i18n(?:-[a-z]+)?=["']([a-z0-9_.]+)["']/g];
  for (const re of patterns) {
    for (const m of txt.matchAll(re)) {
      const k = isPs ? `ps.${m[1]}` : (isExt && !m[1].startsWith("ext.") ? `ext.${m[1]}` : m[1]);
      (isExt ? usedExt : usedApp).add(k);
    }
  }
}

if (strict) {
  for (const k of usedApp) if (!(k in appFlat)) errors.push(`[strict] Missing app key: ${k}`);
  for (const k of usedExt) if (!(k in extFlat)) errors.push(`[strict] Missing ext key: ${k}`);
}

console.log(`checkI18n: appKeys=${Object.keys(appFlat).length} (used=${usedApp.size}), extKeys=${Object.keys(extFlat).length} (used=${usedExt.size}), errors=${errors.length}`);
if (errors.length) {
  console.error(errors.slice(0, 40).join("\n"));
  process.exit(1);
}
