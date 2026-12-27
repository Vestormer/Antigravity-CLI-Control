"use strict";

import { t } from "./i18n.js";
import { fetchJson } from "./apiClient.js";
import { showBanner } from "./dom.js";

export const state = {
  tunnelUrl: null,
  tunnelInfo: null,
  config: {
    autoToken: "",
    accounts: [],
    activeAccountId: null,
    models: { fast: {}, advanced: {} }
  },
  availableModels: [],
  usage: null,
  authSignedIn: false,
  authEmail: null,
  switchState: "idle",
  activeRuns: 0,
  activeRunSlot: null,
  logs: []
};

export const uiState = {
  revealAutoLink: false,
  activeAccountMenuId: null
};

const eventListeners = new Map();

export function onAppEvent(event, fn) {
  if (!event || typeof fn !== "function") {
    return () => {};
  }
  let set = eventListeners.get(event);
  if (!set) {
    set = new Set();
    eventListeners.set(event, set);
  }
  set.add(fn);
  return () => {
    set.delete(fn);
    if (set.size === 0) {
      eventListeners.delete(event);
    }
  };
}

export function emitAppEvent(event, payload) {
  const set = eventListeners.get(event);
  if (!set || set.size === 0) return;
  for (const fn of set) {
    fn(payload);
  }
}

export function patchState(next) {
  if (!next || typeof next !== "object") {
    return state;
  }
  Object.assign(state, next);
  emitAppEvent("state", state);
  return state;
}

export async function fetchState({ signal, onError } = {}) {
  try {
    const data = await fetchJson("/api/state", { signal });
    return patchState(data);
  } catch (err) {
    if (err?.name === "AbortError") {
      throw err;
    }
    if (typeof onError === "function") {
      onError(err);
    } else {
      showBanner(err?.message || t("ui.state_load_err"), "error");
    }
    throw err;
  }
}
