import { describe, expect, it } from 'vitest';
import { formatSets, lastPerformance, prefillFor } from '../src/domain/history';
import { suggestProgression } from '../src/domain/progression';
import { exLog, session, set } from './helpers';

const caps = { maxBarbellKg: 60, maxDumbbellKg: 16 };

describe('suggestProgression (double progression)', () => {
  it('suggests adding weight when all working sets hit the top of the range', () => {
    const h = suggestProgression(exLog({ sets: [set(40, 10), set(40, 10), set(40, 10)] }), caps);
    expect(h.kind).toBe('increase');
    expect(h.nextWeight).toBe(42.5);
  });
  it('ignores warm-up sets', () => {
    const h = suggestProgression(exLog({ sets: [set(20, 5, { isWarmup: true }), set(40, 10), set(40, 10), set(40, 11)] }), caps);
    expect(h.kind).toBe('increase');
  });
  it('suggests adding reps when any set is short of the top', () => {
    const h = suggestProgression(exLog({ sets: [set(40, 10), set(40, 9), set(40, 8)] }), caps);
    expect(h.kind).toBe('add-reps');
    expect(h.nextWeight).toBe(40);
    expect(h.message).toContain('2 sets');
  });
  it('requires all planned sets to be completed', () => {
    const h = suggestProgression(exLog({ sets: [set(40, 10), set(40, 10)] }), caps);
    expect(h.kind).toBe('incomplete');
  });
  it('caps barbell increases at 60 kg', () => {
    const h = suggestProgression(exLog({ sets: [set(58.5, 10), set(58.5, 10), set(58.5, 10)] }), caps);
    expect(h.kind).toBe('increase');
    expect(h.nextWeight).toBe(60);
  });
  it('suggests alternatives at the barbell ceiling', () => {
    const h = suggestProgression(exLog({ sets: [set(60, 10), set(60, 10), set(60, 10)] }), caps);
    expect(h.kind).toBe('capped');
    expect(h.alternatives?.join(' ')).toMatch(/tempo/i);
    expect(h.alternatives?.join(' ')).toMatch(/single/i);
    expect(h.alternatives?.join(' ')).toMatch(/rest-pause/i);
  });
  it('caps dumbbell work at 16 kg', () => {
    const db = { equipment: 'dumbbell' as const, incrementKg: 1, repMin: 15, repMax: 25 };
    expect(suggestProgression(exLog({ ...db, sets: [set(16, 25), set(16, 26), set(16, 25)] }), caps).kind).toBe('capped');
    const h = suggestProgression(exLog({ ...db, sets: [set(12, 25), set(12, 25), set(12, 25)] }), caps);
    expect(h).toMatchObject({ kind: 'increase', nextWeight: 13 });
  });
  it('uses the EZ bar like a barbell', () => {
    const h = suggestProgression(exLog({ equipment: 'ez', targetSets: 2, sets: [set(60, 10), set(60, 10)] }), caps);
    expect(h.kind).toBe('capped');
  });
  it('gives harder-variation advice for bodyweight work', () => {
    const h = suggestProgression(exLog({ equipment: 'bodyweight', incrementKg: 0, targetSets: 2, repMin: 3, repMax: 6, sets: [set(0, 6), set(0, 6)] }), caps);
    expect(h.kind).toBe('capped');
    expect(h.alternatives?.length).toBeGreaterThan(0);
  });
  it('asks to beat total reps for AMRAP sets', () => {
    const h = suggestProgression(exLog({ amrap: true, equipment: 'bodyweight', targetSets: 2, sets: [set(0, 20), set(0, 15)] }), caps);
    expect(h.kind).toBe('beat-reps');
    expect(h.message).toContain('35');
  });
  it('returns none with no working sets', () => {
    expect(suggestProgression(exLog({ sets: [set(20, 5, { isWarmup: true })] }), caps).kind).toBe('none');
  });
});

describe('lastPerformance / prefill', () => {
  const s1 = session('2026-12-01', 'push-a', [exLog({ sets: [set(37.5, 10), set(37.5, 9), set(37.5, 8)] })]);
  const s2 = session('2026-12-08', 'push-a', [exLog({ sets: [set(20, 8, { isWarmup: true }), set(40, 10), set(40, 9), set(40, 9)] })]);
  const current = session('2026-12-15', 'push-a', [exLog({ sets: [] })], { finishedAt: null });

  it('finds the most recent earlier working sets', () => {
    const lp = lastPerformance([s1, s2, current], 'bench', caps, { excludeSessionId: current.id });
    expect(lp?.date).toBe('2026-12-08');
    expect(lp?.working).toEqual([{ weight: 40, reps: 10 }, { weight: 40, reps: 9 }, { weight: 40, reps: 9 }]);
    expect(lp?.hint.kind).toBe('add-reps');
  });
  it('pre-fills from last session, then from the previous set in this session', () => {
    const lp = lastPerformance([s1, s2], 'bench', caps);
    expect(prefillFor(current.exercises[0], lp)).toEqual({ weight: 40, reps: 10 });
    const inProgress = exLog({ sets: [set(42.5, 9)] });
    expect(prefillFor(inProgress, lp)).toEqual({ weight: 42.5, reps: 9 });
  });
  it('falls back to start weight and bottom of range', () => {
    expect(prefillFor(exLog({ sets: [], repMin: 15 }), null, 16)).toEqual({ weight: 16, reps: 15 });
  });
  it('formats straight sets compactly', () => {
    expect(formatSets([{ weight: 40, reps: 10 }, { weight: 40, reps: 9 }])).toBe('40 kg × 10, 9');
    expect(formatSets([{ weight: 0, reps: 5 }, { weight: 0, reps: 4 }])).toBe('5, 4');
    expect(formatSets([{ weight: 40, reps: 10 }, { weight: 35, reps: 12 }])).toBe('40×10, 35×12');
  });
});
