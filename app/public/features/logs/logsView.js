"use strict";

import { state } from "../../core/appState.js";
import { $ } from "../../core/dom.js";
import { t } from "../../core/i18n.js";

const MAX_LOGS = 100;
let lastRenderedSig = "";

function getLogsSignature(logs) {
  if (!logs.length) return "0:";
  const last = logs[logs.length - 1] || {};
  return `${logs.length}:${last.ts || ""}:${last.type || ""}:${last.summary || ""}:${last.detail || ""}`;
}

function createLogRow(item) {
  const row = document.createElement("div");
  row.className = "log-row";

  const ts = document.createElement("span");
  ts.className = "log-ts";
  ts.textContent = item.ts || "";

  const type = document.createElement("span");
  type.className = "log-type";
  type.textContent = `[${item.type || "info"}]`;

  const summary = document.createElement("span");
  summary.className = "log-summary";
  summary.textContent = item.summary || "";

  const detail = document.createElement("span");
  detail.className = "log-detail";
  detail.textContent = item.detail || "";

  row.append(ts, type, summary, detail);
  return row;
}

function renderEmptyState(box) {
  box.textContent = "";
  const empty = document.createElement("div");
  empty.className = "empty-state";
  const p = document.createElement("p");
  p.className = "body-5";
  p.textContent = t("ui.logs_empty");
  empty.appendChild(p);
  box.appendChild(empty);
}

export function renderLogs() {
  const box = $("logs-container");
  if (!box) return;

  const rawLogs = Array.isArray(state.logs) ? state.logs : [];
  const logs = rawLogs.length > MAX_LOGS ? rawLogs.slice(-MAX_LOGS) : rawLogs;
  const sig = getLogsSignature(logs);
  if (sig === lastRenderedSig) return;
  lastRenderedSig = sig;

  if (!logs.length) {
    renderEmptyState(box);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = logs.length - 1; i >= 0; i -= 1) {
    frag.appendChild(createLogRow(logs[i] || {}));
  }
  box.textContent = "";
  box.appendChild(frag);
}

export function appendLogEntry(entry) {
  if (!entry || typeof entry !== "object") return;
  if (!Array.isArray(state.logs)) state.logs = [];
  state.logs.push(entry);
  if (state.logs.length > MAX_LOGS) {
    state.logs.splice(0, state.logs.length - MAX_LOGS);
  }

  const box = $("logs-container");
  if (!box) {
    lastRenderedSig = "";
    return;
  }

  box.querySelector(".empty-state")?.remove();
  box.insertBefore(createLogRow(entry), box.firstChild);
  while (box.children.length > MAX_LOGS) {
    box.lastElementChild?.remove();
  }
  lastRenderedSig = getLogsSignature(state.logs);
}
