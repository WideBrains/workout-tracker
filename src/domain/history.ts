import { newId } from './ids';
import { suggestProgression, workingSets, type ProgressionCaps, type ProgressionHint } from './progression';
import type { Equipment, ExerciseLog, ISODate, PlanDay, PlanExercise, Session, Settings } from './types';

export interface LastPerformance {
  date: ISODate;
  sessionId: string;
  log: ExerciseLog;
  working: { weight: number; reps: number }[];
  hint: ProgressionHint;
}

/** Most recent earlier session that has working sets for this movement. */
export function lastPerformance(
  sessions: Session[],
  movementId: string,
  caps: ProgressionCaps,
  opts: { excludeSessionId?: string; beforeDate?: ISODate } = {},
): LastPerformance | null {
  const sorted = [...sessions].sort((a, b) => (a.date === b.date ? b.startedAt.localeCompare(a.startedAt) : b.date.localeCompare(a.date)));
  for (const s of sorted) {
    if (s.id === opts.excludeSessionId) continue;
    if (opts.beforeDate && s.date > opts.beforeDate) continue;
    const log = s.exercises.find((e) => e.movementId === movementId && workingSets(e.sets).length > 0);
    if (!log) continue;
    return {
      date: s.date,
      sessionId: s.id,
      log,
      working: workingSets(log.sets).map(({ weight, reps }) => ({ weight, reps })),
      hint: suggestProgression(log, caps),
    };
  }
  return null;
}

export function formatSets(sets: { weight: number; reps: number }[]): string {
  if (!sets.length) return '';
  const allSameWeight = sets.every((s) => s.weight === sets[0].weight);
  if (allSameWeight) {
    const w = sets[0].weight;
    return `${w ? `${w} kg × ` : ''}${sets.map((s) => s.reps).join(', ')}`;
  }
  return sets.map((s) => `${s.weight}×${s.reps}`).join(', ');
}

export function formatRepTarget(e: Pick<PlanExercise, 'repMin' | 'repMax' | 'amrap' | 'unitNote'>): string {
  if (e.amrap) return 'max';
  const r = e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`;
  return e.unitNote ? `${r} ${e.unitNote}` : r;
}

export function isTimed(unitNote: string): boolean {
  return /\bsec/i.test(unitNote);
}

export function exerciseLogFromPlan(e: PlanExercise): ExerciseLog {
  return {
    planExerciseId: e.id,
    movementId: e.movementId,
    name: e.name,
    muscle: e.muscle,
    equipment: e.equipment,
    targetSets: e.sets,
    repMin: e.repMin,
    repMax: e.repMax,
    ...(e.amrap ? { amrap: true } : {}),
    unitNote: e.unitNote,
    effort: e.effort,
    restSec: e.restSec,
    incrementKg: e.incrementKg,
    planNotes: e.notes,
    note: '',
    sets: [],
  };
}

export function newSessionFromDay(day: PlanDay, date: ISODate, now = new Date()): Session {
  return {
    id: newId(),
    date,
    dayId: day.id,
    dayName: day.name,
    startedAt: now.toISOString(),
    finishedAt: null,
    exercises: [...day.exercises].sort((a, b) => a.order - b.order).map(exerciseLogFromPlan),
  };
}

/**
 * Bring an unfinished session's exercise list in line with the current plan day,
 * e.g. after the plan was edited mid-workout. Plan order wins. Exercises with
 * logged sets or a note are always kept (in place if still planned, else at the end);
 * untouched ones are refreshed from the plan, and dropped if no longer planned.
 * Returns null when nothing changes or the session is finished.
 */
export function syncSessionToPlan(session: Session, day: PlanDay): Session | null {
  if (session.finishedAt || session.dayId !== day.id) return null;
  const touched = (e: ExerciseLog) => e.sets.length > 0 || e.note.trim() !== '';
  const remaining = [...session.exercises];
  const take = (pe: PlanExercise) => {
    const i = remaining.findIndex((e) => e.planExerciseId === pe.id);
    const j = i >= 0 ? i : remaining.findIndex((e) => e.movementId === pe.movementId);
    return j >= 0 ? remaining.splice(j, 1)[0] : undefined;
  };
  const exercises: ExerciseLog[] = [...day.exercises]
    .sort((a, b) => a.order - b.order)
    .map((pe) => {
      const old = take(pe);
      return old && touched(old) ? old : exerciseLogFromPlan(pe);
    });
  exercises.push(...remaining.filter(touched));
  if (JSON.stringify(exercises) === JSON.stringify(session.exercises)) return null;
  return { ...session, exercises };
}

export function stepFor(equipment: Equipment, settings: Pick<Settings, 'stepBarbellKg' | 'stepOtherKg'>): number {
  return equipment === 'barbell' || equipment === 'ez' ? settings.stepBarbellKg : settings.stepOtherKg;
}

/**
 * Values to pre-fill the next set entry:
 * 1) the last set logged in this session for this exercise (straight sets),
 * 2) else the first working set of the last session,
 * 3) else plan start weight and the bottom of the rep range.
 */
export function prefillFor(log: ExerciseLog, last: LastPerformance | null, startWeightKg?: number): { weight: number; reps: number } {
  const ownWork = workingSets(log.sets);
  const own = ownWork[ownWork.length - 1];
  if (own) return { weight: own.weight, reps: own.reps };
  if (last && last.working.length) return { ...last.working[0] };
  const warm = log.sets[log.sets.length - 1];
  if (warm) return { weight: warm.weight, reps: warm.reps };
  return { weight: startWeightKg ?? 0, reps: log.amrap ? 10 : log.repMin };
}
