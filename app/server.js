import http from "node:http";
import path from "node:path";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { findAccountByToken, loadConfig } from "./core/configStore.js";
import { markShuttingDown } from "./core/agyRunner.js";
import { addLog, broadcast, stopSseLog } from "./core/sseLog.js";
import { isLocalOnly, sendJson, serveStaticFile } from "./core/httpJson.js";
import { closeAppBrowserWindow } from "./core/winWindow.js";
import { broadcastState, createApiHandler } from "./core/apiRouter.js";
import { stopSfxPlayer } from "./core/sfxPlayer.js";
import { createMcpServer } from "./mcp/mcpServer.js";
import { scanModels } from "./features/models/modelPolicy.js";
import { setTunnelPort, setTunnelStateHook, startTunnel, stopTunnel } from "./features/tunnel/tunnelManager.js";
import { refreshUsage, setAccountStateHook, startUsagePolling, stopUsagePolling } from "./features/accounts/accountManager.js";
import { configureAccountHubHooks, setSwitchStateHook, stopAccountSwitch } from "./features/accounts/accountSwitch.js";
import { configureSessionHubSync, stopSessions } from "./features/sessions/cliSessions.js";
import { flushDeferredCleansOnShutdown, stopDeferredCleans } from "./features/sessions/deferredClean.js";
import { t } from "./i18n/t.js";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT) || 50101;
const PUBLIC_DIR = path.resolve(import.meta.dirname, "public");

setTunnelPort(PORT);
setTunnelStateHook(broadcastState);
setAccountStateHook(broadcastState);
setSwitchStateHook(broadcastState);
loadConfig();

async function loadOptional(spec, label) {
  try { return await import(spec); }
  catch (err) {
    addLog("system", t("backend.server_opt_feature_unavail", { label }), err?.message || String(err));
    return null;
  }
}

const [hubManager, hubProxy, pluginRegistry] = await Promise.all([
  loadOptional("./features/hub/hubManager.js", "hub"),
  loadOptional("./features/hub/hubProxy.js", "hub-proxy"),
  loadOptional("./features/plugins/pluginRegistry.js", "plugins")
]);

if (hubManager) {
  configureSessionHubSync({ getHubStatus: hubManager.getHubStatus, restartHub: hubManager.restartHub });
  configureAccountHubHooks({
    getHubStatus: hubManager.getHubStatus,
    stopHub: hubManager.stopHub,
    startHub: hubManager.startHub,
    ensureCliDaemon: hubManager.ensureCliDaemon
  });
}

let stopPluginsWatch = () => {};
if (pluginRegistry?.watchPlugins) {
  try { stopPluginsWatch = pluginRegistry.watchPlugins((plugins) => broadcast("plugins", { plugins })); }
  catch (err) { addLog("plugins", t("backend.server_plugins_watch_err"), err?.message || String(err)); }
}

let shuttingDown = false;
const onSignal = async (fromApi = false) => {
  if (shuttingDown) return;
  shuttingDown = true;
  markShuttingDown();
  const closeWinPromise = fromApi === true ? closeAppBrowserWindow() : Promise.resolve();
  try { await flushDeferredCleansOnShutdown(); } catch {}
  if (hubManager) {
    try {
      await Promise.race([
        Promise.all([
          hubManager.stopHub?.().catch(() => {}),
          hubManager.stopCliDaemon?.().catch(() => {})
        ]),
        new Promise((r) => setTimeout(r, 2500))
      ]);
    } catch {}
  }
  try { stopPluginsWatch(); } catch {}
  try { stopSfxPlayer(); } catch {}
  try { stopUsagePolling(); } catch {}
  try { stopAccountSwitch(); } catch {}
  try { stopSessions(); } catch {}
  try { stopDeferredCleans(); } catch {}
  try { stopTunnel(); } catch {}
  try { stopSseLog(); } catch {}
  try { await closeWinPromise; } catch {}
  try { httpServer.closeAllConnections?.(); } catch {}
  try { httpServer.close(() => process.exit(0)); } catch {}
  setTimeout(() => process.exit(0), 600);
};

const handleApi = createApiHandler({
  getHub: () => hubManager,
  getPlugins: () => pluginRegistry,
  onShutdown: () => onSignal(true)
});

const httpServer = http.createServer(async (req, res) => {
  let urlObj;
  try { urlObj = new URL(req.url || "/", `http://${HOST}:${PORT}`); }
  catch { return sendJson(res, 400, { error: "Invalid URL" }); }
  const { pathname } = urlObj;

  if (pathname.startsWith("/mcp/")) {
    const token = pathname.slice(5);
    const caller = !token || token.includes("/") ? null : findAccountByToken(token);
    if (!caller) return sendJson(res, 401, { error: "Unauthorized" });
    if (!["POST", "GET", "DELETE"].includes(req.method || "")) return sendJson(res, 405, { error: "Method not allowed" });
    const ac = new AbortController();
    const server = createMcpServer(ac.signal);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      if (!res.writableEnded) ac.abort();
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    try { await server.connect(transport); await transport.handleRequest(req, res); }
    catch (err) { if (!res.headersSent) sendJson(res, 500, { error: err.message }); }
    return;
  }

  if (!isLocalOnly(req, PORT)) return sendJson(res, 403, { error: "Forbidden: local access only" });
  if (pathname === "/hub-app" || pathname.startsWith("/hub-app/")) {
    return hubProxy?.proxyHubHttp ? hubProxy.proxyHubHttp(req, res, urlObj) : sendJson(res, 503, { error: "Hub unavailable" });
  }
  if (pathname.startsWith("/api/")) {
    return handleApi(req, res, pathname).catch((err) => sendJson(res, err.statusCode || 500, {
      error: err.message,
      ...(err.suggestedHostname ? { suggestedHostname: err.suggestedHostname, zone: err.zone } : {})
    }));
  }

  if (await serveStaticFile(res, PUBLIC_DIR, pathname)) return;
  if (hubProxy?.proxyHubHttp && (req.method === "GET" || req.method === "HEAD") && pathname !== "/") {
    return hubProxy.proxyHubHttp(req, res, urlObj, true);
  }
  return sendJson(res, 404, { error: "Not found" });
});

httpServer.on("upgrade", (req, socket, head) => {
  let urlObj;
  try { urlObj = new URL(req.url || "/", `http://${HOST}:${PORT}`); }
  catch { socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"); return; }
  if (!isLocalOnly(req, PORT) || !urlObj.pathname.startsWith("/hub-app/")) {
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    return;
  }
  if (!/^websocket$/i.test(req.headers.upgrade || "")) {
    socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    return;
  }
  if (!hubProxy?.proxyHubUpgrade) { socket.end("HTTP/1.1 503 Service Unavailable\r\n\r\n"); return; }
  hubProxy.proxyHubUpgrade(req, socket, head, urlObj);
});

process.on("SIGINT", () => onSignal(false));
process.on("SIGTERM", () => onSignal(false));

httpServer.listen(PORT, HOST, () => {
  console.log(`Antigravity CLI Control listening on port ${PORT}`);
  const cliReady = hubManager?.ensureCliDaemon ? hubManager.ensureCliDaemon().catch(() => {}) : Promise.resolve();
  if (process.env.NO_TUNNEL !== "1") {
    startTunnel();
    if (hubManager?.startHub) cliReady.then(() => hubManager.startHub().catch(() => {}));
    scanModels(broadcastState).catch((e) => addLog("models", "Boot scan failed", e.message));
    refreshUsage().catch((e) => addLog("usage", "Boot usage failed", e.message));
    startUsagePolling();
  }
});
