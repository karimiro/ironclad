import { create } from 'zustand';
import { MonotonicClock, systemSources, type ClockDiagnostics } from './lib/clock';
import {
  applyRelapse,
  completeOnboarding as completeOnboardingModel,
  createInitialState,
  deleteJournal as deleteJournalModel,
  sanitizeState,
  setReasons as setReasonsModel,
  setStreakStart as setStreakStartModel,
  undoLastRelapse as undoLastRelapseModel,
  updateSettings as updateSettingsModel,
  upsertJournal,
  type JournalInput,
} from './lib/model';
import { clearState, loadState, saveState, STORAGE_KEY } from './lib/storage';
import { idbClear, idbLoad, idbSave } from './lib/idb';
import type { Settings, TrackerState } from './lib/types';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'default' | 'success' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
}

interface TrackerStore {
  data: TrackerState;
  /** Latest protected effective time (epoch ms). Drives the live timer. */
  now: number;
  ready: boolean;
  toast: ToastMessage | null;

  tick: () => void;
  flush: () => void;
  completeOnboarding: (startedAt?: number) => void;
  relapse: (input?: { trigger?: string; note?: string }) => string | null;
  undoLastRelapse: () => void;
  setStreakStart: (ts: number) => { ok: boolean; error?: string };
  saveJournal: (input: JournalInput) => void;
  removeJournal: (id: string) => void;
  setReasons: (reasons: string[]) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  recalibrateClock: () => void;
  importState: (state: TrackerState) => void;
  /** Adopts a merged cloud snapshot without bumping updatedAt (no echo loop). */
  applySyncedState: (state: TrackerState) => void;
  /** Clears this device after signing out so the next person starts fresh. */
  wipeLocalForSignOut: () => void;
  eraseAll: () => void;
  showToast: (text: string, opts?: Omit<ToastMessage, 'id' | 'text'>) => void;
  dismissToast: () => void;
  diagnostics: () => ClockDiagnostics;
}

/* ---------------------------------------------------------------- */
/*  Boot                                                              */
/* ---------------------------------------------------------------- */

const bootWall = systemSources.wallNow();
const localLoaded = loadState();
const initialData: TrackerState = localLoaded ? localLoaded.state : createInitialState(bootWall);
const clock = new MonotonicClock(initialData.highWater, systemSources);

let lastPersistAt = 0;
let lastIdbMirrorAt = 0;
let toastSeq = 0;

function protectHighWater(state: TrackerState, now: number): TrackerState {
  return {
    ...state,
    highWater: Math.max(state.highWater, clock.getHighWater(), now),
  };
}

export const useTracker = create<TrackerStore>((set, get) => {
  /** Applies a pure model transition, stamps it with the protected time and persists it. */
  const mutate = (updater: (data: TrackerState, now: number) => TrackerState, mirrorIdb = true): TrackerState | null => {
    const now = clock.now();
    const previous = get().data;
    const updated = updater(previous, now);
    if (updated === previous) {
      set({ now });
      return null;
    }
    const stamped: TrackerState = {
      ...protectHighWater(updated, now),
      updatedAt: Math.max(updated.updatedAt, now),
    };
    saveState(stamped);
    lastPersistAt = now;
    if (mirrorIdb) {
      lastIdbMirrorAt = now;
      void idbSave(stamped);
    }
    set({ data: stamped, now });
    return stamped;
  };

  return {
    data: initialData,
    now: clock.now(),
    ready: false,
    toast: null,

    tick: () => {
      const now = clock.now();
      const state = get();
      const data = protectHighWater(state.data, now);
      set({ now, data });
      if (state.ready && now - lastPersistAt >= 1000) {
        lastPersistAt = now;
        saveState(data);
      }
      if (state.ready && now - lastIdbMirrorAt >= 15000) {
        lastIdbMirrorAt = now;
        void idbSave(data);
      }
    },

    flush: () => {
      const now = clock.now();
      const state = get();
      const data = protectHighWater(state.data, now);
      saveState(data);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      void idbSave(data);
      set({ data, now });
    },

    completeOnboarding: (startedAt) => {
      mutate((data, now) => completeOnboardingModel(data, now, startedAt ?? now));
    },

    relapse: (input = {}) => {
      const next = mutate((data, now) => applyRelapse(data, now, input));
      if (!next) return null;
      return next.relapses[next.relapses.length - 1]?.id ?? null;
    },

    undoLastRelapse: () => {
      mutate((data, now) => undoLastRelapseModel(data, now));
      get().showToast('Reset undone — your streak is restored.', { tone: 'success' });
    },

    setStreakStart: (ts) => {
      const now = clock.now();
      const result = setStreakStartModel(get().data, ts, now);
      if (!result.ok) return result;
      const stamped: TrackerState = {
        ...protectHighWater(result.state, now),
        updatedAt: Math.max(result.state.updatedAt, now),
      };
      saveState(stamped);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      void idbSave(stamped);
      set({ data: stamped, now });
      return { ok: true };
    },

    saveJournal: (input) => {
      mutate((data, now) => upsertJournal(data, now, input));
    },

    removeJournal: (id) => {
      mutate((data, now) => deleteJournalModel(data, now, id));
    },

    setReasons: (reasons) => {
      mutate((data, now) => setReasonsModel(data, now, reasons), false);
    },

    updateSettings: (patch) => {
      mutate((data, now) => updateSettingsModel(data, now, patch));
    },

    recalibrateClock: () => {
      const now = clock.recalibrate();
      const previous = get().data;
      const next: TrackerState = {
        ...previous,
        startedAt: Math.min(previous.startedAt, now),
        highWater: Math.max(now, clock.getHighWater()),
        updatedAt: Math.max(previous.updatedAt, now),
      };
      saveState(next);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      void idbSave(next);
      set({ data: next, now });
    },

    importState: (imported) => {
      clock.raiseHighWater(Math.max(imported.highWater, imported.startedAt));
      const now = clock.now();
      const next: TrackerState = {
        ...imported,
        startedAt: Math.min(imported.startedAt, now),
        highWater: Math.max(imported.highWater, clock.getHighWater()),
        updatedAt: Math.max(imported.updatedAt, now),
      };
      saveState(next);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      void idbSave(next);
      set({ data: next, now });
    },

    applySyncedState: (incoming) => {
      clock.raiseHighWater(Math.max(incoming.highWater, incoming.startedAt));
      const now = clock.now();
      const next: TrackerState = {
        ...incoming,
        highWater: Math.max(incoming.highWater, clock.getHighWater()),
      };
      saveState(next);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      void idbSave(next);
      set({ data: next, now });
    },

    wipeLocalForSignOut: () => {
      const now = clock.now();
      clearState();
      void idbClear();
      const fresh = createInitialState(now);
      fresh.highWater = Math.max(now, clock.getHighWater());
      saveState(fresh);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      set({ data: fresh, now });
    },

    eraseAll: () => {
      const now = clock.now();
      clearState();
      void idbClear();
      // wipedAt lets other signed-in devices learn about the erase instead of
      // syncing old history back.
      const fresh = createInitialState(now, now);
      fresh.highWater = Math.max(now, clock.getHighWater());
      saveState(fresh);
      lastPersistAt = now;
      lastIdbMirrorAt = now;
      set({ data: fresh, now });
    },

    showToast: (text, opts = {}) => {
      toastSeq += 1;
      set({ toast: { id: toastSeq, text, ...opts } });
    },

    dismissToast: () => set({ toast: null }),

    diagnostics: () => clock.diagnostics(),
  };
});

/* ---------------------------------------------------------------- */
/*  Cross-tab sync + IndexedDB recovery + one-time init               */
/* ---------------------------------------------------------------- */

let storageSyncAttached = false;

function attachStorageSync(): void {
  if (storageSyncAttached || typeof window === 'undefined') return;
  storageSyncAttached = true;
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const incoming = sanitizeState(JSON.parse(event.newValue));
      if (!incoming) return;
      const local = useTracker.getState().data;
      if (incoming.updatedAt > local.updatedAt) {
        clock.raiseHighWater(incoming.highWater);
        useTracker.setState({ data: incoming, now: clock.now() });
      } else if (incoming.updatedAt === local.updatedAt && incoming.highWater > local.highWater) {
        useTracker.setState({ data: { ...local, highWater: incoming.highWater } });
      }
    } catch {
      /* ignore malformed cross-tab events */
    }
  });
}

let initPromise: Promise<void> | null = null;

/** One-time boot: recovers from IndexedDB if localStorage had nothing, then marks ready. */
export function initTracker(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (!localLoaded) {
      const snapshot = await idbLoad();
      if (snapshot) {
        const clean = sanitizeState(snapshot);
        if (clean) {
          clock.raiseHighWater(Math.max(clean.highWater, clean.startedAt));
          const now = clock.now();
          const data: TrackerState = {
            ...clean,
            highWater: Math.max(clean.highWater, clock.getHighWater()),
          };
          saveState(data);
          lastPersistAt = now;
          lastIdbMirrorAt = now;
          useTracker.setState({ data, now, ready: true });
          attachStorageSync();
          return;
        }
      }
    }
    useTracker.setState({ ready: true });
    attachStorageSync();
  })();
  return initPromise;
}
