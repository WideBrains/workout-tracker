import { repo } from '../../db/repo';
import type { ThemeName } from '../../domain/types';
import { useSettings } from '../hooks';

export const THEMES: { value: ThemeName; name: string; description: string; swatch: string[] }[] = [
  { value: 'soft', name: 'Soft', description: 'Warm neutrals, rounded, one sage accent.', swatch: ['#f4f2ee', '#ffffff', '#2f6f5e', '#1c1c1a'] },
  { value: 'mono', name: 'Mono', description: 'High-contrast black & white, square, bold caps.', swatch: ['#ffffff', '#000000', '#000000', '#d40000'] },
  { value: 'dense', name: 'Dense', description: 'Compact and data-forward, monospaced numbers.', swatch: ['#f1f3f6', '#ffffff', '#2563eb', '#0f172a'] },
];

const EDITABLE = [{ token: '--accent', label: 'Accent colour' }] as const;

export function ThemeSettings() {
  const s = useSettings();
  return (
    <section className="card stack">
      <h3>Appearance</h3>
      <p className="xs muted">Follows the system light/dark setting.</p>
      <div className="stack" role="radiogroup" aria-label="Design direction">
        {THEMES.map((t) => (
          <button
            key={t.value}
            role="radio"
            aria-checked={s.theme === t.value}
            className={`btn block${s.theme === t.value ? ' primary' : ''}`}
            style={{ justifyContent: 'flex-start', textAlign: 'left', minHeight: 64 }}
            onClick={() => repo.updateSettings({ theme: t.value, tokenOverrides: {} })}
          >
            <span className="row" style={{ gap: 2 }} aria-hidden="true">
              {t.swatch.map((c, i) => (
                <span key={i} style={{ width: 14, height: 28, background: c, border: '1px solid rgba(128,128,128,.4)', borderRadius: 2 }} />
              ))}
            </span>
            <span className="stack" style={{ gap: 0 }}>
              <span>{t.name}</span>
              <span className="xs" style={{ opacity: 0.8, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
                {t.description}
              </span>
            </span>
          </button>
        ))}
      </div>
      <details>
        <summary className="small">Custom tokens</summary>
        {EDITABLE.map((t) => (
          <label key={t.token} className="spread small">
            <span>{t.label}</span>
            <input
              type="color"
              value={s.tokenOverrides[t.token] ?? (getComputedStyle(document.documentElement).getPropertyValue(t.token).trim() || '#000000')}
              onChange={(e) => repo.updateSettings({ tokenOverrides: { ...s.tokenOverrides, [t.token]: e.target.value } })}
              style={{ width: 64, height: 44, border: 0, background: 'none' }}
            />
          </label>
        ))}
        <button className="btn sm" onClick={() => repo.updateSettings({ tokenOverrides: {} })}>
          Reset custom tokens
        </button>
      </details>
    </section>
  );
}
