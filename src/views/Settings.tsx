import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  Info,
  Monitor,
  Moon,
  RefreshCcw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { useTracker } from '../store';
import { useCloud } from '../cloud';
import { useInstallPrompt } from '../hooks';
import { PageHeader } from '../components/PageHeader';
import { Modal } from '../components/Modal';
import { AuthPanel } from '../components/AuthPanel';
import { backupFileName, parseBackup, serializeBackup } from '../lib/backup';
import { downloadTextFile, readFileAsText } from '../lib/download';
import { formatDateTime, formatFullDate, fromDateTimeLocal, toDateTimeLocal } from '../lib/dates';
import { formatRemaining, formatShort } from '../lib/streak';
import type { Theme, TrackerState } from '../lib/types';

const THEMES: { value: Theme; label: string; icon: typeof Moon }[] = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
];

export function Settings() {
  const data = useTracker((s) => s.data);
  const now = useTracker((s) => s.now);
  const updateSettings = useTracker((s) => s.updateSettings);
  const setStreakStart = useTracker((s) => s.setStreakStart);
  const importState = useTracker((s) => s.importState);
  const eraseAll = useTracker((s) => s.eraseAll);
  const recalibrateClock = useTracker((s) => s.recalibrateClock);
  const showToast = useTracker((s) => s.showToast);
  const diagnostics = useTracker((s) => s.diagnostics);
  const cloudUser = useCloud((s) => s.user);
  const { canInstall, installed, promptInstall } = useInstallPrompt();

  const [startValue, setStartValue] = useState(() => toDateTimeLocal(data.startedAt));
  const [startError, setStartError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<TrackerState | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseText, setEraseText] = useState('');
  const [recalibrateOpen, setRecalibrateOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStartValue(toDateTimeLocal(data.startedAt));
    setStartError(null);
  }, [data.startedAt]);

  const diag = useMemo(() => diagnostics(), [diagnostics, now]);
  const behind = diag.offsetFromWall > 60_000;
  const parsedStart = fromDateTimeLocal(startValue);
  const startDirty = parsedStart !== null && Math.abs(parsedStart - data.startedAt) >= 45_000;

  const saveStart = () => {
    if (parsedStart === null) {
      setStartError('Please pick a valid date and time.');
      return;
    }
    const result = setStreakStart(parsedStart);
    if (!result.ok) {
      setStartError(result.error ?? 'Could not update the streak start.');
      return;
    }
    setStartError(null);
    showToast('Streak start updated.', { tone: 'success' });
  };

  const exportBackup = () => {
    const snapshot = { ...data, highWater: Math.max(data.highWater, now) };
    downloadTextFile(backupFileName(now), serializeBackup(snapshot, now));
    showToast('Backup downloaded. Keep it somewhere safe.', { tone: 'success' });
  };

  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    let text: string;
    try {
      text = await readFileAsText(file);
    } catch {
      showToast('Could not read that file. Please try again.', { tone: 'danger' });
      return;
    }
    const result = parseBackup(text, now);
    if (!result.ok) {
      showToast(result.error, { tone: 'danger' });
      return;
    }
    setPendingImport(result.state);
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    importState(pendingImport);
    setPendingImport(null);
    showToast('Backup restored. Welcome back.', { tone: 'success' });
  };

  const confirmErase = () => {
    eraseAll();
    setEraseOpen(false);
    setEraseText('');
    showToast(
      cloudUser
        ? 'All data erased from this device and your account. Other devices will clear on their next sync.'
        : 'All data erased from this device.',
    );
  };

  const install = async () => {
    const accepted = await promptInstall();
    if (accepted) showToast('Ironclad installed. Open it any time from your home screen or app list.', { tone: 'success' });
  };

  const importPreview = pendingImport
    ? {
        startedAt: pendingImport.startedAt,
        resets: pendingImport.relapses.length,
        entries: pendingImport.journal.length,
      }
    : null;

  return (
    <div className="view settings-view">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        subtitle="Make Ironclad yours — and keep your data safe."
      />

      <AuthPanel variant="settings" />

      <section className="card settings-card">
        <div className="settings-card-head">
          <h2 className="card-title">Profile & appearance</h2>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <div className="setting-label">Your name</div>
            <div className="setting-desc">Used for the greeting on your dashboard. Optional.</div>
          </div>
          <input
            className="input setting-input"
            value={data.settings.name}
            maxLength={40}
            placeholder="e.g. Alex"
            aria-label="Your name"
            onChange={(e) => updateSettings({ name: e.target.value })}
          />
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <div className="setting-label">Theme</div>
            <div className="setting-desc">Choose how Ironclad looks on this device.</div>
          </div>
          <div className="segmented" role="group" aria-label="Theme">
            {THEMES.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                className={`segment ${data.settings.theme === value ? 'is-selected' : ''}`}
                aria-pressed={data.settings.theme === value}
                onClick={() => updateSettings({ theme: value })}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card settings-card">
        <div className="settings-card-head">
          <h2 className="card-title">Streak start</h2>
          <p className="card-sub">Did you start before installing Ironclad? Set when your current streak really began and the timer will count from that moment.</p>
        </div>
        <div className="start-row">
          <label className="field start-field">
            <span className="field-label">Current streak started at</span>
            <input
              className="input"
              type="datetime-local"
              value={startValue}
              max={toDateTimeLocal(now)}
              onChange={(e) => {
                setStartValue(e.target.value);
                setStartError(null);
              }}
            />
          </label>
          <button type="button" className="btn btn-primary" onClick={saveStart} disabled={!startDirty}>
            Save start time
          </button>
        </div>
        {startError && <p className="form-error" role="alert">{startError}</p>}
        <p className="hint">
          This only changes the current streak. Past resets and your history stay exactly as they are. Currently running for{' '}
          <strong>{formatShort(Math.max(0, now - data.startedAt))}</strong>.
        </p>
      </section>

      <section className="card settings-card integrity-card">
        <div className="settings-card-head">
          <h2 className="card-title">Streak protection</h2>
          <p className="card-sub">Why your timer can't reset itself or run backwards — even if your device clock changes.</p>
        </div>

        <div className={`integrity-banner ${behind ? 'is-warning' : 'is-ok'}`}>
          <div className="integrity-banner-icon">
            {behind ? <TriangleAlert size={20} /> : <ShieldCheck size={20} />}
          </div>
          <div>
            <div className="integrity-banner-title">
              {behind ? 'Device clock is behind your protected time' : 'Clock protection is active'}
            </div>
            <div className="integrity-banner-text">
              {behind
                ? `Your device clock was moved backwards, so Ironclad is holding the protected time (${formatRemaining(diag.offsetFromWall)} ahead) to keep your streak from going backwards.`
                : 'Your timer only moves forward. Reloading, closing the tab, updates and clock changes cannot reset your streak.'}
            </div>
          </div>
        </div>

        <div className="diag-grid">
          <div className="diag-cell">
            <span className="diag-label">Protected time</span>
            <span className="diag-value">{formatDateTime(diag.effective)}</span>
          </div>
          <div className="diag-cell">
            <span className="diag-label">Device clock</span>
            <span className="diag-value">{formatDateTime(diag.wall)}</span>
          </div>
          <div className="diag-cell">
            <span className="diag-label">High-water mark</span>
            <span className="diag-value">{formatDateTime(diag.highWater)}</span>
          </div>
          <div className="diag-cell">
            <span className="diag-label">Rollbacks protected this session</span>
            <span className="diag-value">{diag.rollbacks}</span>
          </div>
        </div>

        <ul className="integrity-notes">
          <li><strong>Monotonic timer.</strong> Ironclad combines the device clock with a monotonic timer, so moving the clock backwards, freezing it or crossing timezones never makes the streak go backwards.</li>
          <li><strong>Triple-saved.</strong> Your state is saved with a rolling backup copy and an IndexedDB mirror. A corrupted save or cleared cache can be recovered.</li>
          <li><strong>Explicit resets only.</strong> Your streak changes only when you confirm a reset (and even that can be undone), or when you erase your data.</li>
        </ul>

        {behind && (
          <div className="integrity-repair">
            <p className="hint">
              Did you change your device clock by accident? You can manually recalibrate the timer to your device's current time.
              This is the only action that can move time backwards.
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRecalibrateOpen(true)}>
              <RefreshCcw size={15} /> Recalibrate to device time
            </button>
          </div>
        )}
      </section>

      <section className="card settings-card">
        <div className="settings-card-head">
          <h2 className="card-title">Install the app</h2>
          <p className="card-sub">Ironclad is a Progressive Web App: full-screen, offline-ready, and installs in seconds.</p>
        </div>
        <div className="setting-row">
          <div className="setting-info setting-info-icon">
            <span className="setting-icon"><Smartphone size={18} /></span>
            <div>
              <div className="setting-label">{installed ? 'Ironclad is installed' : 'Install on this device'}</div>
              <div className="setting-desc">
                {installed
                  ? 'You are running the installed app. It works offline and launches from your home screen or app list.'
                  : canInstall
                    ? 'Add Ironclad to your home screen or desktop for quick access — even without internet.'
                    : 'Open your browser menu and choose “Install app” or “Add to Home Screen” to install Ironclad.'}
              </div>
            </div>
          </div>
          {installed ? (
            <span className="pill pill-success">Installed</span>
          ) : canInstall ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={install}>
              <Download size={15} /> Install
            </button>
          ) : (
            <span className="pill pill-muted">Browser menu → Install</span>
          )}
        </div>
      </section>

      <section className="card settings-card">
        <div className="settings-card-head">
          <h2 className="card-title">Data & backup</h2>
          <p className="card-sub">
            {cloudUser
              ? 'Saved on this device and backed up to your account whenever you are online. You can still export a manual backup at any time.'
              : 'Everything lives on this device only — no account, no server, no tracking. Export a backup before clearing browser data or switching devices.'}
          </p>
        </div>
        <div className="data-actions">
          <button type="button" className="btn btn-primary" onClick={exportBackup}>
            <Download size={16} /> Export backup
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>
            <Upload size={16} /> Import backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void onPickFile(file);
            }}
          />
        </div>
        <div className="data-meta">
          <span><HardDrive size={14} /> {data.journal.length} {data.journal.length === 1 ? 'check-in' : 'check-ins'}</span>
          <span>{data.relapses.length} {data.relapses.length === 1 ? 'reset' : 'resets'} logged</span>
          <span>Started tracking {formatFullDate(data.createdAt)}</span>
        </div>
        <p className="hint">
          <Info size={13} /> Backups contain your streak, history, journal and settings as a single JSON file. Importing a backup
          replaces the data on this device. Protected time is never rolled back by an import.
        </p>
      </section>

      <section className="card settings-card danger-card">
        <div className="settings-card-head">
          <h2 className="card-title">Danger zone</h2>
          <p className="card-sub">
            {cloudUser
              ? 'This deletes your streak, history, journal and settings from this device and from your account. It cannot be undone.'
              : 'This deletes your streak, history, journal and settings from this device. It cannot be undone.'}
          </p>
        </div>
        <button type="button" className="btn btn-danger" onClick={() => setEraseOpen(true)}>
          <Trash2 size={16} /> Erase everything
        </button>
      </section>

      {/* Restore backup confirmation */}
      <Modal
        open={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        title="Restore this backup?"
        size="sm"
      >
        {importPreview && (
          <div className="reset-body">
            <p className="reset-lead">This replaces everything currently on this device with the backup's data.</p>
            <dl className="summary-list">
              <div><dt>Streak started</dt><dd>{formatFullDate(importPreview.startedAt)}</dd></div>
              <div><dt>Resets logged</dt><dd>{importPreview.resets}</dd></div>
              <div><dt>Journal check-ins</dt><dd>{importPreview.entries}</dd></div>
            </dl>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setPendingImport(null)}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={confirmImport}>Restore backup</button>
        </div>
      </Modal>

      {/* Recalibrate clock confirmation */}
      <Modal open={recalibrateOpen} onClose={() => setRecalibrateOpen(false)} title="Recalibrate clock?" size="sm">
        <div className="reset-body">
          <p className="reset-lead">This moves the timer to match your device's current clock.</p>
          <p className="reset-note">
            Right now your protected time is about <strong>{formatRemaining(Math.max(0, diag.offsetFromWall))}</strong> ahead of your
            device clock. Recalibrating can move your displayed streak length backwards and should only be used if your device clock
            was wrong. Your start date and history are not changed.
          </p>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setRecalibrateOpen(false)}>Cancel</button>
          <button
            type="button"
            className="btn btn-danger-solid"
            onClick={() => {
              recalibrateClock();
              setRecalibrateOpen(false);
              showToast('Clock recalibrated to your device time.', { tone: 'success' });
            }}
          >
            <RefreshCcw size={15} /> Recalibrate
          </button>
        </div>
      </Modal>

      {/* Erase confirmation */}
      <Modal open={eraseOpen} onClose={() => setEraseOpen(false)} title="Erase everything?" size="sm">
        <div className="reset-body">
          <div className="reset-icon reset-icon-danger"><TriangleAlert size={22} /></div>
          <p className="reset-lead">
            {cloudUser
              ? 'This permanently deletes your streak, history, journal and settings from this device and from your synced account.'
              : 'This permanently deletes your streak, history, journal and settings from this device.'}
          </p>
          <p className="reset-note">
            {cloudUser
              ? 'Other devices signed in to your account will be cleared on their next sync. '
              : ''}
            If you might want your data later, export a backup first. Type <strong>ERASE</strong> below to confirm.
          </p>
          <label className="field">
            <span className="field-label">Type ERASE to confirm</span>
            <input
              className="input"
              value={eraseText}
              onChange={(e) => setEraseText(e.target.value)}
              placeholder="ERASE"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setEraseOpen(false)}>Cancel</button>
          <button type="button" className="btn btn-danger-solid" disabled={eraseText.trim().toUpperCase() !== 'ERASE'} onClick={confirmErase}>
            <Trash2 size={15} /> Erase everything
          </button>
        </div>
      </Modal>
    </div>
  );
}
