import type { TrackerState } from './types';
import { sanitizeState } from './model';

export const STORAGE_KEY = 'ironclad.tracker.v1';
export const BACKUP_KEY = 'ironclad.tracker.v1.backup';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function getLocalStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probe = '__ironclad_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

function read(storage: StorageLike, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: StorageLike, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export interface LoadResult {
  state: TrackerState;
  source: 'main' | 'backup';
}

/**
 * Loads tracker state. If the primary snapshot is missing or corrupt, the
 * rolling backup snapshot is used instead — so a bad write can't wipe a streak.
 */
export function loadState(storage: StorageLike | null = getLocalStorage()): LoadResult | null {
  if (!storage) return null;
  const candidates: { key: string; source: 'main' | 'backup' }[] = [
    { key: STORAGE_KEY, source: 'main' },
    { key: BACKUP_KEY, source: 'backup' },
  ];
  for (const { key, source } of candidates) {
    const raw = read(storage, key);
    if (!raw) continue;
    try {
      const state = sanitizeState(JSON.parse(raw));
      if (state) return { state, source };
    } catch {
      /* try the next snapshot */
    }
  }
  return null;
}

/**
 * Persists state. The previous primary snapshot is rotated into the backup
 * slot before the new snapshot is written.
 */
export function saveState(state: TrackerState, storage: StorageLike | null = getLocalStorage()): boolean {
  if (!storage) return false;
  const raw = JSON.stringify(state);
  const previous = read(storage, STORAGE_KEY);
  if (previous && previous !== raw) write(storage, BACKUP_KEY, previous);
  return write(storage, STORAGE_KEY, raw);
}

export function clearState(storage: StorageLike | null = getLocalStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem(BACKUP_KEY);
  } catch {
    /* ignore */
  }
}
