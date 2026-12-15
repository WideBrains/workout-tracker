import { repo } from '../../db/repo';
import { useSettings } from '../hooks';

const EDITABLE = [{ token: '--accent', label: 'Accent colour' }] as const;

/** Runtime overrides of design tokens (applied as inline custom properties on <html>). */
export function ThemeSettings() {
  const s = useSettings();
  return (
    <details className="group-body">
      <summary>Appearance</summary>
      <div className="stack">
        <p className="xs muted">Follows the system light/dark setting.</p>
        {EDITABLE.map((t) => (
          <label key={t.token} className="spread small">
            <span>{t.label}</span>
            <input
              type="color"
              value={s.tokenOverrides[t.token] ?? (getComputedStyle(document.documentElement).getPropertyValue(t.token).trim() || '#2563eb')}
              onChange={(e) =>
                repo.updateSettings({
                  tokenOverrides: {
                    ...s.tokenOverrides,
                    [t.token]: e.target.value,
                  },
                })
              }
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
