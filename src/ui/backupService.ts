// Browser side of backup: building files and handing them to the iOS share sheet.
import { repo } from '../db/repo';
import { backupFilename, createBackup, serializeBackup } from '../domain/backup';
import { sessionsToCSV } from '../domain/csv';
import { toISODate } from '../domain/dates';

export type ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'needs-tap';

export async function buildBackupFile(now = new Date()): Promise<File> {
  const data = await repo.exportAll();
  const text = serializeBackup(createBackup(data, __APP_VERSION__, now));
  return new File([text], backupFilename(now), { type: 'application/json' });
}

export async function buildCsvFile(now = new Date()): Promise<File> {
  const data = await repo.exportAll();
  return new File([sessionsToCSV(data.sessions)], `workout-sessions-${toISODate(now)}.csv`, { type: 'text/csv' });
}

export function canShareFiles(file: File): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Opens the iOS share sheet (Mail, Files, iCloud Drive…) with the file.
 * Falls back to a download when file sharing isn't supported.
 * Safari requires a fresh user gesture for share(); if the async work used it up
 * we return 'needs-tap' so the UI can offer a second button.
 */
export async function shareOrDownload(file: File, title: string): Promise<ShareResult> {
  if (canShareFiles(file)) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === 'AbortError') return 'cancelled';
      if (name === 'NotAllowedError') return 'needs-tap';
      // Other failures: fall through to download.
    }
  }
  downloadFile(file);
  return 'downloaded';
}

export async function markBackedUp(at = new Date()) {
  await repo.updateSettings({ lastBackupAt: at.toISOString() });
}

export function daysSince(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null;
  return Math.floor((now - Date.parse(iso)) / 86_400_000);
}
