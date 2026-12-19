import { describe, expect, it } from 'vitest';
import { applyRelapse, createInitialState, upsertJournal } from './model';
import {
  DAY_MS,
  buildHeatmap,
  formatLong,
  formatRemaining,
  formatShort,
  getSegments,
  getStats,
  splitTime,
} from './streak';
import { getBadgeStatuses, getNextMilestone, MILESTONES } from './milestones';
import type { TrackerState } from './types';
import { addDaysKey, dayBounds, dayKey, parseDayKey, todayKey } from './dates';

const HOUR = 3_600_000;
const DAY = DAY_MS;
const T0 = 1_760_000_000_000;

/** Builds a state with completed streak durations followed by a current streak. */
function stateWith(startsAt: number, steps: { durationMs: number; trigger?: string }[], currentMs: number): { state: TrackerState; now: number } {
  let state = createInitialState(startsAt);
  let t = startsAt;
  for (const step of steps) {
    t += step.durationMs;
    state = applyRelapse(state, t, { trigger: step.trigger });
  }
  return { state, now: t + currentMs };
}

describe('streak stats', () => {
  it('computes current, best, total, clean rate and reset count across streaks', () => {
    const { state, now } = stateWith(T0, [{ durationMs: 3 * DAY }, { durationMs: 7 * DAY }], 2 * DAY);
    const stats = getStats(state, now);
    expect(stats.currentMs).toBe(2 * DAY);
    expect(stats.bestMs).toBe(7 * DAY);
    expect(stats.bestIsCurrent).toBe(false);
    expect(stats.bestIndex).toBe(2);
    expect(stats.resets).toBe(2);
    expect(stats.totalCleanMs).toBe(12 * DAY);
    expect(stats.cleanRate).toBeCloseTo(1, 5);
    expect(stats.averageCompletedMs).toBe(5 * DAY);
    expect(stats.segments.map((s) => s.index)).toEqual([1, 2, 3]);
  });

  it('prefers the current streak when it ties the best streak', () => {
    const { state, now } = stateWith(T0, [{ durationMs: 5 * DAY }], 5 * DAY);
    const stats = getStats(state, now);
    expect(stats.bestMs).toBe(5 * DAY);
    expect(stats.bestIsCurrent).toBe(true);
  });

  it('falls back to the current streak for average when there are no resets', () => {
    const state = createInitialState(T0);
    const stats = getStats(state, T0 + 4 * DAY);
    expect(stats.resets).toBe(0);
    expect(stats.averageCompletedMs).toBe(4 * DAY);
    expect(stats.bestIsCurrent).toBe(true);
    expect(stats.cleanRate).toBe(1);
  });

  it('clamps clean rate to 0..1 even for inconsistent imported data', () => {
    const state: TrackerState = {
      ...createInitialState(T0),
      relapses: [{ id: 'x', at: T0 + 10 * DAY, durationMs: 5 * DAY }],
      startedAt: T0 + 10 * DAY,
    };
    const stats = getStats(state, T0 + 11 * DAY);
    expect(stats.cleanRate).toBeLessThanOrEqual(1);
    expect(stats.cleanRate).toBeGreaterThanOrEqual(0);
  });

  it('clamps the current streak to zero if the start is somehow in the future', () => {
    const state = createInitialState(T0 + DAY);
    const stats = getStats(state, T0);
    expect(stats.currentMs).toBe(0);
  });

  it('exposes segments with their real start and end times', () => {
    const { state, now } = stateWith(T0, [{ durationMs: 3 * DAY }], DAY);
    const segs = getSegments(state, now);
    expect(segs[0]).toMatchObject({ startedAt: T0, endedAt: T0 + 3 * DAY, durationMs: 3 * DAY, isCurrent: false });
    expect(segs[1]).toMatchObject({ startedAt: T0 + 3 * DAY, endedAt: null, durationMs: DAY, isCurrent: true });
  });
});

describe('duration formatting', () => {
  it('splits time into days, hours, minutes, seconds', () => {
    expect(splitTime(DAY_MS * 2 + HOUR * 3 + 60_000 * 4 + 5000)).toMatchObject({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
    });
    expect(splitTime(-500)).toMatchObject({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });

  it('formats compact and long durations', () => {
    expect(formatShort(0)).toBe('0s');
    expect(formatShort(45_000)).toBe('45s');
    expect(formatShort(5 * 60_000)).toBe('5m');
    expect(formatShort(2 * HOUR + 5 * 60_000)).toBe('2h 5m');
    expect(formatShort(3 * DAY_MS + 7 * HOUR)).toBe('3d 7h');
    expect(formatLong(2 * HOUR + 5 * 60_000 + 9000)).toBe('2h 5m');
    expect(formatLong(5 * 60_000 + 9000)).toBe('5m 09s');
    expect(formatRemaining(2 * DAY_MS + 3 * HOUR)).toBe('2d 3h');
    expect(formatRemaining(30_000)).toBe('less than a minute');
  });
});

describe('milestones', () => {
  it('tracks progress toward the next milestone band', () => {
    const atStart = getNextMilestone(0);
    expect(atStart.next?.days).toBe(1);
    expect(atStart.progress).toBe(0);
    expect(atStart.remainingMs).toBe(DAY_MS);

    const half = getNextMilestone(DAY_MS / 2);
    expect(half.next?.days).toBe(1);
    expect(half.progress).toBeCloseTo(0.5, 5);

    const exactlyOneDay = getNextMilestone(DAY_MS);
    expect(exactlyOneDay.previous?.days).toBe(1);
    expect(exactlyOneDay.next?.days).toBe(3);
    expect(exactlyOneDay.progress).toBe(0);

    const twoDays = getNextMilestone(2 * DAY_MS);
    expect(twoDays.next?.days).toBe(3);
    expect(twoDays.progress).toBeCloseTo(0.5, 5);

    const beyond = getNextMilestone(2000 * DAY_MS);
    expect(beyond.next).toBeNull();
    expect(beyond.progress).toBe(1);
  });

  it('awards badges from the current and past streaks with the exact earned time', () => {
    const { state, now } = stateWith(T0, [{ durationMs: 30 * DAY_MS }], HOUR);
    const badges = getBadgeStatuses(state, now);
    expect(badges).toHaveLength(MILESTONES.length);

    const firstDay = badges.find((b) => b.milestone.days === 1)!;
    expect(firstDay.earned).toBe(true);
    expect(firstDay.earnedAt).toBe(T0 + DAY_MS);

    const oneMonth = badges.find((b) => b.milestone.days === 30)!;
    expect(oneMonth.earned).toBe(true);
    expect(oneMonth.earnedAt).toBe(T0 + 30 * DAY_MS);

    const sixty = badges.find((b) => b.milestone.days === 60)!;
    expect(sixty.earned).toBe(false);
    expect(sixty.earnedAt).toBeNull();
    expect(sixty.progress).toBeCloseTo(HOUR / (60 * DAY_MS), 5);
  });
});

describe('activity heatmap', () => {
  it('marks clean, checked-in, relapse and pre-start days correctly', () => {
    const today = todayKey(Date.now());
    // Use fixed local-noon references so day-boundary logic is timezone-safe.
    const baseKey = addDaysKey(today, -25);
    const baseNoon = parseDayKey(baseKey)!.getTime();

    let state = createInitialState(baseNoon);
    state = { ...state, onboarded: true };
    // Relapse 10 days ago.
    const relapseKey = addDaysKey(today, -10);
    const relapseAt = parseDayKey(relapseKey)!.getTime();
    state = applyRelapse(state, relapseAt, { trigger: 'Stress' });
    // Journal check-in yesterday.
    const yesterdayKey = addDaysKey(today, -1);
    state = upsertJournal(state, Date.now(), { date: yesterdayKey, mood: 4, urge: 3, triggers: [], note: '' });

    const now = Date.now();
    const weeks = buildHeatmap(state, now, 6);
    const cells = weeks.flatMap((w) => w.days);
    const byKey = new Map(cells.map((c) => [c.key, c]));

    expect(cells).toHaveLength(42);
    expect(byKey.has(today)).toBe(true);
    expect(cells.filter((c) => c.isFuture).every((c) => c.status === 'outside')).toBe(true);
    expect(byKey.get(today)?.isToday).toBe(true);
    expect(byKey.get(today)?.status).toBe('clean');

    expect(byKey.get(relapseKey)?.status).toBe('relapse');
    expect(byKey.get(yesterdayKey)?.status).toBe('checked');
    expect(byKey.get(yesterdayKey)?.mood).toBe(4);

    const cleanKey = addDaysKey(today, -5);
    expect(byKey.get(cleanKey)?.status).toBe('clean');

    const preStartKey = addDaysKey(today, -35);
    expect(byKey.get(preStartKey)?.status).toBe('outside');
  });

  it('handles a relapse on the very first tracked day', () => {
    const noon = parseDayKey(todayKey(Date.now()))!.getTime();
    let state = createInitialState(noon);
    state = applyRelapse(state, noon + HOUR);
    const today = todayKey(noon + 2 * HOUR);
    const weeks = buildHeatmap(state, noon + 2 * HOUR, 2);
    const cells = weeks.flatMap((w) => w.days);
    expect(cells.find((c) => c.key === today)?.status).toBe('relapse');
  });
});

describe('date helpers', () => {
  it('round-trips day keys and handles month/year boundaries', () => {
    expect(addDaysKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysKey('2024-03-01', -1)).toBe('2024-02-29');
    expect(parseDayKey('2026-02-31')).toBeNull();
    expect(parseDayKey('garbage')).toBeNull();
    expect(dayKey(parseDayKey('2026-07-04')!.getTime())).toBe('2026-07-04');
    const [s, e] = dayBounds('2026-07-04');
    expect(dayKey(s)).toBe('2026-07-04');
    expect(dayKey(e)).toBe('2026-07-05');
    expect(e - s).toBeGreaterThanOrEqual(23 * HOUR);
    expect(e - s).toBeLessThanOrEqual(25 * HOUR);
  });
});
