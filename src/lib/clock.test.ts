import { describe, expect, it } from 'vitest';
import { MonotonicClock, type ClockSources } from './clock';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

class FakeSources implements ClockSources {
  wall: number;
  mono: number;

  constructor(wall = 1_760_000_000_000, mono = 1000) {
    this.wall = wall;
    this.mono = mono;
  }

  wallNow = () => this.wall;
  monoNow = () => this.mono;

  /** Real time passes: both clocks advance together. */
  advance(ms: number) {
    this.wall += ms;
    this.mono += ms;
  }

  /** Monotonic clock advances while the wall clock stays frozen (NTP stall). */
  monoOnly(ms: number) {
    this.mono += ms;
  }

  /** Wall clock moves without the monotonic clock (e.g. user changes the device clock). */
  wallOnly(ms: number) {
    this.wall += ms;
  }

  /** Device sleeps: wall time passes, monotonic clock pauses. */
  sleep(ms: number) {
    this.wall += ms;
  }
}

describe('MonotonicClock', () => {
  it('tracks real elapsed time while clocks are normal', () => {
    const src = new FakeSources();
    const start = src.wall;
    const clock = new MonotonicClock(0, src);
    expect(clock.now()).toBe(start);
    src.advance(5000);
    expect(clock.now()).toBe(start + 5000);
    src.advance(HOUR);
    expect(clock.now()).toBe(start + HOUR + 5000);
  });

  it('never goes backwards when the wall clock is rolled back while running', () => {
    const src = new FakeSources();
    const clock = new MonotonicClock(0, src);
    src.advance(10_000);
    const before = clock.now();

    // User sets the device clock back by one hour.
    src.wallOnly(-HOUR);
    const afterRollback = clock.now();
    expect(afterRollback).toBeGreaterThanOrEqual(before);

    // Time keeps flowing monotonically even though the wall clock is behind.
    src.advance(3000);
    expect(clock.now()).toBe(before + 3000);
    expect(clock.now()).toBeGreaterThan(afterRollback);
  });

  it('keeps ticking from the monotonic clock when the wall clock is frozen', () => {
    const src = new FakeSources();
    const start = src.wall;
    const clock = new MonotonicClock(0, src);
    src.monoOnly(60_000);
    expect(clock.now()).toBe(start + 60_000);
    src.monoOnly(1000);
    expect(clock.now()).toBe(start + 61_000);
  });

  it('follows forward jumps (sleep/resume) and never returns after the clock is set back', () => {
    const src = new FakeSources();
    const clock = new MonotonicClock(0, src);
    src.advance(5000);
    const before = clock.now();

    // Device sleeps for 8 hours; performance.now() pauses, wall clock advances.
    src.sleep(8 * HOUR);
    const afterWake = clock.now();
    expect(afterWake).toBe(before + 8 * HOUR);

    // The device clock is then set back 8 hours — protected time must hold.
    src.wallOnly(-8 * HOUR);
    const afterRollback = clock.now();
    expect(afterRollback).toBeGreaterThanOrEqual(afterWake);

    src.advance(2000);
    expect(clock.now()).toBe(afterWake + 2000);
  });

  it('protects a rollback that happens across a reload using the persisted high-water mark', () => {
    const src = new FakeSources();
    const t0 = src.wall;
    const clock1 = new MonotonicClock(0, src);
    src.advance(10 * 60_000); // 10 minutes clean
    const protectedTime = clock1.now();
    const highWater = clock1.getHighWater();
    expect(highWater).toBe(t0 + 10 * 60_000);

    // The page reloads and the device clock has been set back one day.
    src.wall -= DAY;
    src.mono = 500; // performance.now() starts fresh in the new page
    const clock2 = new MonotonicClock(highWater, src);

    expect(clock2.now()).toBe(protectedTime); // not a single millisecond lost
    src.advance(4000);
    expect(clock2.now()).toBe(protectedTime + 4000);

    // Once the device clock is corrected and moves ahead, time follows it again.
    src.wallOnly(DAY + HOUR);
    expect(clock2.now()).toBe(protectedTime + 4000 + HOUR);
    expect(clock2.now()).toBeGreaterThan(protectedTime);
  });

  it('picks up offline time when the device was powered off and the clock is correct', () => {
    const src = new FakeSources();
    const clock1 = new MonotonicClock(0, src);
    src.advance(HOUR);
    const hw = clock1.getHighWater();

    // Device is off for 3 days.
    src.wall += 3 * DAY;
    src.mono = 42;
    const clock2 = new MonotonicClock(hw, src);
    expect(clock2.now()).toBe(src.wall);
  });

  it('never lowers the high-water mark when raiseHighWater is called with older data', () => {
    const src = new FakeSources();
    const clock = new MonotonicClock(0, src);
    src.advance(DAY);
    const hw = clock.getHighWater();
    clock.raiseHighWater(hw - DAY);
    clock.raiseHighWater(0);
    expect(clock.getHighWater()).toBe(hw);
    expect(clock.now()).toBeGreaterThanOrEqual(hw);

    clock.raiseHighWater(hw + 5 * DAY);
    expect(clock.getHighWater()).toBe(hw + 5 * DAY);
    expect(clock.now()).toBe(hw + 5 * DAY);
  });

  it('can only move backwards via an explicit recalibration', () => {
    const src = new FakeSources();
    const start = src.wall;
    const clock = new MonotonicClock(0, src);
    src.wallOnly(30 * DAY); // accidental future jump
    const jumped = clock.now();
    expect(jumped).toBe(start + 30 * DAY);

    src.wall = start + HOUR; // device clock fixed
    const recalibrated = clock.recalibrate();
    expect(recalibrated).toBe(start + HOUR);
    src.advance(1000);
    expect(clock.now()).toBe(start + HOUR + 1000);
  });

  it('reports diagnostics when the device clock is behind protected time', () => {
    const src = new FakeSources();
    const clock = new MonotonicClock(0, src);
    src.advance(HOUR);
    src.wallOnly(-2 * HOUR);
    const effective = clock.now();
    const diag = clock.diagnostics(effective);
    expect(diag.offsetFromWall).toBeGreaterThanOrEqual(2 * HOUR);
    expect(diag.rollbacks).toBeGreaterThanOrEqual(1);
    expect(diag.highWater).toBe(effective);
  });

  it('ignores invalid wall-clock readings', () => {
    const src = new FakeSources();
    const start = src.wall;
    const clock = new MonotonicClock(0, src);
    src.advance(1000);
    src.wall = Number.NaN;
    expect(Number.isFinite(clock.now())).toBe(true);
    expect(clock.now()).toBe(start + 1000);
  });

  it('is idempotent within the same instant', () => {
    const src = new FakeSources();
    const clock = new MonotonicClock(0, src);
    const a = clock.now();
    const b = clock.now();
    const c = clock.now();
    expect(a).toBe(b);
    expect(b).toBe(c);
  });
});
