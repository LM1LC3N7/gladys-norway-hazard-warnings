// -----------------------------------------------------------------------------
// Review r1, end to end: the pace of each reading key (never faster than the
// interval, whatever triggers it), Retry-After of a 5xx, the scene events
// (sent once, after Gladys took them, tried again), staleness, the clock of
// NVE, a withdrawn version, the avalanche reading shared by every
// municipality, and the error said for a known municipality.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/store.js';
import {
  BERGEN,
  CONFIG,
  F,
  HOUR,
  MINUTE,
  SECOND,
  TROMSO,
  addDevice,
  build,
  dev,
  reply,
  settle,
  today,
} from './helpers/app.js';

const run = (clock, ms = 30 * SECOND) => clock.advance(ms);

test('a key in error is read once per interval, whatever 5 device updates, 3 reconnections and a save do; requests stay 1 s apart', async (t) => {
  const { gladys, clock, nve, app } = await build(t);
  const base = nve.routes.municipality;
  nve.routes.municipality = (ctx) =>
    ctx.hazard === 'landslide' ? reply(400, '<html>bad</html>') : base(ctx);
  // Three devices added at once: the cycles chain, never closer than 1 s.
  await addDevice(gladys, BERGEN);
  await addDevice(gladys, TROMSO);
  await run(clock);
  const landslide = () => nve.requests.filter((r) => r.hazard === 'landslide').length;
  assert.equal(landslide(), 2, 'one per municipality');
  const device = gladys.fake.devices.find((d) => d.external_id === dev(BERGEN));
  for (let i = 0; i < 5; i += 1) {
    await gladys.fake.deviceUpdated({ ...device, name: `Bergen ${i}` });
    await clock.advance(5 * SECOND);
  }
  for (let i = 0; i < 3; i += 1) {
    await app.connected();
    await clock.advance(5 * SECOND);
  }
  await gladys.fake.configUpdated({ ...CONFIG });
  await clock.advance(5 * SECOND);
  assert.equal(landslide(), 2, 'nothing read again before the interval');
  assert.equal(nve.count('avalanche'), 1);
  await clock.advance(30 * MINUTE);
  assert.equal(landslide(), 4, 'read again at the interval');
  const times = nve.requests.map((r) => r.now);
  for (let i = 1; i < times.length; i += 1) {
    assert.ok(
      times[i] - times[i - 1] >= SECOND - 1,
      `requests ${i - 1} and ${i}: ${times[i] - times[i - 1]} ms`,
    );
  }
});

test('a restart reads a key in error no sooner than the interval (its attempt is in /data)', async (t) => {
  const store = createMemoryStore();
  const first = await build(t, { store });
  first.nve.routes.municipality = () => reply(400, 'bad');
  await addDevice(first.gladys, BERGEN);
  await run(first.clock);
  await first.app.stop();
  const second = await build(t, { store, start: first.clock.now() + MINUTE, connect: false });
  second.gladys.fake.devices.push(...first.gladys.fake.devices.map((d) => ({ ...d })));
  await second.gladys.connect();
  await settle(20);
  // A device updated right after the restart: the keys in error still wait.
  await second.gladys.fake.deviceUpdated({ ...second.gladys.fake.devices[0] });
  await second.clock.advance(10 * MINUTE);
  assert.equal(second.nve.count('municipality'), 0);
});

test('503 with Retry-After: the pause follows it (6 h here), kept in /data', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve } = await build(t, { store });
  nve.routes.municipality = () =>
    reply(503, '<html>maintenance</html>', { 'retry-after': '21600', 'content-type': 'text/html' });
  await addDevice(gladys, BERGEN);
  await run(clock, 5 * SECOND);
  const left = store.data.pause.until - clock.now();
  assert.ok(left > 6 * HOUR - MINUTE && left <= 6 * HOUR, `${left}`);
  const count = nve.requests.length;
  await clock.advance(5 * HOUR);
  assert.equal(nve.requests.length, count, 'nothing during the pause');
  assert.match(gladys.fake.connectionStatus.message.en, /next reading after 2026-12-20 16:00/);
});

test('scene event: a failure that may pass is tried again, sent once, marked sent only after Gladys took it; never twice', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve } = await build(t, { store });
  nve.levels.flood[BERGEN] = { [today(clock)]: 3 };
  const real = gladys.publishSceneEvent.bind(gladys);
  let failures = 1;
  let calls = 0;
  gladys.publishSceneEvent = async (key, data) => {
    calls += 1;
    if (failures-- > 0) throw new Error('socket closed');
    return real(key, data);
  };
  await addDevice(gladys, BERGEN);
  await run(clock);
  const marks = () => gladys.fake.sceneEvents.map((e) => e.data.min_level).sort();
  assert.deepEqual(marks(), ['3']);
  assert.deepEqual(
    Object.keys(store.data.outbox).map((k) => k.split('|')[3]),
    ['2'],
  );
  assert.ok(!Object.keys(store.data.fired).some((k) => k.endsWith('|2')), 'not marked sent');
  await clock.advance(31 * MINUTE);
  assert.deepEqual(marks(), ['2', '3']);
  assert.deepEqual(store.data.outbox, {});
  await clock.advance(2 * HOUR);
  assert.deepEqual(marks(), ['2', '3']);
  assert.equal(calls, 3);
});

test('scene event: still failing at a restart, sent by the next process once (from the outbox of /data)', async (t) => {
  const store = createMemoryStore();
  const first = await build(t, { store });
  first.nve.levels.flood[BERGEN] = { [today(first.clock)]: 2 };
  first.gladys.publishSceneEvent = async () => {
    throw new Error('Gladys restarting');
  };
  await addDevice(first.gladys, BERGEN);
  await run(first.clock);
  assert.equal(Object.keys(store.data.outbox).length, 1);
  await first.app.stop();
  const second = await build(t, { store, start: first.clock.now() + MINUTE, connect: false });
  second.gladys.fake.devices.push(...first.gladys.fake.devices.map((d) => ({ ...d })));
  await second.gladys.connect();
  await settle(20);
  await second.clock.advance(2 * HOUR);
  assert.deepEqual(
    second.gladys.fake.sceneEvents.map((e) => e.data.min_level),
    ['2'],
  );
  assert.deepEqual(store.data.outbox, {});
});

test('scene event: a 400 of Gladys is given up at once and said in the status', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve } = await build(t, { store });
  nve.levels.flood[BERGEN] = { [today(clock)]: 3 };
  let calls = 0;
  gladys.publishSceneEvent = async () => {
    calls += 1;
    throw Object.assign(new Error('payload refused'), { status: 400 });
  };
  await addDevice(gladys, BERGEN);
  await run(clock);
  await clock.advance(2 * HOUR);
  assert.equal(calls, 2, 'each mark tried once');
  assert.deepEqual(store.data.outbox, {});
  assert.match(gladys.fake.connectionStatus.message.en, /Gladys refused a scene event .*HTTP 400/);
});

test('stale after max(2 h, 3 intervals): with 120 min, a level read 2 h 30 ago is still known', async (t) => {
  const { gladys, clock, nve } = await build(t, { config: { ...CONFIG, poll_minutes: 120 } });
  nve.levels.flood[BERGEN] = { [today(clock)]: 2 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  nve.routes.municipality = () => reply(400, 'bad');
  await clock.advance(2 * HOUR + 30 * MINUTE);
  assert.ok(nve.count('municipality') >= 4, 'read again (and failed) at 120 min');
  assert.equal(gladys.fake.lastState(F('flood_today')), 2);
  await clock.advance(4 * HOUR);
  assert.equal(gladys.fake.lastState(F('flood_today')), 0);
});

test('during a pause of 6 h, a level becomes unknown (0) at 2 h without any reading', async (t) => {
  const { gladys, clock, nve } = await build(t);
  nve.levels.flood[BERGEN] = { [today(clock)]: 2 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  nve.routes.municipality = () => reply(503, 'down', { 'retry-after': '21600' });
  await clock.advance(31 * MINUTE);
  const count = nve.requests.length;
  await clock.advance(MINUTE + 60 * MINUTE);
  assert.equal(gladys.fake.lastState(F('flood_today')), 2, 'still fresh at 1 h 32');
  await clock.advance(32 * MINUTE);
  assert.equal(nve.requests.length, count, 'no reading during the pause');
  assert.equal(gladys.fake.lastState(F('flood_today')), 0, 'unknown at 2 h 04');
});

test('a 404 on the versioned paths: "update the integration", not connected', async (t) => {
  const { gladys, clock, nve } = await build(t);
  nve.routes.municipality = () =>
    reply(404, '<html>Not found</html>', { 'content-type': 'text/html' });
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /no longer served: update the integration/);
});

test('what is in force follows the clock of NVE (Date header), not a machine clock 3 h ahead', async (t) => {
  // The machine says 2026-12-21 08:30 in Oslo; NVE says 05:30: yesterday's warning is in force.
  const { gladys, clock, nve } = await build(t, {
    start: Date.UTC(2026, 11, 21, 7, 30),
    connect: false,
  });
  nve.date = () => new Date(clock.now() - 3 * HOUR).toUTCString();
  nve.levels.flood[BERGEN] = { '2026-12-20': 3, '2026-12-21': 1 };
  await gladys.connect();
  await settle(20);
  await clock.advance(SECOND);
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(gladys.fake.lastState(F('flood_today')), 3);
});

test('avalanche: one reading serves a municipality added later (no new request); /data keeps the watched regions only', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve } = await build(t, { store });
  nve.levels.avalanche[3010] = { [today(clock)]: 3 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(nve.count('avalanche'), 1);
  await clock.advance(5 * MINUTE);
  await addDevice(gladys, TROMSO);
  await run(clock);
  assert.equal(nve.count('avalanche'), 1, 'not read again for Tromsø');
  assert.equal(gladys.fake.lastState(F('avalanche_today', TROMSO)), 3);
  const saved = store.data.readings.avalanche;
  assert.deepEqual([...new Set(saved.warnings.map((w) => w.region))].sort(), [
    'Lyngen',
    'Tromsø',
    'Voss',
  ]);
  assert.ok(
    saved.warnings.every((w) => w.municipalities.every((m) => [BERGEN, TROMSO].includes(m))),
  );
});

test('a municipality of NVE\'s list that the answer does not name: a bad answer, never "not a municipality"', async (t) => {
  const { gladys, clock, nve } = await build(t);
  const base = nve.routes.municipality;
  nve.routes.municipality = (ctx) => (ctx.hazard === 'flood' ? reply(200, []) : base(ctx));
  await addDevice(gladys, BERGEN);
  await run(clock);
  const msg = gladys.fake.connectionStatus.message.en;
  assert.doesNotMatch(msg, /not a municipality/);
  assert.match(msg, /could not be read \(the answer names no warning for this municipality\)/);
  assert.equal(gladys.fake.lastState(F('flood_today')), 0);
});

test('every failure of a cycle is said, not only the last one', async (t) => {
  const { gladys, clock, nve } = await build(t);
  const base = nve.routes.municipality;
  nve.routes.municipality = (ctx) =>
    ctx.hazard === 'flood'
      ? reply(400, 'bad')
      : ctx.hazard === 'landslide'
        ? reply(200, '{')
        : base(ctx);
  await addDevice(gladys, BERGEN);
  await run(clock);
  const msg = gladys.fake.connectionStatus.message.en;
  assert.match(msg, /unexpected answer \(HTTP 400\); answer is not JSON/);
});

test('search: a 503 pauses every request and the pause reaches /data at once', async (t) => {
  const store = createMemoryStore();
  const { gladys, app, nve } = await build(t, { store });
  assert.equal(store.data.pause, null);
  app.memory.municipalities = null;
  nve.routes.list = () => reply(503, 'down');
  const ack = await gladys.fake.action('search_municipality', { query: 'Bergen' });
  assert.match(ack.data.message.en, /could not be read/);
  assert.equal(store.data.pause.streak, 1);
});
