import { useEffect } from 'react';
import {
  Award,
  Cloud,
  CloudOff,
  History as HistoryIcon,
  LayoutDashboard,
  LifeBuoy,
  NotebookPen,
  Settings as SettingsIcon,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { initTracker, useTracker } from './store';
import { initCloud, useCloud } from './cloud';
import { useRoute, useThemeEffect } from './hooks';
import { Brand, LogoMark } from './components/Logo';
import { ToastHost } from './components/Toast';
import { Onboarding } from './components/Onboarding';
import { Dashboard } from './views/Dashboard';
import { Journal } from './views/Journal';
import { History } from './views/History';
import { Milestones } from './views/Milestones';
import { Toolkit } from './views/Toolkit';
import { Settings } from './views/Settings';
import type { Route } from './lib/types';

interface NavItem {
  route: Route;
  label: string;
  short: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { route: 'journal', label: 'Journal', short: 'Journal', icon: NotebookPen },
  { route: 'history', label: 'History', short: 'History', icon: HistoryIcon },
  { route: 'milestones', label: 'Milestones', short: 'Badges', icon: Award },
  { route: 'toolkit', label: 'Urge toolkit', short: 'Toolkit', icon: LifeBuoy },
  { route: 'settings', label: 'Settings', short: 'Settings', icon: SettingsIcon },
];

const BOTTOM_NAV = NAV.filter((item) => item.route !== 'toolkit');
const TITLES: Record<Route, string> = {
  dashboard: 'Dashboard',
  journal: 'Journal',
  history: 'History & insights',
  milestones: 'Milestones',
  toolkit: 'Urge toolkit',
  settings: 'Settings',
};

export default function App() {
  const ready = useTracker((s) => s.ready);
  const onboarded = useTracker((s) => s.data.onboarded);
  const theme = useTracker((s) => s.data.settings.theme);
  const cloudUser = useCloud((s) => s.user);
  const { route, navigate } = useRoute();

  useThemeEffect(theme);

  useEffect(() => {
    void initTracker();
    void initCloud();

    const tick = () => useTracker.getState().tick();
    const flush = () => useTracker.getState().flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else tick();
    };

    tick();
    const interval = window.setInterval(tick, 250);
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') tick();
    }, 30_000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('focus', tick);
    window.addEventListener('online', tick);

    return () => {
      window.clearInterval(interval);
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('focus', tick);
      window.removeEventListener('online', tick);
    };
  }, []);

  useEffect(() => {
    document.title = `${TITLES[route]} · Ironclad`;
  }, [route]);

  if (!ready) {
    return (
      <div className="splash">
        <LogoMark size={68} />
        <span className="splash-text">Loading your streak…</span>
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <button type="button" className="brand-btn" onClick={() => navigate('dashboard')} aria-label="Ironclad — go to dashboard">
          <Brand />
        </button>

        <nav className="side-nav" aria-label="Main navigation">
          {NAV.map(({ route: r, label, icon: Icon }) => {
            const active = route === r;
            return (
              <button
                key={r}
                type="button"
                className={`side-link ${active ? 'is-active' : ''}`}
                onClick={() => navigate(r)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={19} strokeWidth={2} />
                <span>{label}</span>
                {r === 'toolkit' && <span className="side-link-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </nav>

        <div className="side-foot">
          <div className="sos-card">
            <div className="sos-icon"><ShieldAlert size={20} /></div>
            <div className="sos-title">Urge hitting hard?</div>
            <p className="sos-text">Breathe through it. It always passes.</p>
            <button type="button" className="btn btn-sos btn-block" onClick={() => navigate('toolkit')}>
              Open toolkit
            </button>
          </div>
          {cloudUser ? (
            <p className="side-privacy side-privacy-synced" title={cloudUser.email || undefined}>
              <Cloud size={13} /> Synced to your account
            </p>
          ) : (
            <p className="side-privacy"><CloudOff size={13} /> Private · stored on this device</p>
          )}
        </div>
      </aside>

      <header className="mobile-top">
        <button type="button" className="brand-btn" onClick={() => navigate('dashboard')} aria-label="Ironclad — go to dashboard">
          <Brand subtitle={false} />
        </button>
        {cloudUser ? (
          <span className="mobile-privacy mobile-privacy-synced"><Cloud size={12} /> Synced</span>
        ) : (
          <span className="mobile-privacy"><CloudOff size={12} /> Private</span>
        )}
      </header>

      <main className="main">
        {route === 'dashboard' && <Dashboard navigate={navigate} />}
        {route === 'journal' && <Journal />}
        {route === 'history' && <History />}
        {route === 'milestones' && <Milestones />}
        {route === 'toolkit' && <Toolkit />}
        {route === 'settings' && <Settings />}
      </main>

      <nav className="bottom-nav" aria-label="Primary">
        {BOTTOM_NAV.map(({ route: r, short, icon: Icon }) => {
          const active = route === r;
          return (
            <button
              key={r}
              type="button"
              className={`bottom-link ${active ? 'is-active' : ''}`}
              onClick={() => navigate(r)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} strokeWidth={2} />
              <span>{short}</span>
            </button>
          );
        })}
      </nav>

      {route !== 'toolkit' && (
        <button type="button" className="sos-fab" onClick={() => navigate('toolkit')} aria-label="Urge emergency — open toolkit">
          <span className="sos-fab-ring" aria-hidden="true" />
          <ShieldAlert size={23} />
          <span className="sos-fab-label">SOS</span>
        </button>
      )}

      <ToastHost />
      {!onboarded && <Onboarding />}
    </div>
  );
}
