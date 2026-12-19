import type { TrackerState } from './types';
import { sanitizeState } from './model';

export const BACKUP_APP_ID = 'ironclad';

export type ParseResult = { ok: true; state: TrackerState } | { ok: false; error: string };

export function serializeBackup(state: TrackerState, now: number): string {
  return JSON.stringify(
    {
      app: BACKUP_APP_ID,
      exportedAt: new Date(now).toISOString(),
      data: state,
    },
    null,
    2,
  );
}

export function backupFileName(now: number): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `ironclad-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/** Parses and validates a backup file. Never throws. */
export function parseBackup(text: string, now: number): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON. Please choose an Ironclad backup file." };
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: "That file doesn't look like an Ironclad backup." };
  }
  const wrapper = parsed as Record<string, unknown>;
  if ('app' in wrapper && wrapper.app !== BACKUP_APP_ID) {
    return { ok: false, error: "That backup was created by a different app." };
  }
  const candidate = 'data' in wrapper ? wrapper.data : wrapper;
  const state = sanitizeState(candidate);
  if (!state) {
    return { ok: false, error: "That file doesn't contain valid tracker data." };
  }
  if (state.startedAt > now + 5 * 60 * 1000) {
    return { ok: false, error: "This backup's streak start is in the future, so it can't be imported." };
  }
  return { ok: true, state };
}
