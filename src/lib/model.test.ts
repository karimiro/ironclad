import { describe, expect, it } from 'vitest';
import {
  applyRelapse,
  completeOnboarding,
  createInitialState,
  deleteJournal,
  sanitizeState,
  setReasons,
  setStreakStart,
  undoLastRelapse,
  updateSettings,
  upsertJournal,
} from './model';
import { DEFAULT_REASONS } from './content';

const T0 = 1_760_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('tracker model', () => {
  it('creates a fresh state with sensible defaults', () => {
    const s = createInitialState(T0);
    expect(s.startedAt).toBe(T0);
    expect(s.highWater).toBe(T0);
    expect(s.onboarded).toBe(false);
    expect(s.relapses).toEqual([]);
    expect(s.journal).toEqual([]);
    expect(s.reasons).toEqual(DEFAULT_REASONS);
    expect(s.settings).toEqual({ theme: 'dark', name: '' });
  });

  it('only clamps onboarding start into the past and marks onboarding complete', () => {
    const s = createInitialState(T0);
    const past = completeOnboarding(s, T0 + HOUR, T0 - 2 * DAY);
    expect(past.startedAt).toBe(T0 - 2 * DAY);
    expect(past.onboarded).toBe(true);

    const future = completeOnboarding(s, T0, T0 + DAY);
    expect(future.startedAt).toBe(T0); // clamped to now
    expect(future.onboarded).toBe(true);
  });

  it('records a relapse, resets the current streak and preserves the finished streak length', () => {
    let s = createInitialState(T0);
    const now = T0 + 3 * DAY;
    s = applyRelapse(s, now, { trigger: 'Stress', note: '  late night  ' });
    expect(s.startedAt).toBe(now);
    expect(s.relapses).toHaveLength(1);
    expect(s.relapses[0].durationMs).toBe(3 * DAY);
    expect(s.relapses[0].trigger).toBe('Stress');
    expect(s.relapses[0].note).toBe('late night');

    const next = now + 5 * DAY;
    s = applyRelapse(s, next);
    expect(s.relapses).toHaveLength(2);
    expect(s.relapses[1].durationMs).toBe(5 * DAY);
    expect(s.startedAt).toBe(next);
  });

  it('never lets a relapse go backwards in time even if the caller passes an older timestamp', () => {
    const s = createInitialState(T0);
    const next = applyRelapse(s, T0 - HOUR);
    expect(next.startedAt).toBe(T0);
    expect(next.relapses[0].at).toBe(T0);
    expect(next.relapses[0].durationMs).toBe(0);
  });

  it('undoes the most recent reset and restores the streak that ended with it', () => {
    let s = createInitialState(T0);
    s = applyRelapse(s, T0 + 3 * DAY, { trigger: 'Boredom' });
    const undone = undoLastRelapse(s, T0 + 3 * DAY + 5000);
    expect(undone.relapses).toHaveLength(0);
    expect(undone.startedAt).toBe(T0);

    // A second undo with nothing to undo is a no-op.
    expect(undoLastRelapse(undone, T0 + 4 * DAY)).toBe(undone);
  });

  it('undoes only the latest reset in a multi-relapse history', () => {
    let s = createInitialState(T0);
    s = applyRelapse(s, T0 + 2 * DAY);
    s = applyRelapse(s, T0 + 5 * DAY);
    const undone = undoLastRelapse(s, T0 + 6 * DAY);
    expect(undone.relapses).toHaveLength(1);
    expect(undone.startedAt).toBe(T0 + 2 * DAY); // restored to the first reset time
  });

  describe('setStreakStart', () => {
    it('rejects future start times', () => {
      const s = createInitialState(T0);
      const res = setStreakStart(s, T0 + DAY, T0);
      expect(res.ok).toBe(false);
    });

    it('rejects start times before the most recent reset', () => {
      let s = createInitialState(T0);
      s = applyRelapse(s, T0 + 3 * DAY);
      const res = setStreakStart(s, T0 + DAY, T0 + 4 * DAY);
      expect(res.ok).toBe(false);
    });

    it('accepts a valid earlier start time', () => {
      const s = createInitialState(T0);
      const res = setStreakStart(s, T0 - 5 * DAY, T0);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.state.startedAt).toBe(T0 - 5 * DAY);
        expect(res.state.highWater).toBeGreaterThanOrEqual(T0);
      }
    });

    it('accepts the exact time of the last reset', () => {
      let s = createInitialState(T0);
      s = applyRelapse(s, T0 + 3 * DAY);
      const res = setStreakStart(s, T0 + 3 * DAY, T0 + 4 * DAY);
      expect(res.ok).toBe(true);
    });
  });

  describe('journal', () => {
    it('inserts then updates a single entry per calendar day', () => {
      let s = createInitialState(T0);
      s = upsertJournal(s, T0, { date: '2026-03-01', mood: 4, urge: 3, triggers: ['Stress', 'Nope'], note: '  hello ' });
      expect(s.journal).toHaveLength(1);
      expect(s.journal[0]).toMatchObject({ date: '2026-03-01', mood: 4, urge: 3, triggers: ['Stress'], note: '  hello' });

      s = upsertJournal(s, T0 + 1000, { date: '2026-03-01', mood: 99, urge: -5, triggers: [], note: 'updated' });
      expect(s.journal).toHaveLength(1);
      expect(s.journal[0]).toMatchObject({ mood: 5, urge: 0, note: 'updated' });
      expect(s.journal[0].createdAt).toBe(T0);
    });

    it('ignores invalid dates and deletes by id', () => {
      let s = createInitialState(T0);
      s = upsertJournal(s, T0, { date: '2026-02-31', mood: 3, urge: 1, triggers: [], note: '' });
      expect(s.journal).toHaveLength(0);

      s = upsertJournal(s, T0, { date: '2026-03-01', mood: 3, urge: 1, triggers: [], note: '' });
      const id = s.journal[0].id;
      const same = deleteJournal(s, T0, 'missing');
      expect(same).toBe(s);
      s = deleteJournal(s, T0 + 10, id);
      expect(s.journal).toHaveLength(0);
    });
  });

  it('updates reasons and settings safely', () => {
    let s = createInitialState(T0);
    s = setReasons(s, T0 + 1, ['  One  ', '', 'Two']);
    expect(s.reasons).toEqual(['  One  ', '', 'Two']);

    s = updateSettings(s, T0 + 2, { theme: 'light', name: 'Alex' });
    expect(s.settings).toEqual({ theme: 'light', name: 'Alex' });

    s = updateSettings(s, T0 + 3, { theme: 'neon' as never });
    expect(s.settings.theme).toBe('dark');
  });
});

describe('sanitizeState', () => {
  it('rejects garbage and newer schema versions', () => {
    expect(sanitizeState(null)).toBeNull();
    expect(sanitizeState('hello')).toBeNull();
    expect(sanitizeState({})).toBeNull();
    expect(sanitizeState({ version: 99, startedAt: T0 })).toBeNull();
    expect(sanitizeState({ startedAt: Number.NaN })).toBeNull();
  });

  it('repairs inconsistent relapse durations so history can never exceed real time', () => {
    const raw = {
      version: 1,
      startedAt: T0 + 10 * DAY,
      highWater: 0,
      onboarded: true,
      relapses: [
        { id: 'b', at: T0 + 10 * DAY, durationMs: 999 * DAY },
        { id: 'a', at: T0 + 3 * DAY, durationMs: 2 * DAY },
      ],
      journal: [],
      reasons: [],
      settings: {},
      createdAt: T0,
    };
    const s = sanitizeState(raw)!;
    expect(s).not.toBeNull();
    expect(s.relapses.map((r) => r.id)).toEqual(['a', 'b']); // sorted chronologically
    expect(s.relapses[0].durationMs).toBe(2 * DAY);
    expect(s.relapses[1].durationMs).toBe(7 * DAY); // clamped to gap since previous reset
    expect(s.startedAt).toBe(T0 + 10 * DAY);
    expect(s.highWater).toBe(T0 + 10 * DAY);
    expect(s.settings).toEqual({ theme: 'dark', name: '' });
    expect(s.reasons).toEqual([]);
  });

  it('keeps the latest journal entry per date and clamps invalid values', () => {
    const s = sanitizeState({
      startedAt: T0,
      onboarded: true,
      journal: [
        { id: '1', date: '2026-03-01', mood: 9, urge: 99, triggers: ['Stress', 'Stress', 'Hacked'], note: 'old', updatedAt: 1 },
        { id: '2', date: '2026-03-01', mood: 2, urge: 4, triggers: ['Late night'], note: 'new', updatedAt: 5 },
        { id: '3', date: 'not-a-date', mood: 3, urge: 1, triggers: [], note: '' },
      ],
      reasons: ['a', 42, '  ', 'b'],
      settings: { theme: 'light', name: 'Sam' },
    })!;
    expect(s.journal).toHaveLength(1);
    expect(s.journal[0]).toMatchObject({ id: '2', mood: 2, urge: 4, triggers: ['Late night'], note: 'new' });
    expect(s.reasons).toEqual(['a', 'b']);
    expect(s.settings).toEqual({ theme: 'light', name: 'Sam' });
  });
});
