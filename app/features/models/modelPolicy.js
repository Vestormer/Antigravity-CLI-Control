import { DEFAULT_MODELS, EFFORTS, loadConfig, saveConfig } from "../../core/configStore.js";
import { runAgy } from "../../core/agyRunner.js";
import { addLog, broadcast } from "../../core/sseLog.js";
import { t } from "../../i18n/t.js";

let availableModels = [];

export const getAvailableModels = () => availableModels;

export function resolveModel(tier = "fast", effort = "medium") {
  const models = loadConfig().models || DEFAULT_MODELS;
  const tierMap = models[tier];
  if (!tierMap) throw new Error(`Invalid tier "${tier}". Allowed: fast, advanced.`);
  const slug = tierMap[effort];
  if (!slug) throw new Error(`Invalid effort "${effort}". Allowed: low, medium, high, xhigh.`);
  return slug;
}

export function parseModelsOutput(raw) {
  const list = [];
  for (const line of String(raw || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^fetching\b/i.test(trimmed)) continue;
    const m = trimmed.match(/^([a-z0-9][a-z0-9._-]*)\s+(.+)$/i);
    if (m) list.push({ slug: m[1], label: m[2].trim() });
  }
  return list;
}

export function repairMissingModels(list) {
  if (!Array.isArray(list) || !list.length) return [];
  const avail = new Set(list.map((m) => m.slug));
  const cfg = loadConfig();
  const models = cfg.models || (cfg.models = structuredClone(DEFAULT_MODELS));
  const gemini = list.filter((m) => !/(claude|gpt|orchestrator)/i.test(`${m.slug} ${m.label}`));
  const pool = gemini.length ? gemini : list;
  const changes = [];
  for (const tier of ["fast", "advanced"]) {
    const tierMap = models[tier] || (models[tier] = {});
    const tierRx = tier === "fast" ? /hydrogen|flash|lite|mini/i : /neon|pro|ultra/i;
    for (const eff of EFFORTS) {
      const cur = tierMap[eff];
      if (cur && avail.has(cur)) continue;
      const effRx = new RegExp(`-(?:${eff})$`, "i");
      const pick = pool.find((m) => tierRx.test(m.slug) && effRx.test(m.slug))
        || pool.find((m) => effRx.test(m.slug)) || pool.find((m) => tierRx.test(m.slug)) || pool[0];
      if (pick && pick.slug !== cur) {
        tierMap[eff] = pick.slug;
        changes.push(`${tier}.${eff}: ${cur || t("backend.models_empty")} -> ${pick.slug}`);
      }
    }
  }
  if (changes.length) saveConfig({ models });
  return changes;
}

export async function scanModels(onStateChange) {
  const { code, stdout, stderr } = await runAgy(["models"], { timeoutMs: 30000 });
  if (code !== 0) throw new Error(stderr || stdout || `agy models failed (${code})`);
  availableModels = parseModelsOutput(stdout);
  const repaired = repairMissingModels(availableModels);
  addLog("models", `Scanned ${availableModels.length} models`);
  if (repaired.length) {
    addLog("models", t("backend.models_auto_repaired", { count: repaired.length }), repaired.join(", "));
    onStateChange?.();
  }
  broadcast("models", availableModels);
  return availableModels;
}
