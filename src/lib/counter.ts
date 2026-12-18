/**
 * One clock for the whole page.
 *
 * Counters never accumulate. Every second each one asks the model for the value
 * at the current timestamp, so throttled tabs, sleep and refreshes cannot cause
 * drift: the next tick is always right.
 */
import { useSyncExternalStore } from 'react';

const SECOND = 1000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let pausedAt: number | null = null;

const wallClock = () => Math.floor(Date.now() / SECOND) * SECOND;
const current = () => pausedAt ?? wallClock();

const notify = () => listeners.forEach((listener) => listener());

function schedule() {
  clearTimeout(timer);
  if (listeners.size === 0 || pausedAt !== null) return;
  // Wake just after the next whole second.
  timer = setTimeout(() => {
    notify();
    schedule();
  }, SECOND - (Date.now() % SECOND) + 5);
}

function catchUp() {
  if (document.visibilityState === 'visible') {
    notify();
    schedule();
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) document.addEventListener('visibilitychange', catchUp);
  listeners.add(listener);
  if (listeners.size === 1) schedule();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', catchUp);
    }
  };
}

/** The current time in ms, updated every `seconds` seconds and frozen while paused. */
export function useNow(seconds = 1): number {
  const step = seconds * SECOND;
  return useSyncExternalStore(subscribe, () => Math.floor(current() / step) * step);
}

export function usePaused(): [boolean, () => void] {
  const paused = useSyncExternalStore(subscribe, () => pausedAt !== null);
  return [paused, togglePaused];
}

export function togglePaused() {
  pausedAt = pausedAt === null ? wallClock() : null;
  notify();
  schedule();
}

export function startOfUtcDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export const startOfUtcYear = (ms: number): number => Date.UTC(new Date(ms).getUTCFullYear(), 0, 1);

const SESSION_KEY = 'apc-session-start';
const SESSION_LIMIT = 12 * 60 * 60 * SECOND;

/** When this visit began. Survives a refresh in the same tab, where storage allows it. */
export function readSessionStart(now = Date.now()): number {
  try {
    const stored = Number(sessionStorage.getItem(SESSION_KEY));
    if (stored > 0 && stored <= now && now - stored < SESSION_LIMIT) return stored;
    sessionStorage.setItem(SESSION_KEY, String(now));
  } catch {
    // Storage can be blocked. The visit then simply starts at page load.
  }
  return now;
}
