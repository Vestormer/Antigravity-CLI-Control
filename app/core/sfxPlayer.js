import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const SFX_DIR = path.resolve(import.meta.dirname, "..", "SFX");
const SFX_FILES = {
  done: "HoanThanh.wav",
  alert12: "Thongbaolan1&2.wav",
  alert3: "Thongbaolan3.wav"
};
const PS_CMD =
  "$p=New-Object System.Media.SoundPlayer($env:SFX_FILE);$n=[int]$env:SFX_REPEAT;for($i=0;$i -lt $n;$i++){$p.PlaySync();if($i -lt $n-1){Start-Sleep -Milliseconds 300}}";

let playChain = Promise.resolve();
const alertTimers = new Map();
const activeProcs = new Map();
const tagGens = new Map();

const normTag = (t) => String(t || "default").slice(0, 64);
const getGen = (t) => tagGens.get(t) || 0;

function killTagProcs(tag = null) {
  if (tag) {
    const t = normTag(tag);
    tagGens.set(t, getGen(t) + 1);
    const set = activeProcs.get(t);
    if (set) {
      for (const ch of set) { try { ch.kill(); } catch {} }
      activeProcs.delete(t);
    }
    return;
  }
  for (const t of new Set([...tagGens.keys(), ...activeProcs.keys()])) {
    tagGens.set(t, getGen(t) + 1);
  }
  for (const set of activeProcs.values()) {
    for (const ch of set) { try { ch.kill(); } catch {} }
  }
  activeProcs.clear();
}

function runWav(filePath, repeat, tag, gen) {
  if (getGen(tag) !== gen) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const set = activeProcs.get(tag);
      if (set) {
        set.delete(child);
        if (!set.size) activeProcs.delete(tag);
      }
      resolve();
    };
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", PS_CMD],
      {
        windowsHide: true,
        stdio: "ignore",
        env: { ...process.env, SFX_FILE: filePath, SFX_REPEAT: String(repeat) }
      }
    );
    if (!activeProcs.has(tag)) activeProcs.set(tag, new Set());
    activeProcs.get(tag).add(child);
    const timer = setTimeout(() => { try { child.kill(); } catch {} finish(); }, repeat * 6000 + 5000);
    timer.unref?.();
    child.once("error", finish);
    child.once("close", finish);
  });
}

export function playSfx(key, repeat = 1, tag = null) {
  const file = Object.hasOwn(SFX_FILES, key) ? SFX_FILES[key] : null;
  if (!file) return false;
  const filePath = path.join(SFX_DIR, file);
  if (!existsSync(filePath)) return false;
  const count = Math.min(5, Math.max(1, Math.floor(Number(repeat) || 1)));
  const t = normTag(tag || key);
  const gen = getGen(t);
  playChain = playChain.then(() => runWav(filePath, count, t, gen)).catch(() => {});
  return true;
}

export function startApprovalAlert(key = "default") {
  const k = normTag(key);
  if (alertTimers.has(k)) return false;
  playSfx("alert12", 1, k);
  const t5 = setTimeout(() => { if (alertTimers.has(k)) playSfx("alert12", 1, k); }, 5000);
  const t15 = setTimeout(() => {
    if (!alertTimers.has(k)) return;
    alertTimers.delete(k);
    playSfx("alert3", 3, k);
  }, 15000);
  t5.unref?.();
  t15.unref?.();
  alertTimers.set(k, { t5, t15 });
  return true;
}

export function cancelApprovalAlert(key = null) {
  if (key) {
    const k = normTag(key);
    const entry = alertTimers.get(k);
    if (entry) {
      clearTimeout(entry.t5);
      clearTimeout(entry.t15);
      alertTimers.delete(k);
    }
    killTagProcs(k);
    return;
  }
  for (const entry of alertTimers.values()) {
    clearTimeout(entry.t5);
    clearTimeout(entry.t15);
  }
  alertTimers.clear();
  killTagProcs(null);
}

export function stopSfxPlayer() {
  cancelApprovalAlert(null);
}
