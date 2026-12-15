import type { ExerciseLog, Session, SetLog } from '../src/domain/types';

let n = 0;
export function set(weight: number, reps: number, extra: Partial<SetLog> = {}): SetLog {
  return { id: `set-${++n}`, weight, reps, isWarmup: false, isFailure: false, at: '2026-01-01T10:00:00.000Z', ...extra };
}

export function exLog(partial: Partial<ExerciseLog> & { sets: SetLog[] }): ExerciseLog {
  return {
    planExerciseId: 'p',
    movementId: 'bench',
    name: 'Bench',
    muscle: 'Chest',
    equipment: 'barbell',
    targetSets: 3,
    repMin: 8,
    repMax: 10,
    unitNote: '',
    effort: 'short',
    restSec: 120,
    incrementKg: 2.5,
    planNotes: '',
    note: '',
    ...partial,
  };
}

export function session(date: string, dayId: string, exercises: ExerciseLog[], extra: Partial<Session> = {}): Session {
  return {
    id: `s-${date}-${dayId}-${++n}`,
    date,
    dayId,
    dayName: dayId,
    startedAt: `${date}T10:00:00.000Z`,
    finishedAt: `${date}T11:00:00.000Z`,
    exercises,
    ...extra,
  };
}
