import { repo } from '../db/repo';
import { syncSessionToPlan } from '../domain/history';
import type { ISODate, PlanDay, Session } from '../domain/types';

/**
 * Open (or create) the session for `day` on `date` and return the logging URL.
 * Re-uses an existing session for the same day+date so double taps never duplicate.
 */
export async function openWorkout(day: PlanDay, date: ISODate, sessions: Session[], exIdx = 0): Promise<string> {
  const existing = sessions.find((s) => s.dayId === day.id && s.date === date);
  const synced = existing && syncSessionToPlan(existing, day);
  if (synced) await repo.putSession(synced);
  const s = synced || existing || (await repo.startSession(day, date));
  return `/log/${s.id}?ex=${exIdx}`;
}
