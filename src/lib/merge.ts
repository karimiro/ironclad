import { SCHEMA_VERSION, sanitizeState } from './model';
import type { JournalEntry, Relapse, TrackerState } from './types';

/**
 * Pure merge rules for syncing two copies of a tracker (for example this
 * device and the cloud copy).
 *
 * Invariants:
 * - Protected time (highWater) only ever goes up: max(a.highWater, b.highWater).
 * - Journal entries and resets are unioned, so nothing logged on one device is
 *   silently lost when another device syncs.
 * - A newer "Erase everything" (wipedAt) supersedes older history, so stale
 *   devices cannot resurrect erased data. Entries created after the wipe are
 *   still kept.
 * - A state that has never been used (fresh browser) adopts the other copy
 *   instead of overriding its settings with empty defaults.
 */

function pickDominant(a: TrackerState, b: TrackerState): TrackerState {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  if (a.highWater !== b.highWater) return a.highWater > b.highWater ? a : b;
  return a;
}

/** A brand-new state with no streak, no entries and no wipe marker. */
export function isPristineState(state: TrackerState): boolean {
  return !state.onboarded && state.wipedAt === 0 && state.relapses.length === 0 && state.journal.length === 0;
}

/** Content signature — changes only when tracker content changes, not on timer ticks. */
export function contentSignature(state: TrackerState): string {
  const relapses = [...state.relapses].sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
  const journal = [...state.journal].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
  return JSON.stringify([
    state.startedAt,
    state.wipedAt,
    state.onboarded,
    state.settings,
    state.reasons,
    relapses,
    journal,
  ]);
}

/** Full fingerprint including timestamps and the protected-time guard. */
export function stateFingerprint(state: TrackerState): string {
  return `${contentSignature(state)}|${state.highWater}|${state.updatedAt}|${state.createdAt}|${state.version}`;
}

export function statesEqual(a: TrackerState, b: TrackerState): boolean {
  return stateFingerprint(a) === stateFingerprint(b);
}

function mergeRelapses(lists: { items: Relapse[] }[]): Relapse[] {
  const byId = new Map<string, Relapse>();
  for (const { items } of lists) {
    for (const r of items) {
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
  }
  return Array.from(byId.values()).sort((x, y) => x.at - y.at);
}

function mergeJournal(lists: { items: JournalEntry[] }[]): JournalEntry[] {
  const byDate = new Map<string, JournalEntry>();
  for (const { items } of lists) {
    for (const e of items) {
      const prev = byDate.get(e.date);
      if (!prev || e.updatedAt >= prev.updatedAt) byDate.set(e.date, e);
    }
  }
  return Array.from(byDate.values()).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
}

interface AssembleInput {
  /** State whose settings, reasons and name win. */
  lead: TrackerState;
  startedAt: number;
  relapses: Relapse[];
  journal: JournalEntry[];
  highWater: number;
  wipedAt: number;
  onboarded: boolean;
  createdAt: number;
  updatedAt: number;
}

function assemble(input: AssembleInput): TrackerState {
  const raw = {
    version: SCHEMA_VERSION,
    startedAt: input.startedAt,
    highWater: Math.max(input.highWater, input.lead.highWater, input.startedAt),
    wipedAt: input.wipedAt,
    onboarded: input.onboarded,
    relapses: input.relapses,
    journal: input.journal,
    reasons: input.lead.reasons,
    settings: input.lead.settings,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
  return sanitizeState(raw) ?? input.lead;
}

/**
 * Merges two copies of tracker state. Symmetric apart from tie-breaks, which
 * prefer `b` (the incoming/cloud copy) for equal timestamps.
 */
export function mergeTrackerStates(a: TrackerState, b: TrackerState): TrackerState {
  const aPristine = isPristineState(a);
  const bPristine = isPristineState(b);
  if (aPristine && bPristine) return b.updatedAt >= a.updatedAt ? pickDominant(b, a) : pickDominant(a, b);
  if (aPristine) return b;
  if (bPristine) return a;

  const aWipe = a.wipedAt || 0;
  const bWipe = b.wipedAt || 0;
  const highWater = Math.max(a.highWater, b.highWater);
  const updatedAt = Math.max(a.updatedAt, b.updatedAt);
  const lead = b.updatedAt >= a.updatedAt ? b : a;
  const trail = lead === b ? a : b;

  if (aWipe !== bWipe) {
    // The state that was erased most recently wins; only entries created or
    // edited after that wipe survive from the other side.
    const wiped = aWipe > bWipe ? a : b;
    const older = wiped === a ? b : a;
    const cutoff = wiped.wipedAt;

    const relapses = mergeRelapses([
      { items: older.relapses.filter((r) => r.at > cutoff) },
      { items: wiped.relapses },
    ]);
    const journal = mergeJournal([
      { items: older.journal.filter((e) => e.updatedAt > cutoff || e.createdAt > cutoff) },
      { items: wiped.journal },
    ]);
    return assemble({
      lead,
      // The erased copy defines the new starting point. A reset logged on the
      // stale device after the wipe still moves the start forward (sanitize
      // clamps startedAt to the latest reset), but the pre-wipe streak cannot
      // come back.
      startedAt: wiped.startedAt,
      relapses,
      journal,
      highWater,
      wipedAt: cutoff,
      onboarded: wiped.onboarded,
      createdAt: Math.min(wiped.createdAt, updatedAt),
      updatedAt,
    });
  }

  const relapses = mergeRelapses([{ items: trail.relapses }, { items: lead.relapses }]);
  const journal = mergeJournal([{ items: trail.journal }, { items: lead.journal }]);
  return assemble({
    lead,
    startedAt: lead.startedAt,
    relapses,
    journal,
    highWater,
    wipedAt: Math.max(aWipe, bWipe),
    onboarded: a.onboarded || b.onboarded,
    createdAt: Math.min(a.createdAt, b.createdAt),
    updatedAt,
  });
}
