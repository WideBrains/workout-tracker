// Core data model. Pure types, no runtime dependencies.

/** ISO local date, e.g. "2026-12-15". All day-level dates use the device's local calendar. */
export type ISODate = string;

export type Effort = 'short' | 'failure';
export type Equipment = 'barbell' | 'ez' | 'dumbbell' | 'bodyweight';

export const MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Quads',
  'Hamstrings/Glutes',
  'Calves',
  'Forearms',
  'Core',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number] | (string & {});

export interface PlanExercise {
  /** Unique id of this slot in the plan. */
  id: string;
  /**
   * Identity of the movement, shared by slots that are the same exercise on
   * different days (e.g. Lateral Raise on Push A and Push B), so history,
   * prefill and charts are combined.
   */
  movementId: string;
  name: string;
  muscle: MuscleGroup;
  equipment: Equipment;
  sets: number;
  repMin: number;
  repMax: number;
  /** "As many reps as possible" (e.g. Push-Ups "max"). repMin/repMax are ignored. */
  amrap?: boolean;
  /** e.g. "per leg", "per arm", "sec per side". */
  unitNote: string;
  effort: Effort;
  restSec: number;
  notes: string;
  order: number;
  /** Suggested weight increase when progressing, in kg. */
  incrementKg: number;
  /** Starting weight used to pre-fill the very first session, in kg. */
  startWeightKg?: number;
}

export interface PlanDay {
  id: string;
  name: string;
  /** 1 = Monday ... 7 = Sunday; null = not tied to a weekday. */
  weekday: number | null;
  order: number;
  exercises: PlanExercise[];
}

export interface Plan {
  id: 'current';
  days: PlanDay[];
  updatedAt: string;
}

export interface SetLog {
  id: string;
  weight: number;
  reps: number;
  isWarmup: boolean;
  isFailure: boolean;
  /** ISO timestamp when logged. */
  at: string;
}

/** Exercise inside a session. Carries a snapshot of the plan targets so old logs never depend on the current plan. */
export interface ExerciseLog {
  planExerciseId: string;
  movementId: string;
  name: string;
  muscle: MuscleGroup;
  equipment: Equipment;
  targetSets: number;
  repMin: number;
  repMax: number;
  amrap?: boolean;
  unitNote: string;
  effort: Effort;
  restSec: number;
  incrementKg: number;
  planNotes: string;
  note: string;
  sets: SetLog[];
}

export interface Session {
  id: string;
  date: ISODate;
  dayId: string;
  dayName: string;
  startedAt: string;
  finishedAt: string | null;
  exercises: ExerciseLog[];
}

export interface BodyWeightEntry {
  id: string;
  date: ISODate;
  kg: number;
}

export interface CardioEntry {
  id: string;
  date: ISODate;
  cyclingMin: number;
  km: number;
  steps: number;
}

/** A planned day the user chose to skip in a given week. */
export interface SkipEntry {
  id: string;
  weekStart: ISODate;
  dayId: string;
}

export interface TargetRange {
  min: number;
  max: number;
}

export interface Settings {
  id: 'settings';
  lastBackupAt: string | null;
  backupReminderDays: number;
  weeklyTargets: Record<string, TargetRange>;
  stepBarbellKg: number;
  stepOtherKg: number;
  maxBarbellKg: number;
  maxDumbbellKg: number;
  defaultRestSec: number;
  autoStartRest: boolean;
  restSound: boolean;
  bwLossFlagKgPerWeek: number;
  /** CSS custom property overrides, e.g. { "--accent": "#ff6600" }. */
  tokenOverrides: Record<string, string>;
  /** Ids of one-time plan fixes (seed.ts PLAN_FIXES) already applied. Missing on older data. */
  appliedPlanFixes?: string[];
}

export interface AppData {
  plan: Plan | null;
  sessions: Session[];
  bodyweight: BodyWeightEntry[];
  cardio: CardioEntry[];
  skips: SkipEntry[];
  settings: Settings | null;
}
