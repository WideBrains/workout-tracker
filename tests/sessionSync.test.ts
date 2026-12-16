import { describe, expect, it } from 'vitest';
import { newSessionFromDay, syncSessionToPlan } from '../src/domain/history';
import { buildDefaultPlan } from '../src/domain/seed';
import type { PlanDay, Session } from '../src/domain/types';

const legsA = () => buildDefaultPlan().days.find((d) => d.id === 'legs-a')!;

/** Legs A as it was before the swap: RDL in slot 2, rollouts in slot 4. */
function oldDay(): PlanDay {
  const day = legsA();
  day.exercises[1] = {
    ...day.exercises[1],
    id: 'legs-a--barbell-romanian-deadlift',
    movementId: 'barbell-romanian-deadlift',
    name: 'Barbell Romanian Deadlift',
  };
  day.exercises[3] = { ...day.exercises[3], id: 'legs-a--barbell-rollouts', movementId: 'barbell-rollouts', name: 'Barbell Rollouts' };
  return day;
}
const set = { id: 's', weight: 16, reps: 12, isWarmup: false, isFailure: false, at: '2026-12-16T10:00:00Z' };
const names = (s: Session) => s.exercises.map((e) => e.name);

describe('syncSessionToPlan', () => {
  it('swaps untouched exercises in a workout started from an older plan', () => {
    const synced = syncSessionToPlan(newSessionFromDay(oldDay(), '2026-12-16'), legsA());
    expect(names(synced!)).toEqual(['Rear-Foot-Elevated Split Squat (16kg DBs)', 'Sliding Leg Curl (towel)', 'Single-Leg Calf Raise (16kg DB)', 'Dead Bug']);
  });

  it('keeps logged sets, and keeps a logged old exercise at the end', () => {
    const s = newSessionFromDay(oldDay(), '2026-12-16');
    s.exercises[0].sets.push(set);
    s.exercises[1].sets.push(set); // RDL already logged
    const synced = syncSessionToPlan(s, legsA())!;
    expect(synced.exercises[0].sets).toHaveLength(1);
    expect(names(synced)).toEqual([
      'Rear-Foot-Elevated Split Squat (16kg DBs)',
      'Sliding Leg Curl (towel)',
      'Single-Leg Calf Raise (16kg DB)',
      'Dead Bug',
      'Barbell Romanian Deadlift',
    ]);
    expect(synced.exercises[4].sets).toHaveLength(1);
  });

  it('does nothing when already current, finished, or for another day', () => {
    const current = newSessionFromDay(legsA(), '2026-12-16');
    expect(syncSessionToPlan(current, legsA())).toBeNull();
    const finished = { ...newSessionFromDay(oldDay(), '2026-12-16'), finishedAt: '2026-12-16T11:00:00Z' };
    expect(syncSessionToPlan(finished, legsA())).toBeNull();
    const legsB = buildDefaultPlan().days.find((d) => d.id === 'legs-b')!;
    expect(syncSessionToPlan(newSessionFromDay(oldDay(), '2026-12-16'), legsB)).toBeNull();
  });
});
