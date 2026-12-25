import { useSyncExternalStore } from 'react';
import { buildSeed, STORE_VERSION, DEFAULT_PARTICIPANT_EVENTS } from './seed';

const STORAGE_KEY = 'robovault.demo.store.v1';
const listeners = new Set();

function persist(next) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (err) {
    console.warn('[RoboVault] Unable to persist demo data', err);
  }
}

function loadInitial() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === STORE_VERSION && Array.isArray(parsed.inventory)) {
        return {
          ...parsed,
          carryLists: Array.isArray(parsed.carryLists) ? parsed.carryLists : [],
          deletedItems: Array.isArray(parsed.deletedItems) ? parsed.deletedItems : [],
          canceledIdCards: Array.isArray(parsed.canceledIdCards) ? parsed.canceledIdCards : [],
          qrRegistry: Array.isArray(parsed.qrRegistry) ? parsed.qrRegistry : [],
          bags: Array.isArray(parsed.bags) ? parsed.bags : [],
          bagContents: Array.isArray(parsed.bagContents) ? parsed.bagContents : [],
          bagAuditLogs: Array.isArray(parsed.bagAuditLogs) ? parsed.bagAuditLogs : [],
        };
      }
      // Non-destructive upgrade from v4: keep the workspace, add the new
      // participant "event" field to seeded accounts that do not have one yet.
      if (parsed && parsed.version === 4 && Array.isArray(parsed.inventory) && Array.isArray(parsed.users)) {
        const migrated = {
          ...parsed,
          version: STORE_VERSION,
          users: parsed.users.map((u) =>
            u.role === 'participant'
              ? { ...u, event: u.event ?? DEFAULT_PARTICIPANT_EVENTS[u.id] ?? '' }
              : u,
          ),
        };
        persist(migrated);
        return migrated;
      }
    }
  } catch (err) {
    console.warn('[RoboVault] Unable to read demo data, reseeding', err);
  }
  const seeded = buildSeed();
  persist(seeded);
  return seeded;
}

let state = loadInitial();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function mutate(updater) {
  const draft = typeof updater === 'function' ? updater(state) : { ...state, ...updater };
  state = draft;
  if (state.version !== 'firestore') {
    persist(state);
  }
  emit();
  return state;
}

export function resetDemoData() {
  state = buildSeed();
  persist(state);
  emit();
  return state;
}

export function useStore() {
  return useSyncExternalStore(subscribe, getState, getState);
}

// Keep multiple tabs in sync during the demo.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (state.version === 'firestore') return;
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      if (parsed?.version === STORE_VERSION) {
        state = parsed;
        emit();
      }
    } catch {
      /* ignore malformed payloads */
    }
  });
}
