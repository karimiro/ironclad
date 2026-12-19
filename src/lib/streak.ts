import type { Relapse, TrackerState } from './types';
import { addDaysKey, dayBounds, dayKey, monthShort, parseDayKey, todayKey } from './dates';

export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export interface StreakSegment {
  id: string;
  /** 1-based chronological index. The current streak is always the last. */
  index: number;
  startedAt: number;
  endedAt: number | null;
  durationMs: number;
  isCurrent: boolean;
  relapse?: Relapse;
}

export function getSegments(state: TrackerState, now: number): StreakSegment[] {
  const relapses = [...state.relapses].sort((a, b) => a.at - b.at);
  const segments: StreakSegment[] = relapses.map((r, i) => {
    const durationMs = Math.max(0, r.durationMs);
    const startedAt = r.at - durationMs;
    return {
      id: r.id,
      index: i + 1,
      startedAt,
      endedAt: r.at,
      durationMs,
      isCurrent: false,
      relapse: r,
    };
  });
  segments.push({
    id: 'current',
    index: segments.length + 1,
    startedAt: state.startedAt,
    endedAt: null,
    durationMs: Math.max(0, now - state.startedAt),
    isCurrent: true,
  });
  return segments;
}

export interface TrackerStats {
  segments: StreakSegment[];
  currentMs: number;
  bestMs: number;
  bestIsCurrent: boolean;
  bestIndex: number;
  bestStartedAt: number;
  totalCleanMs: number;
  resets: number;
  firstStartedAt: number;
  spanMs: number;
  /** Share of tracked time spent clean, 0..1. */
  cleanRate: number;
  /** Average length of completed streaks (falls back to the current streak). */
  averageCompletedMs: number;
  completedCount: number;
}

export function getStats(state: TrackerState, now: number): TrackerStats {
  const segments = getSegments(state, now);
  const current = segments[segments.length - 1];
  let best = segments[0];
  let total = 0;
  let completedTotal = 0;
  let completedCount = 0;

  for (const seg of segments) {
    total += seg.durationMs;
    // >= so the current streak wins ties.
    if (seg.durationMs >= best.durationMs) best = seg;
    if (!seg.isCurrent) {
      completedTotal += seg.durationMs;
      completedCount += 1;
    }
  }

  const firstStartedAt = segments[0].startedAt;
  const spanMs = Math.max(0, now - firstStartedAt);
  const cleanRate = spanMs > 0 ? Math.min(1, Math.max(0, total / spanMs)) : 1;

  return {
    segments,
    currentMs: current.durationMs,
    bestMs: best.durationMs,
    bestIsCurrent: best.isCurrent,
    bestIndex: best.index,
    bestStartedAt: best.startedAt,
    totalCleanMs: total,
    resets: completedCount,
    firstStartedAt,
    spanMs,
    cleanRate,
    averageCompletedMs: completedCount > 0 ? completedTotal / completedCount : current.durationMs,
    completedCount,
  };
}

export interface TimeParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
}

export function splitTime(ms: number): TimeParts {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.floor(safe / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalSeconds,
  };
}

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** Compact duration: "12d 6h", "6h 41m", "41m", "9s". */
export function formatShort(ms: number): string {
  const { days, hours, minutes, seconds } = splitTime(ms);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${seconds}s`;
}

/** Detailed duration: "12d 6h 41m", "6h 41m 3s", "41m 3s". */
export function formatLong(ms: number): string {
  const { days, hours, minutes, seconds } = splitTime(ms);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${pad2(seconds)}s`;
}

/** Human countdown to a milestone: "2d 5h", "5h 12m", "12m". */
export function formatRemaining(ms: number): string {
  const { days, hours, minutes } = splitTime(ms);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return 'less than a minute';
}

export function formatPercent(fraction: number): string {
  return `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
}

export function dayWord(days: number): string {
  return days === 1 ? 'day' : 'days';
}

/* ------------------------------------------------------------------ */
/*  Activity heatmap                                                    */
/* ------------------------------------------------------------------ */

export type HeatStatus = 'outside' | 'clean' | 'checked' | 'relapse';

export interface HeatDay {
  key: string;
  status: HeatStatus;
  isToday: boolean;
  isFuture: boolean;
  mood?: number;
}

export interface HeatWeek {
  label?: string;
  days: HeatDay[];
}

/**
 * Builds a Monday-first heatmap grid covering the last `weeks` weeks.
 * A day is a "relapse" day if a reset was logged that day, "checked" if the
 * user journaled a clean day, and "clean" if it overlaps a clean streak.
 */
export function buildHeatmap(state: TrackerState, now: number, weeks = 16): HeatWeek[] {
  const today = dayKey(now);
  const todayDate = parseDayKey(today);
  if (!todayDate) return [];
  const dow = (todayDate.getDay() + 6) % 7; // Monday = 0
  const gridStart = addDaysKey(today, -(weeks - 1) * 7 - dow);

  const segments = getSegments(state, now);
  const relapseDays = new Set(state.relapses.map((r) => dayKey(r.at)));
  const journalByDay = new Map(state.journal.map((e) => [e.date, e]));

  const result: HeatWeek[] = [];
  let previousMonth = -1;

  for (let w = 0; w < weeks; w += 1) {
    const days: HeatDay[] = [];
    for (let d = 0; d < 7; d += 1) {
      const key = addDaysKey(gridStart, w * 7 + d);
      const isFuture = key > today;
      const isToday = key === today;
      let status: HeatStatus = 'outside';
      let mood: number | undefined;

      if (!isFuture) {
        const [start, end] = dayBounds(key);
        if (relapseDays.has(key)) {
          status = 'relapse';
        } else {
          const overlaps = segments.some((s) => s.durationMs > 0 && s.startedAt < end && (s.endedAt ?? now) > start);
          const entry = journalByDay.get(key);
          if (overlaps) {
            status = entry ? 'checked' : 'clean';
            mood = entry?.mood;
          }
        }
      }
      days.push({ key, status, isToday, isFuture, mood });
    }

    const firstDate = parseDayKey(days[0].key);
    const month = firstDate ? firstDate.getMonth() : -1;
    let label: string | undefined;
    if (firstDate && month !== previousMonth) {
      label = monthShort(firstDate.getTime());
      previousMonth = month;
    }
    result.push({ label, days });
  }
  return result;
}

export function journalTodayEntries(state: TrackerState, now: number) {
  const key = todayKey(now);
  return state.journal.find((e) => e.date === key);
}
