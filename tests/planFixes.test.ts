import { describe, expect, it } from 'vitest';
import { newSessionFromDay } from '../src/domain/history';
import { applyLogFixes, applyPlanFixes, buildDefaultPlan, PLAN_FIXES } from '../src/domain/seed';
import type { Plan, Session } from '../src/domain/types';

/** A plan as it was saved before the Legs A swap. */
function oldPlan(): Plan {
  const plan = buildDefaultPlan();
  const legsA = plan.days.find((d) => d.id === 'legs-a')!;
  legsA.exercises[1] = {
    ...legsA.exercises[1],
    id: 'legs-a--barbell-romanian-deadlift',
    movementId: 'barbell-romanian-deadlift',
    name: 'Barbell Romanian Deadlift',
  };
  legsA.exercises[3] = { ...legsA.exercises[3], id: 'legs-a--barbell-rollouts', movementId: 'barbell-rollouts', name: 'Barbell Rollouts' };
  const legsB = plan.days.find((d) => d.id === 'legs-b')!;
  legsB.exercises[2] = {
    ...legsB.exercises[2],
    id: 'legs-b--single-leg-dumbbell-rdl',
    movementId: 'single-leg-dumbbell-rdl',
    name: 'Single-Leg Dumbbell RDL (16kg)',
  };
  return plan;
}

const names = (p: Plan, day = 'legs-a') => p.days.find((d) => d.id === day)!.exercises.map((e) => e.name);

describe('plan fixes', () => {
  it('the default plan no longer has the RDL or rollouts', () => {
    const all = buildDefaultPlan().days.flatMap((d) => d.exercises.map((e) => e.movementId));
    expect(all).not.toContain('barbell-romanian-deadlift');
    expect(all).not.toContain('barbell-rollouts');
    expect(all).not.toContain('single-leg-dumbbell-rdl');
  });

  it('swaps both slots in a saved plan, in place', () => {
    const r = applyPlanFixes(oldPlan(), []);
    expect(r.changed).toBe(true);
    expect(names(r.plan)).toEqual(['Rear-Foot-Elevated Split Squat (16kg DBs)', 'Sliding Leg Curl (towel)', 'Single-Leg Calf Raise (16kg DB)', 'Dead Bug']);
    expect(r.plan.days.find((d) => d.id === 'legs-a')!.exercises.map((e) => e.order)).toEqual([0, 1, 2, 3]);
    expect(names(r.plan, 'legs-b')[2]).toBe('Single-Leg Glute Bridge');
    expect(r.applied.sort()).toEqual(PLAN_FIXES.map((f) => f.id).sort());
  });

  it('does not run again once applied (keeps editor changes)', () => {
    const r = applyPlanFixes(
      oldPlan(),
      PLAN_FIXES.map((f) => f.id),
    );
    expect(r.changed).toBe(false);
    expect(names(r.plan)).toContain('Barbell Romanian Deadlift');
  });

  it('leaves a plan alone when the old exercises were already removed', () => {
    const plan = buildDefaultPlan();
    const r = applyPlanFixes(plan, []);
    expect(r.changed).toBe(false);
    expect(r.plan).toBe(plan);
  });
});

describe('log fixes', () => {
  const set = { id: 's', weight: 0, reps: 8, isWarmup: false, isFailure: false, at: '2026-12-16T10:00:00Z' };
  const finishedOld = (date: string): Session => {
    const s = newSessionFromDay(
      oldPlan().days.find((d) => d.id === 'legs-a')!,
      date,
    );
    s.finishedAt = `${date}T11:00:00Z`;
    s.exercises[1].sets = [set, set];
    s.exercises[1].note = 'towel';
    return s;
  };
  const applied = PLAN_FIXES.map((f) => f.id); // the phone already had the plan fixes

  it('relabels old exercises in workouts from 16 Dec on, keeping sets and notes', () => {
    const r = applyLogFixes([finishedOld('2026-12-16')], applied);
    expect(r.changed).toHaveLength(1);
    const ex = r.changed[0].exercises;
    expect(ex.map((e) => e.name)).toEqual([
      'Rear-Foot-Elevated Split Squat (16kg DBs)',
      'Sliding Leg Curl (towel)',
      'Single-Leg Calf Raise (16kg DB)',
      'Dead Bug',
    ]);
    expect(ex[1]).toMatchObject({ movementId: 'sliding-leg-curl', planExerciseId: 'legs-a--sliding-leg-curl', equipment: 'bodyweight', note: 'towel' });
    expect(ex[1].sets).toHaveLength(2);
  });

  it('leaves earlier workouts alone and runs only once', () => {
    expect(applyLogFixes([finishedOld('2026-12-09')], applied).changed).toHaveLength(0);
    const first = applyLogFixes([finishedOld('2026-12-16')], applied);
    expect(applyLogFixes([finishedOld('2026-12-16')], first.applied).changed).toHaveLength(0);
  });
});
