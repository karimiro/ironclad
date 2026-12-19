import { describe, expect, it } from 'vitest';
import { applyRelapse, createInitialState, upsertJournal } from './model';
import { backupFileName, parseBackup, serializeBackup } from './backup';
import { BACKUP_KEY, STORAGE_KEY, clearState, loadState, saveState, type StorageLike } from './storage';

const T0 = 1_760_000_000_000;
const DAY = 86_400_000;

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe('storage', () => {
  it('round-trips state and returns null when empty', () => {
    const storage = new MemStorage();
    expect(loadState(storage)).toBeNull();

    const state = createInitialState(T0);
    expect(saveState(state, storage)).toBe(true);
    const loaded = loadState(storage);
    expect(loaded?.source).toBe('main');
    expect(loaded?.state).toEqual(state);
  });

  it('rotates the previous snapshot into the backup slot', () => {
    const storage = new MemStorage();
    const first = createInitialState(T0);
    saveState(first, storage);
    const second = applyRelapse(first, T0 + DAY);
    saveState(second, storage);

    expect(JSON.parse(storage.getItem(BACKUP_KEY)!)).toEqual(first);
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual(second);
  });

  it('falls back to the backup snapshot when the main snapshot is corrupted', () => {
    const storage = new MemStorage();
    const first = createInitialState(T0);
    saveState(first, storage);
    saveState(applyRelapse(first, T0 + DAY), storage);

    storage.setItem(STORAGE_KEY, '{corrupted json');
    const loaded = loadState(storage);
    expect(loaded?.source).toBe('backup');
    expect(loaded?.state.startedAt).toBe(T0);
  });

  it('returns null when every snapshot is corrupt and clears both keys', () => {
    const storage = new MemStorage();
    storage.setItem(STORAGE_KEY, 'nope');
    storage.setItem(BACKUP_KEY, '{}');
    expect(loadState(storage)).toBeNull();

    storage.setItem(STORAGE_KEY, 'x');
    storage.setItem(BACKUP_KEY, 'y');
    clearState(storage);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(storage.getItem(BACKUP_KEY)).toBeNull();
  });

  it('does not throw when the storage backend throws', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadState(broken)).toBeNull();
    expect(saveState(createInitialState(T0), broken)).toBe(false);
    expect(() => clearState(broken)).not.toThrow();
  });
});

describe('backup files', () => {
  function sampleState() {
    let state = createInitialState(T0);
    state = { ...state, onboarded: true, settings: { theme: 'light' as const, name: 'Alex' }, reasons: ['Stay focused'] };
    state = applyRelapse(state, T0 + 3 * DAY, { trigger: 'Stress', note: 'rough day' });
    state = upsertJournal(state, T0 + 4 * DAY, { date: '2026-03-05', mood: 4, urge: 2, triggers: ['Stress'], note: 'feeling better' });
    return state;
  }

  it('serializes and parses a backup losslessly', () => {
    const state = sampleState();
    const now = T0 + 5 * DAY;
    const text = serializeBackup(state, now);
    const result = parseBackup(text, now);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.relapses).toHaveLength(1);
      expect(result.state.journal).toHaveLength(1);
      expect(result.state.startedAt).toBe(state.startedAt);
      expect(result.state.settings).toEqual({ theme: 'light', name: 'Alex' });
      expect(result.state.reasons).toEqual(['Stay focused']);
    }
    expect(backupFileName(now)).toMatch(/^ironclad-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('accepts a raw state object without the wrapper', () => {
    const state = sampleState();
    const result = parseBackup(JSON.stringify(state), T0 + 5 * DAY);
    expect(result.ok).toBe(true);
  });

  it('rejects invalid files with helpful messages instead of throwing', () => {
    const now = T0 + 5 * DAY;
    expect(parseBackup('not json', now).ok).toBe(false);
    expect(parseBackup('null', now).ok).toBe(false);
    expect(parseBackup('{"app":"other","data":{}}', now).ok).toBe(false);
    expect(parseBackup('{"hello":"world"}', now).ok).toBe(false);
  });

  it('rejects a backup whose streak start lies in the future', () => {
    const future = createInitialState(T0 + 10 * DAY);
    const result = parseBackup(serializeBackup(future, T0 + 10 * DAY), T0);
    expect(result.ok).toBe(false);
  });
});
