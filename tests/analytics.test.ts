import { describe, expect, it } from 'vitest';
import {
  activityCalendar,
  bodyWeightTrend,
  epley1RM,
  exerciseProgress,
  isLosingTooFast,
  sessionPRs,
  sessionVolume,
  weeklyCardio,
  weeklyHardSets,
  weeklyHardSetsHistory,
  weeklyRate,
  weeklyVolumeHistory,
} from '../src/domain/analytics';
import { addDays } from '../src/domain/dates';
import { exLog, session, set } from './helpers';

const MON = '2026-12-14';

describe('epley / volume', () => {
  it('computes Epley e1RM', () => {
    expect(epley1RM(100, 1)).toBe(100);
    expect(epley1RM(60, 10)).toBeCloseTo(80);
    expect(epley1RM(0, 10)).toBe(0);
    expect(epley1RM(50, 0)).toBe(0);
  });
  it('excludes warm-ups from volume', () => {
    const s = session(MON, 'a', [exLog({ sets: [set(20, 10, { isWarmup: true }), set(40, 10), set(40, 8)] })]);
    expect(sessionVolume(s)).toBe(720);
  });
});

describe('weekly hard sets', () => {
  const sessions = [
    session(MON, 'push-a', [
      exLog({ muscle: 'Chest', sets: [set(20, 10, { isWarmup: true }), set(40, 10), set(40, 10)] }),
      exLog({ movementId: 'lat', muscle: 'Shoulders', sets: [set(8, 20), set(8, 18), set(8, 15)] }),
    ]),
    session(addDays(MON, 3), 'push-b', [exLog({ muscle: 'Chest', sets: [set(16, 25), set(16, 22)] })]),
    session(addDays(MON, -7), 'push-a', [exLog({ muscle: 'Chest', sets: [set(40, 10)] })]),
  ];
  it('counts working sets per muscle for the week', () => {
    expect(weeklyHardSets(sessions, MON)).toEqual({ Chest: 4, Shoulders: 3 });
  });
  it('builds an 8 week history oldest-first', () => {
    const h = weeklyHardSetsHistory(sessions, addDays(MON, 2), 8);
    expect(h).toHaveLength(8);
    expect(h[7].weekStart).toBe(MON);
    expect(h[7].sets.Chest).toBe(4);
    expect(h[6].sets.Chest).toBe(1);
    expect(h[0].weekStart).toBe(addDays(MON, -49));
  });
  it('sums weekly volume', () => {
    const v = weeklyVolumeHistory(sessions, MON, 2);
    expect(v[1].volume).toBe(40 * 20 + 8 * 53 + 16 * 47);
    expect(v[0].volume).toBe(400);
  });
});

describe('exercise progress & PRs', () => {
  const a = session('2026-12-01', 'x', [exLog({ sets: [set(40, 10), set(40, 9)] })]);
  const b = session('2026-12-04', 'x', [exLog({ sets: [set(42.5, 8), set(42.5, 8)] })]);
  const c = session('2026-12-08', 'x', [exLog({ sets: [set(40, 8)] })]);
  it('tracks top weight, reps, volume, e1RM with PR flags', () => {
    const pts = exerciseProgress([c, a, b], 'bench');
    expect(pts.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-04', '2026-12-08']);
    expect(pts[0]).toMatchObject({ topWeight: 40, totalReps: 19, volume: 760 });
    expect(pts[0].pr.weight).toBe(false); // first session is a baseline, not a PR
    expect(pts[1].pr).toMatchObject({ weight: true, e1rm: true, volume: false });
    expect(pts[1].e1rm).toBeCloseTo(53.8, 1);
    expect(pts[2].pr).toMatchObject({ weight: false, e1rm: false });
  });
  it('lists PRs for a session', () => {
    expect(sessionPRs([a, b, c], b)).toEqual([{ movementId: 'bench', name: 'Bench', kinds: ['weight', 'e1rm'] }]);
    expect(sessionPRs([a, b, c], c)).toEqual([]);
  });
  it('uses rep PRs for bodyweight work', () => {
    const p1 = session('2026-12-01', 'x', [exLog({ movementId: 'pu', sets: [set(0, 10)] })]);
    const p2 = session('2026-12-02', 'x', [exLog({ movementId: 'pu', sets: [set(0, 12)] })]);
    expect(sessionPRs([p1, p2], p2)[0].kinds).toEqual(['reps']);
  });
});

describe('body weight', () => {
  const entries = Array.from({ length: 21 }, (_, i) => ({ id: `${i}`, date: addDays('2026-11-01', i), kg: 90 - i * 0.1 }));
  it('computes a 7-day moving average', () => {
    const t = bodyWeightTrend(entries);
    expect(t[0].avg7).toBe(90);
    expect(t[6].avg7).toBeCloseTo(89.7, 5);
    expect(t[20].avg7).toBeCloseTo(88.3, 5);
  });
  it('computes weekly rate of change', () => {
    expect(weeklyRate(entries)).toBeCloseTo(-0.7, 5);
    expect(weeklyRate(entries.slice(0, 2))).toBeNull();
  });
  it('flags losing faster than the threshold', () => {
    const fast = Array.from({ length: 15 }, (_, i) => ({ id: `${i}`, date: addDays('2026-11-01', i), kg: 90 - i * 0.25 }));
    const r = weeklyRate(fast)!;
    expect(r).toBeCloseTo(-1.75, 5);
    expect(isLosingTooFast(r, 1.2)).toBe(true);
    expect(isLosingTooFast(-0.7, 1.2)).toBe(false);
    expect(isLosingTooFast(null, 1.2)).toBe(false);
  });
  it('keeps one value per date', () => {
    const t = bodyWeightTrend([
      { id: 'a', date: MON, kg: 80 },
      { id: 'b', date: MON, kg: 81 },
    ]);
    expect(t).toHaveLength(1);
    expect(t[0].kg).toBe(81);
  });
});

describe('calendar & cardio', () => {
  it('marks trained and cardio days', () => {
    const cal = activityCalendar([session(MON, 'a', [exLog({ sets: [set(40, 10)] })])], [{ id: 'c', date: addDays(MON, 1), cyclingMin: 30, km: 10, steps: 8000 }], MON, addDays(MON, 2));
    expect(cal.map((d) => [d.trained, d.cardio])).toEqual([[true, false], [false, true], [false, false]]);
  });
  it('summarises cardio weekly', () => {
    const c = [0, 1, 2].map((i) => ({ id: `${i}`, date: addDays(MON, i), cyclingMin: 30, km: 10.2, steps: 8000 + i * 1000 }));
    const w = weeklyCardio(c, MON, 1)[0];
    expect(w).toMatchObject({ cyclingMin: 90, km: 30.6, steps: 27000, avgSteps: 9000, rideDays: 3 });
  });
});
