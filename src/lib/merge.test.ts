import { describe, expect, it } from 'vitest';
import {
  applyRelapse,
  completeOnboarding,
  createInitialState,
  updateSettings,
  upsertJournal,
} from './model';
import {
  contentSignature,
  isPristineState,
  mergeTrackerStates,
  stateFingerprint,
  statesEqual,
} from './merge';
import type { TrackerState } from './types';

const T0 = 1_760_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** An onboarded state with a name so it is never mistaken for pristine. */
function onboarded(now = T0, name = 'Alex'): TrackerState {
  const base = createInitialState(now);
  return updateSettings(completeOnboarding(base, now, now - 2 * DAY), now, { name });
}

function journal(state: TrackerState, now: number, date: string, note: string): TrackerState {
  return upsertJournal(state, now, { date, mood: 4, urge: 3, triggers: [], note });
}

describe('cloud merge', () => {
  it('treats a brand-new state as pristine and wipes as non-pristine', () => {
    expect(isPristineState(createInitialState(T0))).toBe(true);
    expect(isPristineState(createInitialState(T0, T0 + HOUR))).toBe(false);
    expect(isPristineState(onboarded())).toBe(false);
  });

  it('lets a fresh device adopt the account copy instead of overwriting it', () => {
    const remote = journal(onboarded(), T0 + HOUR, '2026-01-01', 'Cloud note');
    const pristine = createInitialState(T0 + 5 * HOUR);

    const mergedd = mergeTrackerStates(pristine, remote);
    expect(mergedd.settings.name).toBe('Alex');
    expect(mergedd.journal).toHaveLength(1);
    expect(mergedd.onboarded).toBe(true);

    // Same result if the pristine copy is the cloud side.
    const mirrored = mergeTrackerStates(remote, pristine);
    expect(mirrored.settings.name).toBe('Alex');
    expect(mirrored.journal).toHaveLength(1);
  });

  it('unions journal entries and resets logged on two devices', () => {
    const phone = journal(onboarded(T0), T0 + HOUR, '2026-01-01', 'From phone');
    const laptop = journal(onboarded(T0 + 1000), T0 + 2 * HOUR, '2026-01-02', 'From laptop');
    const laptopWithReset = applyRelapse(laptop, T0 + 3 * HOUR, { trigger: 'Stress' });

    const merged = mergeTrackerStates(phone, laptopWithReset);
    expect(merged.journal.map((e) => e.note).sort()).toEqual(['From laptop', 'From phone']);
    expect(merged.relapses).toHaveLength(1);
    expect(merged.relapses[0].trigger).toBe('Stress');
  });

  it('keeps the newest edit for the same journal day', () => {
    const older = journal(onboarded(T0), T0 + HOUR, '2026-01-01', 'First draft');
    const newer = journal(onboarded(T0), T0 + 2 * HOUR, '2026-01-01', 'Final text');

    const merged = mergeTrackerStates(older, newer);
    expect(merged.journal).toHaveLength(1);
    expect(merged.journal[0].note).toBe('Final text');
  });

  it('never lowers the protected high-water mark', () => {
    const behind = onboarded(T0);
    const ahead: TrackerState = { ...behind, highWater: T0 + 10 * HOUR, updatedAt: T0 + 10 * HOUR };

    const merged = mergeTrackerStates(behind, ahead);
    expect(merged.highWater).toBe(T0 + 10 * HOUR);

    const reversed = mergeTrackerStates(ahead, behind);
    expect(reversed.highWater).toBe(T0 + 10 * HOUR);
  });

  it('takes settings and reasons from the copy updated most recently', () => {
    const oldSettings = updateSettings(onboarded(T0, 'Old Name'), T0 + HOUR, { theme: 'dark' });
    const newSettings = updateSettings(onboarded(T0, 'New Name'), T0 + 5 * HOUR, { theme: 'light' });

    expect(mergeTrackerStates(oldSettings, newSettings).settings).toEqual({ theme: 'light', name: 'New Name' });
    expect(mergeTrackerStates(newSettings, oldSettings).settings).toEqual({ theme: 'light', name: 'New Name' });
  });

  it('lets a newer erase supersede stale history, but keeps entries created after the wipe', () => {
    const stale = journal(onboarded(T0), T0 + HOUR, '2026-01-01', 'Old entry');
    const wipeAt = T0 + 2 * DAY;
    const erased = createInitialState(wipeAt, wipeAt);
    const freshOnErased = journal(erased, wipeAt + HOUR, '2026-01-05', 'After erase');

    const merged = mergeTrackerStates(freshOnErased, stale);
    expect(merged.wipedAt).toBe(wipeAt);
    expect(merged.journal.map((e) => e.note)).toEqual(['After erase']);
    expect(merged.relapses).toEqual([]);
    expect(merged.startedAt).toBe(wipeAt);

    // Order of arguments must not change the outcome.
    const mirrored = mergeTrackerStates(stale, freshOnErased);
    expect(mirrored.wipedAt).toBe(wipeAt);
    expect(mirrored.journal.map((e) => e.note)).toEqual(['After erase']);
  });

  it('does not resurrect a pre-wipe reset from a stale device', () => {
    const stale = applyRelapse(onboarded(T0), T0 + HOUR, { trigger: 'Boredom' });
    const wipeAt = T0 + 2 * DAY;
    const erased = createInitialState(wipeAt, wipeAt);

    const merged = mergeTrackerStates(erased, stale);
    expect(merged.wipedAt).toBe(wipeAt);
    expect(merged.relapses).toHaveLength(0);
    expect(merged.startedAt).toBe(wipeAt);
  });

  it('merges journal entries written on a stale device after the wipe', () => {
    const stale = journal(onboarded(T0), T0 + HOUR, '2026-01-01', 'Old entry');
    const wipeAt = T0 + 2 * DAY;
    const erased = createInitialState(wipeAt, wipeAt);
    const staleWithPostWipeEntry = journal({ ...stale, updatedAt: wipeAt + HOUR }, wipeAt + HOUR, '2026-01-05', 'Late entry');

    const merged = mergeTrackerStates(erased, staleWithPostWipeEntry);
    expect(merged.journal.map((e) => e.note)).toEqual(['Late entry']);
    expect(merged.startedAt).toBe(wipeAt);
  });

  it('is deterministic and does not mutate its inputs', () => {
    const a = journal(onboarded(T0), T0 + HOUR, '2026-01-01', 'A');
    const b = journal(applyRelapse(onboarded(T0 + 500), T0 + HOUR), T0 + 2 * HOUR, '2026-01-02', 'B');
    const aBefore = JSON.stringify(a);
    const bBefore = JSON.stringify(b);

    const first = mergeTrackerStates(a, b);
    const second = mergeTrackerStates(a, b);
    expect(statesEqual(first, second)).toBe(true);
    expect(JSON.stringify(a)).toBe(aBefore);
    expect(JSON.stringify(b)).toBe(bBefore);
  });

  it('contentSignature ignores timer ticks on highWater', () => {
    const state = onboarded();
    const ticked: TrackerState = { ...state, highWater: state.highWater + 5 * HOUR };
    expect(contentSignature(ticked)).toBe(contentSignature(state));
    expect(stateFingerprint(ticked)).not.toBe(stateFingerprint(state));

    const edited = journal(state, T0 + HOUR, '2026-01-01', 'New');
    expect(contentSignature(edited)).not.toBe(contentSignature(state));
  });
});
