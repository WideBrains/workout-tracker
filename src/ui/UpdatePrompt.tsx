import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Service worker updates never apply silently: a new version waits until the
 * user taps the banner, which activates it and reloads.
 */
export function UpdatePrompt() {
  const [updating, setUpdating] = useState(false);
  const {
    needRefresh: [needRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // iOS rarely re-checks on its own: check on every resume and hourly.
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) void reg.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      setInterval(check, 60 * 60 * 1000);
    },
  });

  useEffect(() => {
    document.documentElement.dataset.updateReady = needRefresh ? 'true' : 'false';
  }, [needRefresh]);

  if (!needRefresh) return null;
  return (
    <button
      className="update-toast"
      disabled={updating}
      onClick={() => {
        setUpdating(true);
        void applyUpdate();
      }}
    >
      {updating ? 'Updating…' : 'Update available — tap to refresh'}
    </button>
  );
}

/**
 * Activate whichever worker is waiting (not only the one workbox-window first
 * saw), then reload. If it hasn't taken over within a few seconds (iOS can
 * ignore the request), drop the old offline copy and reload from the network:
 * the new version installs fresh. Workout data lives in IndexedDB and is untouched.
 */
export async function applyUpdate() {
  let done = false;
  const reload = () => {
    if (done) return;
    done = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', reload);

  const reg = await navigator.serviceWorker.getRegistration();
  setTimeout(async () => {
    if (done) return;
    if (reg && (reg.waiting || reg.installing) && navigator.onLine) await reg.unregister().catch(() => {});
    reload();
  }, 4000);

  const skip = (sw: ServiceWorker) => sw.postMessage({ type: 'SKIP_WAITING' });
  if (reg?.waiting) return skip(reg.waiting);
  const installing = reg?.installing;
  if (installing) {
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') skip(installing);
    });
    return;
  }
  // Nothing waiting: another tab or an earlier tap already activated it.
  reload();
}

/** Settings button: look for a new version now. */
export async function checkForUpdate(): Promise<'updating' | 'current' | 'offline'> {
  if (!navigator.onLine) return 'offline';
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return 'current';
  await reg.update().catch(() => {});
  if (!reg.waiting && reg.installing) {
    const sw = reg.installing;
    await new Promise<void>((res) => {
      sw.addEventListener('statechange', () => sw.state !== 'installing' && res());
      setTimeout(res, 10000);
    });
  }
  if (!reg.waiting) return 'current';
  void applyUpdate();
  return 'updating';
}
