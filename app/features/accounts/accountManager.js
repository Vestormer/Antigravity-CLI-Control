import { randomBytes } from "node:crypto";
import { loadConfig, saveConfig } from "../../core/configStore.js";
import { getSwitchState, isShuttingDown, runAgy } from "../../core/agyRunner.js";
import { addLog, broadcast } from "../../core/sseLog.js";
import { fetchFastDaemonUsage, parseUsage } from "./daemonUsage.js";
import { t } from "../../i18n/t.js";

let usageInFlight = null;
let usagePollTimer = null;
let lastSyncSig = "";
let usage = null;
let authSignedIn = false;
let authEmail = null;
let onStateChangeCb = null;

export function setAccountStateHook(fn) {
  onStateChangeCb = typeof fn === "function" ? fn : null;
}

export function getAuthState() {
  return { usage, authSignedIn, authEmail };
}

export async function checkAuthStatus() {
  const statusRes = await runAgy(["login", "--status"], { timeoutMs: 15000 }).catch(() => ({ stdout: "", stderr: "" }));
  const statusText = `${statusRes.stdout || ""} ${statusRes.stderr || ""}`.trim();
  const notSignedIn = /not signed in|not logged in|no active account/i.test(statusText);
  const emailMatch = statusText.match(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/);
  const signedIn = !notSignedIn && (/signed in as/i.test(statusText) || Boolean(emailMatch));
  const email = signedIn && emailMatch ? emailMatch[0] : null;
  return { signedIn, email };
}

export async function refreshUsage({ background = false } = {}) {
  if (background && (isShuttingDown() || getSwitchState() !== "idle")) {
    return { authSignedIn, authEmail, email: authEmail, usage };
  }
  if (usageInFlight) return usageInFlight;
  usageInFlight = (async () => {
    const fast = await fetchFastDaemonUsage();
    if (fast && fast.signedIn) {
      authSignedIn = fast.signedIn;
      authEmail = fast.email;
      usage = fast.usage;
    } else {
      const { signedIn, email } = await checkAuthStatus();
      authSignedIn = signedIn;
      authEmail = email;
      const usageRes = await runAgy(["usage"], { timeoutMs: 20000 }).catch(() => ({ code: 1, stdout: "" }));
      usage = usageRes.code === 0 ? parseUsage(usageRes.stdout) : null;
    }
    const cfg = loadConfig();
    const sig = JSON.stringify({ authSignedIn, authEmail, usage });
    const changed = sig !== lastSyncSig;
    lastSyncSig = sig;
    if (changed) {
      if (authSignedIn && authEmail) {
        const lowerEmail = authEmail.toLowerCase();
        const matched = (cfg.accounts || []).find((a) => a.email && a.email.toLowerCase() === lowerEmail);
        if (matched) {
          if (cfg.activeAccountId !== matched.id || usage) {
            saveConfig((c) => {
              const acc = c.accounts.find((a) => a.id === matched.id);
              if (acc) {
                c.activeAccountId = acc.id;
                if (usage) acc.lastQuota = usage;
              }
            });
          }
        } else if (cfg.activeAccountId !== null) {
          saveConfig((c) => { c.activeAccountId = null; });
        }
      } else if (cfg.activeAccountId !== null) {
        saveConfig((c) => { c.activeAccountId = null; });
      }
    }
    broadcast("usage", { usage, authSignedIn, authEmail, config: loadConfig() });
    return { authSignedIn, authEmail, email: authEmail, usage };
  })().finally(() => { usageInFlight = null; });
  return usageInFlight;
}

export function startUsagePolling() {
  if (usagePollTimer || process.env.NO_TUNNEL === "1") return;
  usagePollTimer = setInterval(() => {
    refreshUsage({ background: true }).catch(() => {});
  }, 10000);
  usagePollTimer.unref?.();
}

export function stopUsagePolling() {
  if (usagePollTimer) {
    clearInterval(usagePollTimer);
    usagePollTimer = null;
  }
}

export async function linkCurrentAccount({ name, email } = {}) {
  const { signedIn, email: liveEmail } = await checkAuthStatus();
  if (!signedIn || !liveEmail) {
    throw new Error(t("backend.acc_no_signed_in"));
  }
  const cfg = loadConfig();
  const lowerEmail = liveEmail.toLowerCase();
  const existing = (cfg.accounts || []).find((a) => a.email && a.email.toLowerCase() === lowerEmail);
  let resultAccount = null;
  let updated = false;
  saveConfig((c) => {
    const found = c.accounts.find((a) => a.email && a.email.toLowerCase() === lowerEmail);
    if (found) {
      if (name && name.trim()) found.name = name.trim();
      found.enabled = true;
      c.activeAccountId = found.id;
      if (usage) found.lastQuota = usage;
      resultAccount = found;
      updated = true;
    } else {
      const acc = {
        id: randomBytes(6).toString("hex"),
        name: (name || "").trim() || liveEmail.split("@")[0],
        email: liveEmail,
        token: randomBytes(24).toString("hex"),
        enabled: true,
        lastQuota: usage || null
      };
      c.accounts.push(acc);
      c.activeAccountId = acc.id;
      resultAccount = acc;
      updated = false;
    }
  });
  addLog("account", t(updated ? "backend.acc_relinked" : "backend.acc_linked_current", { email: liveEmail }));
  onStateChangeCb?.();
  return { account: resultAccount, updated, config: loadConfig() };
}

export async function handleAccountAction(body = {}) {
  const allowedActions = ["add", "link_current", "toggle", "rotate", "rename", "delete"];
  if (!allowedActions.includes(body.action)) {
    return { statusCode: 400, payload: { error: t("backend.acc_invalid_action") } };
  }
  if (body.action === "link_current") {
    try {
      const result = await linkCurrentAccount({ name: body.name, email: body.email });
      return { statusCode: 200, payload: result };
    } catch (err) {
      return { statusCode: 400, payload: { error: err.message } };
    }
  }
  if (body.action === "add") {
    const name = String(body.name || "").trim();
    const email = body.email ? String(body.email).trim() : null;
    if (!name && !email) {
      return { statusCode: 400, payload: { error: t("backend.acc_name_required") } };
    }
    if (email) {
      if (!/^[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}$/.test(email)) {
        return { statusCode: 400, payload: { error: t("backend.acc_invalid_email") } };
      }
      const existing = (loadConfig().accounts || []).find((a) => a.email && a.email.toLowerCase() === email.toLowerCase());
      if (existing) {
        return { statusCode: 409, payload: { error: t("backend.acc_email_exists", { email }) } };
      }
    }
    const cfg = saveConfig((c) => {
      c.accounts.push({
        id: randomBytes(6).toString("hex"),
        name: name || email.split("@")[0],
        email,
        token: randomBytes(24).toString("hex"),
        enabled: true,
        lastQuota: null
      });
    });
    onStateChangeCb?.();
    return { statusCode: 200, payload: cfg };
  }

  const currentCfg = loadConfig();
  const targetAcc = (currentCfg.accounts || []).find((a) => a.id === body.id);
  if (!targetAcc) {
    return { statusCode: 404, payload: { error: t("backend.acc_not_found") } };
  }
  if (body.action === "rename") {
    const newName = String(body.name || "").trim();
    if (!newName) return { statusCode: 400, payload: { error: t("backend.acc_name_empty") } };
  }
  let deletedWasActive = false;
  const deletedLabel = targetAcc.name || targetAcc.id;
  const cfg = saveConfig((c) => {
    const acc = c.accounts.find((a) => a.id === body.id);
    if (!acc) return;
    if (body.action === "rename") acc.name = String(body.name).trim();
    else if (body.action === "toggle") acc.enabled = body.enabled !== undefined ? Boolean(body.enabled) : !acc.enabled;
    else if (body.action === "rotate") acc.token = randomBytes(24).toString("hex");
    else if (body.action === "delete") {
      c.accounts = c.accounts.filter((a) => a.id !== body.id);
      if (c.activeAccountId === body.id) {
        c.activeAccountId = null;
        deletedWasActive = true;
      }
    }
  });
  if (deletedWasActive) {
    addLog("account", t("backend.acc_deleted_active", { label: deletedLabel }));
  }
  onStateChangeCb?.();
  return { statusCode: 200, payload: cfg };
}
