import type { CSSProperties } from 'react';

/** Day type from a plan day's name: drives the per-day colour tokens (--tone-push etc.). */
export function dayTone(name: string): 'push' | 'pull' | 'legs' | null {
  const n = name.toLowerCase();
  if (n.includes('push')) return 'push';
  if (n.includes('pull')) return 'pull';
  if (n.includes('leg')) return 'legs';
  return null;
}

/** Inline style that re-points the accent at a day's tone for everything inside. */
export function toneStyle(name: string | undefined): CSSProperties | undefined {
  const t = name ? dayTone(name) : null;
  if (!t) return undefined;
  return {
    '--accent': `var(--tone-${t})`,
    '--accent-contrast': `var(--tone-${t}-contrast)`,
    '--accent-soft': `var(--tone-${t}-soft)`,
  } as CSSProperties;
}
