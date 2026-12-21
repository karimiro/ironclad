import type { JournalEntry, Relapse, Settings, Theme, TrackerState } from './types';
import { DEFAULT_REASONS, TRIGGERS } from './content';
import { isValidDayKey } from './dates';

export const SCHEMA_VERSION = 1;
export const JOURNAL_NOTE_MAX = 2000;
export const REASONS_MAX = 12;
export const REASON_MAX = 200;

export function makeId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function createInitialState(now: number, wipedAt = 0): TrackerState {
  const wipe = isNum(wipedAt) && wipedAt > 0 ? wipedAt : 0;
  return {
    version: SCHEMA_VERSION,
    startedAt: now,
    highWater: Math.max(now, wipe),
    wipedAt: wipe,
    onboarded: false,
    relapses: [],
    journal: [],
    reasons: [...DEFAULT_REASONS],
    settings: { theme: 'dark', name: '' },
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Structural sanitizer used when loading persisted data or importing a backup.
 * Returns null when the input cannot be salvaged as tracker state.
 */
export function sanitizeState(input: unknown): TrackerState | null {
  if (!isObj(input)) return null;
  if (isNum(input.version) && input.version > SCHEMA_VERSION) return null;
  if (!isNum(input.startedAt) || input.startedAt <= 0) return null;

  // --- relapses ---
  const relapses: Relapse[] = [];
  if (Array.isArray(input.relapses)) {
    for (const raw of input.relapses) {
      if (!isObj(raw) || !isNum(raw.at) || raw.at <= 0) continue;
      relapses.push({
        id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
        at: raw.at,
        durationMs: isNum(raw.durationMs) && raw.durationMs > 0 ? raw.durationMs : 0,
        trigger: str(raw.trigger, 60) || undefined,
        note: str(raw.note, JOURNAL_NOTE_MAX) || undefined,
      });
    }
  }
  relapses.sort((a, b) => a.at - b.at);

  // Repair chain: a completed streak can never be longer than the gap since the
  // previous reset (or the epoch for the very first streak).
  for (let i = 0; i < relapses.length; i += 1) {
    const upper = i === 0 ? relapses[i].at - 1 : relapses[i].at - relapses[i - 1].at;
    relapses[i].durationMs = clamp(relapses[i].durationMs, 0, Math.max(0, upper));
  }

  const lastRelapseAt = relapses.length ? relapses[relapses.length - 1].at : 0;
  const startedAt = Math.max(input.startedAt, lastRelapseAt);

  // --- journal ---
  const byDate = new Map<string, JournalEntry>();
  if (Array.isArray(input.journal)) {
    for (const raw of input.journal) {
      if (!isObj(raw) || typeof raw.date !== 'string' || !isValidDayKey(raw.date)) continue;
      const createdAt = isNum(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : Date.now();
      const entry: JournalEntry = {
        id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
        date: raw.date,
        mood: isNum(raw.mood) ? clamp(Math.round(raw.mood), 1, 5) : 3,
        urge: isNum(raw.urge) ? clamp(Math.round(raw.urge), 0, 10) : 0,
        triggers: Array.isArray(raw.triggers)
          ? Array.from(new Set(raw.triggers.filter((t): t is string => typeof t === 'string' && (TRIGGERS as readonly string[]).includes(t))))
          : [],
        note: typeof raw.note === 'string' ? raw.note.slice(0, JOURNAL_NOTE_MAX) : '',
        createdAt,
        updatedAt: isNum(raw.updatedAt) ? raw.updatedAt : createdAt,
      };
      const existing = byDate.get(entry.date);
      if (!existing || entry.updatedAt >= existing.updatedAt) byDate.set(entry.date, entry);
    }
  }
  const journal = Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));

  // --- reasons ---
  let reasons: string[];
  if (Array.isArray(input.reasons)) {
    reasons = input.reasons
      .filter((r): r is string => typeof r === 'string')
      .map((r) => r.trim().slice(0, REASON_MAX))
      .filter(Boolean)
      .slice(0, REASONS_MAX);
  } else {
    reasons = [...DEFAULT_REASONS];
  }

  // --- settings ---
  const rawSettings = isObj(input.settings) ? input.settings : {};
  const theme: Theme = rawSettings.theme === 'light' || rawSettings.theme === 'system' ? rawSettings.theme : 'dark';
  const settings: Settings = { theme, name: str(rawSettings.name, 40) };

  const wipedAt = isNum(input.wipedAt) && input.wipedAt > 0 ? input.wipedAt : 0;
  const allTimes = [startedAt, wipedAt, ...relapses.map((r) => r.at), ...journal.map((j) => j.updatedAt)];
  const highWater = Math.max(isNum(input.highWater) ? input.highWater : 0, ...allTimes);
  const createdAt = isNum(input.createdAt) && input.createdAt > 0 ? input.createdAt : startedAt;
  const updatedAt = isNum(input.updatedAt) ? input.updatedAt : createdAt;

  return {
    version: SCHEMA_VERSION,
    startedAt,
    highWater,
    wipedAt,
    onboarded: Boolean(input.onboarded),
    relapses,
    journal,
    reasons,
    settings,
    createdAt,
    updatedAt,
  };
}

function touched(state: TrackerState, now: number, patch: Partial<TrackerState>): TrackerState {
  return { ...state, ...patch, updatedAt: Math.max(now, state.updatedAt) };
}

export interface RelapseInput {
  trigger?: string;
  note?: string;
}

export function applyRelapse(state: TrackerState, now: number, input: RelapseInput = {}): TrackerState {
  const at = Math.max(now, state.startedAt, state.highWater);
  const durationMs = Math.max(0, at - state.startedAt);
  const relapse: Relapse = {
    id: makeId(),
    at,
    durationMs,
    trigger: str(input.trigger, 60) || undefined,
    note: str(input.note, JOURNAL_NOTE_MAX) || undefined,
  };
  return touched(state, at, {
    startedAt: at,
    highWater: Math.max(state.highWater, at),
    relapses: [...state.relapses, relapse],
  });
}

/** Undo the most recent reset — restores the streak that ended with it. */
export function undoLastRelapse(state: TrackerState, now: number): TrackerState {
  if (state.relapses.length === 0) return state;
  const last = state.relapses[state.relapses.length - 1];
  return touched(state, now, {
    startedAt: Math.max(0, last.at - last.durationMs),
    relapses: state.relapses.slice(0, -1),
  });
}

export type Result<T = TrackerState> = { ok: true; state: T } | { ok: false; error: string };

/** Change when the current streak started (e.g. "I actually started 5 days ago"). */
export function setStreakStart(state: TrackerState, ts: number, now: number): Result {
  if (!isNum(ts) || ts <= 0) return { ok: false, error: 'Please pick a valid date and time.' };
  if (ts > now) return { ok: false, error: "The streak start can't be in the future." };
  const lastRelapse = state.relapses[state.relapses.length - 1];
  if (lastRelapse && ts < lastRelapse.at) {
    return { ok: false, error: "The current streak can't start before your most recent reset." };
  }
  return { ok: true, state: touched(state, now, { startedAt: ts, highWater: Math.max(state.highWater, ts) }) };
}

export interface JournalInput {
  date: string;
  mood: number;
  urge: number;
  triggers: string[];
  note: string;
}

export function upsertJournal(state: TrackerState, now: number, input: JournalInput): TrackerState {
  const date = input.date;
  if (!isValidDayKey(date)) return state;
  const clean = {
    mood: clamp(Math.round(Number.isFinite(input.mood) ? input.mood : 3), 1, 5),
    urge: clamp(Math.round(Number.isFinite(input.urge) ? input.urge : 0), 0, 10),
    triggers: Array.from(new Set(input.triggers.filter((t) => (TRIGGERS as readonly string[]).includes(t)))),
    note: input.note.slice(0, JOURNAL_NOTE_MAX).trimEnd(),
  };
  const existing = state.journal.find((e) => e.date === date);
  const journal = existing
    ? state.journal.map((e) => (e.date === date ? { ...e, ...clean, updatedAt: Math.max(now, e.updatedAt) } : e))
    : [...state.journal, { id: makeId(), date, ...clean, createdAt: now, updatedAt: now }];
  return touched(state, now, { journal });
}

export function deleteJournal(state: TrackerState, now: number, id: string): TrackerState {
  if (!state.journal.some((e) => e.id === id)) return state;
  return touched(state, now, { journal: state.journal.filter((e) => e.id !== id) });
}

export function setReasons(state: TrackerState, now: number, reasons: string[]): TrackerState {
  const clean = reasons.map((r) => r.slice(0, REASON_MAX)).slice(0, REASONS_MAX);
  return touched(state, now, { reasons: clean });
}

export function updateSettings(state: TrackerState, now: number, patch: Partial<Settings>): TrackerState {
  const settings: Settings = { ...state.settings, ...patch };
  if (settings.theme !== 'dark' && settings.theme !== 'light' && settings.theme !== 'system') settings.theme = 'dark';
  settings.name = settings.name.slice(0, 40);
  return touched(state, now, { settings });
}

export function completeOnboarding(state: TrackerState, now: number, startedAt: number): TrackerState {
  const start = isNum(startedAt) ? clamp(startedAt, 0, now) : now;
  return touched(state, now, { startedAt: start, onboarded: true });
}
