import { useState } from 'react';
import { repo } from '../../db/repo';
import { parseBackup, summarizeBackup, type BackupFile, type RestoreMode } from '../../domain/backup';
import { formatDate } from '../../domain/dates';
import { buildBackupFile, buildCsvFile, daysSince, downloadFile, markBackedUp, shareOrDownload, type ShareResult } from '../backupService';
import { BackLink, Segmented } from '../components';
import { useSettings } from '../hooks';

function resultText(r: ShareResult): string {
  return { shared: 'Backup shared.', downloaded: 'Backup downloaded.', cancelled: 'Cancelled — nothing saved.', 'needs-tap': 'Ready. Tap “Share file” to open the share sheet.' }[r];
}

export function Backup() {
  const settings = useSettings();
  const [msg, setMsg] = useState('');
  const [pending, setPending] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const days = daysSince(settings.lastBackupAt);

  const backup = async (file?: File) => {
    setBusy(true);
    try {
      const f = file ?? (await buildBackupFile());
      const r = await shareOrDownload(f, 'Workout backup');
      setPending(r === 'needs-tap' ? f : null);
      if (r === 'shared' || r === 'downloaded') await markBackedUp();
      setMsg(resultText(r));
      return r;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <BackLink to="/settings" label="Settings" />
      <h1>Backup & restore</h1>

      <section className="card stack">
        <h3>Back up</h3>
        <p className="small muted">
          {settings.lastBackupAt
            ? `Last backup: ${new Date(settings.lastBackupAt).toLocaleString()} (${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}).`
            : 'No backup yet.'}{' '}
          Creates a dated JSON file with everything (plan, workouts, body weight, cardio, settings). Choose Mail, Files or iCloud Drive in the share sheet.
        </p>
        <button className="btn primary block" disabled={busy} onClick={() => backup(pending ?? undefined)}>
          {pending ? 'Share file' : 'Back up now'}
        </button>
        <button
          className="btn sm"
          disabled={busy}
          onClick={async () => {
            downloadFile(await buildBackupFile());
            await markBackedUp();
            setMsg('Backup downloaded.');
          }}
        >
          Download instead
        </button>
        {msg && <p className="small">{msg}</p>}
      </section>

      <section className="card stack">
        <h3>Export for Excel</h3>
        <p className="small muted">One row per set (date, exercise, weight, reps, warm-up, failure, volume, e1RM, note).</p>
        <button
          className="btn"
          onClick={async () => {
            const r = await shareOrDownload(await buildCsvFile(), 'Workout sessions CSV');
            if (r === 'needs-tap') downloadFile(await buildCsvFile());
          }}
        >
          Export sessions CSV
        </button>
      </section>

      <Restore onSafetyBackup={() => backup()} busy={busy} />
    </div>
  );
}

function Restore({ onSafetyBackup, busy }: { onSafetyBackup: () => Promise<ShareResult>; busy: boolean }) {
  const [errors, setErrors] = useState<string[]>([]);
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [safety, setSafety] = useState<'none' | 'done' | 'skipped'>('none');
  const [done, setDone] = useState('');

  const onFile = async (f: File | undefined) => {
    setDone('');
    setBackup(null);
    setErrors([]);
    setSafety('none');
    if (!f) return;
    setFileName(f.name);
    const r = parseBackup(await f.text());
    if (r.ok) setBackup(r.backup);
    else setErrors(r.errors);
  };

  const sum = backup ? summarizeBackup(backup) : null;

  return (
    <section className="card stack">
      <h3>Restore</h3>
      <p className="small muted">Pick a backup file from Files / iCloud Drive. You’ll see what it contains before anything changes.</p>
      <label className="btn">
        Choose backup file…
        <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      {errors.length > 0 && (
        <div className="banner danger">
          <strong>Can’t use {fileName || 'this file'}</strong>
          <ul className="small" style={{ margin: 0, paddingLeft: 'var(--space-4)' }}>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      {sum && backup && (
        <>
          <table className="data">
            <tbody>
              <tr><td>File</td><td>{fileName}</td></tr>
              <tr><td>Exported</td><td>{new Date(sum.exportedAt).toLocaleString()}</td></tr>
              <tr><td>App / schema</td><td>{sum.appVersion} / v{sum.schemaVersion}</td></tr>
              <tr><td>Workouts</td><td className="num">{sum.sessions} ({sum.sets} sets)</td></tr>
              <tr><td>Body weight entries</td><td className="num">{sum.bodyweight}</td></tr>
              <tr><td>Cardio days</td><td className="num">{sum.cardio}</td></tr>
              <tr><td>Plan</td><td className="num">{sum.planDays} days, {sum.planExercises} exercises</td></tr>
              <tr><td>Date range</td><td>{sum.firstDate ? `${formatDate(sum.firstDate)} – ${formatDate(sum.lastDate!)}` : '—'}</td></tr>
            </tbody>
          </table>

          <Segmented<RestoreMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'merge', label: 'Merge' },
              { value: 'replace', label: 'Replace all' },
            ]}
          />
          <p className="small muted">
            {mode === 'merge'
              ? 'Adds workouts, weights and cardio from the file that aren’t on this phone (matched by id). Your current plan and settings are kept.'
              : 'Deletes everything on this phone and replaces it with the file’s contents.'}
          </p>

          {safety === 'none' ? (
            <div className="banner">
              <strong>Make a safety backup first?</strong>
              <span className="small">Saves what’s on this phone now, so you can undo the restore.</span>
              <div className="row">
                <button
                  className="btn sm primary"
                  disabled={busy}
                  onClick={async () => {
                    const r = await onSafetyBackup();
                    if (r === 'shared' || r === 'downloaded') setSafety('done');
                  }}
                >
                  Create safety backup
                </button>
                <button className="btn sm" onClick={() => setSafety('skipped')}>
                  Skip
                </button>
              </div>
            </div>
          ) : (
            <p className="small">{safety === 'done' ? '✓ Safety backup saved.' : 'No safety backup.'}</p>
          )}

          <button
            className={`btn block ${mode === 'replace' ? 'danger' : 'primary'}`}
            disabled={safety === 'none'}
            onClick={async () => {
              const q =
                mode === 'replace'
                  ? `Replace ALL data on this phone with ${fileName}? This cannot be undone${safety === 'done' ? ' (except from your safety backup)' : ''}.`
                  : `Merge ${sum.sessions} workouts from ${fileName} into this phone?`;
              if (!confirm(q)) return;
              await repo.restore(backup, mode);
              setDone(mode === 'replace' ? 'Restore complete. All data replaced.' : 'Merge complete.');
              setBackup(null);
            }}
          >
            {mode === 'replace' ? 'Replace all data' : 'Merge into this phone'}
          </button>
        </>
      )}
      {done && <div className="banner info">{done}</div>}
    </section>
  );
}
