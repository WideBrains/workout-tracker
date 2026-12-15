import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { repo } from '../../db/repo';
import {
  activityCalendar,
  bodyWeightTrend,
  exerciseProgress,
  isLosingTooFast,
  loggedMovements,
  weeklyCardio,
  weeklyHardSets,
  weeklyHardSetsHistory,
  weeklyRate,
  weeklyVolumeHistory,
} from '../../domain/analytics';
import { addDays, formatDate, weekStart } from '../../domain/dates';
import { formatSets } from '../../domain/history';
import { workingSets } from '../../domain/progression';
import type { Session } from '../../domain/types';
import { BarChart, LineChart, TargetBar } from '../charts';
import { NumField, Segmented } from '../components';
import { useBodyWeight, useCardio, useSessions, useSettings, useToday } from '../hooks';

type Tab = 'lifts' | 'body' | 'cardio' | 'calendar';
const TABS: [Tab, string][] = [
  ['lifts', 'Lifts'],
  ['body', 'Body'],
  ['cardio', 'Cardio'],
  ['calendar', 'Calendar'],
];
const wkLabel = (ws: string) => formatDate(ws, { day: 'numeric', month: 'numeric' });

export function Analytics() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'lifts';
  return (
    <div className="page">
      <div className="stack" style={{ gap: 'var(--space-2)' }}>
        <h1>Analytics</h1>
        <div className="tabs" role="tablist">
          {TABS.map(([v, label]) => (
            <button key={v} role="tab" aria-pressed={tab === v} aria-selected={tab === v} onClick={() => setParams({ tab: v }, { replace: true })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'lifts' && <Lifts />}
      {tab === 'body' && <Body />}
      {tab === 'cardio' && <Cardio />}
      {tab === 'calendar' && <Calendar />}
    </div>
  );
}

// ---------------- lifts ----------------

function Lifts() {
  const sessions = useSessions();
  const settings = useSettings();
  const today = useToday();
  if (!sessions) return null;
  const current = weeklyHardSets(sessions, weekStart(today));
  const history = weeklyHardSetsHistory(sessions, today, 8);
  const muscles = [...new Set([...Object.keys(settings.weeklyTargets), ...Object.keys(current)])];
  const volume = weeklyVolumeHistory(sessions, today, 8);

  return (
    <>
      <section className="card stack">
        <div className="spread">
          <h3>Hard sets this week</h3>
          <span className="xs muted">shaded = target</span>
        </div>
        {muscles.map((m) => {
          const t = settings.weeklyTargets[m] ?? { min: 0, max: 0 };
          const v = current[m] ?? 0;
          const status = v < t.min ? 'below' : v > t.max ? 'above' : 'ok';
          return (
            <div key={m} className="stack" style={{ gap: 4 }}>
              <div className="spread small">
                <span>{m}</span>
                <span className="num">
                  <strong>{v}</strong>
                  <span className="muted">
                    {' '}
                    / {t.min}–{t.max}
                  </span>
                  {status === 'above' && <span className="badge warn" style={{ marginLeft: 6 }}>over</span>}
                </span>
              </div>
              <TargetBar value={v} min={t.min} max={t.max} />
            </div>
          );
        })}
        <p className="xs muted">Warm-up sets are excluded. The week runs Monday–Sunday.</p>
      </section>

      <details className="card">
        <summary>Last 8 weeks by muscle</summary>
        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Muscle</th>
                {history.map((w) => (
                  <th key={w.weekStart}>{wkLabel(w.weekStart)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {muscles.map((m) => {
                const t = settings.weeklyTargets[m];
                return (
                  <tr key={m}>
                    <td>{m}</td>
                    {history.map((w) => {
                      const v = w.sets[m] ?? 0;
                      const color = !t ? undefined : v < t.min ? 'var(--text-muted)' : v > t.max ? 'var(--warning)' : 'var(--accent)';
                      return (
                        <td key={w.weekStart} style={{ color, fontWeight: t && v >= t.min && v <= t.max ? 700 : 400 }}>
                          {v || '·'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>

      <section className="card stack">
        <h3>Weekly volume (kg)</h3>
        <BarChart label="Weekly volume" unit=" kg" bars={volume.map((w) => ({ label: wkLabel(w.weekStart), value: w.volume }))} />
        <p className="xs muted num">
          This week: {volume[volume.length - 1].volume.toLocaleString()} kg in {volume[volume.length - 1].sets} sets
        </p>
      </section>

      <ExerciseProgress sessions={sessions} />
    </>
  );
}

type Metric = 'topWeight' | 'totalReps' | 'volume' | 'e1rm';

function ExerciseProgress({ sessions }: { sessions: Session[] }) {
  const movements = useMemo(() => loggedMovements(sessions), [sessions]);
  const [movementId, setMovementId] = useState('');
  const [metric, setMetric] = useState<Metric>('e1rm');
  useEffect(() => {
    if (!movements.some((m) => m.movementId === movementId) && movements[0]) setMovementId(movements[0].movementId);
  }, [movements, movementId]);
  if (!movements.length)
    return (
      <section className="card">
        <h3>Exercise progress</h3>
        <p className="small muted">Log a workout to see progress charts.</p>
      </section>
    );

  const pts = exerciseProgress(sessions, movementId);
  const prKey = { topWeight: 'weight', totalReps: 'reps', volume: 'volume', e1rm: 'e1rm' } as const;
  const unit = metric === 'totalReps' ? ' reps' : ' kg';
  const recent = sessions
    .filter((s) => s.exercises.some((e) => e.movementId === movementId && workingSets(e.sets).length))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  return (
    <section className="card stack">
      <h3>Exercise progress</h3>
      <select className="input" value={movementId} onChange={(e) => setMovementId(e.target.value)} aria-label="Exercise">
        {movements.map((m) => (
          <option key={m.movementId} value={m.movementId}>
            {m.name} ({m.count})
          </option>
        ))}
      </select>
      <Segmented<Metric>
        value={metric}
        onChange={setMetric}
        options={[
          { value: 'e1rm', label: 'e1RM' },
          { value: 'topWeight', label: 'Top set' },
          { value: 'totalReps', label: 'Reps' },
          { value: 'volume', label: 'Volume' },
        ]}
      />
      <LineChart
        label="Exercise progress"
        unit={unit}
        points={pts.map((p) => ({ date: p.date, y: p[metric], marker: p.pr[prKey[metric]] }))}
      />
      <div className="row small muted">
        <span style={{ width: 10, height: 10, borderRadius: 99, background: 'var(--chart-3)', display: 'inline-block' }} /> PR
        <span style={{ marginLeft: 'auto' }}>e1RM = Epley estimate</span>
      </div>
      <table className="data">
        <thead>
          <tr>
            <th>Date</th>
            <th>Sets</th>
            <th>e1RM</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((s) => {
            const p = pts.find((x) => x.sessionId === s.id);
            const sets = s.exercises.filter((e) => e.movementId === movementId).flatMap((e) => workingSets(e.sets));
            return (
              <tr key={s.id}>
                <td>{formatDate(s.date)}</td>
                <td className="num">{formatSets(sets)}</td>
                <td className="num">{p?.e1rm || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

// ---------------- body weight ----------------

function Body() {
  const entries = useBodyWeight();
  const settings = useSettings();
  const today = useToday();
  const [date, setDate] = useState(today);
  const [kg, setKg] = useState(0);
  const [range, setRange] = useState<'30' | '90' | 'all'>('90');
  if (!entries) return null;

  const trend = bodyWeightTrend(entries);
  const rate = weeklyRate(entries);
  const tooFast = isLosingTooFast(rate, settings.bwLossFlagKgPerWeek);
  const latest = trend[trend.length - 1];
  const from = range === 'all' ? '0000-00-00' : addDays(today, -Number(range));
  const shown = trend.filter((p) => p.date >= from);

  return (
    <>
      <section className="card stack">
        <h3>Log body weight</h3>
        <div className="grid-2" style={{ alignItems: 'end' }}>
          <label className="field">
            Date
            <input className="input" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
          </label>
          <NumField label="kg" decimal value={kg} onChange={setKg} placeholder={latest ? String(latest.kg) : '80.0'} />
        </div>
        <button
          className="btn primary"
          disabled={kg <= 0}
          onClick={async () => {
            await repo.logBodyWeight(date, kg);
            setKg(0);
          }}
        >
          Save weight
        </button>
        <p className="xs muted">One entry per day (saving again replaces it). Weigh in the morning for a cleaner trend.</p>
      </section>

      {tooFast && (
        <div className="banner danger">
          <strong>Losing {Math.abs(rate!).toFixed(2)} kg/week</strong>
          <span className="small">
            That’s faster than your {settings.bwLossFlagKgPerWeek} kg/week limit. Consider eating a bit more to protect muscle and performance.
          </span>
        </div>
      )}

      <section className="card stack">
        <div className="grid-3">
          <div className="stat">
            <span className="stat-value">{latest ? latest.kg.toFixed(1) : '—'}</span>
            <span className="stat-label">latest kg</span>
          </div>
          <div className="stat">
            <span className="stat-value">{latest ? latest.avg7.toFixed(1) : '—'}</span>
            <span className="stat-label">7-day avg</span>
          </div>
          <div className="stat">
            <span className="stat-value" style={{ color: tooFast ? 'var(--danger)' : undefined }}>
              {rate === null ? '—' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}`}
            </span>
            <span className="stat-label">kg / week</span>
          </div>
        </div>
        <Segmented
          value={range}
          onChange={setRange}
          options={[
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: 'all', label: 'All' },
          ]}
        />
        <LineChart label="Body weight trend" unit=" kg" dotsOnly points={shown.map((p) => ({ date: p.date, y: p.kg }))} overlay={shown.map((p) => ({ date: p.date, y: p.avg7 }))} />
        <p className="xs muted">Dots = daily weigh-ins, line = 7-day moving average. Rate compares the average with a week earlier.</p>
      </section>

      {entries.length > 0 && (
        <details className="card">
          <summary>Entries ({entries.length})</summary>
          <ul className="list">
            {[...entries]
              .reverse()
              .slice(0, 60)
              .map((e) => (
                <li key={e.id} className="spread" style={{ minHeight: 'var(--tap)' }}>
                  <span>{formatDate(e.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span className="row">
                    <strong className="num">{e.kg.toFixed(1)}</strong>
                    <button className="btn ghost sm" onClick={() => confirm(`Delete ${e.kg} kg on ${e.date}?`) && repo.deleteBodyWeight(e.id)}>
                      Delete
                    </button>
                  </span>
                </li>
              ))}
          </ul>
        </details>
      )}
    </>
  );
}

// ---------------- cardio ----------------

function Cardio() {
  const cardio = useCardio();
  const today = useToday();
  const [date, setDate] = useState(today);
  const existing = cardio?.find((c) => c.date === date);
  const [v, setV] = useState({ cyclingMin: 0, km: 0, steps: 0 });
  useEffect(() => {
    setV({ cyclingMin: existing?.cyclingMin ?? 0, km: existing?.km ?? 0, steps: existing?.steps ?? 0 });
  }, [existing?.id, existing?.cyclingMin, existing?.km, existing?.steps, date]);
  if (!cardio) return null;
  const weeks = weeklyCardio(cardio, today, 8);
  const cur = weeks[weeks.length - 1];

  return (
    <>
      <section className="card stack">
        <h3>Log cardio & steps</h3>
        <label className="field">
          Date
          <input className="input" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
        </label>
        <div className="grid-3">
          <NumField label="Ride min" value={v.cyclingMin} onChange={(n) => setV({ ...v, cyclingMin: Math.round(n) })} />
          <NumField label="km" decimal value={v.km} onChange={(n) => setV({ ...v, km: n })} />
          <NumField label="Steps" value={v.steps} onChange={(n) => setV({ ...v, steps: Math.round(n) })} />
        </div>
        <button className="btn primary" onClick={() => repo.saveCardio(date, v)}>
          {existing ? 'Update' : 'Save'}
        </button>
      </section>

      <section className="card stack">
        <h3>This week</h3>
        <div className="grid-2">
          <div className="stat">
            <span className="stat-value">{cur.cyclingMin}</span>
            <span className="stat-label">ride minutes ({cur.rideDays} ride{cur.rideDays === 1 ? "" : "s"})</span>
          </div>
          <div className="stat">
            <span className="stat-value">{cur.km}</span>
            <span className="stat-label">km cycled</span>
          </div>
          <div className="stat">
            <span className="stat-value">{cur.avgSteps.toLocaleString()}</span>
            <span className="stat-label">avg steps / day</span>
          </div>
          <div className="stat">
            <span className="stat-value">{cur.steps.toLocaleString()}</span>
            <span className="stat-label">total steps</span>
          </div>
        </div>
        <p className="xs muted">Plan: ~30 min / ~10 km Mon–Sat, ~8k steps every day.</p>
      </section>

      <section className="card stack">
        <h3>Km per week</h3>
        <BarChart label="Km cycled per week" unit=" km" bars={weeks.map((w) => ({ label: wkLabel(w.weekStart), value: w.km }))} />
        <h3>Average steps per day</h3>
        <BarChart label="Average steps per week" bars={weeks.map((w) => ({ label: wkLabel(w.weekStart), value: w.avgSteps }))} />
      </section>

      {cardio.length > 0 && (
        <details className="card">
          <summary>Entries ({cardio.length})</summary>
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>Min</th>
                <th>km</th>
                <th>Steps</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...cardio]
                .reverse()
                .slice(0, 60)
                .map((c) => (
                  <tr key={c.id}>
                    <td>{formatDate(c.date)}</td>
                    <td>{c.cyclingMin}</td>
                    <td>{c.km}</td>
                    <td>{c.steps.toLocaleString()}</td>
                    <td>
                      <button className="btn ghost sm" aria-label={`Delete ${c.date}`} onClick={() => confirm(`Delete cardio for ${c.date}?`) && repo.deleteCardio(c.id)}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}

// ---------------- calendar ----------------

function Calendar() {
  const sessions = useSessions();
  const cardio = useCardio();
  const today = useToday();
  const [weeks, setWeeks] = useState(12);
  if (!sessions || !cardio) return null;
  const end = addDays(weekStart(today), 6);
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const days = activityCalendar(sessions, cardio, start, end);
  const trained = days.filter((d) => d.trained && d.date <= today).length;
  const rides = days.filter((d) => d.cardio && d.date <= today).length;
  const level = (sets: number) => (sets === 0 ? 0 : sets < 10 ? 1 : sets < 18 ? 2 : 3);

  return (
    <section className="card stack">
      <div className="spread">
        <h3>Consistency</h3>
        <Segmented
          value={String(weeks)}
          onChange={(v) => setWeeks(Number(v))}
          options={[
            { value: '12', label: '12w' },
            { value: '26', label: '26w' },
          ]}
        />
      </div>
      <div className="heatmap-wrap">
        <div className="heatmap-days xs muted" aria-hidden="true">
          {['M', '', 'W', '', 'F', '', 'S'].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="heatmap" role="img" aria-label={`${trained} training days and ${rides} cardio days in ${weeks} weeks`}>
          {days.map((d) => (
            <div
              key={d.date}
              title={`${d.date}: ${d.sets} sets${d.cardio ? ', cardio' : ''}`}
              className={`heat${d.cardio ? ' cardio' : ''}${d.date === today ? ' today' : ''}${d.date > today ? ' future' : ''}`}
              style={{ background: `var(--heat-${level(d.sets)})` }}
            />
          ))}
        </div>
      </div>
      <div className="row wrap xs muted">
        <span>Less</span>
        {[0, 1, 2, 3].map((l) => (
          <span key={l} style={{ width: 14, height: 14, borderRadius: 3, background: `var(--heat-${l})`, display: 'inline-block' }} />
        ))}
        <span>More sets</span>
        <span style={{ marginLeft: 'auto' }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--heat-cardio)', display: 'inline-block' }} /> cardio
        </span>
      </div>
      <p className="small num">
        {trained} lifting days · {rides} cardio days in {weeks} weeks
      </p>
    </section>
  );
}
