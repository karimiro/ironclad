import { useState, type FormEvent } from 'react';
import { Check, Cloud, LogOut, Mail, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useCloud } from '../cloud';
import { useTracker } from '../store';
import { Modal } from './Modal';
import { timeAgo } from '../lib/dates';

export function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.88-3c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.26v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.26a12 12 0 0 0 0 10.76l4.01-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'I';
  return (words[0][0] + (words[1]?.[0] ?? '')).toUpperCase();
}

interface AuthPanelProps {
  variant?: 'onboarding' | 'settings';
}

/**
 * Shared account UI: Google sign-in, passwordless email link, signed-in
 * status, manual sync and sign-out. Renders nothing when cloud env vars are
 * not configured, so local-only builds stay unchanged.
 */
export function AuthPanel({ variant = 'settings' }: AuthPanelProps) {
  const available = useCloud((s) => s.available);
  const authReady = useCloud((s) => s.authReady);
  const user = useCloud((s) => s.user);
  const authBusy = useCloud((s) => s.authBusy);
  const syncing = useCloud((s) => s.syncing);
  const lastSyncedAt = useCloud((s) => s.lastSyncedAt);
  const syncError = useCloud((s) => s.syncError);
  const authError = useCloud((s) => s.authError);
  const authNotice = useCloud((s) => s.authNotice);
  const signInWithGoogle = useCloud((s) => s.signInWithGoogle);
  const sendMagicLink = useCloud((s) => s.sendMagicLink);
  const signOut = useCloud((s) => s.signOut);
  const syncNow = useCloud((s) => s.syncNow);
  const clearAuthMessages = useCloud((s) => s.clearAuthMessages);
  const now = useTracker((s) => s.now);

  const [email, setEmail] = useState('');
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  if (!available) return null;

  const submitEmail = (e: FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    void sendMagicLink(email);
  };

  const syncPill = syncing ? (
    <span className="pill pill-muted account-pill">
      <RefreshCw size={12} className="spin" /> Syncing
    </span>
  ) : syncError ? (
    <span className="pill pill-amber account-pill">
      <TriangleAlert size={12} /> Not synced
    </span>
  ) : (
    <span className="pill pill-success account-pill">
      <Check size={12} /> Synced
    </span>
  );

  const syncLine = syncError
    ? 'Your latest changes are saved on this device and will sync when the connection is back.'
    : syncing
      ? 'Syncing your latest changes…'
      : lastSyncedAt
        ? `Last synced ${timeAgo(lastSyncedAt, now)}.`
        : 'Connected — syncing your streak now.';

  const signedInBody = user ? (
    <div className="auth-signed-in">
      <div className="account-row">
        <span className="account-avatar" aria-hidden="true">
          {user.avatarUrl && !avatarFailed ? (
            <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setAvatarFailed(true)} />
          ) : (
            initials(user.name)
          )}
        </span>
        <div className="account-meta">
          <div className="account-name">{user.name}</div>
          <div className="account-email">{user.email || 'Signed in'}</div>
        </div>
        {syncPill}
      </div>

      <div className="account-status-line" role="status">{syncLine}</div>

      {syncError && (
        <p className="auth-alert is-error" role="alert">
          <TriangleAlert size={15} />
          <span>{syncError}</span>
        </p>
      )}

      <div className="account-actions">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void syncNow()}
          disabled={syncing || authBusy}
        >
          <RefreshCw size={14} className={syncing ? 'spin' : undefined} /> Sync now
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setSignOutOpen(true)} disabled={authBusy}>
          <LogOut size={14} /> Sign out
        </button>
      </div>

      <p className="auth-foot">
        <ShieldCheck size={13} /> Your streak, journal and history are backed up to your account and stay available offline on
        this device.
      </p>
    </div>
  ) : null;

  const signedOutBody = (
    <div className="auth-signed-out">
      <button
        type="button"
        className="btn btn-google btn-block"
        onClick={() => void signInWithGoogle()}
        disabled={authBusy || !authReady}
      >
        {authBusy ? <RefreshCw size={17} className="spin" /> : <GoogleIcon />}
        Continue with Google
      </button>

      <div className="auth-divider" aria-hidden="true">
        <span>or use email</span>
      </div>

      <form className="auth-email-form" onSubmit={submitEmail} noValidate>
        <label className="sr-only" htmlFor={`auth-email-${variant}`}>
          Email address
        </label>
        <input
          id={`auth-email-${variant}`}
          className="input"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (authError || authNotice) clearAuthMessages();
          }}
          disabled={authBusy}
        />
        <button type="submit" className="btn btn-ghost" disabled={authBusy || !authReady}>
          <Mail size={15} /> Email me a link
        </button>
      </form>

      {authError && (
        <p className="auth-alert is-error" role="alert">
          <TriangleAlert size={15} />
          <span>{authError}</span>
        </p>
      )}
      {authNotice && (
        <p className="auth-alert is-ok" role="status">
          <Mail size={15} />
          <span>{authNotice}</span>
        </p>
      )}

      <p className="auth-foot">
        <ShieldCheck size={13} /> Passwordless: use Google or a one-time email link. No password to remember or leak.
      </p>
    </div>
  );

  const signOutModal = (
    <Modal open={signOutOpen} onClose={() => setSignOutOpen(false)} title="Sign out?" size="sm">
      <div className="reset-body">
        <div className="reset-icon"><LogOut size={20} /></div>
        <p className="reset-lead">Your streak stays safe in your account — sign in again any time to get it back.</p>
        <p className="reset-note">
          Signing out removes the saved copy from this device so the next person using this browser starts fresh. Export a
          backup from Settings first if you also want a local file.
        </p>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={() => setSignOutOpen(false)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger-solid"
          onClick={() => {
            setSignOutOpen(false);
            void signOut();
          }}
        >
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </Modal>
  );

  if (variant === 'onboarding') {
    return (
      <div className="auth-panel auth-panel-onboarding">
        <div className="auth-panel-head">
          <div className="auth-panel-title">
            <Cloud size={17} /> Save your streak across devices <span className="auth-optional">optional</span>
          </div>
          <p className="auth-panel-desc">
            {user
              ? 'You are signed in. Choose when your streak started below and press Start my journey to finish.'
              : 'Create a private account so your streak follows you to every device — or skip and keep everything on this device.'}
          </p>
        </div>
        {user ? signedInBody : signedOutBody}
        {signOutModal}
      </div>
    );
  }

  return (
    <section className="card settings-card account-card" aria-label="Account and sync">
      <div className="settings-card-head">
        <h2 className="card-title">Account &amp; sync</h2>
        <p className="card-sub">
          {user
            ? 'Signed in. Your data is backed up to your account and kept in step on every device.'
            : 'Sign in to back up your streak to your own account and use it on every device. Optional — the app works without an account.'}
        </p>
      </div>
      {user ? signedInBody : signedOutBody}
      {signOutModal}
    </section>
  );
}
