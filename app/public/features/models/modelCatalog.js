"use strict";

export const EFFORTS = ["low", "medium", "high", "xhigh"];
export const EFF_ORDER = { low: 1, medium: 2, high: 3, xhigh: 4 };

export function formatModelName(slug, rawLabel) {
  if (rawLabel && rawLabel !== slug) return rawLabel;
  if (!slug) return "--";
  const m = String(slug).match(/^(.*?)-(low|medium|high|xhigh)$/i);
  const base = (m ? m[1] : slug)
    .replace(/^gemini-\d+-/i, "gemini-")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const eff = m
    ? ` (${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase().replace("Xhigh", "XHigh")})`
    : "";
  return `${base}${eff}`;
}

export function getModelFamily(slug, display) {
  const s = String(slug || "").toLowerCase();
  const d = String(display || "").toLowerCase();
  if (s.includes("orchestrator") || d.includes("orchestrator")) {
    return (s.includes("neon") || d.includes("neon")) ? "ORCHESTRATOR NEON" : "ORCHESTRATOR CARBON";
  }
  if (d.includes("neon") || s.includes("neon")) return "GEMINI NEON";
  if (d.includes("carbon") || s.includes("carbon")) return "GEMINI CARBON";
  if (d.includes("hydrogen") || s.includes("hydrogen")) return "GEMINI HYDROGEN";
  if (d.includes("helium") || s.includes("helium")) return "GEMINI HELIUM";
  if (d.includes("claude") || s.includes("claude")) return display.split("(")[0].trim().toUpperCase();
  return display.split("(")[0].trim().toUpperCase() || "MODELS";
}

export function getEffortTag(slug, display) {
  const m = String(slug || display || "").match(/(low|medium|high|xhigh)\b/i);
  if (m) return m[1].toUpperCase().replace("MEDIUM", "MED");
  if (/neon/i.test(display)) return "NEON";
  if (/carbon/i.test(display)) return "CARBON";
  const paren = String(display || "").match(/\(([^)]+)\)\s*$/)?.[1]?.trim();
  return paren ? paren.toUpperCase().slice(0, 6) : "STD";
}

export function buildGroupedModelCatalog(all, targetVal) {
  const list = all.length ? [...all] : (targetVal ? [{ slug: targetVal, label: "" }] : []);
  if (targetVal && !list.some((x) => x.slug === targetVal)) {
    list.push({ slug: targetVal, label: "" });
  }
  const grpMap = new Map();
  for (const item of list) {
    const display = formatModelName(item.slug, item.label);
    const family = getModelFamily(item.slug, display);
    const effM = String(item.slug || display).match(/(low|medium|high|xhigh)\b/i);
    const ord = effM ? (EFF_ORDER[effM[1].toLowerCase()] || 9) : 5;
    if (!grpMap.has(family)) grpMap.set(family, { label: family, items: [] });
    grpMap.get(family).items.push({
      slug: item.slug,
      display,
      tag: getEffortTag(item.slug, display),
      ord
    });
  }
  for (const g of grpMap.values()) {
    g.items.sort((a, b) => a.ord - b.ord || a.display.localeCompare(b.display));
  }
  return Array.from(grpMap.values());
}

export function buildModelSelectOptions(sel, targetVal, all) {
  sel.innerHTML = "";
  const groups = buildGroupedModelCatalog(all, targetVal);
  for (const g of groups) {
    const og = document.createElement("optgroup");
    og.label = g.label;
    for (const item of g.items) {
      const opt = document.createElement("option");
      opt.value = item.slug;
      opt.textContent = item.display;
      opt.title = item.slug;
      og.appendChild(opt);
    }
    sel.appendChild(og);
  }
  sel.value = targetVal;
}
