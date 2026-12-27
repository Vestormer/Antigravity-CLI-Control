import http from "node:http";
import net from "node:net";
import { sendJson } from "../../core/httpJson.js";
import { HUB_HOST, HUB_PORT, getHubCsrfToken } from "./hubManager.js";

const HUB_URL_SHIM = `<script>(()=>{const P="/hub-app",O=location.origin,H=location.host,rw=(u)=>{if(typeof u!=="string")return u;if(u.startsWith("/")&&!u.startsWith("//")&&!u.startsWith(P+"/")&&u!==P)return P+u;if(u.startsWith(O+"/")&&!u.startsWith(O+P+"/")&&u!==O+P)return O+P+u.slice(O.length);return u;};if(location.pathname===P||location.pathname.startsWith(P+"/"))try{history.replaceState(null,"",(location.pathname.slice(P.length)||"/")+location.search+location.hash);}catch{}const F=window.fetch;window.fetch=(i,n)=>F(typeof i==="string"?rw(i):i instanceof URL?rw(i.href):i instanceof Request?new Request(rw(i.url),i):i,n);const XO=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u,...r){return XO.call(this,m,u instanceof URL?rw(u.href):rw(u),...r);};const W=window.WebSocket;window.WebSocket=function(u,p){let s=u instanceof URL?u.href:String(u);const m=s.match(/^(wss?:)\\/\\/([^/]+)(\\/.*)$/);if(m&&m[2]===H&&!m[3].startsWith(P+"/")&&m[3]!==P)s=m[1]+"//"+H+P+m[3];else if(s.startsWith("/")&&!s.startsWith("//"))s=rw(s);return p!==undefined?new W(s,p):new W(s);};window.WebSocket.prototype=W.prototype;Object.assign(window.WebSocket,W);const E=window.EventSource;if(E){window.EventSource=function(u,o){const s=rw(u instanceof URL?u.href:String(u));return o!==undefined?new E(s,o):new E(s);};window.EventSource.prototype=E.prototype;Object.assign(window.EventSource,E);}})();</script>`;
const HUB_GALAXY_THEME = `<style id="agy-galaxy-theme">:root,html,body{--background:transparent!important;--bg-base:transparent!important;--color-background:transparent!important;--sidebar:transparent!important;--sidebar-background:transparent!important}html{background:#050812 url("/galaxy-bg.jpg") center center/cover no-repeat fixed!important}body{background:radial-gradient(ellipse 72% 68% at 50% 48%,rgba(5,8,18,0.14) 0%,rgba(5,8,18,0.38) 100%)!important}#root,#app{background:transparent!important}[role="dialog"],[aria-modal="true"],dialog{background-color:rgba(10,17,36,0.82)!important;backdrop-filter:blur(18px)!important;-webkit-backdrop-filter:blur(18px)!important;border-color:rgba(148,163,184,0.24)!important}html,body,aside,nav,button,[role="tablist"],[role="button"]{-webkit-user-select:none;user-select:none}[contenteditable],textarea,input,pre,code,[data-message-id],[class*="message"],[class*="markdown"],[class*="prose"]{-webkit-user-select:text;user-select:text}</style><script>(()=>{let raf=0;const dark=(c)=>{const m=String(c||"").match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);if(!m)return false;const a=m[4]===undefined?1:+m[4];return a>0.70&&+m[1]<=64&&+m[2]<=64&&+m[3]<=76&&Math.abs(+m[1]-+m[3])<=22;};const setBg=(el,bg,blur)=>{el.dataset.galaxyGlass="1";el.style.setProperty("background",bg,"important");el.style.setProperty("background-color",bg,"important");el.style.setProperty("backdrop-filter",blur?"blur("+blur+"px)":"none","important");el.style.setProperty("-webkit-backdrop-filter",blur?"blur("+blur+"px)":"none","important");};const paint=()=>{raf=0;const r=document.getElementById("root")||document.body;if(!r)return;for(const el of r.querySelectorAll("main,aside,nav,header,form,section,div,a,button,[role='dialog'],[aria-modal='true']")){if(el.dataset.galaxyGlass)continue;const cs=getComputedStyle(el),rc=el.getBoundingClientRect();if(!rc.width||!rc.height)continue;const isPosFixed=cs.position==="fixed"||cs.position==="absolute";const full=rc.width>=innerWidth*0.90&&rc.height>=innerHeight*0.90;const inDlg=Boolean(el.closest('[role="dialog"],[aria-modal="true"],dialog'));const parentFixed=el.parentElement&&getComputedStyle(el.parentElement).position==="fixed"&&el.parentElement.getBoundingClientRect().width>=innerWidth*0.90;if(el.matches('[role="dialog"],[aria-modal="true"],dialog')||((cs.position==="fixed"||parentFixed)&&!full&&rc.width>=320&&rc.height>=240)){setBg(el,"rgba(10,17,36,0.82)",18);continue;}if(isPosFixed&&full&&el!==r&&el.parentElement!==r){if(dark(cs.backgroundColor)||el.querySelector('[role="dialog"],[aria-modal="true"],h1,h2,input'))setBg(el,"rgba(4,8,20,0.56)",10);continue;}if(!dark(cs.backgroundColor))continue;if(!inDlg&&!isPosFixed&&(el.tagName==="MAIN"||el.parentElement===r||(rc.width>innerWidth*0.54&&rc.height>innerHeight*0.52))){setBg(el,"transparent",0);}else if(el.tagName==="ASIDE"||el.tagName==="NAV"||el.tagName==="FORM"||(rc.height>=24&&rc.width>=52)){setBg(el,inDlg?"rgba(15,24,48,0.46)":"rgba(12,20,42,0.40)",8);}}};const sched=()=>{if(!raf)raf=requestAnimationFrame(paint);};document.addEventListener("DOMContentLoaded",()=>{paint();new MutationObserver(sched).observe(document.documentElement,{childList:true,subtree:true});});setTimeout(paint,450);})();</script>`;

function injectHubHtml(html) {
  const rawCsrf = getHubCsrfToken();
  const csrf = JSON.stringify(rawCsrf);
  const lsSync = rawCsrf ? `<script>try{localStorage.setItem("agy_session_csrf_token",${csrf});}catch{}</script>` : "";
  let out = /"csrfToken"\s*:\s*"[^"]*"/.test(html)
    ? html.replace(/"csrfToken"\s*:\s*"[^"]*"/, () => `"csrfToken":${csrf}`)
    : html.replace(/<head>/i, () => `<head><script>window.__APP_CONFIG__=Object.assign(window.__APP_CONFIG__||{},{csrfToken:${csrf}});</script>`);
  out = out.replace(/(\s(?:href|src)=["'])\/(?!\/)/gi, "$1/hub-app/");
  return out.includes("</head>") ? out.replace("</head>", () => `${HUB_GALAXY_THEME}${lsSync}${HUB_URL_SHIM}</head>`) : `${HUB_GALAXY_THEME}${lsSync}${HUB_URL_SHIM}${out}`;
}

export function proxyHubHttp(req, res, urlObj, fallback = false) {
  if (!fallback && urlObj.pathname === "/hub-app") {
    res.writeHead(302, { Location: `/hub-app/${urlObj.search}` });
    res.end();
    return;
  }
  const targetPath = (fallback ? urlObj.pathname : (urlObj.pathname.slice(8) || "/")) + urlObj.search;
  const headers = { ...req.headers, host: `${HUB_HOST}:${HUB_PORT}` };
  delete headers["accept-encoding"];
  if (headers.origin) headers.origin = `http://${HUB_HOST}:${HUB_PORT}`;
  if (headers.referer) headers.referer = `http://${HUB_HOST}:${HUB_PORT}/`;

  const upReq = http.request({
    host: HUB_HOST, port: HUB_PORT, path: targetPath, method: req.method, headers, timeout: fallback ? 5000 : 30000,
  }, (upRes) => {
    const isHtml = /text\/html/i.test(upRes.headers["content-type"] || "");
    upRes.on("error", () => {
      if (!res.headersSent) sendJson(res, fallback ? 404 : 502, { error: fallback ? "Not found" : "Hub unavailable" });
      else if (!res.writableEnded) res.end();
    });
    if (fallback && (isHtml || (upRes.statusCode || 500) >= 400)) {
      upRes.resume();
      return sendJson(res, 404, { error: "Not found" });
    }
    if (!isHtml) {
      res.writeHead(upRes.statusCode || 200, upRes.headers);
      upRes.pipe(res);
      return;
    }
    const chunks = [];
    let htmlSize = 0, htmlTooLarge = false;
    upRes.on("data", (c) => {
      htmlSize += c.length;
      if (htmlSize > 5 * 1024 * 1024) {
        htmlTooLarge = true;
        upRes.destroy();
        if (!res.headersSent) sendJson(res, 502, { error: "Hub response too large" });
        return;
      }
      chunks.push(c);
    });
    upRes.on("end", () => {
      if (htmlTooLarge || res.headersSent || res.writableEnded) return;
      const body = injectHubHtml(Buffer.concat(chunks).toString("utf8"));
      const outHeaders = { ...upRes.headers };
      delete outHeaders["content-length"];
      res.writeHead(upRes.statusCode || 200, outHeaders);
      res.end(body);
    });
  });
  upReq.on("error", () => { if (!res.headersSent) sendJson(res, fallback ? 404 : 502, { error: fallback ? "Not found" : "Hub unavailable" }); });
  upReq.on("timeout", () => upReq.destroy());
  res.on("close", () => { if (!res.writableEnded) upReq.destroy(); });
  req.on("error", () => upReq.destroy());
  req.pipe(upReq);
}

export function proxyHubUpgrade(req, socket, head, urlObj) {
  if (!/^websocket$/i.test(req.headers.upgrade || "")) {
    socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    return;
  }
  const targetPath = (urlObj.pathname.slice(8) || "/") + urlObj.search;
  const up = net.connect(HUB_PORT, HUB_HOST, () => {
    const lines = [`${req.method} ${targetPath} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i], kl = k.toLowerCase();
      const v = kl === "host" ? `${HUB_HOST}:${HUB_PORT}`
        : kl === "origin" ? `http://${HUB_HOST}:${HUB_PORT}`
        : kl === "referer" ? `http://${HUB_HOST}:${HUB_PORT}/`
        : req.rawHeaders[i + 1];
      lines.push(`${k}: ${v}`);
    }
    up.write(lines.join("\r\n") + "\r\n\r\n");
    if (head?.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  up.on("error", () => socket.destroy());
  up.on("close", () => socket.destroy());
  socket.on("error", () => up.destroy());
  socket.on("close", () => up.destroy());
}
