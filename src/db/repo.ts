// Data access. Thin async wrappers around Dexie so UI code never touches tables directly.
import { applyRestore, type BackupFile, type RestoreMode } from '../domain/backup';
import { weekStart } from '../domain/dates';
import { newId } from '../domain/ids';
import { newSessionFromDay, syncSessionToPlan } from '../domain/history';
import { applyLogFixes, applyPlanFixes, buildDefaultPlan, defaultSettings } from '../domain/seed';
import type { AppData, BodyWeightEntry, CardioEntry, ISODate, Plan, PlanDay, Session, SetLog, Settings } from '../domain/types';
import { db as defaultDb, type WorkoutDB } from './db';

export function makeRepo(db: WorkoutDB) {
  const repo = {
    db,

    /** Seed plan + settings on first launch. Safe to call every start. */
    async init(): Promise<void> {
      await db.transaction('rw', db.plan, db.settings, async () => {
        const plan = await db.plan.get('current');
        if (!plan) await db.plan.put(buildDefaultPlan());
        const s = await db.settings.get('settings');
        if (!s) {
          await db.settings.put(defaultSettings());
          return;
        }
        const fixed = plan ? applyPlanFixes(plan, s.appliedPlanFixes ?? []) : null;
        if (fixed?.changed) await db.plan.put(fixed.plan);
        await db.settings.put({
          ...defaultSettings(),
          ...s,
          weeklyTargets: { ...defaultSettings().weeklyTargets, ...s.weeklyTargets },
          appliedPlanFixes: fixed?.applied ?? s.appliedPlanFixes ?? defaultSettings().appliedPlanFixes,
        });
      });
      await db.transaction('rw', db.sessions, db.settings, async () => {
        const s = await db.settings.get('settings');
        if (!s) return;
        const logs = applyLogFixes(await db.sessions.toArray(), s.appliedPlanFixes ?? []);
        if (logs.changed.length) await db.sessions.bulkPut(logs.changed);
        await db.settings.put({ ...s, appliedPlanFixes: logs.applied });
      });
      // Unfinished workouts keep a copy of their day's exercises; refresh it so
      // every way back into the logger shows the current plan.
      const plan = await db.plan.get('current');
      if (!plan) return;
      const open = await db.sessions.filter((x) => !x.finishedAt).toArray();
      for (const session of open) {
        const day = plan.days.find((d) => d.id === session.dayId);
        const synced = day && syncSessionToPlan(session, day);
        if (synced) await db.sessions.put(synced);
      }
    },

    // ----- plan -----
    getPlan: () => db.plan.get('current'),
    async savePlan(plan: Plan) {
      await db.plan.put({ ...plan, id: 'current', updatedAt: new Date().toISOString() });
    },
    async resetPlan() {
      await db.plan.put(buildDefaultPlan());
    },

    // ----- settings -----
    async getSettings(): Promise<Settings> {
      return (await db.settings.get('settings')) ?? defaultSettings();
    },
    async updateSettings(patch: Partial<Settings>) {
      const cur = await repo.getSettings();
      await db.settings.put({ ...cur, ...patch, id: 'settings' });
    },

    // ----- sessions -----
    getSession: (id: string) => db.sessions.get(id),
    allSessions: () => db.sessions.orderBy('date').toArray(),
    async startSession(day: PlanDay, date: ISODate): Promise<Session> {
      const s = newSessionFromDay(day, date);
      await db.sessions.put(s);
      return s;
    },
    async putSession(s: Session) {
      await db.sessions.put(s);
    },
    /** Atomic read-modify-write of one session (used for every set so nothing is lost). */
    async updateSession(id: string, fn: (s: Session) => void): Promise<Session | undefined> {
      return db.transaction('rw', db.sessions, async () => {
        const s = await db.sessions.get(id);
        if (!s) return undefined;
        fn(s);
        await db.sessions.put(s);
        return s;
      });
    },
    async addSet(sessionId: string, exIdx: number, set: Omit<SetLog, 'id' | 'at'>): Promise<SetLog> {
      const full: SetLog = { ...set, id: newId(), at: new Date().toISOString() };
      await repo.updateSession(sessionId, (s) => {
        s.exercises[exIdx].sets.push(full);
      });
      return full;
    },
    async updateSet(sessionId: string, exIdx: number, setId: string, patch: Partial<SetLog>) {
      await repo.updateSession(sessionId, (s) => {
        const set = s.exercises[exIdx].sets.find((x) => x.id === setId);
        if (set) Object.assign(set, patch);
      });
    },
    async deleteSet(sessionId: string, exIdx: number, setId: string) {
      await repo.updateSession(sessionId, (s) => {
        s.exercises[exIdx].sets = s.exercises[exIdx].sets.filter((x) => x.id !== setId);
      });
    },
    async setExerciseNote(sessionId: string, exIdx: number, note: string) {
      await repo.updateSession(sessionId, (s) => {
        s.exercises[exIdx].note = note;
      });
    },
    async finishSession(id: string) {
      await repo.updateSession(id, (s) => {
        s.finishedAt = new Date().toISOString();
      });
    },
    async reopenSession(id: string) {
      await repo.updateSession(id, (s) => {
        s.finishedAt = null;
      });
    },
    deleteSession: (id: string) => db.sessions.delete(id),

    // ----- skips -----
    async skipDay(dayId: string, date: ISODate) {
      await db.skips.put({ id: `${weekStart(date)}:${dayId}`, weekStart: weekStart(date), dayId });
    },

    // ----- body weight -----
    async logBodyWeight(date: ISODate, kg: number) {
      // One entry per date: replace existing.
      await db.transaction('rw', db.bodyweight, async () => {
        const existing = await db.bodyweight.where('date').equals(date).toArray();
        await db.bodyweight.bulkDelete(existing.map((e) => e.id));
        await db.bodyweight.put({ id: newId(), date, kg });
      });
    },
    deleteBodyWeight: (id: string) => db.bodyweight.delete(id),

    // ----- cardio -----
    async getCardio(date: ISODate): Promise<CardioEntry | undefined> {
      return db.cardio.where('date').equals(date).first();
    },
    async saveCardio(date: ISODate, v: Pick<CardioEntry, 'cyclingMin' | 'km' | 'steps'>) {
      const existing = await repo.getCardio(date);
      await db.cardio.put({ id: existing?.id ?? newId(), date, ...v });
    },
    deleteCardio: (id: string) => db.cardio.delete(id),

    // ----- export / import -----
    async exportAll(): Promise<AppData> {
      return db.transaction('r', [db.plan, db.sessions, db.bodyweight, db.cardio, db.skips, db.settings], async () => ({
        plan: (await db.plan.get('current')) ?? null,
        sessions: await db.sessions.toArray(),
        bodyweight: await db.bodyweight.toArray(),
        cardio: await db.cardio.toArray(),
        skips: await db.skips.toArray(),
        settings: (await db.settings.get('settings')) ?? null,
      }));
    },
    async restore(backup: BackupFile, mode: RestoreMode) {
      const local = await repo.exportAll();
      const next = applyRestore(local, backup, mode);
      await db.transaction('rw', [db.plan, db.sessions, db.bodyweight, db.cardio, db.skips, db.settings], async () => {
        await Promise.all([db.plan.clear(), db.sessions.clear(), db.bodyweight.clear(), db.cardio.clear(), db.skips.clear(), db.settings.clear()]);
        if (next.plan) await db.plan.put(next.plan);
        if (next.settings) await db.settings.put(next.settings);
        await db.sessions.bulkPut(next.sessions);
        await db.bodyweight.bulkPut(next.bodyweight as BodyWeightEntry[]);
        await db.cardio.bulkPut(next.cardio);
        await db.skips.bulkPut(next.skips);
      });
      await repo.init();
    },
  };
  return repo;
}

export type Repo = ReturnType<typeof makeRepo>;
export const repo = makeRepo(defaultDb);
