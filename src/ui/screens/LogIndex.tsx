import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { repo } from '../../db/repo';
import { sessionPRs, sessionVolume, sessionWorkingSets } from '../../domain/analytics';
import { formatDate } from '../../domain/dates';
import { formatSets } from '../../domain/history';
import { suggestProgression, workingSets } from '../../domain/progression';
import { activeSession, plannedDayFor } from '../../domain/schedule';
import { openWorkout } from '../actions';
import { HintView, Icons } from '../components';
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

  return (
    <div className="page">
      <h1>Log</h1>
      {day && !sessions.some((s) => s.date === today && s.dayId === day.id) && (
        <button className="btn primary lg block" onClick={async () => navigate(await openWorkout(day, today, sessions))}>
          Start {day.name}
        </button>
      )}
      <p className="small muted">No workout in progress. Tap a past workout to view or edit it.</p>
      {recent.length === 0 ? (
        <div className="card muted">Nothing logged yet.</div>
      ) : (
        <div className="card flush">
          <ul className="list">
            {recent.map((s) => (
              <li key={s.id}>
                <Link className="list-item" to={`/log/${s.id}/summary`}>
                  <div className="grow stack" style={{ gap: 0 }}>
                    <strong>{s.dayName}</strong>
                    <span className="small muted">{formatDate(s.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  </div>
                  <span className="small num muted">
                    {sessionWorkingSets(s)} sets · {Math.round(sessionVolume(s)).toLocaleString()} kg
                  </span>
                  <span style={{ width: 18, color: 'var(--text-muted)' }}>{Icons.chevron}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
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

  return (
    <div className="page">
      <span className="eyebrow">{formatDate(session.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      <h1>{session.dayName} {session.finishedAt ? 'done' : '(in progress)'}</h1>

      <div className="card grid-3">
        <div className="stat">
          <span className="stat-value">{sets}</span>
          <span className="stat-label">working sets</span>
        </div>
        <div className="stat">
          <span className="stat-value">{volume.toLocaleString()}</span>
          <span className="stat-label">kg volume</span>
        </div>
        <div className="stat">
          <span className="stat-value">{mins !== null && mins < 600 ? mins : '—'}</span>
          <span className="stat-label">minutes</span>
        </div>
      </div>

      {prs.length > 0 && (
        <div className="banner info">
          <strong>PRs hit 🎉</strong>
          {prs.map((p) => (
            <span key={p.movementId} className="small">
              {p.name}: {p.kinds.map((k) => ({ weight: 'heaviest weight', e1rm: 'best est. 1RM', reps: 'most reps', volume: 'most volume' })[k]).join(', ')}
            </span>
          ))}
        </div>
      )}

      <h2>Exercises & next steps</h2>
      {session.exercises.map((e, i) => {
        const work = workingSets(e.sets);
        if (!work.length) return null;
        return (
          <div className="card stack" key={i}>
            <div className="spread">
              <strong>{e.name}</strong>
              <Link className="btn ghost sm" to={`/log/${session.id}?ex=${i}`}>
                Edit
              </Link>
            </div>
            <span className="num small">{formatSets(work)}</span>
            {e.note && <span className="small muted">“{e.note}”</span>}
            <HintView hint={suggestProgression(e, settings)} />
          </div>
        );
      })}
      {skipped.length > 0 && (
        <div className="card small">
          <span className="muted">Not logged: </span>
          {skipped.map(({ e, i }, k) => (
            <span key={i}>
              {k > 0 && ', '}
              <Link to={`/log/${session.id}?ex=${i}`}>{e.name}</Link>
            </span>
          ))}
        </div>
      )}

      <div className="stack">
        <button className="btn primary lg block" onClick={() => navigate('/')}>
          Done
        </button>
        {session.finishedAt ? (
          <button className="btn" onClick={async () => { await repo.reopenSession(session.id); navigate(`/log/${session.id}`); }}>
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
  );
}
