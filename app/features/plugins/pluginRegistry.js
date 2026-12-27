import { existsSync, readFileSync, watch } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const DEFAULT_PLUGINS_FILE = path.join(os.homedir(), ".gemini", "antigravity", "cli-control-plugins.json");
const resolvePath = (filePath) => filePath || process.env.AGY_PLUGINS_FILE || DEFAULT_PLUGINS_FILE;

function validateLoopbackUrl(raw, baseUrl) {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (!s) return "";
  try {
    const u = baseUrl ? new URL(s, baseUrl) : new URL(s);
    if (u.protocol !== "http:" || u.username || u.password) return "";
    return u.hostname === "127.0.0.1" || u.hostname === "localhost" ? u.href : "";
  } catch {
    return "";
  }
}

export function loadPlugins(filePath) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(resolvePath(filePath), "utf8"));
  } catch {
    return [];
  }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.plugins) ? raw.plugins : [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || item.enabled === false) continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const url = validateLoopbackUrl(item.url);
    if (!id || !name || !url) continue;
    if (id.toLowerCase() === "antigravity-token-live" || name.toLowerCase() === "antigravity token live") continue;
    const icon = validateLoopbackUrl(item.icon, url);
    const badge = typeof item.badge === "string" ? item.badge.trim() : "";
    const v = item.order;
    const ord = v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : Number.MAX_SAFE_INTEGER;
    out.push({
      id,
      name,
      url,
      icon,
      ...(badge ? { badge } : {}),
      ...(ord !== Number.MAX_SAFE_INTEGER ? { order: ord } : {})
    });
  }
  return out.sort((a, b) => ((a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)) || a.name.localeCompare(b.name));
}

export function watchPlugins(onChange, filePath) {
  const target = resolvePath(filePath);
  const dir = path.dirname(target);
  if (!existsSync(dir)) return () => {};
  let timer = null;
  let lastJson = JSON.stringify(loadPlugins(target));
  let watcher = null;
  try {
    watcher = watch(dir, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = loadPlugins(target);
        const nextJson = JSON.stringify(next);
        if (nextJson === lastJson) return;
        lastJson = nextJson;
        try {
          onChange?.(next);
        } catch {}
      }, 400);
    });
    watcher.on("error", () => {});
  } catch {
    return () => {};
  }
  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}

export function probePluginUrl(urlStr, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok, status) => { if (!settled) { settled = true; resolve({ ok, status }); } };
    try {
      const req = http.get(urlStr, { timeout: timeoutMs }, (res) => {
        res.resume();
        done(res.statusCode >= 200 && res.statusCode < 400, res.statusCode || 0);
      });
      req.on("error", () => done(false, 0));
      req.on("timeout", () => { req.destroy(); done(false, 0); });
    } catch { done(false, 0); }
  });
}

export async function getPluginsHealth() {
  const plugins = loadPlugins();
  const entries = await Promise.all(
    plugins.map(async (p) => [p.id, await probePluginUrl(p.url, 1500)])
  );
  return Object.fromEntries(entries);
}
