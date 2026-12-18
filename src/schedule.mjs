import { setTimeout as wait } from 'node:timers/promises';

export const schedules = {
  'dry-run': { count: 2, interval: 2000 },
  'six-hour': { count: 24, interval: 15 * 60_000 },
};

async function waitUntil(deadline, clock) {
  let remaining = deadline - clock.now();
  while (remaining > 0) {
    await clock.sleep(remaining);
    remaining = deadline - clock.now();
  }
}

export async function runSchedule(state, done, { scan, missed, checkpoint, finish }, clock = { now: Date.now, sleep: wait }) {
  const { count, interval } = schedules[state.mode];
  const timed = state.mode === 'six-hour';
  for (let slot = state.next; slot < count; slot++) {
    const number = slot + 1;
    const due = state.start + slot * interval;
    if (!done.has(number)) {
      if (timed) await waitUntil(due, clock);
      else if (slot > 0) await clock.sleep(interval);
      if (timed && clock.now() >= due + interval) missed(number);
      else await scan(number);
    }
    state.next = number;
    checkpoint();
  }
  // The last scan starts one interval before the observation window closes.
  if (timed) await waitUntil(state.start + count * interval, clock);
  finish(count);
}

export function timing(start, now = Date.now()) {
  return { time: new Date(now).toISOString(), elapsedMs: now - start };
}
