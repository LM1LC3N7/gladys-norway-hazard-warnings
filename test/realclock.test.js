// -----------------------------------------------------------------------------
// The app on a REAL moving clock (sped up 600 times: 1 s real = 10 min
// simulated): the cycles come every interval (15 min simulated, never early,
// late at most 3 x under load), /data unreadable is read again every 10 s
// (sped up 20 times there), nothing runs after stop. Every wait has a real
// budget far above its need. The upper bounds only catch a period gone wrong
// (a loaded VM stalls a few seconds: never a failure); the lower bounds,
// "never early", are exact.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { HazardApp } from '../src/app.js';
import { registerHandlers } from '../src/handlers.js';
import { createMemoryStore } from '../src/store.js';
import { realClock, waitFor } from './helpers/clock.js';
import { BERGEN, CONFIG, SELECTOR, dev, fakeNve, memoryLogger } from './helpers/app.js';

function build(t, { speed, store }) {
  const clock = realClock({ speed });
  const nve = fakeNve(clock);
  const cycles = [];
  let app;
  const transport = (url, options) => {
    // The decision is spied (the monotonic time the cycle was decided), not
    // the requests: the gaps between them would blur the period.
    if (url.includes('/RegionSummary/')) cycles.push(app.lastReadAt);
    return nve.transport(url, options);
  };
  const gladys = createFakeGladys({
    selector: SELECTOR,
    config: { ...CONFIG, municipalities: BERGEN, poll_minutes: 15 },
  });
  app = new HazardApp({
    gladys,
    logger: memoryLogger(),
    transport,
    now: clock.now,
    monotonic: clock.monotonic,
    timers: clock.timers,
    store,
  });
  registerHandlers(gladys, app);
  t.after(async () => {
    await Promise.race([app.stop(), new Promise((resolve) => setTimeout(resolve, 500))]);
    clock.close();
  });
  return { clock, gladys, app, nve, cycles };
}

test('real clock: one cycle per interval, never early; nothing after stop', async (t) => {
  const { clock, gladys, app, nve, cycles } = build(t, { speed: 600, store: createMemoryStore() });
  await gladys.connect();
  await waitFor(() => gladys.fake.discoveredDevices.length === 1, 'Discovery', 10_000);
  const found = gladys.fake.discoveredDevices[0];
  await gladys.fake.deviceCreated({ ...found, features: found.features.map((f) => ({ ...f })) });
  assert.equal(found.external_id, dev(BERGEN));
  // 5 cycles = 4 intervals = 60 min simulated = 6 s real; 40 s real allowed.
  await waitFor(
    () => new Set(cycles.filter((at) => at !== undefined)).size >= 5,
    '5 cycles',
    40_000,
  );
  // The full cycles (a first reading of a device just added is not one of them).
  const full = [...new Set(cycles.filter((at) => at !== undefined))];
  const gaps = full.slice(1).map((at, i) => at - full[i]);
  for (const gap of gaps) assert.ok(gap >= 15 * 60_000 - 1 && gap <= 45 * 60_000, `gap ${gap}`);
  await app.stop();
  const count = nve.requests.length;
  await new Promise((resolve) => setTimeout(resolve, 3000)); // 30 min simulated
  assert.equal(nve.requests.length, count, 'no request after stop');
  assert.equal(clock.live, 0, 'no timer left');
});

test('real clock: /data unreadable read again every 10 s, never early, nothing sent', async (t) => {
  const store = createMemoryStore();
  store.unreadable = true;
  const { clock, gladys, nve } = build(t, { speed: 20, store });
  const loads = [];
  const load = store.load;
  store.load = () => {
    loads.push(clock.monotonic());
    return load();
  };
  await gladys.connect();
  await waitFor(() => loads.length >= 4, '4 reads of /data', 40_000);
  const gaps = loads.slice(1).map((at, i) => at - loads[i]);
  // 10 s simulated = 0.5 s real; up to 6 s real of stall allowed.
  for (const gap of gaps) assert.ok(gap >= 9_900 && gap <= 120_000, `gap ${gap}`);
  assert.equal(nve.requests.length, 0, 'nothing read while /data is unreadable');
});
