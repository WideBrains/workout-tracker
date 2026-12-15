import { addDays, daysBetween, weekStart } from './dates';
import { workingSets } from './progression';
import type { BodyWeightEntry, CardioEntry, ExerciseLog, ISODate, Session, SetLog } from './types';

// ---------- basic calculations ----------

/** Epley estimated 1RM. One rep returns the weight itself. */
export function epley1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export function setVolume(s: SetLog): number {
  return s.isWarmup ? 0 : s.weight * s.reps;
}

export function exerciseVolume(ex: ExerciseLog): number {
  return ex.sets.reduce((a, s) => a + setVolume(s), 0);
}

export function sessionVolume(s: Session): number {
  return s.exercises.reduce((a, e) => a + exerciseVolume(e), 0);
}

export function sessionWorkingSets(s: Session): number {
  return s.exercises.reduce((a, e) => a + workingSets(e.sets).length, 0);
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// ---------- weekly sets per muscle ----------

/** Hard (non warm-up) sets per muscle for the week starting `weekStartDate`. */
export function weeklyHardSets(sessions: Session[], weekStartDate: ISODate): Record<string, number> {
  const end = addDays(weekStartDate, 6);
  const out: Record<string, number> = {};
  for (const s of sessions) {
    if (s.date < weekStartDate || s.date > end) continue;
    for (const e of s.exercises) {
      const n = workingSets(e.sets).length;
      if (n) out[e.muscle] = (out[e.muscle] ?? 0) + n;
    }
  }
  return out;
}

export interface WeekSets {
  weekStart: ISODate;
  sets: Record<string, number>;
}

/** Hard sets per muscle for the last `weeks` weeks ending with the week of `today` (oldest first). */
export function weeklyHardSetsHistory(sessions: Session[], today: ISODate, weeks = 8): WeekSets[] {
  const current = weekStart(today);
  const out: WeekSets[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(current, -7 * i);
    out.push({ weekStart: ws, sets: weeklyHardSets(sessions, ws) });
  }
  return out;
}

export function weeklyVolumeHistory(sessions: Session[], today: ISODate, weeks = 8): { weekStart: ISODate; volume: number; sets: number }[] {
  const current = weekStart(today);
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(current, -7 * i);
    const we = addDays(ws, 6);
    const inWeek = sessions.filter((s) => s.date >= ws && s.date <= we);
    out.push({
      weekStart: ws,
      volume: Math.round(inWeek.reduce((a, s) => a + sessionVolume(s), 0)),
      sets: inWeek.reduce((a, s) => a + sessionWorkingSets(s), 0),
    });
  }
  return out;
}

// ---------- per-exercise progress ----------

export interface ExercisePoint {
  date: ISODate;
  sessionId: string;
  topWeight: number;
  totalReps: number;
  bestReps: number;
  volume: number;
  e1rm: number;
  /** New best for this metric vs. all earlier sessions. */
  pr: { weight: boolean; e1rm: boolean; volume: boolean; reps: boolean };
}

function bySessionOrder(a: Session, b: Session) {
  return a.date === b.date ? a.startedAt.localeCompare(b.startedAt) : a.date.localeCompare(b.date);
}

export function exerciseProgress(sessions: Session[], movementId: string): ExercisePoint[] {
  const pts: ExercisePoint[] = [];
  let best = { weight: 0, e1rm: 0, volume: 0, reps: 0 };
  for (const s of [...sessions].sort(bySessionOrder)) {
    const logs = s.exercises.filter((e) => e.movementId === movementId);
    const work = logs.flatMap((e) => workingSets(e.sets));
    if (!work.length) continue;
    const topWeight = Math.max(...work.map((x) => x.weight));
    const totalReps = work.reduce((a, x) => a + x.reps, 0);
    const bestReps = Math.max(...work.map((x) => x.reps));
    const volume = work.reduce((a, x) => a + x.weight * x.reps, 0);
    const e1rm = r1(Math.max(...work.map((x) => epley1RM(x.weight, x.reps))));
    const first = pts.length === 0;
    const pr = {
      weight: !first && topWeight > best.weight,
      e1rm: !first && e1rm > best.e1rm,
      volume: !first && volume > best.volume,
      reps: !first && bestReps > best.reps,
    };
    best = {
      weight: Math.max(best.weight, topWeight),
      e1rm: Math.max(best.e1rm, e1rm),
      volume: Math.max(best.volume, volume),
      reps: Math.max(best.reps, bestReps),
    };
    pts.push({ date: s.date, sessionId: s.id, topWeight, totalReps, bestReps, volume, e1rm, pr });
  }
  return pts;
}

export interface SessionPR {
  movementId: string;
  name: string;
  kinds: ('weight' | 'e1rm' | 'reps' | 'volume')[];
}

/** PRs hit in a session compared with all earlier sessions. Weighted lifts report weight/e1RM; bodyweight lifts report reps. */
export function sessionPRs(sessions: Session[], session: Session): SessionPR[] {
  const out: SessionPR[] = [];
  const all = sessions.some((s) => s.id === session.id) ? sessions : [...sessions, session];
  for (const e of session.exercises) {
    const pts = exerciseProgress(all, e.movementId);
    const p = pts.find((x) => x.sessionId === session.id);
    if (!p) continue;
    const kinds: SessionPR['kinds'] = [];
    if (p.topWeight > 0) {
      if (p.pr.weight) kinds.push('weight');
      if (p.pr.e1rm) kinds.push('e1rm');
    } else if (p.pr.reps) kinds.push('reps');
    if (p.pr.volume && p.topWeight > 0) kinds.push('volume');
    if (kinds.length && !out.some((o) => o.movementId === e.movementId)) out.push({ movementId: e.movementId, name: e.name, kinds });
  }
  return out;
}

/** Distinct movements seen in logs, with the latest name used. */
export function loggedMovements(sessions: Session[]): { movementId: string; name: string; muscle: string; count: number }[] {
  const map = new Map<string, { movementId: string; name: string; muscle: string; count: number; last: string }>();
  for (const s of sessions) {
    for (const e of s.exercises) {
      if (!workingSets(e.sets).length) continue;
      const cur = map.get(e.movementId);
      if (!cur) map.set(e.movementId, { movementId: e.movementId, name: e.name, muscle: e.muscle, count: 1, last: s.date });
      else {
        cur.count++;
        if (s.date >= cur.last) Object.assign(cur, { name: e.name, muscle: e.muscle, last: s.date });
      }
    }
  }
  return [...map.values()].map(({ last: _l, ...rest }) => rest).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- body weight ----------

export interface BodyWeightPoint {
  date: ISODate;
  kg: number;
  /** Mean of entries within the trailing 7 calendar days (inclusive). */
  avg7: number;
}

/** One value per date (the latest entry for that date wins), sorted ascending. */
export function dailyBodyWeight(entries: BodyWeightEntry[]): { date: ISODate; kg: number }[] {
  const map = new Map<ISODate, number>();
  for (const e of entries) map.set(e.date, e.kg);
  return [...map.entries()].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
}

export function bodyWeightTrend(entries: BodyWeightEntry[]): BodyWeightPoint[] {
  const daily = dailyBodyWeight(entries);
  return daily.map((d) => {
    const from = addDays(d.date, -6);
    const win = daily.filter((x) => x.date >= from && x.date <= d.date);
    const avg7 = win.reduce((a, x) => a + x.kg, 0) / win.length;
    return { date: d.date, kg: d.kg, avg7: Math.round(avg7 * 100) / 100 };
  });
}

/**
 * Weekly rate of change (kg/week): latest 7-day average minus the 7-day average
 * ~7 days earlier, scaled to exactly one week. Null if there isn't enough data.
 */
export function weeklyRate(entries: BodyWeightEntry[]): number | null {
  const trend = bodyWeightTrend(entries);
  if (trend.length < 2) return null;
  const last = trend[trend.length - 1];
  const target = addDays(last.date, -7);
  // Closest earlier point at or before target; fall back to the first point if it is at least 4 days back.
  const earlier = [...trend].reverse().find((p) => p.date <= target) ?? trend[0];
  const span = daysBetween(earlier.date, last.date);
  if (span < 4) return null;
  return Math.round(((last.avg7 - earlier.avg7) / span) * 7 * 100) / 100;
}

export function isLosingTooFast(rate: number | null, thresholdKgPerWeek: number): boolean {
  return rate !== null && rate < -Math.abs(thresholdKgPerWeek);
}

// ---------- calendar & cardio ----------

export interface CalendarDay {
  date: ISODate;
  trained: boolean;
  cardio: boolean;
  sets: number;
}

export function activityCalendar(sessions: Session[], cardio: CardioEntry[], from: ISODate, to: ISODate): CalendarDay[] {
  const out: CalendarDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const sets = sessions.filter((s) => s.date === d).reduce((a, s) => a + sessionWorkingSets(s), 0);
    const c = cardio.some((x) => x.date === d && (x.cyclingMin > 0 || x.km > 0));
    out.push({ date: d, trained: sets > 0, cardio: c, sets });
  }
  return out;
}

export interface CardioWeek {
  weekStart: ISODate;
  cyclingMin: number;
  km: number;
  steps: number;
  avgSteps: number;
  rideDays: number;
}

export function weeklyCardio(cardio: CardioEntry[], today: ISODate, weeks = 8): CardioWeek[] {
  const current = weekStart(today);
  const out: CardioWeek[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(current, -7 * i);
    const we = addDays(ws, 6);
    const inWeek = cardio.filter((c) => c.date >= ws && c.date <= we);
    const stepDays = inWeek.filter((c) => c.steps > 0);
    out.push({
      weekStart: ws,
      cyclingMin: inWeek.reduce((a, c) => a + c.cyclingMin, 0),
      km: r1(inWeek.reduce((a, c) => a + c.km, 0)),
      steps: inWeek.reduce((a, c) => a + c.steps, 0),
      avgSteps: stepDays.length ? Math.round(stepDays.reduce((a, c) => a + c.steps, 0) / stepDays.length) : 0,
      rideDays: inWeek.filter((c) => c.cyclingMin > 0 || c.km > 0).length,
    });
  }
  return out;
}
