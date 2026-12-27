import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const APP_DIR = path.resolve(import.meta.dirname, "..");
const EXT_DIR = path.resolve(APP_DIR, "..", "extension");
const SKIP = new Set(["node_modules", "data"]);

function collectJs(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectJs(full, out);
    else if (/\.(?:js|mjs|cjs)$/i.test(ent.name)) out.push(full);
  }
  return out;
}

const files = [...collectJs(APP_DIR), ...collectJs(EXT_DIR)];
for (const f of files) execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
console.log(`Syntax OK: ${files.length} JS/MJS files checked.`);
