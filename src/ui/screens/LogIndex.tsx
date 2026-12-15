import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { repo } from '../../db/repo';
import { sessionPRs, sessionVolume, sessionWorkingSets } from '../../domain/analytics';
import { formatDate } from '../../domain/dates';
import { suggestProgression, workingSets } from '../../domain/progression';
import { activeSession, plannedDayFor } from '../../domain/schedule';
import { openWorkout } from '../actions';
import { Icons } from '../components';
import { shortSets } from './Today';
import { usePlan, useSession, useSessions, useSettings, useToday } from '../hooks';

/** Log tab: jumps straight into the active workout, otherwise shows history. */
export function LogIndex() {
  const sessions = useSessions();
  const plan = usePlan();
  const today = useToday();
  const navigate = useNavigate();
  if (!sessions || !plan) return null;
  const active = activeSession(sessions);
  if (active) return <Navigate to={`/log/${active.id}`} replace />;

  const day = plannedDayFor(plan, today);
  const recent = [...sessions].sort((a, b) => b.date.localeCompare(a.date) || b.startedAt.localeCompare(a.startedAt));

  // Group by month, newest first.
  const groups: { label: string; items: typeof recent }[] = [];
  for (const s of recent) {
    const label = formatDate(s.date, { month: 'long', year: 'numeric' });
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push(s);
    else groups.push({ label, items: [s] });
  }

  return (
    <div className="page">
      <header className="stack" style={{ gap: 4 }}>
        <span className="eyebrow">No workout in progress</span>
        <h1>History</h1>
      </header>
      {day && !sessions.some((s) => s.date === today && s.dayId === day.id) && (
        <button className="btn primary lg block" onClick={async () => navigate(await openWorkout(day, today, sessions))}>
          Start {day.name}
        </button>
      )}
      {recent.length === 0 ? (
        <p className="muted">Nothing logged yet. Start today’s workout from the Today tab.</p>
      ) : (
        groups.map((g) => (
          <section key={g.label}>
            <h2 className="section-title">{g.label}</h2>
            <div className="ex-table">
              {g.items.map((s) => (
                <Link key={s.id} className="hist-row" to={`/log/${s.id}/summary`}>
                  <span className="hist-date">
                    <b>{formatDate(s.date, { day: 'numeric' })}</b>
                    {formatDate(s.date, { weekday: 'short' })}
                  </span>
                  <span className="grow">
                    <span className="ex-name">{s.dayName}</span>
                    <span className="ex-meta">
                      {sessionWorkingSets(s)} sets, {Math.round(sessionVolume(s)).toLocaleString('en-GB')} kg
                      {!s.finishedAt ? ', unfinished' : ''}
                    </span>
                  </span>
                  <span className="chev">{Icons.chevron}</span>
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

export function Summary() {
  const { id } = useParams();
  const session = useSession(id);
  const sessions = useSessions();
  const settings = useSettings();
  const navigate = useNavigate();
  if (session === undefined || !sessions) return null;
  if (!session) return <Navigate to="/log" replace />;

  const prs = sessionPRs(sessions, session);
  const skipped = session.exercises.map((e, i) => ({ e, i })).filter(({ e }) => !workingSets(e.sets).length);
  const sets = sessionWorkingSets(session);
  const volume = Math.round(sessionVolume(session));
  const mins = session.finishedAt ? Math.round((Date.parse(session.finishedAt) - Date.parse(session.startedAt)) / 60000) : null;

  const kindLabel = {
    weight: 'heaviest weight',
    e1rm: 'best estimated 1RM',
    reps: 'most reps',
    volume: 'most volume',
  } as const;

  return (
    <div className="page">
      <header className="stack" style={{ gap: 4 }}>
        <span className="eyebrow">
          {formatDate(session.date, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </span>
        <h1 style={{ fontSize: 44 }}>{session.dayName}</h1>
        <span className="small muted">{session.finishedAt ? 'Finished' : 'In progress'}</span>
      </header>

      <div className="stats">
        <div className="stat">
          <span className="stat-value">{sets}</span>
          <span className="stat-label">working sets</span>
        </div>
        <div className="stat">
          <span className="stat-value">{volume.toLocaleString('en-GB')}</span>
          <span className="stat-label">kg lifted</span>
        </div>
        <div className="stat">
          <span className="stat-value">{mins !== null && mins < 600 ? mins : '—'}</span>
          <span className="stat-label">minutes</span>
        </div>
      </div>

      {prs.length > 0 && (
        <section>
          <h2 className="section-title">New personal bests</h2>
          <div className="ex-table">
            {prs.map((p) => (
              <div key={p.movementId} className="ex-row" style={{ minHeight: 52 }}>
                <span className="ex-name">{p.name}</span>
                <span className="ex-target" style={{ color: 'var(--accent)', fontSize: 'var(--fs-md)' }}>
                  PR
                </span>
                <span className="ex-meta">{p.kinds.map((k) => kindLabel[k]).join(', ')}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="section-title">What you did, and what to do next time</h2>
        <div className="ex-table">
          {session.exercises.map((e, i) => {
            const work = workingSets(e.sets);
            if (!work.length) return null;
            const hint = suggestProgression(e, settings);
            return (
              <Link key={i} className="ex-row" to={`/log/${session.id}?ex=${i}`} style={{ textDecoration: 'none' }} aria-label={`Edit ${e.name}`}>
                <span className="ex-name">{e.name}</span>
                <span className="ex-target" style={{ fontSize: 'var(--fs-md)' }}>
                  {shortSets(work)}
                </span>
                <span className="ex-meta" style={{ gridColumn: '1 / -1', display: 'block' }}>
                  {e.note && <span style={{ display: 'block', fontStyle: 'italic' }}>“{e.note}”</span>}
                  {hint.kind !== 'none' && (
                    <span
                      style={{
                        display: 'block',
                        color: hint.kind === 'increase' ? 'var(--accent)' : 'var(--text-muted)',
                        marginTop: 2,
                      }}
                    >
                      {hint.message}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {skipped.length > 0 && (
        <section>
          <h2 className="section-title">Not logged</h2>
          <div className="ex-table">
            {skipped.map(({ e, i }) => (
              <Link key={i} className="hist-row" to={`/log/${session.id}?ex=${i}`} style={{ minHeight: 48 }}>
                <span className="grow ex-name">{e.name}</span>
                <span className="small muted">Log it</span>
                <span className="chev">{Icons.chevron}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="stack">
        <button className="btn primary lg block" onClick={() => navigate('/')}>
          Done
        </button>
        <div className="grid-2">
          {session.finishedAt ? (
            <button
              className="btn"
              onClick={async () => {
                await repo.reopenSession(session.id);
                navigate(`/log/${session.id}`);
              }}
            >
              Reopen workout
            </button>
          ) : (
            <Link className="btn" to={`/log/${session.id}`}>
              Back to logging
            </Link>
          )}
          <button
            className="btn danger"
            onClick={async () => {
              if (confirm(`Delete this ${session.dayName} workout and all its sets? This cannot be undone.`)) {
                await repo.deleteSession(session.id);
                navigate('/log', { replace: true });
              }
            }}
          >
            Delete workout
          </button>
        </div>
      </div>
    </div>
  );
}
