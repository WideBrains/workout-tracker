import { describe, expect, it } from 'vitest';
import { applyPlanFixes, buildDefaultPlan, PLAN_FIXES } from '../src/domain/seed';
import type { Plan } from '../src/domain/types';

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
