import { repo } from '../../db/repo';
import { useSettings } from '../hooks';

const EDITABLE = [
  { token: '--accent', label: 'Accent colour', type: 'color' },
] as const;

/** Runtime token overrides. Theme directions are added in a later phase. */
export function ThemeSettings() {
  const s = useSettings();
  return (
    <details className="card">
      <summary>Appearance</summary>
      <div className="stack">
        {EDITABLE.map((t) => (
          <label key={t.token} className="spread small">
            <span>{t.label}</span>
            <input
              type={t.type}
              value={s.tokenOverrides[t.token] ?? getComputedStyle(document.documentElement).getPropertyValue(t.token).trim()}
              onChange={(e) => repo.updateSettings({ tokenOverrides: { ...s.tokenOverrides, [t.token]: e.target.value } })}
              style={{ width: 64, height: 44, border: 0, background: 'none' }}
            />
          </label>
        ))}
        <button className="btn sm" onClick={() => repo.updateSettings({ tokenOverrides: {} })}>
          Reset colours
        </button>
      </div>
    </details>
  );
}
