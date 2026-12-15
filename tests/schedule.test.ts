import { describe, expect, it } from 'vitest';
import { addDays, isoWeekday, toISODate, weekStart } from '../src/domain/dates';
import { activeSession, missedDays, plannedDayFor, todayStatus } from '../src/domain/schedule';
import { buildDefaultPlan } from '../src/domain/seed';
import { session } from './helpers';

const plan = buildDefaultPlan();
// 2026-12-14 is a Monday.
const MON = '2026-12-14';

describe('dates', () => {
  it('computes ISO weekday and week start (Monday)', () => {
    expect(isoWeekday(MON)).toBe(1);
    expect(isoWeekday('2026-12-20')).toBe(7);
    expect(weekStart('2026-12-20')).toBe(MON);
    expect(weekStart(MON)).toBe(MON);
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
  });
  it('uses the local calendar date', () => {
    expect(toISODate(new Date(2026, 11, 15, 23, 59))).toBe('2026-12-15');
    expect(toISODate(new Date(2026, 11, 15, 0, 1))).toBe('2026-12-15');
  });
  it('adds days across month and DST boundaries', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 3)).toBe('2026-10-27');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('plannedDayFor', () => {
  it('maps Mon..Sat to Day 1..6 and Sunday to rest', () => {
    const names = [0, 1, 2, 3, 4, 5].map((i) => plannedDayFor(plan, addDays(MON, i))?.name);
    expect(names).toEqual(['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B']);
    expect(plannedDayFor(plan, addDays(MON, 6))).toBeNull();
  });
});

describe('missedDays', () => {
  it('returns nothing on Monday', () => {
    expect(missedDays(plan, [], [], MON)).toEqual([]);
  });
  it('lists earlier days of this week without a session', () => {
    const thu = addDays(MON, 3);
    const sessions = [session(MON, 'push-a', [])];
    expect(missedDays(plan, sessions, [], thu).map((d) => d.id)).toEqual(['pull-a', 'legs-a']);
  });
  it('counts a day done on a later date ("do it today instead")', () => {
    const wed = addDays(MON, 2);
    const sessions = [session(addDays(MON, 1), 'push-a', [])];
    expect(missedDays(plan, sessions, [], wed).map((d) => d.id)).toEqual(['pull-a']);
  });
  it('ignores skipped days and sessions from previous weeks', () => {
    const wed = addDays(MON, 2);
    const sessions = [session(addDays(MON, -7), 'push-a', [])];
    const skips = [{ id: 'x', weekStart: MON, dayId: 'pull-a' }];
    expect(missedDays(plan, sessions, skips, wed).map((d) => d.id)).toEqual(['push-a']);
  });
  it('on Sunday offers all un-done days', () => {
    expect(missedDays(plan, [], [], addDays(MON, 6))).toHaveLength(6);
  });
});

describe('todayStatus', () => {
  it('is rest on Sunday', () => {
    expect(todayStatus(plan, [], '2026-12-20').kind).toBe('rest');
  });
  it('is planned and not done without a session', () => {
    const st = todayStatus(plan, [], MON);
    expect(st.kind === 'planned' && st.day.id === 'push-a' && !st.done).toBe(true);
  });
  it('is done when a finished session exists', () => {
    const st = todayStatus(plan, [session(MON, 'push-a', [])], MON);
    expect(st.kind === 'planned' && st.done).toBe(true);
  });
  it('is not done while the session is unfinished', () => {
    const st = todayStatus(plan, [session(MON, 'push-a', [], { finishedAt: null })], MON);
    expect(st.kind === 'planned' && !st.done && st.session).toBeTruthy();
  });
});

describe('activeSession', () => {
  it('finds the unfinished session', () => {
    const open = session(MON, 'push-a', [], { finishedAt: null });
    expect(activeSession([session(MON, 'x', []), open])?.id).toBe(open.id);
    expect(activeSession([session(MON, 'x', [])])).toBeNull();
  });
});
