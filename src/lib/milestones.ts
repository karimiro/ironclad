import type { TrackerState } from './types';
import { DAY_MS, getSegments } from './streak';

export interface Milestone {
  id: string;
  days: number;
  title: string;
  description: string;
  icon: string;
  ms: number;
}

function m(days: number, title: string, description: string, icon: string): Milestone {
  return { id: `d${days}`, days, title, description, icon, ms: days * DAY_MS };
}

export const MILESTONES: Milestone[] = [
  m(1, 'First Step', '24 hours clean. The hardest day is already behind you.', 'footprints'),
  m(3, 'Momentum', 'Three days in. Your brain is starting to notice the change.', 'trending-up'),
  m(7, 'One Week Strong', 'Seven full days. A full week of choosing yourself.', 'flame'),
  m(14, 'Two Weeks', 'Reward pathways are beginning to reset. Keep going.', 'zap'),
  m(21, 'Habit Forming', '21 days — the new pattern is taking root.', 'sprout'),
  m(30, 'One Month', "A full month of discipline. You've proven it's possible.", 'calendar-check'),
  m(45, 'Six Weeks', '45 days of steady progress. Confidence is building.', 'shield'),
  m(60, 'Two Months', '60 days clean. This is who you are now.', 'gem'),
  m(90, 'Reboot Complete', 'The classic 90-day reboot. A true milestone.', 'trophy'),
  m(120, 'Four Months', '120 days. Consistency has become your superpower.', 'medal'),
  m(180, 'Half Year', 'Six months of freedom. Remarkable.', 'crown'),
  m(365, 'One Year Legend', 'A full year clean. A life transformed.', 'star'),
  m(500, 'Five Hundred', 'Five hundred days of showing up for yourself.', 'sparkles'),
  m(1000, 'Four Digits', "1,000 days. Legendary doesn't quite cover it.", 'sun'),
];

export interface NextMilestone {
  next: Milestone | null;
  previous: Milestone | null;
  /** 0..1 progress inside the current band toward `next`. */
  progress: number;
  remainingMs: number;
}

export function getNextMilestone(elapsedMs: number): NextMilestone {
  let previous: Milestone | null = null;
  for (const milestone of MILESTONES) {
    if (elapsedMs < milestone.ms) {
      const bandStart = previous ? previous.ms : 0;
      const band = milestone.ms - bandStart;
      const progress = band > 0 ? Math.min(1, Math.max(0, (elapsedMs - bandStart) / band)) : 0;
      return { next: milestone, previous, progress, remainingMs: milestone.ms - elapsedMs };
    }
    previous = milestone;
  }
  return { next: null, previous, progress: 1, remainingMs: 0 };
}

export interface BadgeStatus {
  milestone: Milestone;
  earned: boolean;
  earnedAt: number | null;
  /** Progress of the current streak toward this badge (1 when earned). */
  progress: number;
  remainingMs: number;
}

export function getBadgeStatuses(state: TrackerState, now: number): BadgeStatus[] {
  const segments = getSegments(state, now);
  const current = segments[segments.length - 1];
  return MILESTONES.map((milestone) => {
    let earnedAt: number | null = null;
    for (const seg of segments) {
      if (seg.durationMs >= milestone.ms) {
        earnedAt = seg.startedAt + milestone.ms;
        break;
      }
    }
    const earned = earnedAt !== null;
    const progress = earned ? 1 : Math.min(1, Math.max(0, current.durationMs / milestone.ms));
    const remainingMs = earned ? 0 : Math.max(0, milestone.ms - current.durationMs);
    return { milestone, earned, earnedAt, progress, remainingMs };
  });
}
