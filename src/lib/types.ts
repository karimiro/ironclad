export type Theme = 'dark' | 'light' | 'system';

export interface Relapse {
  id: string;
  /** Effective (protected) epoch ms when the reset was logged. */
  at: number;
  /** Length of the streak that ended with this reset. */
  durationMs: number;
  trigger?: string;
  note?: string;
}

export interface JournalEntry {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** 1 (rough) .. 5 (great) */
  mood: number;
  /** 0 (none) .. 10 (extreme) */
  urge: number;
  triggers: string[];
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface Settings {
  theme: Theme;
  name: string;
}

export interface TrackerState {
  version: number;
  /** Effective epoch ms when the current streak began. */
  startedAt: number;
  /** Highest effective time ever observed — the rollback guard. */
  highWater: number;
  /**
   * Effective epoch ms of the last "Erase everything". States with a newer
   * wipe supersede older history when devices sync, so erased data cannot be
   * resurrected from a stale device. 0 means never erased.
   */
  wipedAt: number;
  onboarded: boolean;
  relapses: Relapse[];
  journal: JournalEntry[];
  reasons: string[];
  settings: Settings;
  createdAt: number;
  updatedAt: number;
}

export type Route = 'dashboard' | 'journal' | 'history' | 'milestones' | 'toolkit' | 'settings';
