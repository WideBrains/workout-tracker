import { Link, useNavigate, useParams } from 'react-router-dom';
import { repo } from '../../db/repo';
import { WEEKDAY_LONG } from '../../domain/dates';
import { formatRepTarget } from '../../domain/history';
import { newId } from '../../domain/ids';
import { sortedDays } from '../../domain/schedule';
import { defaultIncrement } from '../../domain/seed';
import { MUSCLE_GROUPS, type Effort, type Equipment, type Plan, type PlanDay, type PlanExercise } from '../../domain/types';
import { BackLink, Icons, NumField, TextField } from '../components';
import { usePlan, useSettings } from '../hooks';

function move<T extends { order: number }>(items: T[], index: number, dir: -1 | 1): T[] {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const j = index + dir;
  if (j < 0 || j >= sorted.length) return sorted;
  [sorted[index], sorted[j]] = [sorted[j], sorted[index]];
  return sorted.map((x, i) => ({ ...x, order: i }));
}

async function save(plan: Plan, fn: (p: Plan) => void) {
  const next = structuredClone(plan);
  fn(next);
  await repo.savePlan(next);
}

function ReorderButtons({ onUp, onDown }: { onUp?: () => void; onDown?: () => void }) {
  return (
    <span className="row" style={{ gap: 0 }}>
      <button className="btn ghost icon-btn" aria-label="Move up" onClick={onUp} disabled={!onUp}>
        <span style={{ width: 20, display: 'inline-flex' }}>{Icons.up}</span>
      </button>
      <button className="btn ghost icon-btn" aria-label="Move down" onClick={onDown} disabled={!onDown}>
        <span style={{ width: 20, display: 'inline-flex' }}>{Icons.down}</span>
      </button>
    </span>
  );
}

// ---------- days ----------

export function PlanEditor() {
  const plan = usePlan();
  const navigate = useNavigate();
  if (!plan) return null;
  const days = sortedDays(plan);

  return (
    <div className="page">
      <BackLink to="/settings" label="Settings" />
      <h1>Plan</h1>
      <p className="small muted">Each day maps to a weekday. Past workouts keep their own copy of names and targets, so editing or removing exercises never breaks history.</p>
      <div className="card flush">
        <ul className="list">
          {days.map((d, i) => (
            <li key={d.id} className="row" style={{ paddingRight: 'var(--space-2)' }}>
              <Link className="list-item grow" to={`/settings/plan/${d.id}`}>
                <div className="grow stack" style={{ gap: 0 }}>
                  <strong>{d.name}</strong>
                  <span className="small muted">
                    {d.weekday ? WEEKDAY_LONG[d.weekday] : 'No weekday'} · {d.exercises.length} exercises
                  </span>
                </div>
              </Link>
              <ReorderButtons
                onUp={i > 0 ? () => save(plan, (p) => (p.days = move(p.days, i, -1))) : undefined}
                onDown={i < days.length - 1 ? () => save(plan, (p) => (p.days = move(p.days, i, 1))) : undefined}
              />
            </li>
          ))}
        </ul>
      </div>
      <button
        className="btn"
        onClick={async () => {
          const id = newId();
          await save(plan, (p) => p.days.push({ id, name: 'New day', weekday: null, order: p.days.length, exercises: [] }));
          navigate(`/settings/plan/${id}`);
        }}
      >
        + Add day
      </button>
      <button
        className="btn danger"
        onClick={async () => {
          if (confirm('Reset the plan to the default Push/Pull/Legs program? Your custom changes to the plan will be lost. Logged workouts are kept.')) {
            await repo.resetPlan();
          }
        }}
      >
        Reset to default plan
      </button>
    </div>
  );
}

// ---------- one day ----------

export function DayEditor() {
  const { dayId } = useParams();
  const plan = usePlan();
  const settings = useSettings();
  const navigate = useNavigate();
  if (!plan) return null;
  const day = plan.days.find((d) => d.id === dayId);
  if (!day) return <BackLink to="/settings/plan" label="Plan" />;
  const exercises = [...day.exercises].sort((a, b) => a.order - b.order);
  const update = (fn: (d: PlanDay) => void) => save(plan, (p) => fn(p.days.find((d) => d.id === day.id)!));

  return (
    <div className="page">
      <BackLink to="/settings/plan" label="Plan" />
      <TextField label="Day name" value={day.name} onChange={(v) => update((d) => (d.name = v))} />
      <label className="field">
        Weekday
        <select
          className="input"
          value={day.weekday ?? ''}
          onChange={(e) => {
            const wd = e.target.value ? Number(e.target.value) : null;
            const clash = plan.days.find((d) => d.id !== day.id && d.weekday === wd && wd !== null);
            save(plan, (p) => {
              // Only one plan day per weekday: unassign the other one.
              if (clash) p.days.find((d) => d.id === clash.id)!.weekday = null;
              p.days.find((d) => d.id === day.id)!.weekday = wd;
            });
          }}
        >
          <option value="">No weekday (pick manually)</option>
          {[1, 2, 3, 4, 5, 6, 7].map((w) => (
            <option key={w} value={w}>
              {WEEKDAY_LONG[w]}
              {plan.days.some((d) => d.id !== day.id && d.weekday === w) ? ` (replaces ${plan.days.find((d) => d.weekday === w)!.name})` : ''}
            </option>
          ))}
        </select>
      </label>

      <h2>Exercises</h2>
      <div className="card flush">
        <ul className="list">
          {exercises.map((e, i) => (
            <li key={e.id} className="row" style={{ paddingRight: 'var(--space-2)' }}>
              <Link className="list-item grow" to={`/settings/plan/${day.id}/${e.id}`}>
                <div className="grow stack" style={{ gap: 0 }}>
                  <strong>{e.name}</strong>
                  <span className="small muted num">
                    {e.sets} × {formatRepTarget(e)} · {e.muscle}
                  </span>
                </div>
              </Link>
              <ReorderButtons
                onUp={i > 0 ? () => update((d) => (d.exercises = move(d.exercises, i, -1))) : undefined}
                onDown={i < exercises.length - 1 ? () => update((d) => (d.exercises = move(d.exercises, i, 1))) : undefined}
              />
            </li>
          ))}
          {exercises.length === 0 && <li className="list-item muted">No exercises yet.</li>}
        </ul>
      </div>
      <button
        className="btn"
        onClick={async () => {
          const id = newId();
          await update((d) =>
            d.exercises.push({
              id,
              movementId: id,
              name: 'New exercise',
              muscle: 'Chest',
              equipment: 'dumbbell',
              sets: 3,
              repMin: 10,
              repMax: 15,
              unitNote: '',
              effort: 'short',
              restSec: settings.defaultRestSec,
              notes: '',
              order: d.exercises.length,
              incrementKg: 1,
            }),
          );
          navigate(`/settings/plan/${day.id}/${id}`);
        }}
      >
        + Add exercise
      </button>
      <button
        className="btn danger"
        onClick={async () => {
          if (confirm(`Delete the day “${day.name}”? Logged workouts are kept.`)) {
            await save(plan, (p) => {
              p.days = p.days.filter((d) => d.id !== day.id).map((d, i) => ({ ...d, order: i }));
            });
            navigate('/settings/plan', { replace: true });
          }
        }}
      >
        Delete day
      </button>
    </div>
  );
}

// ---------- one exercise ----------

export function ExerciseEditor() {
  const { dayId, exId } = useParams();
  const plan = usePlan();
  const settings = useSettings();
  const navigate = useNavigate();
  if (!plan) return null;
  const day = plan.days.find((d) => d.id === dayId);
  const ex = day?.exercises.find((e) => e.id === exId);
  if (!day || !ex) return <BackLink to={`/settings/plan/${dayId ?? ''}`} label="Back" />;

  const update = (patch: Partial<PlanExercise>) =>
    save(plan, (p) => {
      const target = p.days.find((d) => d.id === day.id)!.exercises.find((e) => e.id === ex.id)!;
      Object.assign(target, patch);
    });

  // Other movements in the plan this exercise can share history with.
  const movements = new Map<string, string>();
  for (const d of plan.days) for (const e of d.exercises) if (!movements.has(e.movementId)) movements.set(e.movementId, e.name);

  return (
    <div className="page">
      <BackLink to={`/settings/plan/${day.id}`} label={day.name} />
      <TextField label="Name" value={ex.name} onChange={(v) => update({ name: v })} />
      <div className="grid-2">
        <label className="field">
          Muscle group
          <select className="input" value={ex.muscle} onChange={(e) => update({ muscle: e.target.value })}>
            {[...new Set([...MUSCLE_GROUPS, ...Object.keys(settings.weeklyTargets), ex.muscle])].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Equipment
          <select
            className="input"
            value={ex.equipment}
            onChange={(e) => {
              const equipment = e.target.value as Equipment;
              update({ equipment, incrementKg: defaultIncrement(equipment) });
            }}
          >
            <option value="barbell">Barbell</option>
            <option value="ez">EZ bar</option>
            <option value="dumbbell">Dumbbell</option>
            <option value="bodyweight">Bodyweight</option>
          </select>
        </label>
      </div>
      <div className="grid-3">
        <NumField label="Sets" value={ex.sets} onChange={(v) => update({ sets: Math.max(1, Math.round(v)) })} />
        <NumField label="Reps min" value={ex.repMin} onChange={(v) => update({ repMin: Math.round(v) })} />
        <NumField label="Reps max" value={ex.repMax} onChange={(v) => update({ repMax: Math.round(v) })} />
      </div>
      <label className="check">
        <input type="checkbox" checked={!!ex.amrap} onChange={(e) => update({ amrap: e.target.checked })} />
        As many reps as possible (“max”)
      </label>
      <TextField label="Unit note" value={ex.unitNote} placeholder="per leg / per arm / sec per side" onChange={(v) => update({ unitNote: v })} />
      <div className="grid-2">
        <label className="field">
          Effort
          <select className="input" value={ex.effort} onChange={(e) => update({ effort: e.target.value as Effort })}>
            <option value="short">Stop 1–2 short</option>
            <option value="failure">Failure</option>
          </select>
        </label>
        <NumField label="Rest (seconds)" value={ex.restSec} onChange={(v) => update({ restSec: Math.round(v) })} />
      </div>
      <div className="grid-2">
        <NumField label="Increment hint (kg)" value={ex.incrementKg} decimal onChange={(v) => update({ incrementKg: v })} />
        <NumField label="Start weight (kg)" value={ex.startWeightKg ?? 0} decimal onChange={(v) => update({ startWeightKg: v || undefined })} />
      </div>
      <TextField label="Notes" multiline value={ex.notes} onChange={(v) => update({ notes: v })} />
      <label className="field">
        History & progress shared with
        <select className="input" value={ex.movementId} onChange={(e) => update({ movementId: e.target.value })}>
          {[...movements.entries()].map(([id, name]) => (
            <option key={id} value={id}>
              {id === ex.movementId ? `${name} (this exercise)` : name}
            </option>
          ))}
          {!movements.has(ex.id) && <option value={ex.id}>Separate history (new movement)</option>}
        </select>
      </label>
      <button
        className="btn danger"
        onClick={async () => {
          if (confirm(`Remove “${ex.name}” from ${day.name}? Past logs keep working.`)) {
            await save(plan, (p) => {
              const d = p.days.find((x) => x.id === day.id)!;
              d.exercises = d.exercises.filter((e) => e.id !== ex.id).sort((a, b) => a.order - b.order).map((e, i) => ({ ...e, order: i }));
            });
            navigate(`/settings/plan/${day.id}`, { replace: true });
          }
        }}
      >
        Remove exercise
      </button>
    </div>
  );
}
