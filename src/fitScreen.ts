/**
 * Installed iPhone apps (standalone, viewport-fit=cover, black-translucent status bar)
 * can report a layout height that leaves out the status bar, so a `height: 100%`
 * layout stops short and leaves a black band under the tab bar. When installed,
 * size the app to the full screen instead, via --app-h on <html>.
 * In a Safari tab nothing changes (100% is correct there, toolbars included).
 */
export function fitInstalledApp() {
  const nav = navigator as Navigator & { standalone?: boolean };
  const installed = matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  if (!installed) return;
  const root = document.documentElement;
  const apply = () => {
    const portrait = matchMedia('(orientation: portrait)').matches;
    const screenH = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    const inner = window.innerHeight;
    // Only trust the screen size when it's a status-bar-sized correction; otherwise (e.g. iPad split view) use the window.
    const h = screenH > inner && screenH - inner <= 80 ? screenH : inner;
    root.style.setProperty('--app-h', `${h}px`);
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', () => setTimeout(apply, 250));
  window.addEventListener('pageshow', apply);
}
