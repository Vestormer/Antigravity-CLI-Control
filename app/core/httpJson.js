import { promises as fsp } from "node:fs";
import path from "node:path";
import { t } from "../i18n/t.js";

export const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

export const sendJson = (res, status, data) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
};

export function isLocalOnly(req, port) {
  const h = req.headers;
  if (h["cf-ray"] || h["cf-connecting-ip"] || h["x-forwarded-for"] || h["x-forwarded-host"]) return false;
  return h.host === `127.0.0.1:${port}` || h.host === `localhost:${port}`;
}

export async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1024 * 1024) {
      const err = new Error(t("backend.http_body_too_large"));
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  if (!size) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const err = new Error(t("backend.http_invalid_json"));
    err.statusCode = 400;
    throw err;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const err = new Error(t("backend.http_json_must_be_obj"));
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

export async function serveStaticFile(res, publicDir, pathname) {
  const rel = pathname === "/" ? "index.html" : pathname === "/favicon.ico" ? "app-icon.ico" : pathname.replace(/^\/+/, "");
  const filePath = path.resolve(publicDir, rel);
  if (!filePath.startsWith(publicDir + path.sep)) return false;
  try {
    const st = await fsp.stat(filePath);
    if (st.isDirectory()) return false;
    const data = await fsp.readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}
