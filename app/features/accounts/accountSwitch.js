import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { loadConfig, saveConfig } from "../../core/configStore.js";
import { AGY_BIN, cancelDrain, getSwitchState, isShuttingDown, killProc, runAgy, setSwitchState, waitForDrain } from "../../core/agyRunner.js";
import { addLog, broadcast } from "../../core/sseLog.js";
import { checkAuthStatus, refreshUsage } from "./accountManager.js";
import { scanModels } from "../models/modelPolicy.js";
import { t } from "../../i18n/t.js";

let loginProc = null;
let switchCancelled = false;
let switchRunId = 0;
let onStateChangeCb = null;
let hubHooks = {
  getHubStatus: null,
  stopHub: null,
  startHub: null,
  ensureCliDaemon: null
};

export function configureAccountHubHooks(hooks = {}) {
  hubHooks = { ...hubHooks, ...hooks };
}

export function setSwitchStateHook(fn) {
  onStateChangeCb = typeof fn === "function" ? fn : null;
}

export function cancelAccountSwitch() {
  const wasActive = getSwitchState() !== "idle";
  switchCancelled = true;
  switchRunId++;
  cancelDrain();
  killProc(loginProc);
  loginProc = null;
  if (wasActive) {
    setSwitchState("idle");
    addLog("account", t("backend.acc_switch_cancelled"));
    broadcast("switch_error", { message: t("backend.acc_switch_cancelled_msg"), cancelled: true });
  }
}

export function stopAccountSwitch() {
  switchCancelled = true;
  switchRunId++;
  cancelDrain();
  killProc(loginProc);
  loginProc = null;
}

export async function startAccountSwitch({ accountId, name, email } = {}) {
  if (getSwitchState() !== "idle") throw new Error(t("backend.acc_switch_in_progress"));
  const myRunId = ++switchRunId;
  switchCancelled = false;
  const isAborted = () => switchCancelled || myRunId !== switchRunId;
  let shouldRestartHub = false;
  try {
    setSwitchState("draining");
    await waitForDrain();
    if (isAborted()) return;

    let hubSt = null;
    if (typeof hubHooks.getHubStatus === "function") {
      try {
        hubSt = await Promise.resolve(hubHooks.getHubStatus()).catch(() => null);
      } catch {
        hubSt = null;
      }
    }
    if (hubSt && hubSt.managed && hubSt.running && typeof hubHooks.stopHub === "function") {
      shouldRestartHub = true;
      broadcast("hub", { ...hubSt, running: false, starting: true });
      try {
        await Promise.resolve(hubHooks.stopHub()).catch(() => null);
      } catch {}
    }
    if (isAborted()) return;

    setSwitchState("logging_out");
    await runAgy(["logout"], { timeoutMs: 15000 }).catch(() => {});
    if (isAborted()) return;
    let postLogout = await checkAuthStatus();
    if (postLogout.signedIn) {
      await runAgy(["logout"], { timeoutMs: 15000 }).catch(() => {});
      if (isAborted()) return;
      postLogout = await checkAuthStatus();
      if (postLogout.signedIn) {
        throw new Error(t("backend.acc_signout_err"));
      }
    }

    setSwitchState("waiting_login");
    loginProc = spawn(AGY_BIN, ["login"], { shell: false, windowsHide: true });
    let loginExited = false;
    loginProc.on("close", () => { loginExited = true; });
    loginProc.on("error", () => { loginExited = true; });

    let detectedEmail = null;
    for (let i = 0; i < 90 && !isAborted(); i++) {
      await new Promise((r) => setTimeout(r, 2000));
      if (isAborted()) break;
      const st = await checkAuthStatus();
      if (st.signedIn && st.email) {
        detectedEmail = st.email;
        break;
      }
      if (loginExited) {
        await new Promise((r) => setTimeout(r, 1500));
        if (isAborted()) break;
        const finalSt = await checkAuthStatus();
        if (finalSt.signedIn && finalSt.email) {
          detectedEmail = finalSt.email;
          break;
        }
        throw new Error(t("backend.acc_login_closed"));
      }
    }
    killProc(loginProc);
    loginProc = null;
    if (isAborted()) return;
    if (!detectedEmail) throw new Error(t("backend.acc_login_timeout"));

    setSwitchState("refreshing");
    const lowerDetected = detectedEmail.toLowerCase();
    saveConfig((c) => {
      const byEmail = c.accounts.find((a) => a.email && a.email.toLowerCase() === lowerDetected);
      if (accountId) {
        const target = c.accounts.find((a) => a.id === accountId);
        if (target) {
          if (!target.email) {
            target.email = detectedEmail;
            c.activeAccountId = target.id;
          } else if (target.email.toLowerCase() === lowerDetected) {
            c.activeAccountId = target.id;
          } else if (byEmail) {
            c.activeAccountId = byEmail.id;
            addLog("account", t("backend.acc_warn_switched_matched", { email: detectedEmail, name: byEmail.name }));
          } else {
            const acc = {
              id: randomBytes(6).toString("hex"),
              name: detectedEmail.split("@")[0],
              email: detectedEmail,
              token: randomBytes(24).toString("hex"),
              enabled: true,
              lastQuota: null
            };
            c.accounts.push(acc);
            c.activeAccountId = acc.id;
            addLog("account", t("backend.acc_warn_created_new", { email: detectedEmail, target: target.email }));
          }
          return;
        }
      }
      if (byEmail) {
        if (name && name.trim()) byEmail.name = name.trim();
        byEmail.enabled = true;
        c.activeAccountId = byEmail.id;
        addLog("account", t("backend.acc_merged_reopened", { email: detectedEmail }));
      } else {
        const id = randomBytes(6).toString("hex");
        c.accounts.push({
          id,
          name: (name || "").trim() || detectedEmail.split("@")[0],
          email: detectedEmail,
          token: randomBytes(24).toString("hex"),
          enabled: true,
          lastQuota: null
        });
        c.activeAccountId = id;
      }
    });
    await Promise.allSettled([refreshUsage(), scanModels(onStateChangeCb)]);
    onStateChangeCb?.();
    addLog("account", t("backend.acc_switched_to", { email: detectedEmail }));
  } catch (err) {
    if (!isAborted()) {
      addLog("account", t("backend.acc_switch_failed"), err.message);
      broadcast("switch_error", { message: err.message });
    }
  } finally {
    if (myRunId === switchRunId) {
      killProc(loginProc);
      loginProc = null;
    }
    if (!isShuttingDown() && (myRunId === switchRunId || getSwitchState() === "idle")) {
      if (typeof hubHooks.ensureCliDaemon === "function") {
        try {
          await Promise.resolve(hubHooks.ensureCliDaemon()).catch(() => null);
        } catch {}
      }
      if (shouldRestartHub && !isShuttingDown() && (myRunId === switchRunId || getSwitchState() === "idle") && typeof hubHooks.startHub === "function") {
        let st = null;
        try {
          st = await Promise.resolve(hubHooks.startHub()).catch(() => null);
        } catch {
          st = null;
        }
        if (st) broadcast("hub", st);
      }
    }
    if (myRunId === switchRunId) setSwitchState("idle");
  }
}
