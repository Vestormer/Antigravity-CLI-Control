import { promises as fsp, rmSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./configStore.js";

const MAX_LOGS = 100;
const REALTIME_LOG_PATH = path.join(DATA_DIR, "realtime.log");
const logs = [];
const sseClients = new Set();
let logFlushTimer = null;
let stopped = false;

function deleteRealtimeLog() {
  clearTimeout(logFlushTimer);
  logFlushTimer = null;
  try { rmSync(REALTIME_LOG_PATH, { force: true }); } catch {}
}
deleteRealtimeLog();

export function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch { sseClients.delete(res); }
  }
}

export function addSseClient(req, res, initialState) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.write(`event: state\ndata: ${JSON.stringify(initialState)}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
}

export function addLog(type, summary, detail = "") {
  const entry = { ts: new Date().toTimeString().slice(0, 8), type, summary, detail };
  logs.push(entry);
  if (logs.length > MAX_LOGS) logs.shift();
  broadcast("log", entry);
  if (!stopped && !logFlushTimer) {
    logFlushTimer = setTimeout(() => {
      logFlushTimer = null;
      if (stopped) return;
      const body = logs.map((l) => JSON.stringify(l)).join("\n") + (logs.length ? "\n" : "");
      fsp.mkdir(DATA_DIR, { recursive: true }).then(() => fsp.writeFile(REALTIME_LOG_PATH, body, "utf8")).catch(() => {});
    }, 350);
    logFlushTimer.unref?.();
  }
}

export const getLogs = () => logs;

export function stopSseLog() {
  stopped = true;
  deleteRealtimeLog();
  for (const res of sseClients) { try { res.end(); } catch {} }
  sseClients.clear();
}
