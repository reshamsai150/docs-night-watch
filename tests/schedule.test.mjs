import assert from 'node:assert/strict';
import test from 'node:test';
import { runSchedule, timing } from '../src/schedule.mjs';

const hour = 3_600_000;
const start = Date.UTC(2026, 0, 1);

async function simulate({ next = 0, elapsed = 0, lastDuration = 0 } = {}) {
  const state = { mode: 'six-hour', start, next };
  const scans = [];
  let finished;
  let now = start + elapsed;
  const clock = {
    now: () => now,
    sleep(ms) {
      // Force an early wake during the final wait, then honor the retry.
      now += state.next === 24 && ms > 1 ? ms - 1 : ms;
    },
  };
  await runSchedule(state, new Set(), {
    scan(number) {
      scans.push(now - start);
      if (number === 24) now += lastDuration;
    },
    missed: () => assert.fail('Unexpected missed slot'),
    checkpoint() {},
    finish() { finished = timing(state.start, now); },
  }, clock);
  return { scans, finished };
}

test('24 scans start at 0 through 5h45 and finish only at six full hours', async () => {
  const { scans, finished } = await simulate();
  assert.deepEqual(scans, Array.from({ length: 24 }, (_, i) => i * 900_000));
  assert.equal(finished.elapsedMs, 21_600_000);
  assert.equal(finished.time, '2026-01-01T06:00:00.000Z');
});

test('resuming after scan 24 still waits out the original window', async () => {
  const { scans, finished } = await simulate({ next: 24, elapsed: 6 * hour - 10_000 });
  assert.deepEqual(scans, []);
  assert.equal(finished.elapsedMs, 6 * hour);
});

test('elapsed time includes an overrun rather than reporting the planned duration', async () => {
  const { finished } = await simulate({ lastDuration: 20 * 60_000 });
  assert.equal(finished.elapsedMs, 6 * hour + 5 * 60_000);
});
