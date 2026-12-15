import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { repo } from '../../db/repo';
import { formatDate } from '../../domain/dates';
import { formatRepTarget, formatSets, isTimed, lastPerformance, prefillFor, stepFor } from '../../domain/history';
import { suggestProgression, workingSets } from '../../domain/progression';
import type { ExerciseLog, SetLog } from '../../domain/types';
import { formatRest, HintView, Icons, RestTimerBar, Sheet, Stepper, Toggle } from '../components';
import { restTimer, unlockAudio, usePlan, useSession, useSessions, useSettings } from '../hooks';

export function Logger() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const session = useSession(id);
  const sessions = useSessions();
  const plan = usePlan();
  const settings = useSettings();
  const [listOpen, setListOpen] = useState(false);

  const count = session?.exercises.length ?? 0;
  const exIdx = Math.min(Math.max(0, Number(params.get('ex') ?? 0) || 0), Math.max(0, count - 1));
  const setIdx = (i: number) => setParams({ ex: String(i) }, { replace: true });

  if (session === undefined || !sessions) return null;
  if (!session) {
    return (
      <div className="page">
        <p>Workout not found.</p>
        <Link className="btn" to="/log">
          Back
        </Link>
      </div>
    );
  }

  const ex = session.exercises[exIdx];
  const planEx = plan?.days.flatMap((d) => d.exercises).find((e) => e.id === ex?.planExerciseId);

  const finish = async () => {
    if (!session.finishedAt) await repo.finishSession(session.id);
    restTimer.clear();
    navigate(`/log/${session.id}/summary`);
  };

  return (
    <div className="page fill">
      <div className="spread">
        <button className="btn ghost sm" onClick={() => setListOpen(true)} style={{ paddingLeft: 0 }}>
          <span className="eyebrow">
            {session.dayName} · {exIdx + 1}/{count}
          </span>
          <span style={{ width: 16, display: 'inline-flex', color: 'var(--text-muted)' }}>{Icons.down}</span>
        </button>
        <button className="btn sm" onClick={finish}>
          {session.finishedAt ? 'Summary' : 'Finish'}
        </button>
      </div>

      {session.finishedAt && (
        <p className="small muted">
          Editing a finished workout from {formatDate(session.date)}.
        </p>
      )}

      {ex ? (
        <ExerciseLogger
          key={`${session.id}-${exIdx}`}
          sessionId={session.id}
          exIdx={exIdx}
          ex={ex}
          sessions={sessions}
          startWeightKg={planEx?.startWeightKg}
          settings={settings}
          isLast={exIdx === count - 1}
          onNext={() => (exIdx < count - 1 ? setIdx(exIdx + 1) : finish())}
          onPrev={exIdx > 0 ? () => setIdx(exIdx - 1) : undefined}
          active={!session.finishedAt}
        />
      ) : (
        <p>This workout has no exercises.</p>
      )}

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={session.dayName}>
        <div className="card flush">
          <ul className="list">
            {session.exercises.map((e, i) => {
              const n = workingSets(e.sets).length;
              return (
                <li key={i}>
                  <button
                    className="list-item"
                    onClick={() => {
                      setIdx(i);
                      setListOpen(false);
                    }}
                  >
                    <span className="grow">
                      {i === exIdx ? <strong>{e.name}</strong> : e.name}
                    </span>
                    <span className={`badge num${n >= e.targetSets ? ' accent' : ''}`}>
                      {n}/{e.targetSets}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Sheet>
    </div>
  );
}

function ExerciseLogger(props: {
  sessionId: string;
  exIdx: number;
  ex: ExerciseLog;
  sessions: import('../../domain/types').Session[];
  startWeightKg?: number;
  settings: import('../../domain/types').Settings;
  isLast: boolean;
  active: boolean;
  onNext: () => void;
  onPrev?: () => void;
}) {
  const { sessionId, exIdx, ex, sessions, settings, startWeightKg } = props;
  const last = useMemo(
    () => lastPerformance(sessions, ex.movementId, settings, { excludeSessionId: sessionId }),
    [sessions, ex.movementId, settings, sessionId],
  );
  const initial = prefillFor(ex, last, startWeightKg);
  const [weight, setWeight] = useState(initial.weight);
  const [reps, setReps] = useState(initial.reps);
  const [warmup, setWarmup] = useState(false);
  const [failure, setFailure] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState(ex.note);
  const [noteOpen, setNoteOpen] = useState(!!ex.note);

  // After each logged set the entry keeps the same values (straight sets).
  const lastSet = ex.sets[ex.sets.length - 1];
  useEffect(() => {
    if (lastSet && !lastSet.isWarmup) {
      setWeight(lastSet.weight);
      setReps(lastSet.reps);
    }
  }, [lastSet?.id]);

  const step = stepFor(ex.equipment, settings);
  const timed = isTimed(ex.unitNote);
  const work = workingSets(ex.sets);
  const complete = work.length >= ex.targetSets;
  const hint = complete ? suggestProgression(ex, settings) : null;
  const usesWeight = ex.equipment !== 'bodyweight' || weight > 0;

  const logSet = async () => {
    unlockAudio();
    await repo.addSet(sessionId, exIdx, { weight, reps, isWarmup: warmup, isFailure: failure });
    if (settings.autoStartRest) restTimer.start(warmup ? Math.min(60, ex.restSec) : ex.restSec, ex.name);
    setWarmup(false);
    setFailure(false);
  };

  const undo = async () => {
    if (lastSet) await repo.deleteSet(sessionId, exIdx, lastSet.id);
  };

  return (
    <>
      <section className="stack">
        <h1 style={{ fontSize: 'var(--fs-xl)' }}>{ex.name}</h1>
        <div className="row wrap small">
          <span className="num">
            <strong>
              {ex.targetSets} × {formatRepTarget(ex)}
            </strong>
          </span>
          <span className={`badge${ex.effort === 'failure' ? ' fail' : ''}`}>{ex.effort === 'failure' ? 'to failure' : 'stop 1–2 short'}</span>
          <span className="badge">rest {formatRest(ex.restSec)}</span>
        </div>
        {ex.planNotes && <p className="small muted">{ex.planNotes}</p>}
        {last ? (
          <div className="small">
            <span className="muted">Last ({formatDate(last.date)}): </span>
            <span className="num">{formatSets(last.working)}</span>
            {!ex.sets.length && last.hint.kind !== 'none' && (
              <div style={{ marginTop: 'var(--space-2)' }}>
                <HintView hint={last.hint} title="Today:" />
                {last.hint.kind === 'increase' && last.hint.nextWeight !== undefined && last.hint.nextWeight !== weight && (
                  <button className="btn sm" style={{ marginTop: 'var(--space-2)' }} onClick={() => setWeight(last.hint.nextWeight!)}>
                    Use {last.hint.nextWeight} kg
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="small muted">First time logging this exercise.</p>
        )}
      </section>

      {ex.sets.length > 0 && (
        <div className="card flush">
          <ul className="list">
            {ex.sets.map((s, i) => (
              <li key={s.id}>
                {editing === s.id ? (
                  <SetEditor
                    set={s}
                    step={step}
                    timed={timed}
                    onSave={async (patch) => {
                      await repo.updateSet(sessionId, exIdx, s.id, patch);
                      setEditing(null);
                    }}
                    onDelete={async () => {
                      await repo.deleteSet(sessionId, exIdx, s.id);
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <button className={`list-item set-row${s.isWarmup ? ' warmup' : ''}`} onClick={() => setEditing(s.id)} aria-label={`Edit set ${i + 1}`}>
                    <span className="set-num">{s.isWarmup ? 'W' : workingIndex(ex.sets, i)}</span>
                    <span className="set-main">
                      {s.weight > 0 || ex.equipment !== 'bodyweight' ? `${s.weight} kg × ` : ''}
                      {s.reps}
                      {timed ? ' s' : ''}
                    </span>
                    <span className="row">
                      {s.isWarmup && <span className="badge">warm-up</span>}
                      {s.isFailure && <span className="badge fail">failure</span>}
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {hint && <HintView hint={hint} title="Next time:" />}

      <section className="stack-lg">
        {usesWeight ? (
          <Stepper label="Weight" suffix={ex.equipment === 'bodyweight' ? 'added kg' : 'kg'} value={weight} onChange={setWeight} step={step || 1} decimal />
        ) : null}
        <Stepper label={timed ? 'Seconds' : 'Reps'} suffix={ex.unitNote || undefined} value={reps} onChange={setReps} step={timed ? 5 : 1} />
        <div className="row">
          <Toggle pressed={warmup} onChange={setWarmup}>
            Warm-up
          </Toggle>
          <Toggle pressed={failure} onChange={setFailure} tone="fail">
            Failure
          </Toggle>
          {ex.equipment === 'bodyweight' && weight === 0 && (
            <button className="chip" onClick={() => setWeight(step || 1)}>
              + Add load
            </button>
          )}
        </div>
      </section>

      <details className="card" open={noteOpen} onToggle={(e) => setNoteOpen((e.target as HTMLDetailsElement).open)}>
        <summary>Note{ex.note ? ' ✓' : ''}</summary>
        <textarea
          className="input"
          value={note}
          placeholder="How did it feel? Setup, grip, pain…"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => repo.setExerciseNote(sessionId, exIdx, note)}
        />
      </details>

      <div className="sticky-bottom">
        <RestTimerBar />
        <button className="btn primary lg block" onClick={logSet} disabled={reps <= 0}>
          Log {warmup ? 'warm-up' : `set ${work.length + 1}`}
          {!warmup && <span className="num" style={{ fontWeight: 'var(--fw-regular)' }}>· {usesWeight ? `${weight} × ` : ''}{reps}</span>}
        </button>
        <div className="grid-3">
          <button className="btn" onClick={props.onPrev} disabled={!props.onPrev}>
            ‹ Prev
          </button>
          <button className="btn" onClick={undo} disabled={!lastSet}>
            Undo set
          </button>
          <button className={`btn${complete ? ' primary' : ''}`} onClick={props.onNext}>
            {props.isLast ? 'Finish' : 'Next ›'}
          </button>
        </div>
      </div>

    </>
  );
}

function workingIndex(sets: SetLog[], i: number): number {
  return sets.slice(0, i + 1).filter((s) => !s.isWarmup).length;
}

function SetEditor(props: {
  set: SetLog;
  step: number;
  timed: boolean;
  onSave: (patch: Partial<SetLog>) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [weight, setWeight] = useState(props.set.weight);
  const [reps, setReps] = useState(props.set.reps);
  const [warmup, setWarmup] = useState(props.set.isWarmup);
  const [failure, setFailure] = useState(props.set.isFailure);
  return (
    <div className="stack" style={{ padding: 'var(--card-pad)' }}>
      <div className="grid-2">
        <Stepper compact label="Weight" value={weight} onChange={setWeight} step={props.step || 1} decimal />
        <Stepper compact label={props.timed ? 'Seconds' : 'Reps'} value={reps} onChange={setReps} step={props.timed ? 5 : 1} />
      </div>
      <div className="row">
        <Toggle pressed={warmup} onChange={setWarmup}>
          Warm-up
        </Toggle>
        <Toggle pressed={failure} onChange={setFailure} tone="fail">
          Failure
        </Toggle>
      </div>
      <div className="grid-3">
        <button className="btn danger" onClick={props.onDelete}>
          Delete
        </button>
        <button className="btn" onClick={props.onCancel}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => props.onSave({ weight, reps, isWarmup: warmup, isFailure: failure })}>
          Save
        </button>
      </div>
    </div>
  );
}
