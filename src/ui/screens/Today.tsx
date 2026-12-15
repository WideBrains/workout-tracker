import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { repo } from '../../db/repo';
import { addDays, formatDate, WEEKDAY_LONG, WEEKDAY_SHORT, weekStart } from '../../domain/dates';
import { formatRepTarget, lastPerformance } from '../../domain/history';
import { activeSession, isSkipped, missedDays, sortedDays, todayStatus } from '../../domain/schedule';
import { TRAINING_RULES } from '../../domain/seed';
import type { Plan, PlanDay, Session, SkipEntry } from '../../domain/types';
import { openWorkout } from '../actions';
import { formatRest, Icons, NumField, Sheet } from '../components';
import { useBodyWeight, useCardio, usePlan, useSessions, useSettings, useSkips, useToday } from '../hooks';
import { BackupReminder } from './BackupReminder';
import { toneStyle } from '../tone';

/** "Push A" -> "PA", "Legs" -> "L": fits inside a 34px week mark. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Compact "last time" for a table cell: "42.5 × 9 8 8"; bodyweight shows reps only. */
export function shortSets(sets: { weight: number; reps: number }[]): string {
  if (!sets.length) return '';
  const w = sets[0].weight;
  const sameW = sets.every((s) => s.weight === w);
  const reps = sets.map((s) => s.reps).join(' ');
  if (!sameW) return sets.map((s) => `${s.weight}×${s.reps}`).join(' ');
  return w > 0 ? `${w} × ${reps}` : reps;
}

export function Today() {
  const plan = usePlan();
  const sessions = useSessions();
  const skips = useSkips();
  const today = useToday();
  const navigate = useNavigate();
  const [picker, setPicker] = useState(false);

  if (!plan || !sessions || !skips) return null;

  const status = todayStatus(plan, sessions, today);
  const missed = missedDays(plan, sessions, skips, today);
  const active = activeSession(sessions);
  const todaysOther = sessions.filter((s) => s.date === today && (status.kind === 'rest' || s.dayId !== status.day.id));

  const go = async (day: PlanDay, exIdx = 0) => navigate(await openWorkout(day, today, sessions, exIdx));

  return (
    <div className="page" style={toneStyle(status.kind === 'planned' ? status.day.name : undefined)}>
      <header className="stack" style={{ gap: 4 }}>
        <span className="eyebrow">
          {formatDate(today, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </span>
        <h1 style={{ fontSize: 44 }}>{status.kind === 'rest' ? 'Rest day' : status.day.name}</h1>
      </header>

      <WeekStrip plan={plan} sessions={sessions} skips={skips} today={today} />

      {(active && active.date !== today) || missed.length > 0 ? (
        <div className="stack">
          {active && active.date !== today && (
            <div className="notice info">
              <span className="dot" />
              <span className="grow">
                <strong>{active.dayName}</strong> from {formatDate(active.date)} is unfinished.
              </span>
              <button className="btn sm ghost" onClick={() => repo.finishSession(active.id)}>
                End it
              </button>
              <Link className="btn sm primary" to={`/log/${active.id}`}>
                Resume
              </Link>
            </div>
          )}
          {missed.map((d) => (
            <div className="notice danger" key={d.id}>
              <span className="dot" />
              <span className="grow">
                <strong>{d.name}</strong> from {WEEKDAY_LONG[d.weekday ?? 0]} wasn’t logged.
              </span>
              <button className="btn sm ghost" onClick={() => repo.skipDay(d.id, today)}>
                Skip
              </button>
              <button className="btn sm" onClick={() => go(d)}>
                Do today
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <BackupReminder />

      {status.kind === 'rest' ? (
        <section className="stack">
          <p>Sunday is for recovery. Walk, stretch, eat your protein.</p>
          <p className="muted small">Log your steps and body weight below.</p>
        </section>
      ) : (
        <PlannedDay day={status.day} session={status.session} done={status.done} sessions={sessions} today={today} onOpen={go} />
      )}

      {todaysOther.map((s) => (
        <Link
          key={s.id}
          className="notice info"
          to={s.finishedAt ? `/log/${s.id}/summary` : `/log/${s.id}`}
          style={{ color: 'inherit', textDecoration: 'none', minHeight: 48 }}
        >
          <span className="dot" />
          <span className="grow">
            Also today: <strong>{s.dayName}</strong>
          </span>
          <span className="muted small">{s.finishedAt ? 'Summary' : 'Resume'}</span>
          <span className="chev">{Icons.chevron}</span>
        </Link>
      ))}

      <QuickLog today={today} />

      <div className="spread">
        <button className="btn sm ghost" style={{ paddingLeft: 0 }} onClick={() => setPicker(true)}>
          Train a different day
        </button>
        <RulesButton />
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)} title="Train a different day">
        <div className="ex-table">
          {sortedDays(plan).map((d) => (
            <button key={d.id} className="ex-row" onClick={() => go(d)}>
              <span className="ex-name">{d.name}</span>
              <span className="ex-last">{d.weekday ? WEEKDAY_LONG[d.weekday] : 'Unscheduled'}</span>
              <span className="ex-meta">{d.exercises.length} exercises</span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function RulesButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn sm ghost" style={{ paddingRight: 0 }} onClick={() => setOpen(true)}>
        Training rules
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Training rules">
        <ol className="stack" style={{ margin: 0, paddingLeft: 'var(--space-5)' }}>
          {TRAINING_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ol>
      </Sheet>
    </>
  );
}

/** Mon–Sun with the state of each planned day: done, in progress, skipped, missed, today, rest. */
function WeekStrip({ plan, sessions, skips, today }: { plan: Plan; sessions: Session[]; skips: SkipEntry[]; today: string }) {
  const start = weekStart(today);
  const end = addDays(start, 6);
  const weekSessions = sessions.filter((s) => s.date >= start && s.date <= end);
  return (
    <div className="week" aria-label="This week">
      {[1, 2, 3, 4, 5, 6, 7].map((wd) => {
        const date = addDays(start, wd - 1);
        const day = plan.days.find((d) => d.weekday === wd);
        const done = day ? weekSessions.some((s) => s.dayId === day.id && s.finishedAt) : weekSessions.some((s) => s.date === date && s.finishedAt);
        const inProgress = day ? weekSessions.some((s) => s.dayId === day.id && !s.finishedAt) : false;
        const isToday = date === today;
        const skipped = day ? isSkipped(skips, day.id, today) : false;
        let cls = 'mark';
        let label = day ? initials(day.name) : '·';
        let state = day ? 'upcoming' : 'rest';
        if (done) [cls, state] = [cls + ' done', 'done'];
        else if (inProgress) [cls, state] = [cls + ' active', 'in progress'];
        else if (skipped) [cls, state] = [cls + ' skipped', 'skipped'];
        else if (day && date < today) [cls, state] = [cls + ' missed', 'missed'];
        else if (isToday) [cls, state] = [cls + ' today', 'today'];
        else if (!day) cls += ' rest';
        if (!day && !done) label = '·';
        return (
          <div key={wd} className={`week-day${isToday ? ' is-today' : ''}`} aria-label={`${WEEKDAY_LONG[wd]}: ${day?.name ?? 'rest'}, ${state}`}>
            <span className={cls} style={day ? toneStyle(day.name) : undefined}>
              {done ? Icons.check : label}
            </span>
            <span aria-hidden="true">{WEEKDAY_SHORT[wd]}</span>
          </div>
        );
      })}
    </div>
  );
}

function PlannedDay(props: {
  day: PlanDay;
  session: Session | null;
  done: boolean;
  sessions: Session[];
  today: string;
  onOpen: (d: PlanDay, i?: number) => void;
}) {
  const { day, session, done, sessions, today, onOpen } = props;
  const settings = useSettings();
  const exercises = [...day.exercises].sort((a, b) => a.order - b.order);
  const last = useMemo(
    () =>
      new Map(
        exercises.map((e) => [
          e.id,
          lastPerformance(sessions, e.movementId, settings, {
            excludeSessionId: session?.id,
            beforeDate: today,
          }),
        ]),
      ),
    [exercises, sessions, settings, session?.id, today],
  );
  const doneElsewhere = session && session.date !== today;
  const isLegDay = /leg/i.test(day.name);
  const totalSets = exercises.reduce((n, e) => n + e.sets, 0);
  const loggedSets = session?.exercises.reduce((n, x) => n + x.sets.filter((s) => !s.isWarmup).length, 0) ?? 0;

  return (
    <section className="stack" style={{ gap: 'var(--space-3)' }}>
      <div className="spread small muted">
        <span>
          {exercises.length} exercises, {totalSets} sets
        </span>
        <span>{isLegDay ? 'Easy ride after' : 'Ride ~30 min after'}</span>
      </div>

      <div className="ex-table">
        {exercises.map((e, i) => {
          const lp = last.get(e.id);
          const logged = session?.exercises.find((x) => x.planExerciseId === e.id)?.sets.filter((s) => !s.isWarmup).length ?? 0;
          const complete = logged >= e.sets;
          return (
            <button key={e.id} className={`ex-row${complete ? ' done' : ''}`} onClick={() => onOpen(day, i)}>
              <span className="ex-name">{e.name}</span>
              <span className="ex-target">
                {logged > 0 ? (
                  <>
                    {logged}/{e.sets} sets
                  </>
                ) : (
                  <>
                    {e.sets}×{formatRepTarget(e)}
                  </>
                )}
              </span>
              <span className="ex-meta">
                <span>{formatRest(e.restSec)} rest</span>
                {e.effort === 'failure' ? <span className="effort-fail">to failure</span> : <span>stop 1–2 short</span>}
              </span>
              <span className="ex-last">{lp ? `last ${shortSets(lp.working)}` : 'first time'}</span>
            </button>
          );
        })}
      </div>

      {done && session ? (
        <Link to={`/log/${session.id}/summary`} className="btn lg block" style={{ justifyContent: 'space-between' }}>
          <span className="row">
            <span
              style={{
                display: 'inline-flex',
                width: 20,
                color: 'var(--accent)',
              }}
            >
              {Icons.check}
            </span>
            Done{doneElsewhere ? ` on ${formatDate(session.date)}` : ' today'}
          </span>
          <span className="row muted" style={{ fontWeight: 'var(--fw-medium)' }}>
            Summary <span className="chev">{Icons.chevron}</span>
          </span>
        </Link>
      ) : (
        <div style={{ position: 'sticky', bottom: 'var(--space-3)', zIndex: 2 }}>
          <button className="btn primary lg block" onClick={() => onOpen(day, 0)} style={{ justifyContent: 'space-between' }}>
            <span>{session ? 'Resume workout' : 'Start workout'}</span>
            <span className="num" style={{ fontWeight: 'var(--fw-medium)', opacity: 0.85 }}>
              {session ? `${loggedSets} of ${totalSets} sets` : `${totalSets} sets`}
            </span>
          </button>
        </div>
      )}
    </section>
  );
}

type QuickKind = 'ride' | 'steps' | 'weight';

function QuickLog({ today }: { today: string }) {
  const cardio = useCardio();
  const bw = useBodyWeight();
  const todayCardio = cardio?.find((c) => c.date === today);
  const todayBw = bw?.find((b) => b.date === today);
  const [open, setOpen] = useState<QuickKind | null>(null);
  const [min, setMin] = useState(0);
  const [km, setKm] = useState(0);
  const [steps, setSteps] = useState(0);
  const [kg, setKg] = useState(0);

  // Reload the stored values whenever a sheet opens or the data changes.
  useEffect(() => {
    setMin(todayCardio?.cyclingMin ?? 0);
    setKm(todayCardio?.km ?? 0);
    setSteps(todayCardio?.steps ?? 0);
    setKg(todayBw?.kg ?? 0);
  }, [todayCardio?.id, todayCardio?.cyclingMin, todayCardio?.km, todayCardio?.steps, todayBw?.kg, open]);

  const rideMin = todayCardio?.cyclingMin ?? 0;
  const stepCount = todayCardio?.steps ?? 0;
  const close = () => setOpen(null);
  const saveCardio = async (patch: { cyclingMin?: number; km?: number; steps?: number }) => {
    await repo.saveCardio(today, {
      cyclingMin: todayCardio?.cyclingMin ?? 0,
      km: todayCardio?.km ?? 0,
      steps: todayCardio?.steps ?? 0,
      ...patch,
    });
    close();
  };

  return (
    <section>
      <h2 className="section-title">Ride, steps and weight</h2>
      <div className="tiles">
        <button
          className={`tile${rideMin ? '' : ' empty'}`}
          onClick={() => setOpen('ride')}
          aria-label={`Ride: ${rideMin ? `${rideMin} minutes` : 'not logged'}`}
        >
          <span className="tile-label">Ride</span>
          <span className="tile-value">
            {rideMin || '—'}
            {rideMin ? <small>min</small> : null}
          </span>
        </button>
        <button className={`tile${stepCount ? '' : ' empty'}`} onClick={() => setOpen('steps')} aria-label={`Steps: ${stepCount || 'not logged'}`}>
          <span className="tile-label">Steps</span>
          <span className="tile-value">{stepCount ? stepCount.toLocaleString('en-GB') : '—'}</span>
        </button>
        <button
          className={`tile${todayBw ? '' : ' empty'}`}
          onClick={() => setOpen('weight')}
          aria-label={`Body weight: ${todayBw ? `${todayBw.kg} kg` : 'not logged'}`}
        >
          <span className="tile-label">Weight</span>
          <span className="tile-value">
            {todayBw ? todayBw.kg : '—'}
            {todayBw ? <small>kg</small> : null}
          </span>
        </button>
      </div>

      <Sheet open={open === 'ride'} onClose={close} title="Ride">
        <div className="stack-lg">
          <div className="grid-2">
            <NumField label="Minutes" value={min} onChange={setMin} placeholder="30" />
            <NumField label="Distance (km)" value={km} onChange={setKm} decimal placeholder="10" />
          </div>
          <button className="btn primary lg block" onClick={() => saveCardio({ cyclingMin: min, km })}>
            Save ride
          </button>
        </div>
      </Sheet>
      <Sheet open={open === 'steps'} onClose={close} title="Steps">
        <div className="stack-lg">
          <NumField label="Steps today" value={steps} onChange={setSteps} placeholder="8000" />
          <button className="btn primary lg block" onClick={() => saveCardio({ steps })}>
            Save steps
          </button>
        </div>
      </Sheet>
      <Sheet open={open === 'weight'} onClose={close} title="Body weight">
        <div className="stack-lg">
          <NumField label="Kilograms" value={kg} onChange={setKg} decimal placeholder="—" />
          <p className="xs muted">One entry per day: saving again replaces it. Weigh in the morning for a cleaner trend.</p>
          <button
            className="btn primary lg block"
            disabled={kg <= 0}
            onClick={async () => {
              await repo.logBodyWeight(today, kg);
              close();
            }}
          >
            Save weight
          </button>
        </div>
      </Sheet>
    </section>
  );
}
