import { epley1RM } from './analytics';
import type { Session } from './types';

function cell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_HEADER = ['date', 'day', 'exercise', 'muscle', 'set', 'weight_kg', 'reps', 'warmup', 'failure', 'volume_kg', 'e1rm_kg', 'note'];

/** One row per set, sorted by date. Opens directly in Excel / Numbers. */
export function sessionsToCSV(sessions: Session[]): string {
  const rows: (string | number | boolean)[][] = [CSV_HEADER];
  const sorted = [...sessions].sort((a, b) => (a.date === b.date ? a.startedAt.localeCompare(b.startedAt) : a.date.localeCompare(b.date)));
  for (const s of sorted) {
    for (const e of s.exercises) {
      e.sets.forEach((set, i) => {
        rows.push([
          s.date,
          s.dayName,
          e.name,
          e.muscle,
          i + 1,
          set.weight,
          set.reps,
          set.isWarmup ? 'yes' : 'no',
          set.isFailure ? 'yes' : 'no',
          set.isWarmup ? 0 : set.weight * set.reps,
          Math.round(epley1RM(set.weight, set.reps) * 10) / 10,
          i === 0 ? e.note : '',
        ]);
      });
    }
  }
  // BOM so Excel detects UTF-8; CRLF line endings per RFC 4180.
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
