import { useState, type FormEvent } from 'react';
import { ArrowRight, ShieldCheck, Timer, WifiOff } from 'lucide-react';
import { LogoMark } from './Logo';
import { AuthPanel } from './AuthPanel';
import { useTracker } from '../store';
import { fromDateTimeLocal, toDateTimeLocal } from '../lib/dates';

export function Onboarding() {
  const now = useTracker((s) => s.now);
  const [value, setValue] = useState(() => toDateTimeLocal(now));
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const state = useTracker.getState();
    const current = state.now;
    const chosen = fromDateTimeLocal(value);
    if (chosen !== null && chosen > current + 30_000) {
      setError("Your streak can't start in the future. Pick a time that has already happened.");
      return;
    }
    const start = chosen === null ? current : Math.min(chosen, current);
    state.completeOnboarding(start);
    state.showToast('Welcome to Ironclad. Your journey starts now.', { tone: 'success' });
  };

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="onboarding-glow" aria-hidden="true" />
      <form className="onboarding-card" onSubmit={submit}>
        <div className="onboarding-brand">
          <LogoMark size={64} />
        </div>
        <div className="onboarding-eyebrow">Private · Offline · Clock-proof</div>
        <h1 id="onboarding-title" className="onboarding-title">
          Welcome to <span className="grad-text">Ironclad</span>
        </h1>
        <p className="onboarding-sub">
          The NoFap tracker that stays by your side. Track your streak, understand your urges, and build a life you
          don't need to escape from.
        </p>

        <ul className="onboarding-points">
          <li>
            <span className="point-icon"><Timer size={18} /></span>
            <span><strong>Never resets by itself.</strong> Your timer only moves forward — reloads, updates and clock changes can't roll it back.</span>
          </li>
          <li>
            <span className="point-icon"><ShieldCheck size={18} /></span>
            <span><strong>Private by default.</strong> No account needed, no tracking. Everything stays in this browser unless you choose to sign in and sync.</span>
          </li>
          <li>
            <span className="point-icon"><WifiOff size={18} /></span>
            <span><strong>Works offline.</strong> Install it like an app and use it anywhere, even with no connection.</span>
          </li>
        </ul>

        <div className="onboarding-form">
          <label className="field" htmlFor="onboarding-start">
            <span className="field-label">When did your current streak start?</span>
            <input
              id="onboarding-start"
              className="input"
              type="datetime-local"
              value={value}
              max={toDateTimeLocal(now)}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
            />
            <span className="hint">
              Leave it as it is to start right now — or set the moment your streak actually began and we'll count from there.
            </span>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-lg btn-block">
            Start my journey <ArrowRight size={18} />
          </button>
        </div>
        <AuthPanel variant="onboarding" />
        <p className="onboarding-foot">No account needed. Sign in only if you want your streak synced across devices.</p>
      </form>
    </div>
  );
}
