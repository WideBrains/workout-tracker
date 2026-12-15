import { useState } from 'react';
import { Link } from 'react-router-dom';
import { buildBackupFile, daysSince, markBackedUp, shareOrDownload } from '../backupService';
import { useSessions, useSettings } from '../hooks';

/** Shown on Today when the last backup is older than the configured interval. */
export function BackupReminder() {
  const settings = useSettings();
  const sessions = useSessions();
  const [pending, setPending] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const days = daysSince(settings.lastBackupAt);
  const due = days === null ? (sessions?.length ?? 0) > 0 : days >= settings.backupReminderDays;
  if (!due) return null;

  const run = async (file?: File) => {
    setBusy(true);
    try {
      const f = file ?? (await buildBackupFile());
      const r = await shareOrDownload(f, 'Workout backup');
      if (r === 'needs-tap') setPending(f);
      else {
        setPending(null);
        if (r !== 'cancelled') await markBackedUp();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="banner">
      <strong>{days === null ? 'You haven’t backed up yet' : `Last backup ${days} day${days === 1 ? '' : 's'} ago`}</strong>
      <span className="small">Your data lives only on this phone. Save a copy to Files, iCloud or Mail.</span>
      <div className="row">
        <button className="btn sm primary" disabled={busy} onClick={() => run(pending ?? undefined)}>
          {pending ? 'Tap to share backup' : 'Back up now'}
        </button>
        <Link className="btn sm" to="/settings/backup">
          Options
        </Link>
      </div>
    </div>
  );
}
