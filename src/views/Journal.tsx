import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Flame, Pencil, Save, Trash2 } from 'lucide-react';
import { useTracker } from '../store';
import { PageHeader } from '../components/PageHeader';
import { MOODS, TRIGGERS, moodMeta, urgeColor, urgeLabel, urgeLevel } from '../lib/content';
import { addDaysKey, formatDayKey, relativeDayLabel, todayKey } from '../lib/dates';
import { JOURNAL_NOTE_MAX } from '../lib/model';

function checkInStreak(dates: Set<string>, today: string): number {
  let cursor = dates.has(today) ? today : addDaysKey(today, -1);
  let count = 0;
  while (dates.has(cursor)) {
    count += 1;
    cursor = addDaysKey(cursor, -1);
  }
  return count;
}

export function Journal() {
  const data = useTracker((s) => s.data);
  const now = useTracker((s) => s.now);
  const saveJournal = useTracker((s) => s.saveJournal);
  const removeJournal = useTracker((s) => s.removeJournal);
  const showToast = useTracker((s) => s.showToast);

  const today = todayKey(now);
  const [date, setDate] = useState(today);
  const [mood, setMood] = useState<number | null>(null);
  const [urge, setUrge] = useState(0);
  const [triggers, setTriggers] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const entry = data.journal.find((e) => e.date === date);
  const recent = useMemo(() => [...data.journal].sort((a, b) => (a.date < b.date ? 1 : -1)), [data.journal]);
  const streak = useMemo(() => checkInStreak(new Set(data.journal.map((e) => e.date)), today), [data.journal, today]);

  // Load the selected day's entry into the form whenever the day changes.
  useEffect(() => {
    const existing = useTracker.getState().data.journal.find((e) => e.date === date);
    setMood(existing?.mood ?? null);
    setUrge(existing?.urge ?? 0);
    setTriggers(existing?.triggers ?? []);
    setNote(existing?.note ?? '');
    setError(null);
    setConfirmDelete(null);
  }, [date]);

  const toggleTrigger = (t: string) => {
    setTriggers((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const submit = () => {
    if (mood === null) {
      setError('Pick a mood first — it takes one tap.');
      return;
    }
    const wasExisting = Boolean(entry);
    saveJournal({ date, mood, urge, triggers, note });
    setError(null);
    showToast(wasExisting ? 'Check-in updated.' : 'Check-in saved. Nice work showing up for yourself.', { tone: 'success' });
  };

  const deleteEntry = (id: string) => {
    removeJournal(id);
    setConfirmDelete(null);
    if (entry?.id === id) {
      setMood(null);
      setUrge(0);
      setTriggers([]);
      setNote('');
    }
    showToast('Check-in deleted.');
  };

  const editFromList = (day: string) => {
    setDate(day);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="view">
      <PageHeader
        eyebrow="Check in"
        title="Journal"
        subtitle="Notice your patterns, celebrate your wins. One check-in a day is enough."
        actions={
          streak > 0 ? (
            <span className="pill pill-success pill-lg">
              <Flame size={14} /> {streak}-day check-in streak
            </span>
          ) : undefined
        }
      />

      <div className="journal-grid">
        <section className="card journal-form-card" aria-label="Check-in form">
          <div className="card-head">
            <div>
              <h2 className="card-title">{entry ? 'Edit check-in' : 'New check-in'}</h2>
              <p className="card-sub">{entry ? `Last updated for ${formatDayKey(date)}` : 'Takes less than a minute.'}</p>
            </div>
            <label className="date-field">
              <CalendarDays size={15} />
              <span className="sr-only">Check-in date</span>
              <input
                type="date"
                className="date-input"
                value={date}
                max={today}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
              />
            </label>
          </div>

          <div className="field">
            <span className="field-label">How are you feeling?</span>
            <div className="mood-grid" role="group" aria-label="Mood">
              {MOODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={`mood-option ${mood === m.value ? 'is-selected' : ''}`}
                  aria-pressed={mood === m.value}
                  onClick={() => {
                    setMood(m.value);
                    setError(null);
                  }}
                >
                  <span className="mood-emoji" aria-hidden="true">{m.emoji}</span>
                  <span className="mood-label">{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <div className="field-row">
              <label className="field-label" htmlFor="urge-slider">Urge level</label>
              <span className={`urge-readout urge-${urgeLevel(urge)}`}>
                <span className="urge-dot" style={{ background: urgeColor(urge) }} />
                {urge}/10 · {urgeLabel(urge)}
              </span>
            </div>
            <input
              id="urge-slider"
              className="range"
              type="range"
              min={0}
              max={10}
              step={1}
              value={urge}
              onChange={(e) => setUrge(Number(e.target.value))}
              style={{ ['--urge-color' as string]: urgeColor(urge), ['--pct' as string]: `${urge * 10}%` }}
            />
            <div className="range-scale" aria-hidden="true">
              <span>None</span>
              <span>Mild</span>
              <span>Strong</span>
              <span>Extreme</span>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Any triggers today? <span className="optional">optional</span></span>
            <div className="chip-row">
              {TRIGGERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`chip ${triggers.includes(t) ? 'is-selected' : ''}`}
                  aria-pressed={triggers.includes(t)}
                  onClick={() => toggleTrigger(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span className="field-label">Notes <span className="optional">optional</span></span>
            <textarea
              className="input"
              rows={4}
              maxLength={JOURNAL_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What's on your mind? What helped today? What will you do differently tomorrow?"
            />
            <span className="hint hint-right">{note.length}/{JOURNAL_NOTE_MAX}</span>
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="form-actions">
            <button type="button" className="btn btn-primary" onClick={submit}>
              {entry ? <Check size={17} /> : <Save size={17} />}
              {entry ? 'Update check-in' : 'Save check-in'}
            </button>
            {entry && (
              <button
                type="button"
                className={`btn ${confirmDelete === entry.id ? 'btn-danger-solid' : 'btn-ghost'}`}
                onClick={() => {
                  if (confirmDelete === entry.id) deleteEntry(entry.id);
                  else setConfirmDelete(entry.id);
                }}
              >
                <Trash2 size={16} />
                {confirmDelete === entry.id ? 'Tap again to delete' : 'Delete'}
              </button>
            )}
          </div>
        </section>

        <section className="journal-list" aria-label="Past check-ins">
          <div className="section-head">
            <h2 className="section-title">Recent check-ins</h2>
            <span className="section-count">{recent.length} total</span>
          </div>

          {recent.length === 0 ? (
            <div className="card empty">
              <div className="empty-icon"><CalendarDays size={24} /></div>
              <h3 className="empty-title">No check-ins yet</h3>
              <p className="empty-text">Your first entry takes 30 seconds and helps you spot what drives urges — and what keeps them away.</p>
            </div>
          ) : (
            <div className="entries">
              {recent.map((e) => {
                const meta = moodMeta(e.mood);
                return (
                  <article className={`card entry ${e.date === date ? 'is-active' : ''}`} key={e.id}>
                    <div className="entry-top">
                      <div className="entry-date">
                        <span className="entry-emoji" aria-hidden="true">{meta.emoji}</span>
                        <div>
                          <div className="entry-day">{relativeDayLabel(e.date, today)}</div>
                          <div className="entry-sub">{formatDayKey(e.date)} · {meta.label}</div>
                        </div>
                      </div>
                      <div className="entry-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => editFromList(e.date)}
                          aria-label={`Edit check-in for ${formatDayKey(e.date)}`}
                          title="Edit"
                        >
                          <Pencil size={15} />
                        </button>
                        {confirmDelete === e.id ? (
                          <button type="button" className="btn btn-danger-solid btn-sm" onClick={() => deleteEntry(e.id)}>
                            Delete?
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            onClick={() => setConfirmDelete(e.id)}
                            aria-label={`Delete check-in for ${formatDayKey(e.date)}`}
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="entry-meta">
                      <span className={`pill urge-pill urge-${urgeLevel(e.urge)}`}>Urge {e.urge}/10 · {urgeLabel(e.urge)}</span>
                      {e.triggers.map((t) => (
                        <span className="pill pill-muted" key={t}>{t}</span>
                      ))}
                    </div>

                    {e.note && <p className="entry-note">{e.note}</p>}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
