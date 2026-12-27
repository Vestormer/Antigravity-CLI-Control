import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DATA_DIR, loadConfig, saveConfig } from "../../core/configStore.js";
import { isShuttingDown, killProc, runCmd } from "../../core/agyRunner.js";
import { addLog } from "../../core/sseLog.js";
import { focusAppWindow } from "../../core/winWindow.js";
import { t } from "../../i18n/t.js";

export const CF_DIR = path.join(os.homedir(), ".cloudflared");
export const CF_CERT = path.join(CF_DIR, "cert.pem");
export const NAMED_CONFIG = path.join(DATA_DIR, "tunnel-config.yml");
export const NAMED_BACKUP = path.join(DATA_DIR, "tunnel-config.yml.bak");

let cfLoginProc = null;
let zoneDetectPromise = null;

export function isCfLoginActive() {
  return Boolean(cfLoginProc);
}

export function stopCloudflareLogin() {
  killProc(cfLoginProc);
  cfLoginProc = null;
}

export function hasZoneDetectInFlight() {
  return Boolean(zoneDetectPromise);
}

const isActiveTunnel = (t) => Boolean(t && (!t.deleted_at || String(t.deleted_at).startsWith("0001-")));

async function detectZoneFromCert() {
  if (!existsSync(CF_CERT)) return null;
  try {
    const raw = readFileSync(CF_CERT, "utf8");
    const b64 = raw.match(/-----BEGIN ARGO TUNNEL TOKEN-----\s*([\s\S]*?)\s*-----END ARGO TUNNEL TOKEN-----/)?.[1];
    if (!b64) return null;
    const { zoneID, apiToken } = JSON.parse(Buffer.from(b64.replace(/\s+/g, ""), "base64").toString("utf8"));
    if (!zoneID || !apiToken) return null;
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneID}`, {
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5000)
    });
    const json = await res.json().catch(() => null);
    return json?.result?.name ? String(json.result.name).toLowerCase() : null;
  } catch { return null; }
}

export function syncCertZone(onStateChange) {
  if (zoneDetectPromise) return zoneDetectPromise;
  zoneDetectPromise = detectZoneFromCert()
    .then((z) => {
      if (z) { saveConfig({ tunnelZone: z }); onStateChange?.(); }
      return z;
    })
    .finally(() => { zoneDetectPromise = null; });
  return zoneDetectPromise;
}

export async function startCloudflareLogin({ getTunnelInfo, broadcastTunnel, onStateChange } = {}) {
  if (cfLoginProc) return { started: true, alreadyRunning: true, tunnelInfo: getTunnelInfo() };
  mkdirSync(CF_DIR, { recursive: true });
  const certBak = path.join(CF_DIR, "cert.pem.bak");
  let backedUp = false;
  if (existsSync(CF_CERT)) {
    renameSync(CF_CERT, certBak);
    backedUp = true;
  }
  const proc = spawn("cloudflared", ["tunnel", "login"], { shell: false, windowsHide: true });
  cfLoginProc = proc;
  const timer = setTimeout(() => {
    if (proc === cfLoginProc) killProc(proc);
  }, 180000);
  broadcastTunnel?.();
  addLog("tunnel", t("backend.tunnel_cf_login_open"));

  proc.on("error", (err) => {
    clearTimeout(timer);
    if (proc === cfLoginProc) cfLoginProc = null;
    if (backedUp && !existsSync(CF_CERT) && existsSync(certBak)) renameSync(certBak, CF_CERT);
    addLog("tunnel", t("backend.tunnel_cf_login_err"), err.message);
    onStateChange?.();
  });
  proc.on("close", async (code) => {
    clearTimeout(timer);
    if (proc === cfLoginProc) cfLoginProc = null;
    if (code !== 0 && backedUp && !existsSync(CF_CERT) && existsSync(certBak)) {
      renameSync(certBak, CF_CERT);
    }
    const ok = existsSync(CF_CERT);
    if (ok) {
      const z = await detectZoneFromCert();
      if (z) saveConfig({ tunnelZone: z });
    }
    addLog("tunnel", t(ok ? "backend.tunnel_cf_login_ok" : "backend.tunnel_cf_login_incomplete"));
    onStateChange?.();
    if (ok && !isShuttingDown()) focusAppWindow();
  });
  return { started: true, tunnelInfo: getTunnelInfo() };
}

export async function setupNamedTunnel({ subdomain, hostname } = {}, { port, getTunnelInfo, getTunnelUrl, startTunnel, onStateChange } = {}) {
  if (!existsSync(CF_CERT)) {
    throw new Error(t("backend.tunnel_cf_no_cert"));
  }
  let zone = loadConfig().tunnelZone || (await syncCertZone(onStateChange));
  let clean = "";
  if (subdomain !== undefined && zone) {
    const sub = String(subdomain).trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(sub)) {
      throw new Error(t("backend.tunnel_cf_bad_prefix"));
    }
    clean = `${sub}.${zone}`;
  } else {
    clean = String(hostname || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(clean)) {
      throw new Error(t("backend.tunnel_cf_bad_domain"));
    }
  }

  let tunnelId = null;
  const listRes = await runCmd("cloudflared", ["tunnel", "list", "--output", "json"], { timeoutMs: 20000 }).catch(() => ({ code: 1, stdout: "[]" }));
  let list = [];
  try { list = JSON.parse(listRes.stdout || "[]") || []; } catch { list = []; }
  const existing = list.find((t) => isActiveTunnel(t) && /^antigravity-cli-control/i.test(t.name || "") && existsSync(path.join(CF_DIR, `${t.id}.json`)));
  if (existing) {
    tunnelId = existing.id;
  } else {
    const nameTaken = list.some((t) => isActiveTunnel(t) && (t.name || "").toLowerCase() === "antigravity-cli-control");
    const tName = nameTaken ? `antigravity-cli-control-${randomBytes(2).toString("hex")}` : "antigravity-cli-control";
    const createRes = await runCmd("cloudflared", ["tunnel", "create", tName], { timeoutMs: 25000 });
    if (createRes.code !== 0) {
      throw new Error(createRes.stderr || createRes.stdout || t("backend.tunnel_cf_create_err"));
    }
    tunnelId = createRes.stdout.match(/\b([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\b/i)?.[1] || null;
    if (!tunnelId) {
      const reList = await runCmd("cloudflared", ["tunnel", "list", "--output", "json"], { timeoutMs: 15000 }).catch(() => ({ stdout: "[]" }));
      try { tunnelId = (JSON.parse(reList.stdout || "[]") || []).find((t) => isActiveTunnel(t) && t.name === tName)?.id || null; } catch {}
    }
  }

  const credPath = tunnelId ? path.join(CF_DIR, `${tunnelId}.json`) : "";
  if (!tunnelId || !existsSync(credPath)) {
    throw new Error(t("backend.tunnel_cf_no_cred"));
  }

  const routeRes = await runCmd("cloudflared", ["tunnel", "route", "dns", "--overwrite-dns", tunnelId, clean], { timeoutMs: 25000 });
  if (routeRes.code !== 0) {
    throw new Error(routeRes.stderr || routeRes.stdout || t("backend.tunnel_cf_dns_err", { domain: clean }));
  }
  const routeOut = `${routeRes.stdout}\n${routeRes.stderr}`;
  const cnameHost = routeOut.match(/Added CNAME\s+([^\s]+)/i)?.[1]?.replace(/\.$/, "").toLowerCase();
  if (cnameHost && cnameHost !== clean) {
    const detZone = cnameHost.startsWith(`${clean}.`) ? cnameHost.slice(clean.length + 1) : cnameHost.split(".").slice(-2).join(".");
    if (detZone) saveConfig({ tunnelZone: detZone });
    const err = new Error(t("backend.tunnel_cf_zone_mismatch", { zone: detZone }));
    err.statusCode = 400;
    throw err;
  }
  if (!zone && clean.includes(".")) saveConfig({ tunnelZone: clean.split(".").slice(1).join(".") });

  mkdirSync(DATA_DIR, { recursive: true });
  const yml = [
    `tunnel: ${tunnelId}`,
    `credentials-file: ${credPath}`,
    ``,
    `ingress:`,
    `  - hostname: ${clean}`,
    `    service: http://127.0.0.1:${port}`,
    `  - service: http_status:404`,
    ``
  ].join("\n");
  writeFileSync(NAMED_CONFIG, yml, "utf8");
  addLog("tunnel", t("backend.tunnel_cf_saved_named", { domain: clean }));
  const proc = startTunnel?.();
  const waitEnd = Date.now() + 8000;
  while (!getTunnelUrl?.() && Date.now() < waitEnd && !isShuttingDown() && proc) {
    await new Promise((r) => setTimeout(r, 200));
  }
  onStateChange?.();
  return { ok: true, tunnelInfo: getTunnelInfo() };
}
