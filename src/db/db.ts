import Dexie, { type EntityTable } from 'dexie';
import { SCHEMA_VERSION } from '../domain/backup';
import type { BodyWeightEntry, CardioEntry, Plan, Session, Settings, SkipEntry } from '../domain/types';

/**
 * IndexedDB schema, versioned with Dexie.
 *
 * To change the schema: add a new `this.version(N).stores({...}).upgrade(tx => ...)`
 * block BELOW the existing ones (never edit old blocks), bump SCHEMA_VERSION in
 * domain/backup.ts to N, and add a matching step to migrateBackup().
 */
export class WorkoutDB extends Dexie {
  plan!: EntityTable<Plan, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  bodyweight!: EntityTable<BodyWeightEntry, 'id'>;
  cardio!: EntityTable<CardioEntry, 'id'>;
  skips!: EntityTable<SkipEntry, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor(name = 'workout-tracker') {
    super(name);
    this.version(1).stores({
      plan: 'id',
      sessions: 'id, date, dayId, finishedAt',
      bodyweight: 'id, date',
      cardio: 'id, date',
      skips: 'id, weekStart',
      settings: 'id',
    });
    if (this.verno !== SCHEMA_VERSION) {
      // Guard: keep the Dexie version and the backup schema version in lock-step.
      console.warn(`DB version ${this.verno} != SCHEMA_VERSION ${SCHEMA_VERSION}`);
    }
  }
}

export const db = new WorkoutDB();
