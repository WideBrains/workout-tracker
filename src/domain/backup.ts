import { toISODate } from './dates';
import type { AppData, BodyWeightEntry, CardioEntry, ISODate, Plan, Session, Settings, SkipEntry } from './types';

/** Bump together with the Dexie schema version whenever the stored shape changes. */
export const SCHEMA_VERSION = 1;
export const BACKUP_FORMAT = 'workout-tracker-backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  data: AppData;
}

export function createBackup(data: AppData, appVersion: string, now = new Date()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    appVersion,
    exportedAt: now.toISOString(),
    data: structuredClone(data),
  };
}

export function serializeBackup(b: BackupFile): string {
  return JSON.stringify(b, null, 1);
}

export function backupFilename(now = new Date()): string {
  const t = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  return `workout-backup-${toISODate(now)}-${t}.json`;
}

// ---------- validation ----------

type V = (x: unknown, path: string, errs: string[]) => void;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function req(o: Record<string, unknown>, key: string, type: 'string' | 'number' | 'boolean', path: string, errs: string[], nullable = false) {
  const v = o[key];
  if (nullable && v === null) return;
  if (typeof v !== type || (type === 'number' && !Number.isFinite(v))) errs.push(`${path}.${key}: expected ${type}`);
}

const vDate = (o: Record<string, unknown>, path: string, errs: string[]) => {
  if (typeof o.date !== 'string' || !DATE_RE.test(o.date)) errs.push(`${path}.date: expected YYYY-MM-DD`);
};

const vSession: V = (x, p, errs) => {
  if (!isObj(x)) return void errs.push(`${p}: expected object`);
  req(x, 'id', 'string', p, errs);
  vDate(x, p, errs);
  req(x, 'dayId', 'string', p, errs);
  req(x, 'startedAt', 'string', p, errs);
  if (!Array.isArray(x.exercises)) return void errs.push(`${p}.exercises: expected array`);
  x.exercises.forEach((e, i) => {
    const ep = `${p}.exercises[${i}]`;
    if (!isObj(e)) return void errs.push(`${ep}: expected object`);
    req(e, 'movementId', 'string', ep, errs);
    req(e, 'name', 'string', ep, errs);
    req(e, 'muscle', 'string', ep, errs);
    if (!Array.isArray(e.sets)) return void errs.push(`${ep}.sets: expected array`);
    e.sets.forEach((s, j) => {
      const sp = `${ep}.sets[${j}]`;
      if (!isObj(s)) return void errs.push(`${sp}: expected object`);
      req(s, 'id', 'string', sp, errs);
      req(s, 'weight', 'number', sp, errs);
      req(s, 'reps', 'number', sp, errs);
      req(s, 'isWarmup', 'boolean', sp, errs);
      req(s, 'isFailure', 'boolean', sp, errs);
    });
  });
};

const vBody: V = (x, p, errs) => {
  if (!isObj(x)) return void errs.push(`${p}: expected object`);
  req(x, 'id', 'string', p, errs);
  vDate(x, p, errs);
  req(x, 'kg', 'number', p, errs);
};

const vCardio: V = (x, p, errs) => {
  if (!isObj(x)) return void errs.push(`${p}: expected object`);
  req(x, 'id', 'string', p, errs);
  vDate(x, p, errs);
  req(x, 'cyclingMin', 'number', p, errs);
  req(x, 'km', 'number', p, errs);
  req(x, 'steps', 'number', p, errs);
};

const vSkip: V = (x, p, errs) => {
  if (!isObj(x)) return void errs.push(`${p}: expected object`);
  req(x, 'id', 'string', p, errs);
  req(x, 'weekStart', 'string', p, errs);
  req(x, 'dayId', 'string', p, errs);
};

const vPlan: V = (x, p, errs) => {
  if (x === null) return;
  if (!isObj(x)) return void errs.push(`${p}: expected object or null`);
  if (!Array.isArray(x.days)) return void errs.push(`${p}.days: expected array`);
  x.days.forEach((d, i) => {
    const dp = `${p}.days[${i}]`;
    if (!isObj(d)) return void errs.push(`${dp}: expected object`);
    req(d, 'id', 'string', dp, errs);
    req(d, 'name', 'string', dp, errs);
    if (!Array.isArray(d.exercises)) return void errs.push(`${dp}.exercises: expected array`);
    d.exercises.forEach((e, j) => {
      const ep = `${dp}.exercises[${j}]`;
      if (!isObj(e)) return void errs.push(`${ep}: expected object`);
      req(e, 'id', 'string', ep, errs);
      req(e, 'name', 'string', ep, errs);
      req(e, 'sets', 'number', ep, errs);
    });
  });
};

function vArray(x: unknown, p: string, item: V, errs: string[]) {
  if (!Array.isArray(x)) return void errs.push(`${p}: expected array`);
  x.forEach((it, i) => item(it, `${p}[${i}]`, errs));
}

/** Upgrade older backup payloads to the current schema. Add a case per schema bump. */
export function migrateBackup(b: BackupFile): BackupFile {
  const out = structuredClone(b);
  // Example for future versions:
  // if (out.schemaVersion < 2) { ...transform out.data...; out.schemaVersion = 2; }
  out.data.skips ??= [];
  out.data.cardio ??= [];
  out.data.bodyweight ??= [];
  out.schemaVersion = SCHEMA_VERSION;
  return out;
}

export type ParseResult = { ok: true; backup: BackupFile } | { ok: false; errors: string[] };

export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['File is not valid JSON.'] };
  }
  if (!isObj(raw)) return { ok: false, errors: ['Backup must be a JSON object.'] };
  if (raw.format !== BACKUP_FORMAT) return { ok: false, errors: ['Not a Workout Tracker backup (missing format marker).'] };
  if (typeof raw.schemaVersion !== 'number' || !Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1)
    return { ok: false, errors: ['Missing or invalid schemaVersion.'] };
  if (raw.schemaVersion > SCHEMA_VERSION)
    return { ok: false, errors: [`Backup is from a newer app (schema ${raw.schemaVersion}, this app supports ${SCHEMA_VERSION}). Update the app first.`] };
  if (!isObj(raw.data)) return { ok: false, errors: ['Missing data section.'] };

  const d = raw.data;
  d.skips ??= [];
  d.cardio ??= [];
  d.bodyweight ??= [];
  const errs: string[] = [];
  vPlan(d.plan ?? null, 'plan', errs);
  vArray(d.sessions, 'sessions', vSession, errs);
  vArray(d.bodyweight, 'bodyweight', vBody, errs);
  vArray(d.cardio, 'cardio', vCardio, errs);
  vArray(d.skips, 'skips', vSkip, errs);
  if (d.settings !== null && d.settings !== undefined && !isObj(d.settings)) errs.push('settings: expected object or null');
  if (errs.length) return { ok: false, errors: errs.slice(0, 20).concat(errs.length > 20 ? [`…and ${errs.length - 20} more`] : []) };

  return { ok: true, backup: migrateBackup(raw as unknown as BackupFile) };
}

// ---------- preview ----------

export interface BackupSummary {
  exportedAt: string;
  schemaVersion: number;
  appVersion: string;
  sessions: number;
  sets: number;
  bodyweight: number;
  cardio: number;
  planDays: number;
  planExercises: number;
  firstDate: ISODate | null;
  lastDate: ISODate | null;
}

export function summarizeData(d: AppData) {
  const dates = [...d.sessions.map((s) => s.date), ...d.bodyweight.map((b) => b.date), ...d.cardio.map((c) => c.date)].sort();
  return {
    sessions: d.sessions.length,
    sets: d.sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.length, 0), 0),
    bodyweight: d.bodyweight.length,
    cardio: d.cardio.length,
    planDays: d.plan?.days.length ?? 0,
    planExercises: d.plan?.days.reduce((a, x) => a + x.exercises.length, 0) ?? 0,
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
  };
}

export function summarizeBackup(b: BackupFile): BackupSummary {
  return { exportedAt: b.exportedAt, schemaVersion: b.schemaVersion, appVersion: b.appVersion ?? '?', ...summarizeData(b.data) };
}

// ---------- restore ----------

export type RestoreMode = 'replace' | 'merge';

function unionById<T extends { id: string }>(local: T[], incoming: T[]): T[] {
  const ids = new Set(local.map((x) => x.id));
  return [...local, ...incoming.filter((x) => !ids.has(x.id))];
}

/**
 * Compute the data set after a restore.
 * - replace: the backup becomes the data (settings keep the local lastBackupAt if newer).
 * - merge: history (sessions, body weight, cardio, skips) is unioned by id; on an id
 *   conflict the local record wins. The local plan and settings are kept (the backup's
 *   plan is used only if there is no local plan).
 */
export function applyRestore(local: AppData, backup: BackupFile, mode: RestoreMode): AppData {
  const inc = structuredClone(backup.data);
  if (mode === 'replace') {
    const settings: Settings | null = inc.settings ?? local.settings;
    if (settings && local.settings?.lastBackupAt && (!settings.lastBackupAt || local.settings.lastBackupAt > settings.lastBackupAt)) {
      settings.lastBackupAt = local.settings.lastBackupAt;
    }
    return { ...inc, settings };
  }
  return {
    plan: (local.plan ?? inc.plan) as Plan | null,
    settings: local.settings ?? inc.settings,
    sessions: unionById<Session>(local.sessions, inc.sessions),
    bodyweight: unionById<BodyWeightEntry>(local.bodyweight, inc.bodyweight),
    cardio: unionById<CardioEntry>(local.cardio, inc.cardio),
    skips: unionById<SkipEntry>(local.skips, inc.skips),
  };
}
