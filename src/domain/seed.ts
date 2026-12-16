import { slugify } from './ids';
import { exerciseLogFromPlan } from './history';
import type { Effort, Equipment, Plan, PlanDay, PlanExercise, Session, Settings, TargetRange } from './types';

type Row = [
  name: string,
  muscle: string,
  sets: number,
  reps: string, // "8-10", "20", "max"
  unitNote: string,
  effort: Effort,
  restSec: number,
  equipment: Equipment,
  startWeightKg?: number,
  notes?: string,
];

const SLIDING_CURL_NOTE = 'On your back, heels on a towel on a smooth floor. Lift your hips, pull your heels in, slide them out slowly.';
const DEAD_BUG_NOTE = 'Keep your lower back pressed into the floor the whole time. Move slowly; stop when it lifts.';

const GLUTE_BRIDGE_NOTE = 'On your back, one foot planted, the other leg up. Drive through the heel, squeeze at the top for a second, keep your ribs down.';

const DAYS: { id: string; name: string; weekday: number; rows: Row[] }[] = [
  {
    id: 'push-a',
    name: 'Push A',
    weekday: 1,
    rows: [
      ['Barbell Floor Press', 'Chest', 4, '8-10', '', 'short', 150, 'barbell'],
      ['Standing Barbell Overhead Press', 'Shoulders', 3, '8-10', '', 'short', 150, 'barbell'],
      ['Close-Grip Barbell Floor Press', 'Triceps', 3, '10-12', '', 'short', 120, 'barbell'],
      ['Dumbbell Lateral Raise', 'Shoulders', 3, '15-30', '', 'failure', 60, 'dumbbell'],
      ['Overhead Dumbbell Triceps Extension', 'Triceps', 2, '15-25', '', 'failure', 60, 'dumbbell'],
    ],
  },
  {
    id: 'pull-a',
    name: 'Pull A',
    weekday: 2,
    rows: [
      ['Barbell Bent-Over Row', 'Back', 4, '8-10', '', 'short', 150, 'barbell'],
      ['Pull-up Negatives (5 sec lowering)', 'Back', 2, '3-6', '', 'failure', 120, 'bodyweight', 0, 'Jump or step up, lower for a slow 5 seconds.'],
      ['One-Arm Dumbbell Row', 'Back', 3, '15-25', 'per arm', 'failure', 75, 'dumbbell'],
      ['Barbell Curls', 'Biceps', 3, '10-12', '', 'short', 90, 'barbell'],
      ['Hammer Curls', 'Biceps', 2, '15-25', '', 'failure', 60, 'dumbbell'],
      ['Barbell Wrist Curls', 'Forearms', 2, '15-20', '', 'failure', 60, 'barbell'],
    ],
  },
  {
    id: 'legs-a',
    name: 'Legs A',
    weekday: 3,
    rows: [
      ['Rear-Foot-Elevated Split Squat (16kg DBs)', 'Quads', 4, '10-15', 'per leg', 'failure', 90, 'dumbbell', 16],
      ['Sliding Leg Curl (towel)', 'Hamstrings/Glutes', 4, '8-12', '', 'failure', 75, 'bodyweight', 0, SLIDING_CURL_NOTE],
      ['Single-Leg Calf Raise (16kg DB)', 'Calves', 4, '15-25', 'per leg', 'failure', 60, 'dumbbell', 16],
      ['Dead Bug', 'Core', 3, '8-12', 'per side', 'short', 45, 'bodyweight', 0, DEAD_BUG_NOTE],
    ],
  },
  {
    id: 'push-b',
    name: 'Push B',
    weekday: 4,
    rows: [
      ['Dumbbell Floor Press (16kg)', 'Chest', 3, '20-30', '', 'failure', 90, 'dumbbell', 16],
      ['Dumbbell Overhead Press (16kg)', 'Shoulders', 3, '15-25', '', 'failure', 90, 'dumbbell', 16],
      ['Dumbbell Flyes', 'Chest', 3, '15-25', '', 'failure', 60, 'dumbbell'],
      ['Dumbbell Lateral Raise', 'Shoulders', 3, '15-30', '', 'failure', 60, 'dumbbell'],
      ['Dumbbell Floor Skull Crushers', 'Triceps', 3, '15-25', '', 'failure', 60, 'dumbbell'],
      ['Push-Ups', 'Chest', 2, 'max', '', 'failure', 90, 'bodyweight', 0],
    ],
  },
  {
    id: 'pull-b',
    name: 'Pull B',
    weekday: 5,
    rows: [
      ['Barbell Underhand Row', 'Back', 3, '10-12', '', 'short', 120, 'barbell'],
      ['Pull-up Negatives (5 sec lowering)', 'Back', 2, '3-6', '', 'failure', 120, 'bodyweight', 0, 'Jump or step up, lower for a slow 5 seconds.'],
      ['Dumbbell Straight-Arm Pullover', 'Back', 3, '15-20', '', 'failure', 75, 'dumbbell'],
      ['Dumbbell Rear Delt Raise (bent over)', 'Shoulders', 3, '15-30', '', 'failure', 60, 'dumbbell'],
      ['Dumbbell Shrugs', 'Back', 2, '20-30', '', 'failure', 60, 'dumbbell', 16],
      ['EZ Curl Bar Curls', 'Biceps', 2, '10-15', '', 'short', 75, 'ez'],
      ['Reverse Barbell Curls', 'Forearms', 2, '12-15', '', 'failure', 60, 'barbell'],
    ],
  },
  {
    id: 'legs-b',
    name: 'Legs B',
    weekday: 6,
    rows: [
      ['Barbell Reverse Lunges', 'Quads', 4, '8-12', 'per leg', 'short', 120, 'barbell'],
      ['Barbell Hip Thrust (floor or bench)', 'Hamstrings/Glutes', 3, '10-15', '', 'short', 90, 'barbell'],
      ['Single-Leg Glute Bridge', 'Hamstrings/Glutes', 3, '12-20', 'per leg', 'failure', 60, 'bodyweight', 0, GLUTE_BRIDGE_NOTE],
      ['Single-Leg Calf Raise (16kg DB)', 'Calves', 3, '15-25', 'per leg', 'failure', 60, 'dumbbell', 16],
      ['Bicycle Crunches', 'Core', 3, '20', '', 'failure', 45, 'bodyweight', 0],
      ['Side Plank', 'Core', 2, '30-45', 'sec per side', 'failure', 45, 'bodyweight', 0],
    ],
  },
];

export const DEFAULT_WEEKLY_TARGETS: Record<string, TargetRange> = {
  Chest: { min: 10, max: 14 },
  Back: { min: 12, max: 20 },
  Shoulders: { min: 10, max: 14 },
  Biceps: { min: 6, max: 10 },
  Triceps: { min: 6, max: 10 },
  Quads: { min: 8, max: 12 },
  'Hamstrings/Glutes': { min: 8, max: 12 },
  Calves: { min: 6, max: 10 },
  Forearms: { min: 3, max: 6 },
  Core: { min: 4, max: 8 },
};

export const TRAINING_RULES = [
  'Cycle after lifting, not before. Keep the ride easy on leg days.',
  'Failure = the last rep you can do with good form.',
  'Warm-up sets don’t count toward your weekly sets.',
  'Straight sets: same weight and rep target for every working set.',
];

export function defaultIncrement(equipment: Equipment): number {
  if (equipment === 'barbell' || equipment === 'ez') return 2.5;
  if (equipment === 'dumbbell') return 1;
  return 0;
}

function parseReps(reps: string): { repMin: number; repMax: number; amrap?: boolean } {
  if (reps === 'max') return { repMin: 0, repMax: 0, amrap: true };
  const [a, b] = reps.split('-').map(Number);
  return { repMin: a, repMax: b ?? a };
}

function buildExercise(dayId: string, r: Row, order: number): PlanExercise {
  const [name, muscle, sets, reps, unitNote, effort, restSec, equipment, startWeightKg, notes] = r;
  const movementId = slugify(name);
  return {
    id: `${dayId}--${movementId}`,
    movementId,
    name,
    muscle,
    equipment,
    sets,
    ...parseReps(reps),
    unitNote,
    effort,
    restSec,
    notes: notes ?? '',
    order,
    incrementKg: defaultIncrement(equipment),
    ...(startWeightKg !== undefined ? { startWeightKg } : {}),
  };
}

/**
 * One-time changes to a plan the user already has saved. Each runs once (its id is
 * recorded in settings), and only swaps a slot that still holds the old movement,
 * so edits made in the plan editor are left alone.
 */
export const PLAN_FIXES: { id: string; dayId: string; from: string; to: Row; since: string }[] = [
  // Back issues: no hip hinges. Bar too thin to roll.
  { id: '2026-12-legs-a-rdl', dayId: 'legs-a', from: 'barbell-romanian-deadlift', to: DAYS[2].rows[1], since: '2026-12-16' },
  { id: '2026-12-legs-a-rollouts', dayId: 'legs-a', from: 'barbell-rollouts', to: DAYS[2].rows[3], since: '2026-12-16' },
  { id: '2026-12-legs-b-sl-rdl', dayId: 'legs-b', from: 'single-leg-dumbbell-rdl', to: DAYS[5].rows[2], since: '2026-12-16' },
];

export function applyPlanFixes(plan: Plan, applied: string[]): { plan: Plan; applied: string[]; changed: boolean } {
  let changed = false;
  const done = new Set(applied);
  const days = plan.days.map((day) => {
    let exercises = day.exercises;
    for (const fix of PLAN_FIXES) {
      if (done.has(fix.id) || fix.dayId !== day.id) continue;
      exercises = exercises.map((ex) => {
        if (ex.movementId !== fix.from) return ex;
        changed = true;
        return buildExercise(day.id, fix.to, ex.order);
      });
    }
    return exercises === day.exercises ? day : { ...day, exercises };
  });
  for (const fix of PLAN_FIXES) done.add(fix.id);
  return { plan: changed ? { ...plan, days, updatedAt: new Date().toISOString() } : plan, applied: [...done], changed };
}

const logFixId = (id: string) => `logs:${id}`;

/**
 * Workouts logged on or after a fix's `since` date with the old exercise were
 * really the new one (the logger kept showing the old name for a while), so
 * relabel them, keeping sets and notes. Runs once per fix, finished workouts included.
 */
export function applyLogFixes(sessions: Session[], applied: string[]): { changed: Session[]; applied: string[] } {
  const done = new Set(applied);
  const pending = PLAN_FIXES.filter((f) => !done.has(logFixId(f.id)));
  const changed: Session[] = [];
  for (const session of sessions) {
    let hit = false;
    const exercises = session.exercises.map((ex) => {
      const fix = pending.find((f) => f.dayId === session.dayId && f.from === ex.movementId && session.date >= f.since);
      if (!fix) return ex;
      hit = true;
      const fresh = exerciseLogFromPlan(buildExercise(fix.dayId, fix.to, 0));
      return { ...fresh, sets: ex.sets, note: ex.note };
    });
    if (hit) changed.push({ ...session, exercises });
  }
  for (const f of PLAN_FIXES) done.add(logFixId(f.id));
  return { changed, applied: [...done] };
}

export function buildDefaultPlan(now = new Date()): Plan {
  const days: PlanDay[] = DAYS.map((d, di) => ({
    id: d.id,
    name: d.name,
    weekday: d.weekday,
    order: di,
    exercises: d.rows.map((r, i) => buildExercise(d.id, r, i)),
  }));
  return { id: 'current', days, updatedAt: now.toISOString() };
}

export function defaultSettings(): Settings {
  return {
    id: 'settings',
    lastBackupAt: null,
    backupReminderDays: 7,
    weeklyTargets: structuredClone(DEFAULT_WEEKLY_TARGETS),
    stepBarbellKg: 2.5,
    stepOtherKg: 1,
    maxBarbellKg: 60,
    maxDumbbellKg: 16,
    defaultRestSec: 90,
    autoStartRest: true,
    restSound: true,
    bwLossFlagKgPerWeek: 1.2,
    tokenOverrides: {},
    appliedPlanFixes: PLAN_FIXES.flatMap((f) => [f.id, logFixId(f.id)]),
  };
}
