/**
 * MonotonicClock — the heart of Ironclad's "never goes backwards" guarantee.
 *
 * The effective time is the maximum of three sources:
 *   1. A monotonic extrapolation (anchorWall + elapsed performance.now()).
 *      performance.now() is immune to wall-clock changes, NTP jumps and
 *      timezone/DST switches during a session.
 *   2. The highest effective time ever observed (highWater), which is
 *      persisted so a rollback survives reloads and browser restarts.
 *   3. Date.now(), but ONLY when it is ahead of the other two. Forward jumps
 *      (device waking from sleep, being off for days, or the clock being set
 *      forward) are followed; backward jumps are ignored and protected.
 *
 * Whenever the effective time is ahead of the monotonic extrapolation, the
 * clock re-anchors to it, so time keeps flowing from the highest point reached.
 */

export interface ClockSources {
  wallNow(): number;
  monoNow(): number;
}

export const systemSources: ClockSources = {
  wallNow: () => Date.now(),
  monoNow: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
};

export interface ClockDiagnostics {
  effective: number;
  wall: number;
  highWater: number;
  /** effective - wall. Positive means the device clock is behind protected time. */
  offsetFromWall: number;
  /** Wall-clock rollbacks observed during this session. */
  rollbacks: number;
}

const ROLLBACK_EPSILON_MS = 1000;

function safeWall(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export class MonotonicClock {
  private readonly sources: ClockSources;
  private anchorWall: number;
  private anchorMono: number;
  private highWater: number;
  private lastWall: number;
  private rollbacks = 0;

  constructor(initialHighWater: number, sources: ClockSources = systemSources) {
    this.sources = sources;
    const rawWall = sources.wallNow();
    const wall = safeWall(rawWall, Number.isFinite(initialHighWater) && initialHighWater > 0 ? initialHighWater : 0);
    const mono = sources.monoNow();
    const hw = Number.isFinite(initialHighWater) && initialHighWater > 0 ? initialHighWater : 0;

    this.lastWall = wall;
    this.highWater = Math.max(wall, hw);
    this.anchorWall = this.highWater;
    this.anchorMono = mono;
  }

  /** Returns the protected, never-decreasing effective time in epoch ms. */
  now(): number {
    const rawWall = this.sources.wallNow();
    const mono = this.sources.monoNow();
    const wall = safeWall(rawWall, this.anchorWall);

    // performance.now() should be monotonic; guard against odd resets anyway.
    const monoElapsed = Number.isFinite(mono) ? Math.max(0, mono - this.anchorMono) : 0;
    const monotonicNow = this.anchorWall + monoElapsed;

    let effective = Math.max(monotonicNow, this.highWater);
    if (wall > effective) {
      // Device clock is ahead: follow it (sleep/resume, time offline, forward jump).
      effective = wall;
    }
    // Store whole milliseconds so persisted snapshots stay clean integers.
    effective = Math.floor(effective);

    if (wall < this.lastWall - ROLLBACK_EPSILON_MS) {
      this.rollbacks += 1;
    }
    this.lastWall = wall;

    if (effective > monotonicNow) {
      // Re-anchor so the monotonic clock continues from the new high point.
      this.anchorWall = effective;
      this.anchorMono = Number.isFinite(mono) ? mono : this.anchorMono;
    }
    if (effective > this.highWater) {
      this.highWater = effective;
    }
    return effective;
  }

  /** Highest effective time observed so far. Persist this value. */
  getHighWater(): number {
    return this.highWater;
  }

  /**
   * Raise the guard to cover previously persisted data (backup import or
   * recovery from the IndexedDB mirror). Never lowers the high-water mark.
   */
  raiseHighWater(value: number): void {
    if (!Number.isFinite(value) || value <= this.highWater) return;
    const mono = this.sources.monoNow();
    this.highWater = value;
    this.anchorWall = value;
    this.anchorMono = mono;
    this.now();
  }

  /**
   * Manual repair: re-calibrate to the device clock. This is the ONLY way the
   * timer can ever move backwards, and it must be triggered explicitly by the
   * user (e.g. after accidentally setting the device clock far in the future).
   */
  recalibrate(): number {
    const wall = safeWall(this.sources.wallNow(), this.anchorWall);
    const mono = this.sources.monoNow();
    this.anchorWall = wall;
    this.anchorMono = mono;
    this.highWater = wall;
    this.lastWall = wall;
    return wall;
  }

  diagnostics(effectiveNow: number = this.now()): ClockDiagnostics {
    const wall = safeWall(this.sources.wallNow(), effectiveNow);
    return {
      effective: effectiveNow,
      wall,
      highWater: this.highWater,
      offsetFromWall: effectiveNow - wall,
      rollbacks: this.rollbacks,
    };
  }
}
