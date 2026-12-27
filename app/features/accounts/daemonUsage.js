import { readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const AGY_CLI_DIR = path.join(os.homedir(), ".gemini", "antigravity-cli");
const DAEMON_CLI_DIR = path.join(AGY_CLI_DIR, "daemon");

export function parseUsage(raw) {
  const out = { gemini: {}, other: {} };
  for (const line of String(raw || "").split(/\r?\n/)) {
    const [group, metric, pct, resetAt = ""] = line.split("\t").map((s) => s.trim());
    if (!group || !metric || !pct) continue;
    const key = /weekly/i.test(metric) ? "weekly" : /five/i.test(metric) ? "fiveHour" : metric;
    const bucket = /gemini/i.test(group) ? out.gemini : out.other;
    bucket[key] = { remaining: pct, resetAt: resetAt || null };
  }
  return out;
}

export async function fetchFastDaemonUsage() {
  try {
    const files = readdirSync(DAEMON_CLI_DIR).filter((f) => /^cli_.*\.json$/i.test(f));
    for (const f of files) {
      try {
        const d = JSON.parse(readFileSync(path.join(DAEMON_CLI_DIR, f), "utf8"));
        const port = d?.httpPort || d?.port;
        const pid = Number(d?.pid);
        if (!port || !pid) continue;
        try { process.kill(pid, 0); } catch (e) { if (e?.code !== "EPERM") continue; }
        const hdr = { "Content-Type": "application/json", "x-codeium-csrf-token": d.csrfToken || "" };
        const [qRes, sRes] = await Promise.all([
          fetch(`http://127.0.0.1:${port}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`, {
            method: "POST", headers: hdr, body: '{"forceRefresh":true}', signal: AbortSignal.timeout(900)
          }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`http://127.0.0.1:${port}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
            method: "POST", headers: hdr, body: '{"metadata":{"ideName":"antigravity","extensionName":"antigravity","locale":"en"}}', signal: AbortSignal.timeout(900)
          }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        ]);
        if (!qRes && !sRes) continue;
        const emailMatch = String(sRes?.userStatus?.email || sRes?.email || qRes?.email || "").trim();
        const out = { gemini: {}, other: {} };
        for (const g of qRes?.response?.groups || qRes?.groups || []) {
          const gName = `${g?.displayName || ""} ${g?.name || ""}`.toLowerCase();
          const isGemini = /gemini|google/.test(gName) && !/claude|gpt|openai|anthropic|\b3p\b/.test(gName);
          for (const b of g?.buckets || []) {
            const id = String(b?.bucketId || b?.name || b?.id || "").toLowerCase();
            if (id.includes("argon")) continue;
            const key = id.includes("weekly") || b?.window === "weekly" ? "weekly"
              : (id.includes("five") || id.includes("5") || b?.window === "five_hour" ? "fiveHour" : null);
            if (!key) continue;
            const pctNum = typeof b?.remainingPercentage === "number" ? b.remainingPercentage
              : typeof b?.remainingFraction === "number" ? b.remainingFraction * 100 : Number(b?.remainingPercent ?? b?.pct);
            if (!Number.isFinite(pctNum)) continue;
            const bucket = isGemini ? out.gemini : out.other;
            if (!bucket[key] || /neon|pro|ultra|advanced|hydrogen/.test(gName)) {
              bucket[key] = { remaining: `${Math.round(pctNum)}%`, resetAt: b?.resetTime || null };
            }
          }
        }
        if (out.gemini.weekly || out.gemini.fiveHour) {
          return { signedIn: Boolean(emailMatch), email: emailMatch || null, usage: out };
        }
      } catch {}
    }
  } catch {}
  return null;
}
