import type { Equipment, ExerciseLog, SetLog } from './types';

export interface ProgressionCaps {
  maxBarbellKg: number;
  maxDumbbellKg: number;
}

export type ProgressionKind = 'increase' | 'capped' | 'add-reps' | 'beat-reps' | 'incomplete' | 'none';

export interface ProgressionHint {
  kind: ProgressionKind;
  message: string;
  /** Suggested next working weight, when relevant. */
  nextWeight?: number;
  /** Alternative ways to progress when the weight can't go up. */
  alternatives?: string[];
}

export function workingSets(sets: SetLog[]): SetLog[] {
  return sets.filter((s) => !s.isWarmup);
}

export function capFor(equipment: Equipment, caps: ProgressionCaps): number | null {
  if (equipment === 'barbell' || equipment === 'ez') return caps.maxBarbellKg;
  if (equipment === 'dumbbell') return caps.maxDumbbellKg;
  return null;
}

const round = (n: number) => Math.round(n * 100) / 100;

export const CAPPED_ALTERNATIVES = [
  'Slow the tempo: 3 s down, 1 s pause at the bottom.',
  'Switch to a single-arm / single-leg variation.',
  'Add a rest-pause: after the last set rest 15 s and squeeze out extra reps.',
];

export const BODYWEIGHT_ALTERNATIVES = [
  'Slow the tempo: 3 s down, 1 s pause.',
  'Move to a harder variation (e.g. longer lowering, deficit, or added load).',
  'Add a rest-pause mini-set at the end.',
];

/**
 * Double progression for straight sets.
 * - All planned working sets at the top of the rep range -> add weight (capped by equipment ceiling).
 * - At the ceiling -> suggest tempo / unilateral / rest-pause instead.
 * - Otherwise -> add reps at the same weight.
 */
export function suggestProgression(log: Pick<ExerciseLog, 'sets' | 'targetSets' | 'repMin' | 'repMax' | 'amrap' | 'equipment' | 'incrementKg'>, caps: ProgressionCaps): ProgressionHint {
  const work = workingSets(log.sets);
  if (work.length === 0) return { kind: 'none', message: 'No working sets logged.' };

  const topWeight = Math.max(...work.map((s) => s.weight));
  const atTop = work.filter((s) => s.weight === topWeight);

  if (log.amrap) {
    const total = work.reduce((a, s) => a + s.reps, 0);
    return {
      kind: 'beat-reps',
      message: `Beat ${total} total reps next time (${work.map((s) => s.reps).join(' + ')}).`,
    };
  }

  if (atTop.length < log.targetSets) {
    return {
      kind: 'incomplete',
      message: `${atTop.length}/${log.targetSets} working sets at ${topWeight} kg. Complete all sets before progressing.`,
    };
  }

  const allAtTopOfRange = atTop.every((s) => s.reps >= log.repMax);
  if (!allAtTopOfRange) {
    const short = atTop.filter((s) => s.reps < log.repMax).length;
    return {
      kind: 'add-reps',
      message: `Keep ${topWeight} kg and add reps: ${short} set${short === 1 ? '' : 's'} below ${log.repMax}.`,
      nextWeight: topWeight,
    };
  }

  const cap = capFor(log.equipment, caps);
  if (log.equipment === 'bodyweight' || cap === null || log.incrementKg <= 0) {
    return {
      kind: 'capped',
      message: `All sets hit ${log.repMax}. Make it harder:`,
      alternatives: BODYWEIGHT_ALTERNATIVES,
    };
  }

  if (topWeight >= cap) {
    return {
      kind: 'capped',
      message: `All sets hit ${log.repMax} at your ${cap} kg ceiling. Progress another way:`,
      alternatives: CAPPED_ALTERNATIVES,
      nextWeight: topWeight,
    };
  }

  const next = round(Math.min(topWeight + log.incrementKg, cap));
  return {
    kind: 'increase',
    message: `All sets hit ${log.repMax}. Go to ${next} kg and start back at ${log.repMin} reps.`,
    nextWeight: next,
  };
}
