import { describe, expect, it } from 'vitest';
import { MonotonicClock, type ClockSources } from './clock';
import { applyRelapse, completeOnboarding, createInitialState, undoLastRelapse } from './model';
import { STORAGE_KEY, loadState, saveState, type StorageLike } from './storage';
import { DAY_MS, HOUR_MS, MINUTE_MS, getStats } from './streak';
import type { TrackerState } from './types';

/**
 * End-to-end simulation of the tracker's persistence + timekeeping contract:
 *   "Once started, the streak stays running — it never resets or goes
 *    backwards on its own, across reloads, power-offs and clock changes."
 */

class SimDevice implements ClockSources {
  wall: number;
  mono: number;

  constructor(wall = 1_760_000_000_000, mono = 5000) {
    this.wall = wall;
    this.mono = mono;
  }

  wallNow = () => this.wall;
  monoNow = () => this.mono;

  /** Real time passes while the page is open. */
  advance(ms: number) {
    this.wall += ms;
    this.mono += ms;
  }

  /** User changes the device clock backwards (monotonic clock is unaffected). */
  rollbackWall(ms: number) {
    this.wall -= ms;
  }

  /** User changes the device clock forwards (monotonic clock is unaffected). */
  forwardWall(ms: number) {
    this.wall += ms;
  }

  /** Device is switched off for a while, then the page is opened fresh. */
  powerOff(ms: number) {
    this.wall += ms;
    this.mono = 100 + (ms % 997); // performance.now() restarts with the new page
  }
}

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

/** A single "page session": loads state, ticks, and saves like the real store does. */
class SimTab {
  state: TrackerState;
  clock: MonotonicClock;
  private storage: MemStorage;

  constructor(device: SimDevice, storage: MemStorage) {
    this.storage = storage;
    const loaded = loadState(storage);
    this.state = loaded ? loaded.state : createInitialState(device.wallNow());
    this.clock = new MonotonicClock(this.state.highWater, device);
  }

  /** Persists the tick exactly like the real store: high-water mark + snapshot. */
  tick(): number {
    const now = this.clock.now();
    this.state = {
      ...this.state,
      highWater: Math.max(this.state.highWater, this.clock.getHighWater(), now),
    };
    saveState(this.state, this.storage);
    return now;
  }

  elapsed(now: number): number {
    return Math.max(0, now - this.state.startedAt);
  }

  save() {
    saveState(this.state, this.storage);
  }
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

describe('tracker persistence simulation', () => {
  it('runs 30 days with reloads and power-offs, never resetting or losing time', () => {
    const TICK = MINUTE_MS;
    const TICKS_PER_DAY = DAY_MS / TICK;
    const device = new SimDevice();
    const storage = new MemStorage();

    let tab = new SimTab(device, storage);
    // User already started 3 days before installing the app.
    let now = tab.tick();
    tab.state = completeOnboarding(tab.state, now, now - 3 * DAY_MS);
    tab.save();
    const startedAt = tab.state.startedAt;

    let lastElapsed = tab.elapsed(now);
    expect(lastElapsed).toBe(3 * DAY_MS);

    let totalPowerOff = 0;
    let reloads = 0;

    for (let step = 1; step <= 30 * TICKS_PER_DAY; step += 1) {
      device.advance(TICK);
      now = tab.tick();
      let elapsed = tab.elapsed(now);
      expect(elapsed).toBeGreaterThanOrEqual(lastElapsed);
      lastElapsed = elapsed;

      // Reload the page every ~5 hours.
      if (step % 300 === 0) {
        tab = new SimTab(device, storage);
        now = tab.tick();
        elapsed = tab.elapsed(now);
        expect(elapsed).toBeGreaterThanOrEqual(lastElapsed);
        expect(tab.state.startedAt).toBe(startedAt);
        reloads += 1;
        lastElapsed = elapsed;
      }

      // Power the device off for 1–8 hours every ~16.7 hours.
      if (step % 1000 === 0) {
        const off = HOUR_MS + ((step * 7919) % (7 * HOUR_MS));
        device.powerOff(off);
        totalPowerOff += off;
        tab = new SimTab(device, storage);
        now = tab.tick();
        elapsed = tab.elapsed(now);
        // Waking up picks up the whole offline period — no reset, no lost time.
        expect(elapsed).toBeGreaterThanOrEqual(lastElapsed + off - MINUTE_MS);
        expect(tab.state.startedAt).toBe(startedAt);
        lastElapsed = elapsed;
      }
    }

    expect(reloads).toBeGreaterThan(40);
    expect(tab.state.relapses).toHaveLength(0);
    expect(tab.state.startedAt).toBe(startedAt);
    expect(lastElapsed).toBeGreaterThanOrEqual(33 * DAY_MS); // 3 pre-install + 30 simulated
    expect(lastElapsed).toBeGreaterThanOrEqual(30 * DAY_MS + totalPowerOff - 5 * MINUTE_MS);

    // A final fresh session (simulating tomorrow) still sees the same streak.
    device.advance(6 * HOUR_MS);
    const nextDay = new SimTab(device, storage);
    const nextNow = nextDay.tick();
    expect(nextDay.state.startedAt).toBe(startedAt);
    expect(nextDay.elapsed(nextNow)).toBeGreaterThanOrEqual(lastElapsed + 6 * HOUR_MS - 1000);
    const stats = getStats(nextDay.state, nextNow);
    expect(stats.resets).toBe(0);
    expect(stats.currentMs).toBe(nextDay.elapsed(nextNow));
  });

  it('survives 40 days of random clock tampering, reloads and power-offs without ever going backwards', () => {
    const TICK = MINUTE_MS;
    const TOTAL_STEPS = 40 * (DAY_MS / TICK);
    const random = rng(20261219);
    const device = new SimDevice();
    const storage = new MemStorage();

    let tab = new SimTab(device, storage);
    let now = tab.tick();
    tab.state = completeOnboarding(tab.state, now, now - DAY_MS);
    tab.save();
    const startedAt = tab.state.startedAt;

    let lastElapsed = tab.elapsed(now);
    let rollbacks = 0;
    let forwardJumps = 0;

    for (let step = 1; step <= TOTAL_STEPS; step += 1) {
      device.advance(TICK);
      now = tab.tick();
      let elapsed = tab.elapsed(now);
      expect(elapsed).toBeGreaterThanOrEqual(lastElapsed);
      lastElapsed = elapsed;

      // Clock tampering every ~8 hours.
      if (step % 500 === 0) {
        const r = random();
        if (r < 0.45) {
          device.rollbackWall(MINUTE_MS + Math.floor(random() * 45 * DAY_MS));
          rollbacks += 1;
        } else if (r < 0.75) {
          device.forwardWall(MINUTE_MS + Math.floor(random() * 12 * HOUR_MS));
          forwardJumps += 1;
        }
        now = tab.tick();
        elapsed = tab.elapsed(now);
        expect(elapsed).toBeGreaterThanOrEqual(lastElapsed);
        lastElapsed = elapsed;
      }

      // Reload every ~6.3 hours.
      if (step % 377 === 0) {
        tab = new SimTab(device, storage);
        now = tab.tick();
        elapsed = tab.elapsed(now);
        expect(elapsed).toBeGreaterThanOrEqual(lastElapsed);
        expect(tab.state.startedAt).toBe(startedAt);
        lastElapsed = elapsed;
      }

      // Power off every ~15 hours.
      if (step % 900 === 0) {
        device.powerOff(HOUR_MS + Math.floor(random() * 7 * HOUR_MS));
        tab = new SimTab(device, storage);
        now = tab.tick();
        elapsed = tab.elapsed(now);
        expect(elapsed).toBeGreaterThanOrEqual(lastElapsed);
        expect(tab.state.startedAt).toBe(startedAt);
        lastElapsed = elapsed;
      }
    }

    expect(rollbacks).toBeGreaterThan(15);
    expect(forwardJumps).toBeGreaterThan(5);
    expect(tab.state.relapses).toHaveLength(0);
    expect(tab.state.startedAt).toBe(startedAt);
    expect(lastElapsed).toBeGreaterThanOrEqual(41 * DAY_MS); // at least the real time that passed
    expect(tab.state.highWater).toBeGreaterThanOrEqual(now);
  });

  it('a one-year device clock rollback does not change or reset the running streak', () => {
    const device = new SimDevice();
    const storage = new MemStorage();
    let tab = new SimTab(device, storage);
    let now = tab.tick();
    tab.state = completeOnboarding(tab.state, now, now);
    tab.save();
    const startedAt = tab.state.startedAt;

    // Five days clean.
    for (let i = 0; i < 5 * 24; i += 1) {
      device.advance(HOUR_MS);
      now = tab.tick();
    }
    const elapsedAfterFiveDays = tab.elapsed(now);
    expect(elapsedAfterFiveDays).toBe(5 * DAY_MS);

    // Device clock is set back a full year, then the page is reloaded.
    device.rollbackWall(365 * DAY_MS);
    tab = new SimTab(device, storage);
    now = tab.tick();
    expect(tab.state.startedAt).toBe(startedAt);
    expect(tab.state.relapses).toHaveLength(0);
    expect(tab.elapsed(now)).toBeGreaterThanOrEqual(elapsedAfterFiveDays);

    // Another day passes on the (wrong) device clock — the timer still advances.
    for (let i = 0; i < 24; i += 1) {
      device.advance(HOUR_MS);
      now = tab.tick();
    }
    expect(tab.elapsed(now)).toBe(elapsedAfterFiveDays + DAY_MS);
    expect(tab.state.startedAt).toBe(startedAt);
  });

  it('recovers from a corrupted primary snapshot without resetting the streak', () => {
    const TICK = MINUTE_MS;
    const device = new SimDevice();
    const storage = new MemStorage();
    let tab = new SimTab(device, storage);
    let now = tab.tick();
    tab.state = completeOnboarding(tab.state, now, now);
    tab.save();
    const startedAt = tab.state.startedAt;

    // Five days of running.
    for (let i = 0; i < 5 * (DAY_MS / TICK); i += 1) {
      device.advance(TICK);
      now = tab.tick();
    }
    const elapsedBeforeFault = tab.elapsed(now);

    // Double fault: primary storage is corrupted AND the device clock jumps back 2 days.
    storage.setItem(STORAGE_KEY, '{"broken": tru');
    device.rollbackWall(2 * DAY_MS);
    tab = new SimTab(device, storage);
    now = tab.tick();
    expect(tab.state.startedAt).toBe(startedAt);
    expect(tab.state.relapses).toHaveLength(0);
    expect(tab.elapsed(now)).toBeGreaterThanOrEqual(elapsedBeforeFault - TICK);

    // And it keeps ticking from there.
    device.advance(HOUR_MS);
    now = tab.tick();
    expect(tab.elapsed(now)).toBeGreaterThanOrEqual(elapsedBeforeFault - TICK + HOUR_MS);
  });

  it('only resets on an explicit relapse, keeps history, and undo restores the streak', () => {
    const TICK = MINUTE_MS;
    const device = new SimDevice();
    const storage = new MemStorage();
    let tab = new SimTab(device, storage);
    let now = tab.tick();
    tab.state = completeOnboarding(tab.state, now, now - 2 * DAY_MS);
    tab.save();
    const originalStart = tab.state.startedAt;

    // Run for 5 more days (7-day streak total).
    for (let i = 0; i < 5 * (DAY_MS / TICK); i += 1) {
      device.advance(TICK);
      now = tab.tick();
    }
    const streakBeforeReset = tab.elapsed(now);
    expect(streakBeforeReset).toBe(7 * DAY_MS);

    // Explicit relapse.
    device.advance(TICK);
    const resetAt = tab.clock.now();
    tab.state = applyRelapse(tab.state, resetAt, { trigger: 'Stress', note: 'explicit reset' });
    tab.save();
    now = tab.tick();
    expect(tab.elapsed(now)).toBeLessThanOrEqual(TICK);
    expect(tab.state.relapses).toHaveLength(1);
    expect(tab.state.relapses[0].durationMs).toBe(streakBeforeReset + TICK);
    expect(tab.state.startedAt).toBe(resetAt);

    // Reloading after a reset must stay reset (the reset is now the new baseline).
    device.advance(HOUR_MS);
    tab = new SimTab(device, storage);
    now = tab.tick();
    expect(tab.elapsed(now)).toBeGreaterThanOrEqual(HOUR_MS);
    expect(tab.elapsed(now)).toBeLessThan(HOUR_MS + 2 * TICK);
    expect(tab.state.relapses).toHaveLength(1);

    // Undo restores the 7-day streak and keeps counting from the original start.
    const undoAt = tab.clock.now();
    tab.state = undoLastRelapse(tab.state, undoAt);
    tab.save();
    expect(tab.state.relapses).toHaveLength(0);
    expect(tab.state.startedAt).toBe(originalStart);
    now = tab.tick();
    expect(tab.elapsed(now)).toBeGreaterThanOrEqual(7 * DAY_MS + HOUR_MS);

    // Undo survives a reload too.
    tab = new SimTab(device, storage);
    now = tab.tick();
    expect(tab.state.startedAt).toBe(originalStart);
    expect(tab.state.relapses).toHaveLength(0);
    const stats = getStats(tab.state, now);
    expect(stats.resets).toBe(0);
    expect(stats.bestIsCurrent).toBe(true);
  });
});
