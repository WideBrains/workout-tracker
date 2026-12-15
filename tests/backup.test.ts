import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { WorkoutDB } from '../src/db/db';
import { makeRepo } from '../src/db/repo';
import { applyRestore, backupFilename, createBackup, parseBackup, SCHEMA_VERSION, serializeBackup, summarizeBackup } from '../src/domain/backup';
import { sessionsToCSV } from '../src/domain/csv';
import { buildDefaultPlan, defaultSettings } from '../src/domain/seed';
import type { AppData } from '../src/domain/types';
import { exLog, session, set } from './helpers';

function sample(): AppData {
  return {
    plan: buildDefaultPlan(new Date('2026-12-01T00:00:00Z')),
    settings: { ...defaultSettings(), lastBackupAt: '2026-12-01T00:00:00.000Z' },
    sessions: [
      session('2026-12-01', 'push-a', [exLog({ note: 'felt "strong", good', sets: [set(20, 10, { isWarmup: true }), set(40, 10), set(40, 9, { isFailure: true })] })]),
      session('2026-12-03', 'legs-a', [exLog({ movementId: 'rdl', name: 'RDL', muscle: 'Hamstrings/Glutes', sets: [set(50, 8)] })]),
    ],
    bodyweight: [{ id: 'bw1', date: '2026-12-01', kg: 82.4 }],
    cardio: [{ id: 'c1', date: '2026-12-02', cyclingMin: 30, km: 10, steps: 8123 }],
    skips: [{ id: 'k1', weekStart: '2026-11-30', dayId: 'pull-a' }],
  };
}

describe('backup format', () => {
  it('round-trips through JSON', () => {
    const data = sample();
    const text = serializeBackup(createBackup(data, '1.0.0', new Date('2026-12-05T08:00:00Z')));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.backup.data).toEqual(data);
  });
  it('summarises counts and date range', () => {
    const s = summarizeBackup(createBackup(sample(), '1.0.0'));
    expect(s).toMatchObject({ sessions: 2, sets: 4, bodyweight: 1, cardio: 1, planDays: 6, firstDate: '2026-12-01', lastDate: '2026-12-03' });
  });
  it('rejects bad input with clear errors', () => {
    expect(parseBackup('nope')).toEqual({ ok: false, errors: ['File is not valid JSON.'] });
    expect(parseBackup('{"format":"other"}').ok).toBe(false);
    const future = { ...createBackup(sample(), '1'), schemaVersion: SCHEMA_VERSION + 1 };
    const r = parseBackup(JSON.stringify(future));
    expect(!r.ok && r.errors[0]).toMatch(/newer app/);
    const broken = createBackup(sample(), '1') as any;
    broken.data.sessions[0].exercises[0].sets[0].weight = 'heavy';
    const rb = parseBackup(JSON.stringify(broken));
    expect(!rb.ok && rb.errors[0]).toContain('sessions[0].exercises[0].sets[0].weight');
  });
  it('names files with the date', () => {
    expect(backupFilename(new Date(2026, 11, 15, 9, 5))).toBe('workout-backup-2026-12-15-0905.json');
  });
});

describe('restore modes', () => {
  it('replace returns the backup data', () => {
    const local = sample();
    const backup = createBackup({ ...sample(), sessions: [], bodyweight: [] }, '1');
    const out = applyRestore(local, backup, 'replace');
    expect(out.sessions).toEqual([]);
    expect(out.bodyweight).toEqual([]);
  });
  it('merge unions by id and keeps local on conflict', () => {
    const local = sample();
    const incoming = structuredClone(local);
    incoming.bodyweight = [{ id: 'bw1', date: '2026-12-01', kg: 99 }, { id: 'bw2', date: '2026-12-02', kg: 82 }];
    const out = applyRestore(local, createBackup(incoming, '1'), 'merge');
    expect(out.sessions).toHaveLength(2);
    expect(out.bodyweight).toEqual([{ id: 'bw1', date: '2026-12-01', kg: 82.4 }, { id: 'bw2', date: '2026-12-02', kg: 82 }]);
  });
});

describe('database round-trip (IndexedDB)', () => {
  it('exports, wipes and restores identical data', async () => {
    const dbA = new WorkoutDB('test-a');
    const repoA = makeRepo(dbA);
    await repoA.init();
    const data = sample();
    await repoA.restore(createBackup(data, '1'), 'replace');
    const exported = await repoA.exportAll();
    const text = serializeBackup(createBackup(exported, '1'));

    // Fresh install
    const dbB = new WorkoutDB('test-b');
    const repoB = makeRepo(dbB);
    await repoB.init();
    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error(parsed.errors.join());
    await repoB.restore(parsed.backup, 'replace');
    const restored = await repoB.exportAll();

    const norm = (d: AppData) => ({ ...d, sessions: [...d.sessions].sort((a, b) => a.id.localeCompare(b.id)) });
    expect(norm(restored)).toEqual(norm(exported));
    expect(restored.sessions).toHaveLength(2);
    expect(restored.plan?.days).toHaveLength(6);
  });

  it('seeds the default plan on first launch', async () => {
    const r = makeRepo(new WorkoutDB('test-seed'));
    await r.init();
    const plan = await r.getPlan();
    expect(plan?.days.map((d) => d.exercises.length)).toEqual([5, 6, 4, 6, 7, 6]);
    expect((await r.getSettings()).backupReminderDays).toBe(7);
  });

  it('autosaves each set atomically', async () => {
    const r = makeRepo(new WorkoutDB('test-sets'));
    await r.init();
    const plan = (await r.getPlan())!;
    const s = await r.startSession(plan.days[0], '2026-12-14');
    await r.addSet(s.id, 0, { weight: 40, reps: 10, isWarmup: false, isFailure: false });
    const second = await r.addSet(s.id, 0, { weight: 40, reps: 9, isWarmup: false, isFailure: false });
    await r.updateSet(s.id, 0, second.id, { reps: 8 });
    const saved = await r.getSession(s.id);
    expect(saved?.exercises[0].sets.map((x) => x.reps)).toEqual([10, 8]);
    await r.deleteSet(s.id, 0, second.id);
    expect((await r.getSession(s.id))?.exercises[0].sets).toHaveLength(1);
  });
});

describe('CSV export', () => {
  it('writes one row per set with escaping', () => {
    const csv = sessionsToCSV(sample().sessions);
    const lines = csv.replace('﻿', '').trim().split('\r\n');
    expect(lines[0]).toBe('date,day,exercise,muscle,set,weight_kg,reps,warmup,failure,volume_kg,e1rm_kg,note');
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe('2026-12-01,push-a,Bench,Chest,1,20,10,yes,no,0,26.7,"felt ""strong"", good"');
    expect(lines[3]).toContain(',yes,');
  });
});
