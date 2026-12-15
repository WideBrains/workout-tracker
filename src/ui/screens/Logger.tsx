import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { repo } from '../../db/repo';
import { formatDate } from '../../domain/dates';
import { formatRepTarget, isTimed, lastPerformance, prefillFor, stepFor } from '../../domain/history';
import { suggestProgression, workingSets } from '../../domain/progression';
import type { ExerciseLog, Session, SetLog, Settings } from '../../domain/types';
import { formatRest, HintView, Icons, RestTimerBar, Sheet, Stepper, Toggle } from '../components';
import { toneStyle } from '../tone';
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
        <p>This workout no longer exists.</p>
        <Link className="btn" to="/log">
          Go to history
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
    <div className="page fill" style={{ gap: 'var(--space-4)', ...toneStyle(session.dayName) }}>
      <div className="focus-head">
        <Link className="btn ghost icon-btn" to="/" aria-label="Leave workout (it stays open)" style={{ color: 'var(--text)', marginLeft: -12 }}>
          <span style={{ width: 24, height: 24, display: 'inline-flex' }}>{Icons.back}</span>
        </Link>
        <button
          className="focus-title"
          onClick={() => setListOpen(true)}
          aria-label={`${session.dayName}, exercise ${exIdx + 1} of ${count}. Show all exercises`}
        >
          {session.dayName}
          <span className="muted num">
            {exIdx + 1} of {count}
          </span>
          <span
            style={{
              width: 16,
              display: 'inline-flex',
              color: 'var(--text-muted)',
            }}
          >
            {Icons.down}
          </span>
        </button>
        <button className="btn sm" onClick={finish}>
          {session.finishedAt ? 'Summary' : 'Finish'}
        </button>
      </div>

      <Progress session={session} current={exIdx} onPick={setIdx} />

      {session.finishedAt && <p className="small muted">Editing a finished workout from {formatDate(session.date)}.</p>}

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
        />
      ) : (
        <p>This workout has no exercises. Add some in Settings → Plan.</p>
      )}

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={session.dayName}>
        <div className="ex-table">
          {session.exercises.map((e, i) => {
            const n = workingSets(e.sets).length;
            return (
              <button
                key={i}
                className={`ex-row${n >= e.targetSets ? ' done' : ''}`}
                aria-current={i === exIdx ? 'step' : undefined}
                onClick={() => {
                  setIdx(i);
                  setListOpen(false);
                }}
              >
                <span className="ex-name" style={i === exIdx ? { fontWeight: 'var(--fw-bold)' } : undefined}>
                  {e.name}
                </span>
                <span className="ex-target">
                  {n}/{e.targetSets}
                </span>
                <span className="ex-meta">
                  {e.targetSets}×{formatRepTarget(e)}
                </span>
                <span className="ex-last">{i === exIdx ? 'current' : ''}</span>
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}

/** One segment per exercise, filled by working sets logged vs target. Tap to jump. */
function Progress({ session, current, onPick }: { session: Session; current: number; onPick: (i: number) => void }) {
  return (
    <nav className="progress" aria-label="Exercises">
      {session.exercises.map((e, i) => {
        const n = workingSets(e.sets).length;
        const pct = e.targetSets ? Math.min(100, (n / e.targetSets) * 100) : 0;
        return (
          <button key={i} aria-current={i === current ? 'step' : undefined} aria-label={`${e.name}: ${n} of ${e.targetSets} sets`} onClick={() => onPick(i)}>
            <span className="progress-seg">
              <i style={{ width: `${pct}%` }} />
            </span>
          </button>
        );
      })}
    </nav>
  );
}

function ExerciseLogger(props: {
  sessionId: string;
  exIdx: number;
  ex: ExerciseLog;
  sessions: Session[];
  startWeightKg?: number;
  settings: Settings;
  isLast: boolean;
  onNext: () => void;
  onPrev?: () => void;
}) {
  const { sessionId, exIdx, ex, sessions, settings, startWeightKg } = props;
  const last = useMemo(
    () =>
      lastPerformance(sessions, ex.movementId, settings, {
        excludeSessionId: sessionId,
      }),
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

  const editingSet = ex.sets.find((x) => x.id === editing) ?? null;
  const step = stepFor(ex.equipment, settings);
  const timed = isTimed(ex.unitNote);
  const work = workingSets(ex.sets);
  const complete = work.length >= ex.targetSets;
  const hint = complete ? suggestProgression(ex, settings) : null;
  const usesWeight = ex.equipment !== 'bodyweight' || weight > 0;
  const showKg = ex.equipment !== 'bodyweight' || ex.sets.some((s) => s.weight > 0) || weight > 0;
  const kgCell = (w: number) => (w > 0 || ex.equipment !== 'bodyweight' ? String(w) : 'BW');

  const logSet = async () => {
    unlockAudio();
    await repo.addSet(sessionId, exIdx, {
      weight,
      reps,
      isWarmup: warmup,
      isFailure: failure,
    });
    if (settings.autoStartRest) restTimer.start(warmup ? Math.min(60, ex.restSec) : ex.restSec, ex.name);
    setWarmup(false);
    setFailure(false);
  };

  const undo = async () => {
    if (lastSet) await repo.deleteSet(sessionId, exIdx, lastSet.id);
  };

  // Rows to the target: logged sets, then the next set (current entry), then the rest.
  const pendingCount = Math.max(0, ex.targetSets - work.length);
  const lastAt = (n: number) => last?.working[n - 1];

  return (
    <>
      <section>
        <h1 className="ex-title">{ex.name}</h1>
        <div className="target-line">
          <strong>
            {ex.targetSets}×{formatRepTarget(ex)}
          </strong>
          <span>rest {formatRest(ex.restSec)}</span>
          {ex.effort === 'failure' ? <span style={{ color: 'var(--danger)' }}>to failure</span> : <span>stop 1–2 short</span>}
        </div>
        {ex.planNotes && (
          <p className="small muted" style={{ marginTop: 'var(--space-2)' }}>
            {ex.planNotes}
          </p>
        )}
      </section>

      {last && !ex.sets.length && last.hint.kind !== 'none' && (
        <div className="hint">
          <HintViewInline hint={last.hint} />
          {last.hint.kind === 'increase' && last.hint.nextWeight !== undefined && last.hint.nextWeight !== weight && (
            <button
              className="btn sm"
              style={{
                marginTop: 'var(--space-2)',
                background: 'var(--surface)',
              }}
              onClick={() => setWeight(last.hint.nextWeight!)}
            >
              Use {last.hint.nextWeight} kg
            </button>
          )}
        </div>
      )}

      <div className="sets" role="table" aria-label="Sets">
        <div className="set-row head" role="row">
          <span className="c-num" role="columnheader">
            Set
          </span>
          <span role="columnheader">{last ? `Last, ${formatDate(last.date, { day: 'numeric', month: 'short' })}` : 'Last time'}</span>
          <span className="c-kg" role="columnheader">
            {showKg ? 'kg' : ''}
          </span>
          <span className="c-reps" role="columnheader">
            {timed ? 'Sec' : 'Reps'}
          </span>
          <span role="columnheader" />
        </div>

        {ex.sets.map((s, i) => {
          const n = workingIndex(ex.sets, i);
          const prev = s.isWarmup ? undefined : lastAt(n);
          return (
            <button
              key={s.id}
              role="row"
              className={`set-row logged${s.isWarmup ? ' warmup' : ''}`}
              onClick={() => setEditing(s.id)}
              aria-label={`Edit ${s.isWarmup ? 'warm-up' : `set ${n}`}: ${s.weight} kg, ${s.reps} ${timed ? 'seconds' : 'reps'}${s.isFailure ? ', to failure' : ''}`}
            >
              <span className="c-num">{s.isWarmup ? 'W' : n}</span>
              <span className="c-last num">{prev ? `${kgCell(prev.weight)} × ${prev.reps}` : ''}</span>
              <span className="c-kg">{showKg ? kgCell(s.weight) : ''}</span>
              <span className="c-reps">{s.reps}</span>
              <span className={`c-flag${s.isFailure ? ' f' : ''}`}>{s.isFailure ? 'F' : Icons.check}</span>
            </button>
          );
        })}

        {Array.from({ length: pendingCount }, (_, k) => {
          const n = work.length + k + 1;
          const prev = lastAt(n);
          const isNext = k === 0;
          return (
            <div key={`p${n}`} role="row" className={`set-row ${isNext ? 'next' : 'pending'}`}>
              <span className="c-num">{n}</span>
              <span className="c-last num">{prev ? `${kgCell(prev.weight)} × ${prev.reps}` : ''}</span>
              <span className="c-kg">{showKg ? kgCell(isNext ? weight : (prev?.weight ?? weight)) : ''}</span>
              <span className="c-reps">{isNext ? reps : (prev?.reps ?? '–')}</span>
              <span className="c-flag" />
            </div>
          );
        })}
      </div>

      {hint && <HintView hint={hint} title="Next time:" />}

      {noteOpen ? (
        <label className="field">
          Note
          <textarea
            className="input"
            value={note}
            placeholder="How did it feel? Setup, grip, pain…"
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              repo.setExerciseNote(sessionId, exIdx, note);
              if (!note) setNoteOpen(false);
            }}
          />
        </label>
      ) : (
        <button className="btn sm ghost" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => setNoteOpen(true)}>
          Add a note
        </button>
      )}

      <Sheet open={!!editingSet} onClose={() => setEditing(null)} title={editingSet?.isWarmup ? 'Edit warm-up' : 'Edit set'}>
        {editingSet && (
          <SetEditor
            key={editingSet.id}
            set={editingSet}
            step={step}
            timed={timed}
            onSave={async (patch) => {
              await repo.updateSet(sessionId, exIdx, editingSet.id, patch);
              setEditing(null);
            }}
            onDelete={async () => {
              await repo.deleteSet(sessionId, exIdx, editingSet.id);
              setEditing(null);
            }}
          />
        )}
      </Sheet>

      <div className="dock">
        <RestTimerBar idleSec={ex.restSec} label={ex.name} />
        <div className={usesWeight ? 'grid-2' : undefined}>
          {usesWeight ? (
            <Stepper
              big
              label="Weight"
              suffix={ex.equipment === 'bodyweight' ? 'added kg' : 'kg'}
              value={weight}
              onChange={setWeight}
              step={step || 1}
              decimal
            />
          ) : null}
          <Stepper big label={timed ? 'Seconds' : 'Reps'} suffix={ex.unitNote || undefined} value={reps} onChange={setReps} step={timed ? 5 : 1} />
        </div>
        <div className="dock-row">
          <Toggle pressed={warmup} onChange={setWarmup}>
            Warm-up
          </Toggle>
          <Toggle pressed={failure} onChange={setFailure} tone="fail">
            Failure
          </Toggle>
          {ex.equipment === 'bodyweight' && weight === 0 && (
            <button className="chip" onClick={() => setWeight(step || 1)}>
              Add load
            </button>
          )}
          <span className="grow" />
          <button className="btn sm ghost" onClick={undo} disabled={!lastSet} style={{ paddingRight: 0 }}>
            Undo
          </button>
        </div>
        <div className="dock-row">
          <button
            className="btn icon-btn"
            onClick={props.onPrev}
            disabled={!props.onPrev}
            aria-label="Previous exercise"
            style={{ minHeight: 58, minWidth: 52 }}
          >
            <span style={{ width: 22, height: 22, display: 'inline-flex' }}>{Icons.back}</span>
          </button>
          <button className={`btn lg grow${complete ? '' : ' primary'}`} onClick={logSet} disabled={reps <= 0}>
            Log {warmup ? 'warm-up' : `set ${work.length + 1}`}
            {!warmup && (
              <span className="num" style={{ fontWeight: 'var(--fw-medium)', opacity: 0.8 }}>
                {usesWeight ? `${weight} × ` : ''}
                {reps}
              </span>
            )}
          </button>
          <button
            className={`btn lg${complete ? ' primary' : ''}`}
            onClick={props.onNext}
            style={{ minWidth: 52, padding: '0 var(--space-3)' }}
            aria-label={props.isLast ? 'Finish workout' : 'Next exercise'}
          >
            {complete ? (props.isLast ? 'Finish' : 'Next') : null}
            <span style={{ width: 22, height: 22, display: 'inline-flex' }}>{props.isLast && complete ? Icons.check : Icons.chevron}</span>
          </button>
        </div>
      </div>
    </>
  );
}

function HintViewInline({ hint }: { hint: import('../../domain/progression').ProgressionHint }) {
  return (
    <>
      <strong>Today: </strong>
      {hint.message}
      {hint.alternatives && (
        <ul>
          {hint.alternatives.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function workingIndex(sets: SetLog[], i: number): number {
  return sets.slice(0, i + 1).filter((s) => !s.isWarmup).length;
}

function SetEditor(props: { set: SetLog; step: number; timed: boolean; onSave: (patch: Partial<SetLog>) => void; onDelete: () => void }) {
  const [weight, setWeight] = useState(props.set.weight);
  const [reps, setReps] = useState(props.set.reps);
  const [warmup, setWarmup] = useState(props.set.isWarmup);
  const [failure, setFailure] = useState(props.set.isFailure);
  return (
    <div className="stack-lg">
      <div className="grid-2">
        <Stepper label="Weight" suffix="kg" value={weight} onChange={setWeight} step={props.step || 1} decimal />
        <Stepper label={props.timed ? 'Seconds' : 'Reps'} value={reps} onChange={setReps} step={props.timed ? 5 : 1} />
      </div>
      <div className="row">
        <Toggle pressed={warmup} onChange={setWarmup}>
          Warm-up
        </Toggle>
        <Toggle pressed={failure} onChange={setFailure} tone="fail">
          Failure
        </Toggle>
      </div>
      <div className="grid-2">
        <button className="btn danger" onClick={props.onDelete}>
          Delete set
        </button>
        <button className="btn primary" onClick={() => props.onSave({ weight, reps, isWarmup: warmup, isFailure: failure })}>
          Save set
        </button>
      </div>
    </div>
  );
}
