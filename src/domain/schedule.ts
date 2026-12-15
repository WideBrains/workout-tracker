import { addDays, isoWeekday, weekStart } from './dates';
import type { ISODate, Plan, PlanDay, Session, SkipEntry } from './types';

export function sortedDays(plan: Plan): PlanDay[] {
  return [...plan.days].sort((a, b) => a.order - b.order);
}

/** The plan day scheduled for this date's weekday, or null (rest day / nothing scheduled). */
export function plannedDayFor(plan: Plan, date: ISODate): PlanDay | null {
  const wd = isoWeekday(date);
  return plan.days.find((d) => d.weekday === wd) ?? null;
}

export function sessionsInWeek(sessions: Session[], date: ISODate): Session[] {
  const from = weekStart(date);
  const to = addDays(from, 6);
  return sessions.filter((s) => s.date >= from && s.date <= to);
}

/** True if a session for this plan day exists anywhere in the week containing `date`. */
export function isDayDoneThisWeek(sessions: Session[], dayId: string, date: ISODate): boolean {
  return sessionsInWeek(sessions, date).some((s) => s.dayId === dayId);
}

export function isSkipped(skips: SkipEntry[], dayId: string, date: ISODate): boolean {
  const ws = weekStart(date);
  return skips.some((k) => k.weekStart === ws && k.dayId === dayId);
}

/**
 * Plan days scheduled earlier this week (before `today`) that have no session
 * this week and were not explicitly skipped.
 */
export function missedDays(plan: Plan, sessions: Session[], skips: SkipEntry[], today: ISODate): PlanDay[] {
  const todayWd = isoWeekday(today);
  return sortedDays(plan)
    .filter((d) => d.weekday !== null && d.weekday < todayWd)
    .filter((d) => !isDayDoneThisWeek(sessions, d.id, today) && !isSkipped(skips, d.id, today))
    .sort((a, b) => (a.weekday ?? 0) - (b.weekday ?? 0));
}

export type TodayStatus =
  | { kind: 'rest' }
  | { kind: 'planned'; day: PlanDay; done: boolean; session: Session | null };

export function todayStatus(plan: Plan, sessions: Session[], today: ISODate): TodayStatus {
  const day = plannedDayFor(plan, today);
  if (!day) return { kind: 'rest' };
  const weekSessions = sessionsInWeek(sessions, today).filter((s) => s.dayId === day.id);
  const session = weekSessions.find((s) => s.date === today) ?? weekSessions[0] ?? null;
  return { kind: 'planned', day, done: !!session?.finishedAt, session };
}

/** The unfinished session, if any (most recent first). */
export function activeSession(sessions: Session[]): Session | null {
  const open = sessions.filter((s) => !s.finishedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return open[0] ?? null;
}
