import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Modal } from './Modal';
import { useTracker } from '../store';
import { TRIGGERS } from '../lib/content';
import { formatShort } from '../lib/streak';

interface ResetModalProps {
  open: boolean;
  onClose: () => void;
}

export function ResetModal({ open, onClose }: ResetModalProps) {
  const now = useTracker((s) => s.now);
  const startedAt = useTracker((s) => s.data.startedAt);
  const relapse = useTracker((s) => s.relapse);
  const [trigger, setTrigger] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const elapsed = Math.max(0, now - startedAt);

  const close = () => {
    setTrigger(null);
    setNote('');
    onClose();
  };

  const confirm = () => {
    relapse({ trigger: trigger ?? undefined, note });
    setTrigger(null);
    setNote('');
    onClose();
    const store = useTracker.getState();
    store.showToast('Reset logged. A new streak starts now — be kind to yourself.', {
      actionLabel: 'Undo',
      onAction: () => useTracker.getState().undoLastRelapse(),
    });
  };

  return (
    <Modal open={open} onClose={close} title="Log a reset" size="sm">
      <div className="reset-body">
        <div className="reset-icon"><RotateCcw size={22} /></div>
        <p className="reset-lead">
          This ends your current <strong>{formatShort(elapsed)}</strong> streak and starts a new one from zero.
        </p>
        <p className="reset-note">
          Your <strong>{formatShort(elapsed)}</strong> streak is saved to your history, so your progress isn't lost. A slip is a
          data point, not a failure.
        </p>

        <div className="field">
          <span className="field-label">What triggered it? <span className="optional">optional</span></span>
          <div className="chip-row">
            {TRIGGERS.map((t) => (
              <button
                key={t}
                type="button"
                className={`chip ${trigger === t ? 'is-selected' : ''}`}
                aria-pressed={trigger === t}
                onClick={() => setTrigger(trigger === t ? null : t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Anything worth remembering? <span className="optional">optional</span></span>
          <textarea
            className="input"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What happened right before? What would you do differently next time?"
          />
        </label>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
        <button type="button" className="btn btn-danger-solid" onClick={confirm}>
          <RotateCcw size={16} /> Reset my streak
        </button>
      </div>
    </Modal>
  );
}
