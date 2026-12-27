import { spawn } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, loadConfig } from "../../core/configStore.js";
import { isShuttingDown, killProc } from "../../core/agyRunner.js";
import { addLog, broadcast } from "../../core/sseLog.js";
import {
  CF_CERT,
  CF_DIR,
  NAMED_BACKUP,
  NAMED_CONFIG,
  hasZoneDetectInFlight,
  isCfLoginActive,
  setupNamedTunnel as setupNamedTunnelImpl,
  startCloudflareLogin as startCloudflareLoginImpl,
  stopCloudflareLogin,
  syncCertZone
} from "./cloudflareSetup.js";
import { t } from "../../i18n/t.js";

let port = 50101;
let tunnelUrl = null;
let tunnelProc = null;
let tunnelRetryTimer = null;
let onStateChange = null;

export function setTunnelPort(p) { port = p; }
export function setTunnelStateHook(fn) { onStateChange = fn; }
export function getTunnelUrl() { return tunnelUrl; }

function resolveCloudflaredBin() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || "", "cloudflared", "cloudflared.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "cloudflared", "cloudflared.exe"),
    path.join(process.env.ProgramFiles || "", "cloudflared", "cloudflared.exe")
  ];
  for (const c of candidates) {
    if (c && existsSync(c)) return c;
  }
  return "cloudflared";
}

export function getTunnelInfo() {
  const namedCfg = existsSync(NAMED_CONFIG) ? readFileSync(NAMED_CONFIG, "utf8") : "";
  const hostname = namedCfg.match(/^\s*-\s*hostname:\s*(\S+)/m)?.[1] || null;
  const tunnelId = namedCfg.match(/^\s*tunnel:\s*(\S+)/m)?.[1] || null;
  const hasCert = existsSync(CF_CERT);
  const cfg = loadConfig();
  if (hasCert && !cfg.tunnelZone && !hasZoneDetectInFlight()) syncCertZone(onStateChange);
  return {
    mode: hostname ? "named" : "quick",
    hostname,
    zone: cfg.tunnelZone || (hostname && hostname.includes(".") ? hostname.split(".").slice(1).join(".") : null),
    tunnelId,
    hasCert,
    loginActive: isCfLoginActive(),
    dataDir: DATA_DIR,
    cloudflaredDir: CF_DIR
  };
}

export function startTunnel() {
  if (process.env.NO_TUNNEL === "1") return null;
  clearTimeout(tunnelRetryTimer);
  tunnelRetryTimer = null;
  killProc(tunnelProc);
  tunnelProc = null;
  tunnelUrl = null;
  broadcast("tunnel", { tunnelUrl: null, tunnelInfo: getTunnelInfo() });

  let namedCfg = "";
  try { namedCfg = existsSync(NAMED_CONFIG) ? readFileSync(NAMED_CONFIG, "utf8") : ""; } catch {}
  const namedHost = namedCfg.match(/^\s*-\s*hostname:\s*(\S+)/m)?.[1] || null;
  const namedId = namedCfg.match(/^\s*tunnel:\s*(\S+)/m)?.[1] || null;
  if (namedHost) {
    const credMatch = namedCfg.match(/^\s*credentials-file:\s*(.+)$/m)?.[1]?.trim();
    const credPath = credMatch || (namedId ? path.join(CF_DIR, `${namedId}.json`) : "");
    if (!credPath || !existsSync(credPath)) {
      addLog("tunnel", "cloudflared error", t("backend.tunnel_missing_cred", { path: credPath || "credentials-file" }));
      broadcast("tunnel", { tunnelUrl: null, tunnelInfo: getTunnelInfo() });
      return null;
    }
    const syncedCfg = namedCfg.replace(/^(\s*service:\s*http:\/\/(?:127\.0\.0\.1|localhost):)\d+(\s*)$/gm, `$1${port}$2`);
    if (syncedCfg !== namedCfg) {
      try {
        writeFileSync(NAMED_CONFIG, syncedCfg, "utf8");
        namedCfg = syncedCfg;
        addLog("tunnel", t("backend.tunnel_synced_port", { port }));
      } catch {}
    }
  }

  const args = namedHost
    ? ["tunnel", "--config", NAMED_CONFIG, "--protocol", "http2", "--no-autoupdate", "run", ...(namedId ? [namedId] : [])]
    : ["tunnel", "--protocol", "http2", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`];
  const proc = spawn(resolveCloudflaredBin(), args, { shell: false, windowsHide: true });
  tunnelProc = proc;

  let tail = "";
  const onData = (chunk) => {
    if (proc !== tunnelProc) return;
    tail = (tail + String(chunk)).slice(-4096);
    if (namedHost) {
      if (/Registered tunnel connection/i.test(tail) && !tunnelUrl) {
        clearTimeout(tunnelRetryTimer);
        tunnelRetryTimer = null;
        tunnelUrl = `https://${namedHost}`;
        addLog("tunnel", `Named tunnel ready: ${tunnelUrl}`);
        broadcast("tunnel", { tunnelUrl, tunnelInfo: getTunnelInfo() });
      }
      return;
    }
    const m = tail.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (m && m[0] !== tunnelUrl) {
      clearTimeout(tunnelRetryTimer);
      tunnelRetryTimer = null;
      tunnelUrl = m[0];
      addLog("tunnel", `Tunnel ready: ${tunnelUrl}`);
      broadcast("tunnel", { tunnelUrl, tunnelInfo: getTunnelInfo() });
    }
  };
  proc.stdout.on("data", onData);
  proc.stderr.on("data", onData);
  proc.on("error", (err) => {
    if (proc !== tunnelProc) return;
    addLog("tunnel", "cloudflared error", err.message);
  });
  proc.on("close", () => {
    if (proc !== tunnelProc) return;
    tunnelProc = null;
    tunnelUrl = null;
    broadcast("tunnel", { tunnelUrl: null, tunnelInfo: getTunnelInfo() });
    if (!isShuttingDown() && process.env.NO_TUNNEL !== "1") {
      clearTimeout(tunnelRetryTimer);
      tunnelRetryTimer = setTimeout(() => {
        if (!isShuttingDown()) startTunnel();
      }, 4000);
    }
  });
  return proc;
}

export function restartTunnel() {
  addLog("tunnel", "Restarting tunnel");
  startTunnel();
}

export function startCloudflareLogin() {
  return startCloudflareLoginImpl({
    getTunnelInfo,
    broadcastTunnel: () => broadcast("tunnel", { tunnelUrl, tunnelInfo: getTunnelInfo() }),
    onStateChange
  });
}

export function setupNamedTunnel(opts) {
  return setupNamedTunnelImpl(opts, {
    port,
    getTunnelInfo,
    getTunnelUrl,
    startTunnel,
    onStateChange
  });
}

export function switchToQuickTunnel() {
  if (existsSync(NAMED_CONFIG)) renameSync(NAMED_CONFIG, NAMED_BACKUP);
  addLog("tunnel", t("backend.tunnel_switched_quick"));
  startTunnel();
  onStateChange?.();
  return { ok: true, tunnelInfo: getTunnelInfo() };
}

export function stopTunnel() {
  clearTimeout(tunnelRetryTimer);
  tunnelRetryTimer = null;
  killProc(tunnelProc);
  tunnelProc = null;
  tunnelUrl = null;
  stopCloudflareLogin();
}
