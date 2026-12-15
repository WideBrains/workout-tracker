import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { repo } from '../../db/repo';
import { formatDate, WEEKDAY_SHORT } from '../../domain/dates';
import { formatRepTarget, formatSets, lastPerformance } from '../../domain/history';
import { activeSession, missedDays, sortedDays, todayStatus } from '../../domain/schedule';
import { TRAINING_RULES } from '../../domain/seed';
import type { PlanDay, Session } from '../../domain/types';
import { openWorkout } from '../actions';
import { formatRest, Icons, NumField } from '../components';
import { useBodyWeight, useCardio, usePlan, useSessions, useSettings, useSkips, useToday } from '../hooks';
import { BackupReminder } from './BackupReminder';

export function Today() {
  const plan = usePlan();
  const sessions = useSessions();
  const skips = useSkips();
  const today = useToday();
  const navigate = useNavigate();
  const [pickDifferent, setPickDifferent] = useState(false);

  if (!plan || !sessions || !skips) return null;

  const status = todayStatus(plan, sessions, today);
  const missed = missedDays(plan, sessions, skips, today);
  const active = activeSession(sessions);
  const todaysOther = sessions.filter((s) => s.date === today && (status.kind === 'rest' || s.dayId !== status.day.id));

  const go = async (day: PlanDay, exIdx = 0) => navigate(await openWorkout(day, today, sessions, exIdx));

  return (
    <div className="page">
      <header className="stack" style={{ gap: 2 }}>
        <span className="eyebrow">{formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <h1>{status.kind === 'rest' ? 'Rest day' : status.day.name}</h1>
      </header>

      <BackupReminder />

      {active && active.date !== today && (
        <div className="banner">
          <strong>Unfinished workout: {active.dayName} ({formatDate(active.date)})</strong>
          <div className="row">
            <Link className="btn sm primary" to={`/log/${active.id}`}>
              Resume
            </Link>
            <button className="btn sm" onClick={() => repo.finishSession(active.id)}>
              Mark finished
            </button>
          </div>
        </div>
      )}

      {missed.map((d) => (
        <div className="banner" key={d.id}>
          <span>
            <strong>
              {d.name} ({WEEKDAY_SHORT[d.weekday ?? 0]})
            </strong>{' '}
            wasn’t logged this week.
          </span>
          <div className="row">
            <button className="btn sm primary" onClick={() => go(d)}>
              Do it today instead
            </button>
            <button className="btn sm" onClick={() => repo.skipDay(d.id, today)}>
              Skip it
            </button>
          </div>
        </div>
      ))}

      {status.kind === 'rest' ? (
        <div className="card stack">
          <p>Sunday is for recovery. Walk, stretch, eat your protein.</p>
          <p className="muted small">Log your steps and body weight below.</p>
        </div>
      ) : (
        <PlannedDay day={status.day} session={status.session} done={status.done} sessions={sessions} today={today} onOpen={go} />
      )}

      {todaysOther.map((s) => (
        <Link key={s.id} className="card spread" to={s.finishedAt ? `/log/${s.id}/summary` : `/log/${s.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          <span>
            {s.finishedAt ? '✓ ' : ''}Also today: <strong>{s.dayName}</strong>
          </span>
          <span className="muted">{s.finishedAt ? 'Summary' : 'Resume'}</span>
        </Link>
      ))}

      <div className="card stack">
        {!pickDifferent ? (
          <button className="btn ghost sm" onClick={() => setPickDifferent(true)}>
            Do a different day today…
          </button>
        ) : (
          <>
            <h3>Pick a workout for today</h3>
            {sortedDays(plan).map((d) => (
              <button key={d.id} className="btn" onClick={() => go(d)}>
                {d.name} {d.weekday ? <span className="muted small">({WEEKDAY_SHORT[d.weekday]})</span> : null}
              </button>
            ))}
            <button className="btn ghost sm" onClick={() => setPickDifferent(false)}>
              Cancel
            </button>
          </>
        )}
      </div>

      <QuickLog today={today} />

      <details className="card">
        <summary>Rules</summary>
        <ul className="small" style={{ margin: 0, paddingLeft: 'var(--space-4)' }}>
          {TRAINING_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function PlannedDay(props: { day: PlanDay; session: Session | null; done: boolean; sessions: Session[]; today: string; onOpen: (d: PlanDay, i?: number) => void }) {
  const { day, session, done, sessions, today, onOpen } = props;
  const settings = useSettings();
  const exercises = [...day.exercises].sort((a, b) => a.order - b.order);
  const last = useMemo(
    () => new Map(exercises.map((e) => [e.id, lastPerformance(sessions, e.movementId, settings, { excludeSessionId: session?.id, beforeDate: today })])),
    [exercises, sessions, settings, session?.id, today],
  );
  const doneElsewhere = session && session.date !== today;
  const isLegDay = /leg/i.test(day.name);

  return (
    <>
      {done && session && (
        <Link to={`/log/${session.id}/summary`} className="banner info" style={{ color: 'inherit', textDecoration: 'none' }}>
          <strong>✓ Done{doneElsewhere ? ` on ${formatDate(session.date)}` : ' today'}</strong>
          <span className="small">Tap for the summary. Nice work.</span>
        </Link>
      )}
      <div className="card flush">
        <ul className="list">
          {exercises.map((e, i) => {
            const lp = last.get(e.id);
            const logged = session?.exercises.find((x) => x.planExerciseId === e.id)?.sets.filter((s) => !s.isWarmup).length ?? 0;
            return (
              <li key={e.id}>
                <button className="list-item" onClick={() => onOpen(day, i)}>
                  <div className="grow stack" style={{ gap: 2 }}>
                    <strong>{e.name}</strong>
                    <span className="small num">
                      {e.sets} × {formatRepTarget(e)} · {formatRest(e.restSec)} rest
                    </span>
                    <span className="row wrap" style={{ gap: 'var(--space-1)' }}>
                      <span className={`badge${e.effort === 'failure' ? ' fail' : ''}`}>{e.effort === 'failure' ? 'to failure' : 'stop 1–2 short'}</span>
                      {lp && <span className="xs muted num">Last: {formatSets(lp.working)}</span>}
                    </span>
                  </div>
                  {logged > 0 ? (
                    <span className="badge accent num">
                      {logged}/{e.sets}
                    </span>
                  ) : (
                    <span style={{ width: 20, color: 'var(--text-muted)' }}>{Icons.chevron}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {!done && (
        <div className="sticky-bottom">
          <button className="btn primary lg block" onClick={() => onOpen(day, 0)}>
            {session ? 'Resume workout' : 'Start workout'}
          </button>
        </div>
      )}
      <p className="small muted">
        {isLegDay ? 'Leg day: keep the ride after lifting easy.' : 'Ride after lifting (~30 min).'}
      </p>
    </>
  );
}

function QuickLog({ today }: { today: string }) {
  const cardio = useCardio();
  const bw = useBodyWeight();
  const todayCardio = cardio?.find((c) => c.date === today);
  const todayBw = bw?.find((b) => b.date === today);
  const [min, setMin] = useState(0);
  const [km, setKm] = useState(0);
  const [steps, setSteps] = useState(0);
  const [kg, setKg] = useState(0);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    setMin(todayCardio?.cyclingMin ?? 0);
    setKm(todayCardio?.km ?? 0);
    setSteps(todayCardio?.steps ?? 0);
  }, [todayCardio?.id, todayCardio?.cyclingMin, todayCardio?.km, todayCardio?.steps]);
  useEffect(() => {
    setKg(todayBw?.kg ?? 0);
  }, [todayBw?.kg]);

  const flash = (s: string) => {
    setSaved(s);
    setTimeout(() => setSaved(''), 1500);
  };

  return (
    <div className="card stack">
      <div className="spread">
        <h3>Cardio & steps</h3>
        {saved && <span className="badge accent">{saved}</span>}
      </div>
      <div className="grid-3">
        <NumField label="Ride min" value={min} onChange={setMin} placeholder="30" />
        <NumField label="km" value={km} onChange={setKm} decimal placeholder="10" />
        <NumField label="Steps" value={steps} onChange={setSteps} placeholder="8000" />
      </div>
      <button
        className="btn"
        onClick={async () => {
          await repo.saveCardio(today, { cyclingMin: min, km, steps });
          flash('Cardio saved');
        }}
      >
        Save cardio
      </button>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="grow">
          <NumField label="Body weight (kg)" value={kg} onChange={setKg} decimal placeholder="—" />
        </div>
        <button
          className="btn"
          disabled={kg <= 0}
          onClick={async () => {
            await repo.logBodyWeight(today, kg);
            flash('Weight saved');
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}
