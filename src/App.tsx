import { useEffect, useRef } from 'react';
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { activeSession } from './domain/schedule';
import { Icons, RestCue, RestTimerPill } from './ui/components';
import { useSessions, useSettings, useWakeLock } from './ui/hooks';
import { Analytics } from './ui/screens/Analytics';
import { Backup } from './ui/screens/Backup';
import { Logger } from './ui/screens/Logger';
import { LogIndex, Summary } from './ui/screens/LogIndex';
import { DayEditor, ExerciseEditor, PlanEditor } from './ui/screens/PlanEditor';
import { Settings } from './ui/screens/Settings';
import { Today } from './ui/screens/Today';
import { UpdatePrompt } from './ui/UpdatePrompt';

function ThemeApplier() {
  const s = useSettings();
  useEffect(() => {
    const root = document.documentElement;
    const applied: string[] = [];
    for (const [k, v] of Object.entries(s.tokenOverrides)) {
      if (k.startsWith('--') && v) {
        root.style.setProperty(k, v);
        applied.push(k);
      }
    }
    // theme-color for the iOS status bar area
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
    return () => applied.forEach((k) => root.style.removeProperty(k));
  }, [s.tokenOverrides]);
  return null;
}

function Shell() {
  const sessions = useSessions();
  const active = sessions ? activeSession(sessions) : null;
  useWakeLock(!!active);
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // Logging is full-screen: no tab bar, so the dock sits at the thumb.
  const focus = /^\/log\/[^/]+$/.test(pathname);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className={`app${focus ? ' focus' : ''}`}>
      <ThemeApplier />
      <UpdatePrompt />
      <RestCue />
      <main className="main" ref={main}>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/log" element={<LogIndex />} />
          <Route path="/log/:id" element={<Logger />} />
          <Route path="/log/:id/summary" element={<Summary />} />
          <Route path="/analytics/*" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/backup" element={<Backup />} />
          <Route path="/settings/plan" element={<PlanEditor />} />
          <Route path="/settings/plan/:dayId" element={<DayEditor />} />
          <Route path="/settings/plan/:dayId/:exId" element={<ExerciseEditor />} />
          <Route path="*" element={<Today />} />
        </Routes>
      </main>
      {!focus && active && <RestTimerPill session={active} />}
      <nav className="tabbar" aria-label="Main" hidden={focus}>
        <NavLink to="/" end>
          {Icons.today}
          Today
        </NavLink>
        <NavLink to="/log">
          {Icons.log}
          {active && <span className="tab-dot" aria-label="workout in progress" />}
          Log
        </NavLink>
        <NavLink to="/analytics">
          {Icons.analytics}
          Analytics
        </NavLink>
        <NavLink to="/settings">
          {Icons.settings}
          Settings
        </NavLink>
      </nav>
    </div>
  );
}

export function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  );
}
