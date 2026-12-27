import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { t } from "../i18n/t.js";

export const APP_DIR = path.resolve(import.meta.dirname, "..");
const DATA_FILES = ["config.json", "tunnel-config.yml", "tunnel-config.yml.bak"];
export const DATA_DIR = process.env.AGY_CONTROL_DATA_DIR || path.join(APP_DIR, "data");

if (!process.env.AGY_CONTROL_DATA_DIR) {
  for (const dir of [path.dirname(APP_DIR), APP_DIR]) {
    for (const f of DATA_FILES) {
      const src = path.join(dir, f), dst = path.join(DATA_DIR, f);
      if (!existsSync(src) || existsSync(dst)) continue;
      mkdirSync(DATA_DIR, { recursive: true });
      try { renameSync(src, dst); } catch {}
    }
  }
}

const CONFIG_PATH = path.join(DATA_DIR, "config.json");
export const EFFORTS = ["low", "medium", "high", "xhigh"];
export const DEFAULT_MODELS = {
  fast: {
    low: "gemini-4-hydrogen-low",
    medium: "gemini-4-hydrogen-medium",
    high: "gemini-4-hydrogen-high",
    xhigh: "gemini-4-hydrogen-xhigh"
  },
  advanced: {
    low: "gemini-4-neon-low",
    medium: "gemini-4-neon-medium",
    high: "gemini-4-neon-high",
    xhigh: "gemini-4-neon-xhigh"
  }
};

let cachedConfig = null;

function createDefaultConfig() {
  return {
    autoToken: randomBytes(24).toString("hex"),
    accounts: [],
    activeAccountId: null,
    autoCleanSessions: false,
    models: structuredClone(DEFAULT_MODELS)
  };
}

export function loadConfig() {
  if (cachedConfig) return cachedConfig;
  if (existsSync(CONFIG_PATH)) {
    try {
      cachedConfig = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    } catch (err) {
      console.warn(t("backend.cfg_read_warn", { err: err.message }));
      cachedConfig = createDefaultConfig();
    }
  } else {
    cachedConfig = createDefaultConfig();
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(CONFIG_PATH, `${JSON.stringify(cachedConfig, null, 2)}\n`, "utf8");
  }
  if (typeof cachedConfig.autoCleanSessions !== "boolean") cachedConfig.autoCleanSessions = false;
  return cachedConfig;
}

export function saveConfig(mutatorOrPatch) {
  const cfg = loadConfig();
  const next = typeof mutatorOrPatch === "function"
    ? (mutatorOrPatch(cfg) || cfg)
    : Object.assign(cfg, mutatorOrPatch);
  cachedConfig = next;
  mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${CONFIG_PATH}.tmp`;
  try {
    writeFileSync(tmpPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    renameSync(tmpPath, CONFIG_PATH);
  } catch (err) {
    try { unlinkSync(tmpPath); } catch {}
    throw err;
  }
  return next;
}

export function findAccountByToken(token) {
  if (!token || typeof token !== "string") return null;
  const cfg = loadConfig();
  if (token === cfg.autoToken) return { isSharedAuto: true, account: null };
  const acc = (cfg.accounts || []).find((a) => a.enabled !== false && a.token === token);
  return acc ? { isSharedAuto: false, account: acc } : null;
}

export const isValidToken = (token) => Boolean(findAccountByToken(token));
