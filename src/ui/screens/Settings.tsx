import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { repo } from '../../db/repo';
import { DEFAULT_WEEKLY_TARGETS } from '../../domain/seed';
import type { Settings as SettingsT } from '../../domain/types';
import { Icons, NumField } from '../components';
import { useSettings } from '../hooks';
import { checkForUpdate } from '../UpdatePrompt';
import { ThemeSettings } from './ThemeSettings';

const set = (patch: Partial<SettingsT>) => repo.updateSettings(patch);

export function Settings() {
  const s = useSettings();
  return (
    <div className="page">
      <h1>Settings</h1>

      <section className="group">
        <h2 className="section-title">Plan and data</h2>
        <div className="group-body flush">
          <ul className="list">
            <li>
              <Link className="list-item" to="/settings/plan">
                <span className="grow">Edit plan</span>
                <span className="chev">{Icons.chevron}</span>
              </Link>
            </li>
            <li>
              <Link className="list-item" to="/settings/backup">
                <span className="grow">Backup, restore & export</span>
                <span className="chev">{Icons.chevron}</span>
              </Link>
            </li>
          </ul>
        </div>
      </section>

      <section className="group">
        <h2 className="section-title">Weights</h2>
        <div className="group-body">
          <div className="grid-2">
            <NumField label="Barbell step (kg)" decimal value={s.stepBarbellKg} onChange={(v) => v > 0 && set({ stepBarbellKg: v })} />
            <NumField label="Dumbbell step (kg)" decimal value={s.stepOtherKg} onChange={(v) => v > 0 && set({ stepOtherKg: v })} />
            <NumField label="Barbell max (kg)" decimal value={s.maxBarbellKg} onChange={(v) => v > 0 && set({ maxBarbellKg: v })} />
            <NumField label="Dumbbell max (kg)" decimal value={s.maxDumbbellKg} onChange={(v) => v > 0 && set({ maxDumbbellKg: v })} />
          </div>
        </div>
        <p className="group-note">Max weights cap progression suggestions; at the cap you get tempo / unilateral / rest-pause ideas instead.</p>
      </section>

      <section className="group">
        <h2 className="section-title">Rest timer</h2>
        <div className="group-body">
          <label className="check">
            <input type="checkbox" checked={s.autoStartRest} onChange={(e) => set({ autoStartRest: e.target.checked })} />
            Start automatically after each set
          </label>
          <label className="check">
            <input type="checkbox" checked={s.restSound} onChange={(e) => set({ restSound: e.target.checked })} />
            Beep when rest is over (app open)
          </label>
          <NumField label="Default rest for new exercises (s)" value={s.defaultRestSec} onChange={(v) => v > 0 && set({ defaultRestSec: Math.round(v) })} />
        </div>
        <p className="group-note">Each exercise uses its own rest time from the plan. Warm-up sets rest at most 60 s.</p>
      </section>

      <section className="group">
        <h2 className="section-title">Reminders</h2>
        <div className="group-body">
          <NumField
            label="Remind me to back up after (days)"
            value={s.backupReminderDays}
            onChange={(v) => v >= 1 && set({ backupReminderDays: Math.round(v) })}
          />
          <NumField
            label="Flag weight loss faster than (kg/week)"
            decimal
            value={s.bwLossFlagKgPerWeek}
            onChange={(v) => v > 0 && set({ bwLossFlagKgPerWeek: v })}
          />
        </div>
      </section>

      <details className="group-body">
        <summary>Weekly set targets per muscle</summary>
        <div className="stack">
          {Object.entries(s.weeklyTargets).map(([muscle, t]) => (
            <div key={muscle} className="row">
              <span className="grow small">{muscle}</span>
              <div style={{ width: 80 }}>
                <NumField
                  label="min"
                  value={t.min}
                  onChange={(v) =>
                    set({
                      weeklyTargets: {
                        ...s.weeklyTargets,
                        [muscle]: { ...t, min: Math.round(v) },
                      },
                    })
                  }
                />
              </div>
              <div style={{ width: 80 }}>
                <NumField
                  label="max"
                  value={t.max}
                  onChange={(v) =>
                    set({
                      weeklyTargets: {
                        ...s.weeklyTargets,
                        [muscle]: { ...t, max: Math.round(v) },
                      },
                    })
                  }
                />
              </div>
            </div>
          ))}
          <button
            className="btn sm"
            onClick={() => confirm('Reset weekly targets to defaults?') && set({ weeklyTargets: structuredClone(DEFAULT_WEEKLY_TARGETS) })}
          >
            Reset targets
          </button>
        </div>
      </details>

      <ThemeSettings />

      <StorageStatus />

      <UpdateCheck />

      <p className="xs muted" style={{ textAlign: 'center' }}>
        Workout Tracker {__APP_VERSION__}
        <br />
        Built {new Date(__BUILD_TIME__).toLocaleString()} · all data stays on this device
      </p>
    </div>
  );
}

function StorageStatus() {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<string>('');
  const refresh = async () => {
    setPersisted((await navigator.storage?.persisted?.()) ?? null);
    const est = await navigator.storage?.estimate?.();
    if (est?.usage !== undefined) setUsage(`${(est.usage / 1024).toFixed(0)} KB used`);
  };
  useEffect(() => {
    void refresh();
  }, []);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return (
    <section className="group">
      <h2 className="section-title">Storage</h2>
      <div className="group-body">
        <div className="spread small">
          <span>Persistent storage</span>
          <span className={`badge ${persisted ? 'accent' : 'warn'}`}>{persisted === null ? 'unknown' : persisted ? 'granted' : 'not granted'}</span>
        </div>
        <div className="spread small">
          <span>Installed to Home Screen</span>
          <span className={`badge ${standalone ? 'accent' : 'warn'}`}>{standalone ? 'yes' : 'no'}</span>
        </div>
        {usage && <span className="small muted">{usage}</span>}
        {!persisted && (
          <>
            <p className="xs muted">
              iOS may clear website data that isn’t used for a while. Installing to the Home Screen makes storage much more durable. Keep regular backups either
              way.
            </p>
            <button
              className="btn sm"
              onClick={async () => {
                await navigator.storage?.persist?.();
                await refresh();
              }}
            >
              Request persistent storage
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function UpdateCheck() {
  const [state, setState] = useState<'idle' | 'checking' | 'updating' | 'current' | 'offline'>('idle');
  const label = { idle: 'Check for updates', checking: 'Checking…', updating: 'Updating…', current: 'Up to date', offline: 'Offline, try later' }[state];
  return (
    <button
      className="btn block"
      disabled={state === 'checking' || state === 'updating'}
      onClick={async () => {
        setState('checking');
        setState(await checkForUpdate());
      }}
    >
      {label}
    </button>
  );
}
