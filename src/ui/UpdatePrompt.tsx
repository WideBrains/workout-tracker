import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Service worker updates never apply silently: a new version waits until the
 * user taps the banner, which activates it and reloads.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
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
    <button className="update-toast" onClick={() => updateServiceWorker(true)}>
      Update available — tap to refresh
    </button>
  );
}
