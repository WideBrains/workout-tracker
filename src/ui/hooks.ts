import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../db/db';
import { toISODate } from '../domain/dates';
import { defaultSettings } from '../domain/seed';
import type { Settings } from '../domain/types';

// ---------- live data ----------

export const usePlan = () => useLiveQuery(() => db.plan.get('current'), []);
export const useSessions = () => useLiveQuery(() => db.sessions.toArray(), []);
export const useSession = (id: string | undefined) => useLiveQuery(() => (id ? db.sessions.get(id) : undefined), [id]);
export const useBodyWeight = () => useLiveQuery(() => db.bodyweight.orderBy('date').toArray(), []);
export const useCardio = () => useLiveQuery(() => db.cardio.orderBy('date').toArray(), []);
export const useSkips = () => useLiveQuery(() => db.skips.toArray(), []);
export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get('settings'), []) ?? defaultSettings();
}

// ---------- today (re-evaluated on resume and every minute, so midnight rolls over) ----------

export function useToday(): string {
  const [today, setToday] = useState(() => toISODate(new Date()));
  useEffect(() => {
    const update = () => setToday(toISODate(new Date()));
    const t = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
}

// ---------- screen wake lock ----------

export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      if (lock && !lock.released) return;
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* denied (low battery etc.) — not fatal */
      }
    };
    // iOS releases the lock when the app is backgrounded; re-acquire on return.
    const onVis = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

// ---------- rest timer (timestamp based, persisted) ----------

interface RestState {
  endsAt: number;
  total: number;
  label: string;
}
const REST_KEY = 'wt.rest';
type Listener = () => void;
const listeners = new Set<Listener>();
let restState: RestState | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(REST_KEY) ?? 'null');
  } catch {
    return null;
  }
})();

function setRest(next: RestState | null) {
  restState = next;
  if (next) localStorage.setItem(REST_KEY, JSON.stringify(next));
  else localStorage.removeItem(REST_KEY);
  listeners.forEach((l) => l());
}

export const restTimer = {
  start(seconds: number, label: string) {
    setRest({ endsAt: Date.now() + seconds * 1000, total: seconds, label });
  },
  add(seconds: number) {
    if (!restState) return;
    const base = Math.max(restState.endsAt, Date.now());
    setRest({ ...restState, endsAt: base + seconds * 1000, total: restState.total + seconds });
  },
  clear() {
    setRest(null);
  },
};

function useNow(active: boolean, interval = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, interval);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [active, interval]);
  return now;
}

export function useRestTimer() {
  const state = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => restState,
  );
  const now = useNow(!!state);
  // Remaining time is always derived from the stored end timestamp, so it is
  // correct after iOS suspends the page (lock screen / app switch).
  const remainingMs = state ? state.endsAt - now : 0;
  return { state, remainingMs, done: !!state && remainingMs <= 0 };
}

// ---------- sound cue (needs a user gesture to unlock on iOS) ----------

let audioCtx: AudioContext | null = null;
export function unlockAudio() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
  } catch {
    /* no audio */
  }
}
export function beep() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  for (const [i, f] of [880, 1320].entries()) {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.3, t0 + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.16);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + i * 0.18);
    o.stop(t0 + i * 0.18 + 0.17);
  }
  navigator.vibrate?.([200, 100, 200]);
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
