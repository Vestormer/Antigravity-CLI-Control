"use strict";

import { t } from "./i18n.js";
function buildApiError(res, data) {
  const safeData = data && typeof data === "object" ? data : {};
  const err = new Error(safeData.error || t("ui.server_error_status", { status: res.status }));
  err.status = res.status;
  err.data = safeData;
  if (safeData.suggestedHostname !== undefined) {
    err.suggestedHostname = safeData.suggestedHostname;
  }
  if (safeData.zone !== undefined) {
    err.zone = safeData.zone;
  }
  return err;
}

async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return {};
  }
}

export async function fetchJson(url, { signal } = {}) {
  const res = await fetch(url, { signal });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw buildApiError(res, data);
  }
  return data;
}

export async function postJson(url, body = {}, { signal } = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw buildApiError(res, data);
  }
  return data;
}
