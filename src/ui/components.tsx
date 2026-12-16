import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { ProgressionHint } from '../domain/progression';
import type { Session } from '../domain/types';
import { formatClock, restTimer, startAlarm, stopAlarm, unlockAudio, useRestTimer, useSettings, useWakeLock } from './hooks';

// ---------- number parsing ----------

export function parseNum(s: string): number {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}
const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function formatRest(sec: number): string {
  return sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec}s`;
}

// ---------- stepper ----------

export function Stepper(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step: number;
  min?: number;
  decimal?: boolean;
  suffix?: string;
  /** Large numerals with − / + underneath: the logging dock. */
  big?: boolean;
}) {
  const { label, value, onChange, step, min = 0, decimal, suffix, big } = props;
  const [text, setText] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);
  const set = (v: number) => {
    const next = Math.max(min, Math.round(v * 100) / 100);
    setText(fmt(next));
    onChange(next);
  };
  return (
    <div>
      <div className="stepper-label">
        <span>{label}</span>
        {suffix && <span>{suffix}</span>}
      </div>
      <div className={`stepper${big ? ' big' : ''}`}>
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => set(value - step)}>
          −
        </button>
        <input
          aria-label={label}
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          pattern={decimal ? '[0-9]*[.,]?[0-9]*' : '[0-9]*'}
          enterKeyHint="done"
          value={text}
          onFocus={(e) => {
            focused.current = true;
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            onChange(Math.max(min, parseNum(e.target.value)));
          }}
          onBlur={() => {
            focused.current = false;
            setText(fmt(value));
          }}
        />
        <button type="button" aria-label={`Increase ${label}`} onClick={() => set(value + step)}>
          +
        </button>
      </div>
    </div>
  );
}

/** Plain numeric input for forms (keeps its own text state so "1." can be typed). */
export function NumField(props: { label: string; value: number; onChange: (v: number) => void; decimal?: boolean; placeholder?: string }) {
  const [text, setText] = useState(props.value ? fmt(props.value) : '');
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(props.value ? fmt(props.value) : '');
  }, [props.value]);
  return (
    <label className="field">
      {props.label}
      <input
        className="input num"
        type="text"
        inputMode={props.decimal ? 'decimal' : 'numeric'}
        placeholder={props.placeholder}
        value={text}
        onFocus={() => (focused.current = true)}
        onBlur={() => (focused.current = false)}
        onChange={(e) => {
          setText(e.target.value);
          props.onChange(parseNum(e.target.value));
        }}
      />
    </label>
  );
}

/** Text input that keeps local state while focused (avoids caret jumps from async DB round-trips). */
export function TextField(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  const [text, setText] = useState(props.value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(props.value);
  }, [props.value]);
  const common = {
    className: 'input',
    value: text,
    placeholder: props.placeholder,
    onFocus: () => (focused.current = true),
    onBlur: () => (focused.current = false),
    onChange: (e: { target: { value: string } }) => {
      setText(e.target.value);
      props.onChange(e.target.value);
    },
  };
  return (
    <label className="field">
      {props.label}
      {props.multiline ? <textarea {...common} /> : <input {...common} />}
    </label>
  );
}

export function Toggle(props: { pressed: boolean; onChange: (v: boolean) => void; children: ReactNode; tone?: 'fail' }) {
  return (
    <button type="button" className={`chip${props.tone ? ' ' + props.tone : ''}`} aria-pressed={props.pressed} onClick={() => props.onChange(!props.pressed)}>
      {props.children}
    </button>
  );
}

export function Segmented<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group">
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- sheet ----------

/**
 * Height of the on-screen keyboard (iOS overlays it on fixed elements rather than
 * resizing the page), so a bottom sheet can sit above it.
 */
function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);
  return inset;
}

/**
 * Bottom sheet. Rendered into <body> (a portal) rather than inside the scrolling
 * <main>: iOS Safari stacks fixed elements inside a scroll container below
 * siblings of that container, which put sheets behind the tab bar.
 */
export function Sheet(props: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const kb = useKeyboardInset(props.open);
  const { open, onClose } = props;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose} style={kb ? { bottom: kb } : undefined}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        onClick={(e) => e.stopPropagation()}
        style={kb ? { paddingBottom: 'var(--space-4)' } : undefined}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <div className="spread" style={{ marginBottom: 'var(--space-3)' }}>
          <h2>{props.title}</h2>
          <button className="btn ghost sm" onClick={onClose} style={{ color: 'var(--text)' }}>
            Close
          </button>
        </div>
        {props.children}
      </div>
    </div>,
    document.body,
  );
}

// ---------- rest timer ----------

/** Stop ringing after this long even if nobody dismisses it. */
const ALARM_MAX_MS = 5 * 60 * 1000;

function useVisible() {
  const [visible, setVisible] = useState(document.visibilityState === 'visible');
  useEffect(() => {
    const on = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}

/**
 * End-of-rest alarm, mounted once in the shell. Rings until dismissed (Stop,
 * Dismiss, Skip, or starting the next rest), for at most 5 minutes. Keeps the
 * screen awake while a rest timer runs: iOS can't play sound for a locked or
 * backgrounded web app.
 */
export function RestCue() {
  const { state, remainingMs, done } = useRestTimer();
  const settings = useSettings();
  const visible = useVisible();
  const ringing = !!settings?.restSound && done && visible && -remainingMs < ALARM_MAX_MS;

  useEffect(() => {
    if (ringing) startAlarm();
    else stopAlarm();
  }, [ringing]);
  useEffect(() => {
    // Any tap unlocks audio, so the alarm can sound even after a reload mid-rest.
    document.addEventListener('touchend', unlockAudio, { passive: true });
    document.addEventListener('click', unlockAudio);
    return () => {
      document.removeEventListener('touchend', unlockAudio);
      document.removeEventListener('click', unlockAudio);
      stopAlarm();
    };
  }, []);

  // The shell already keeps the screen on during a workout; this covers a rest still running after it.
  useWakeLock(!!state && visible && -remainingMs < ALARM_MAX_MS);

  if (!ringing) return null;
  return createPortal(
    <button className="alarm-bar" onClick={() => restTimer.clear()}>
      <span className="alarm-time">+{formatClock(-remainingMs)}</span>
      <span className="grow">Rest over</span>
      <span className="alarm-stop">Stop</span>
    </button>,
    document.body,
  );
}

/**
 * Rest timer for the logging dock. Always present: idle it offers to start this
 * exercise's rest; running it counts down with +15s / Skip; over, it counts up.
 */
export function RestTimerBar({ idleSec, label }: { idleSec: number; label: string }) {
  const { state, remainingMs, done } = useRestTimer();
  if (!state) {
    return (
      <div className="rest-timer idle">
        <div className="rest-time">
          {formatClock(idleSec * 1000)}
          <span>rest</span>
        </div>
        <button
          className="btn sm"
          onClick={() => {
            unlockAudio();
            restTimer.start(idleSec, label);
          }}
          aria-label={`Start ${formatClock(idleSec * 1000)} rest timer`}
        >
          Start
        </button>
      </div>
    );
  }
  const pct = state.total > 0 ? Math.min(100, Math.max(0, (remainingMs / (state.total * 1000)) * 100)) : 0;
  return (
    <div className={`rest-timer${done ? ' done' : ''}`} role="timer" aria-live="off">
      <div className="rest-time">
        {done ? `+${formatClock(-remainingMs)}` : formatClock(remainingMs)}
        <span>{done ? 'Rest over, go' : 'resting'}</span>
      </div>
      {!done && (
        <button className="btn sm" onClick={() => restTimer.add(15)}>
          +15s
        </button>
      )}
      <button className="btn sm" onClick={() => restTimer.clear()}>
        {done ? 'Dismiss' : 'Skip'}
      </button>
      {!done && <div className="rest-bar" style={{ width: `${pct}%` }} />}
    </div>
  );
}

/** Running rest timer shown above the tab bar when you leave the logging screen. */
export function RestTimerPill({ session }: { session: Session }) {
  const { state, remainingMs, done } = useRestTimer();
  if (!state) return null;
  const idx = Math.max(
    0,
    session.exercises.findIndex((e) => e.name === state.label),
  );
  const to = `/log/${session.id}?ex=${idx}`;
  return (
    <Link
      className={`rest-pill${done ? ' done' : ''}`}
      to={to}
      aria-label={done ? 'Rest over. Back to workout' : `Resting, ${formatClock(remainingMs)} left. Back to workout`}
    >
      <span className="rest-pill-time">{done ? `+${formatClock(-remainingMs)}` : formatClock(remainingMs)}</span>
      <span className="grow">{done ? 'Rest over, back to it' : `Resting: ${state.label}`}</span>
      <span className="chev">{Icons.chevron}</span>
    </Link>
  );
}

// ---------- progression hint ----------

export function HintView({ hint, title }: { hint: ProgressionHint; title?: string }) {
  if (hint.kind === 'none') return null;
  return (
    <div className="hint">
      {title && <strong>{title} </strong>}
      {hint.message}
      {hint.alternatives && (
        <ul>
          {hint.alternatives.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- icons (inline, no external assets) ----------

const I = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
export const Icons = {
  today: I(
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
  ),
  log: I(
    <>
      <path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" />
    </>,
  ),
  analytics: I(
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>,
  ),
  settings: I(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>,
  ),
  up: I(<path d="M18 15l-6-6-6 6" />),
  down: I(<path d="M6 9l6 6 6-6" />),
  chevron: I(<path d="M9 6l6 6-6 6" />),
  back: I(<path d="M15 6l-6 6 6 6" />),
  check: I(<path d="M5 12l5 5 9-10" />),
};

export function BackLink({ to, label = 'Back' }: { to: string; label?: string }) {
  return (
    <Link className="btn ghost sm" to={to} style={{ alignSelf: 'flex-start', paddingLeft: 0 }}>
      <span style={{ width: 20, height: 20, display: 'inline-flex' }}>{Icons.back}</span>
      {label}
    </Link>
  );
}
