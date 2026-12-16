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

// ---------- rest alarm (needs a user gesture to unlock on iOS) ----------

let audioCtx: AudioContext | null = null;
let master: GainNode | null = null;

/** Call from a tap (Log set, Start rest): iOS only lets audio start inside a user gesture. */
export function unlockAudio() {
  try {
    // iOS 17+: play like media, so the ring/silent switch doesn't mute the alarm.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    if (!audioCtx) {
      audioCtx = new AudioContext();
      // Compressor + high gain = as loud as the speaker allows without clipping.
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 12;
      master = audioCtx.createGain();
      master.gain.value = 1;
      master.connect(comp).connect(audioCtx.destination);
    }
    if (audioCtx.state !== 'running') void audioCtx.resume();
  } catch {
    /* no audio */
  }
}

/** One alarm burst: four sharp pulses around 2-3 kHz, where hearing is most sensitive. */
function alarmBurst() {
  if (!audioCtx || !master) return;
  if (audioCtx.state !== 'running') void audioCtx.resume();
  const t0 = audioCtx.currentTime + 0.02;
  for (let i = 0; i < 4; i++) {
    const at = t0 + i * 0.16;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'square';
    o.frequency.value = i % 2 ? 2600 : 2100;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.9, at + 0.01);
    g.gain.setValueAtTime(0.9, at + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + 0.13);
  }
  navigator.vibrate?.([300, 100, 300]);
}

let alarmLoop: ReturnType<typeof setInterval> | null = null;
/** Ring until stopAlarm(): a burst every 1.2 s. Safe to call repeatedly. */
export function startAlarm() {
  if (alarmLoop) return;
  alarmBurst();
  alarmLoop = setInterval(alarmBurst, 1200);
}
export function stopAlarm() {
  if (alarmLoop) clearInterval(alarmLoop);
  alarmLoop = null;
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
