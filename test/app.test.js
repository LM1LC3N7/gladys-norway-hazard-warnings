// -----------------------------------------------------------------------------
// The app end to end: the SDK's fake Gladys, the wiring of the container
// (src/handlers.js), a fake NVE API (synthetic answers) and a virtual clock.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createMemoryStore } from '../src/store.js';
import { addDays } from '../src/time.js';
import {
  BERGEN,
  CONFIG,
  DAY,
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

/** Lets a cycle with its 1 s gaps run to the end. */
const run = (clock, ms = 30 * SECOND) => clock.advance(ms);

test('Discovery: one device per municipality typed, by name or number; nothing read before it is added', async (t) => {
  const { gladys, nve } = await build(t);
  const offered = gladys.fake.discoveredDevices.map((d) => [d.external_id, d.name]);
  assert.deepEqual(offered, [
    [dev(BERGEN), 'Hazards – Bergen'],
    [dev(TROMSO), 'Hazards – Tromsø'],
  ]);
  assert.equal(nve.count('municipality'), 0);
  assert.equal(nve.count('avalanche'), 0);
  assert.equal(nve.count('list'), 1);
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.match(status.message.en, /2 municipalities are waiting in the Discovery tab/);
  assert.match(status.message.fr, /ajoutez-les/);
});

test('a device added: levels, tomorrow, the whole text, dated and attributed; status with the attributions', async (t) => {
  const { gladys, clock, nve } = await build(t);
  const d = today(clock);
  nve.levels.flood[BERGEN] = { [d]: 3, [addDays(d, 1)]: 2 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(gladys.fake.lastState(F('flood_today')), 3);
  assert.equal(gladys.fake.lastState(F('flood_tomorrow')), 2);
  assert.equal(gladys.fake.lastState(F('landslide_today')), 1);
  assert.equal(gladys.fake.lastState(F('avalanche_today')), 1);
  const text = gladys.fake.lastState(F('flood_text'));
  // Every part, in order, whole.
  const order = [
    'Flood – Orange',
    'Valid: 2026-12-20 07:00 – 2026-12-21 06:59 (Norwegian time)',
    'flood warning level 3',
    'Warning: Warning text flood 3.',
    'Consequences: Consequences flood 3.',
    'Advice: Advice flood 3.',
    'What the level means: Meaning of level 3.',
    'Causes: Rain, Snowmelt',
    'Danger type: Flood',
    'Update 2026-12-20 08:15: Update two.',
    'Update 2026-12-19 16:00: Update one.',
    'Read from NVE: 2026-12-20 10:00',
    'Varsler fra Flomvarslingen i Norge og www.varsom.no.',
  ];
  let at = -1;
  for (const part of order) {
    const i = text.indexOf(part);
    assert.ok(i > at, `${part} missing or out of order in:\n${text}`);
    at = i;
  }
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  for (const name of ['Flomvarslingen', 'Jordskredvarslingen', 'Snøskredvarslingen']) {
    assert.match(status.message.en, new RegExp(`Varsler fra ${name} i Norge og www.varsom.no`));
  }
  // One request at a time, the User-Agent of the module, JSON asked.
  assert.equal(nve.peak, 1);
  for (const r of nve.requests) {
    assert.match(
      r.headers['User-Agent'],
      /^gladys-norway-hazard-warnings\/\d+\.\d+\.\d+ \(\+https:/,
    );
    assert.equal(r.headers.Accept, 'application/json');
  }
});

test('at 03:00 in Oslo the warning in force is the one of the day before (07:00 to 06:59)', async (t) => {
  // 2026-12-21 03:00 Oslo = 02:00 UTC.
  const { gladys, clock, nve } = await build(t, { start: Date.UTC(2026, 11, 21, 2, 0, 0) });
  nve.levels.flood[BERGEN] = { '2026-12-20': 2, '2026-12-21': 4 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  const asked = nve.requests.find((r) => r.kind === 'municipality');
  assert.equal(asked.start, '2026-12-20');
  assert.equal(asked.end, '2026-12-23');
  assert.equal(gladys.fake.lastState(F('flood_today')), 2);
  assert.equal(gladys.fake.lastState(F('flood_tomorrow')), 4);
  // At 07:00 the next warning is in force, without a new reading.
  const before = nve.count('avalanche');
  await clock.advance(4 * HOUR + MINUTE);
  assert.equal(gladys.fake.lastState(F('flood_today')), 4);
  assert.ok(nve.count('avalanche') - before <= 9, 'at most one cycle per 30 min');
});

test('an unknown municipality is never "green": NVE answers green for any number, the module says unknown', async (t) => {
  const { gladys, clock, nve } = await build(t, {
    config: { ...CONFIG, municipalities: '4601' },
    routes: {
      // The list unreadable (not a pause): a number is offered as typed.
      list: () => reply(200, '<html>maintenance</html>', { 'content-type': 'text/html' }),
    },
  });
  // Without the list, a number is offered; the answer must name it.
  nve.routes.municipality = ({ hazard, start }) =>
    reply(200, [
      {
        ActivityLevel: '1',
        MainText: 'Green level',
        MunicipalityList: [],
        ValidFrom: `${start}T07:00:00`,
        ValidTo: `${addDays(start, 1)}T06:59:59`,
        hazard,
      },
    ]);
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(gladys.fake.lastState(F('flood_today')), 0);
  assert.match(gladys.fake.lastState(F('flood_text')), /^Unknown/);
  assert.match(gladys.fake.connectionStatus.message.en, /4601.*not a municipality of Norway/);
});

test('names: ambiguous and unknown ones are said, never guessed; invalid entries set aside', async (t) => {
  const { gladys } = await build(t, {
    config: { ...CONFIG, municipalities: 'Herøy, Atlantis, 0301, <script>' },
  });
  const msg = gladys.fake.connectionStatus.message.en;
  assert.match(msg, /“Herøy” names several municipalities \(1515 Herøy, 1818 Herøy\)/);
  assert.match(msg, /“Atlantis” is not a municipality/);
  assert.match(msg, /Ignored/);
  assert.doesNotMatch(msg, /<script>/);
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((d) => d.external_id),
    [dev('0301')],
  );
});

test('scene trigger: one event per mark reached, sent once, after /data has it; a rise sends the new marks', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve } = await build(t, { store });
  const d = today(clock);
  nve.levels.landslide[BERGEN] = { [d]: 3 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  const events = gladys.fake.sceneEvents.filter((e) => e.key === 'warning_level_reached');
  assert.deepEqual(
    events.map((e) => [e.data.hazard, e.data.min_level, e.data.level]),
    [
      ['landslide', '2', 3],
      ['landslide', '3', 3],
    ],
  );
  const data = events[0].data;
  assert.equal(data.device, dev(BERGEN));
  assert.equal(data.municipality, 'Bergen');
  assert.equal(data.valid_from, '2026-12-20T06:00:00.000Z');
  assert.equal(data.valid_to, '2026-12-21T06:00:00.000Z');
  assert.ok(data.text.length <= 1000);
  assert.match(data.text, /Advice: Advice landslide 3\./);
  assert.ok(Object.keys(store.data.fired).length === 2);
  // Read again: nothing new.
  await clock.advance(31 * MINUTE);
  assert.equal(gladys.fake.sceneEvents.length, 2);
  // Risen to red: mark 4 only.
  nve.levels.landslide[BERGEN] = { [d]: 4 };
  await clock.advance(31 * MINUTE);
  assert.deepEqual(
    gladys.fake.sceneEvents.slice(2).map((e) => e.data.min_level),
    ['4'],
  );
});

test('scene trigger: not sent while /data cannot save it, sent once it can; never twice after a restart', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve, app } = await build(t, { store });
  nve.levels.flood[BERGEN] = { [today(clock)]: 2 };
  store.failSave = true;
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(gladys.fake.sceneEvents.length, 0);
  assert.equal(gladys.fake.lastState(F('flood_today')), 2, 'the state is not held back');
  store.failSave = false;
  await clock.advance(31 * MINUTE);
  assert.equal(gladys.fake.sceneEvents.length, 1);
  await app.stop();
  // A new process on the same /data and the same devices.
  const again = await build(t, { store, start: clock.now() });
  again.nve.levels.flood[BERGEN] = { [today(again.clock)]: 2 };
  await addDevice(again.gladys, BERGEN);
  await again.clock.advance(40 * MINUTE);
  assert.equal(again.gladys.fake.sceneEvents.length, 0);
});

test('429 with Retry-After: every request paused, kept in /data, the status says until when', async (t) => {
  const store = createMemoryStore();
  let limited = true;
  const { gladys, clock, nve, app } = await build(t, { store });
  nve.routes.avalanche = () =>
    limited
      ? reply(429, '<html>slow down</html>', { 'retry-after': '3600', 'content-type': 'text/html' })
      : reply(200, []);
  await addDevice(gladys, BERGEN);
  await run(clock);
  const count = nve.requests.length;
  assert.ok(store.data.pause.until >= clock.now() + 59 * MINUTE);
  assert.match(gladys.fake.connectionStatus.message.en, /asked to slow down/);
  await clock.advance(50 * MINUTE);
  assert.equal(nve.requests.length, count, 'nothing during the pause');
  // A restart during the pause keeps it.
  await app.stop();
  const again = await build(t, { store, start: clock.now() });
  await addDevice(again.gladys, BERGEN);
  await again.clock.advance(5 * MINUTE);
  assert.equal(again.nve.requests.filter((r) => r.kind !== 'list').length, 0);
  limited = false;
});

test('503: every request paused 1 min, doubled at each new failure, kept in /data; a good answer ends it', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve } = await build(t, { store });
  let down = 3;
  const failed = [];
  const base = nve.routes.municipality;
  nve.routes.municipality = (ctx) => {
    if (down-- > 0) {
      failed.push(ctx.now);
      return reply(503, '<html>oops</html>', { 'content-type': 'text/html' });
    }
    return base(ctx);
  };
  await addDevice(gladys, BERGEN);
  await run(clock, 5 * SECOND);
  assert.equal(failed.length, 1);
  assert.equal(store.data.pause.streak, 1);
  const left = store.data.pause.until - clock.now();
  assert.ok(left > 50 * SECOND && left <= MINUTE, `${left}`);
  assert.equal(nve.count('avalanche'), 0, 'the rest of the cycle waits too');
  await clock.advance(31 * MINUTE);
  assert.equal(failed.length, 2);
  assert.equal(store.data.pause.streak, 2);
  const doubled = store.data.pause.until - failed[1];
  assert.ok(doubled >= 2 * MINUTE - SECOND && doubled <= 2 * MINUTE + SECOND, `${doubled}`);
  await clock.advance(31 * MINUTE);
  await clock.advance(31 * MINUTE);
  assert.equal(failed.length, 3);
  const gaps = failed.slice(1).map((x, i) => x - failed[i]);
  for (const gap of gaps) assert.ok(gap >= 29 * MINUTE, `gap ${gap}`);
  assert.equal(store.data.pause, null);
  assert.equal(gladys.fake.lastState(F('flood_today')), 1, 'read once the pause is over');
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('HTML, torn JSON or another shape is never "no warning": the last good level stays until too old, then unknown (0)', async (t) => {
  const { gladys, clock, nve } = await build(t);
  nve.levels.flood[BERGEN] = { [today(clock)]: 2, [addDays(today(clock), 1)]: 2 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.equal(gladys.fake.lastState(F('flood_today')), 2);
  nve.routes.municipality = () =>
    reply(200, '<!doctype html><title>maintenance</title>', { 'content-type': 'text/html' });
  await clock.advance(31 * MINUTE);
  assert.equal(gladys.fake.lastState(F('flood_today')), 2, 'still fresh');
  assert.match(gladys.fake.connectionStatus.message.en, /could not be read \(answer is not JSON\)/);
  // Stale after max(2 h, 3 x 30 min) = 2 h.
  await clock.advance(2 * HOUR);
  assert.equal(gladys.fake.lastState(F('flood_today')), 0);
  assert.equal(gladys.fake.lastState(F('flood_tomorrow')), 0);
  assert.match(
    gladys.fake.lastState(F('flood_text')),
    /^Unknown: the NVE warnings could not be read since 2026-12-20 10:00/,
  );
  nve.routes.municipality = () => reply(200, '[{"ActivityLevel":"1"');
  await clock.advance(31 * MINUTE);
  assert.equal(gladys.fake.lastState(F('flood_today')), 0);
  // A portal page answering JSON-looking text as HTML is not NVE.
  nve.routes.municipality = () => reply(200, '[]', { 'content-type': 'text/html' });
  await clock.advance(31 * MINUTE);
  assert.match(gladys.fake.connectionStatus.message.en, /answer is not JSON/);
});

test('one municipality in error does not stop the others', async (t) => {
  const { gladys, clock, nve } = await build(t);
  const base = nve.routes.municipality;
  nve.routes.municipality = (ctx) => (ctx.id === BERGEN ? reply(400, 'bad') : base(ctx));
  nve.levels.flood[TROMSO] = { [today(clock)]: 2 };
  await addDevice(gladys, BERGEN);
  await addDevice(gladys, TROMSO);
  await run(clock);
  assert.equal(gladys.fake.lastState(F('flood_today', TROMSO)), 2);
  assert.equal(gladys.fake.lastState(F('flood_today', BERGEN)), 0);
});

test('a restart reads no sooner than the interval, from the time of the attempt kept in /data; the cache is shown, dated', async (t) => {
  const store = createMemoryStore();
  const first = await build(t, { store });
  first.nve.levels.flood[BERGEN] = { [today(first.clock)]: 2 };
  await addDevice(first.gladys, BERGEN);
  await run(first.clock, 5 * MINUTE);
  await first.app.stop();
  const startAgain = first.clock.now() + 5 * MINUTE;
  const second = await build(t, {
    store,
    start: startAgain,
    connect: false,
  });
  second.gladys.fake.devices.push(...first.gladys.fake.devices.map((d) => ({ ...d })));
  await second.gladys.connect();
  await settle(20);
  assert.equal(second.gladys.fake.lastState(F('flood_today')), 2, 'from the cache');
  await second.clock.advance(15 * MINUTE);
  assert.equal(second.nve.requests.filter((r) => r.kind === 'municipality').length, 0);
  await second.clock.advance(15 * MINUTE);
  assert.ok(second.nve.requests.filter((r) => r.kind === 'municipality').length > 0);
});

test('/data unreadable: nothing read nor sent, the status says so, read again every 10 s', async (t) => {
  const store = createMemoryStore();
  store.unreadable = true;
  const { gladys, clock, nve } = await build(t, { store });
  assert.equal(nve.requests.length, 0);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /\/data\) cannot be read/);
  const loads = store.loads;
  await clock.advance(35 * SECOND);
  assert.ok(store.loads - loads >= 3 && store.loads - loads <= 4, `${store.loads - loads}`);
  store.unreadable = false;
  await clock.advance(11 * SECOND);
  assert.equal(nve.count('list'), 1);
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('getConfig() failing once in connected: tried again, then started', async (t) => {
  const { gladys, clock, nve } = await build(t, { connect: false });
  const real = gladys.getConfig.bind(gladys);
  let calls = 0;
  gladys.getConfig = async () => {
    calls += 1;
    // The first call is the fake's own connect(); the app's comes next.
    if (calls === 2) throw new Error('Gladys unreachable');
    return real();
  };
  await gladys.connect();
  await settle(20);
  assert.match(gladys.fake.connectionStatus.message.en, /configuration could not be read/);
  assert.equal(nve.requests.length, 0);
  await clock.advance(6 * SECOND);
  assert.equal(nve.count('list'), 1);
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('stop: the request in flight is cut, no timer nor request after; a hanging save does not hold it', async (t) => {
  const store = createMemoryStore();
  const { gladys, clock, nve, app } = await build(t, { store });
  nve.routes.municipality = () => 'hang';
  await addDevice(gladys, BERGEN);
  await settle(10);
  const save = store.save;
  store.save = () => new Promise(() => {});
  const stopping = app.stop();
  await clock.advance(3 * SECOND);
  await stopping;
  store.save = save;
  assert.equal(nve.aborted, 1, 'the request in flight is cut');
  const count = nve.requests.length;
  await clock.advance(2 * HOUR);
  assert.equal(nve.requests.length, count);
  assert.equal(clock.pending, 0, 'no timer left');
  // A button pressed after stop sends nothing either.
  app.memory.municipalities = null;
  await gladys.fake.action('search_municipality', { query: 'Bergen' });
  assert.equal(nve.requests.length, count);
});

test('avalanche: the highest rated region, B regions "not rated" (0, said), region texts whole', async (t) => {
  const { gladys, clock, nve } = await build(t, {
    config: { ...CONFIG, municipalities: '5501, 0301' },
  });
  nve.levels.avalanche[3010] = { [today(clock)]: 3 };
  await addDevice(gladys, TROMSO);
  await addDevice(gladys, '0301');
  await run(clock);
  assert.equal(gladys.fake.lastState(F('avalanche_today', TROMSO)), 3);
  const text = gladys.fake.lastState(F('avalanche_text', TROMSO));
  assert.match(text, /Avalanche danger – 1 Level – Tromsø/);
  assert.match(text, /Avalanche danger – 3 Level – Lyngen/);
  assert.match(text, /Avalanche problem 1: Wind drifted snow .*Aspects: N, NE, NW/);
  assert.match(text, /Mountain weather: Partly cloudy\. No precipitation\. Wind: Direction SW/);
  assert.match(text, /Varsler fra Snøskredvarslingen i Norge og www\.varsom\.no/);
  assert.equal(gladys.fake.lastState(F('avalanche_today', '0301')), 0);
  assert.match(gladys.fake.lastState(F('avalanche_text', '0301')), /not rated by NVE/);
  assert.equal(nve.count('avalanche'), 1, 'one request for every municipality');
});

test('widget: valid content, one tile per hazard, whole warnings (cut between parts, with the link)', async (t) => {
  const { gladys, clock, nve } = await build(t);
  const d = today(clock);
  nve.levels.flood[BERGEN] = { [d]: 4 };
  nve.extra.flood[BERGEN] = { [d]: { AdviceText: 'Long advice. '.repeat(200) } };
  await addDevice(gladys, BERGEN);
  await run(clock);
  for (const language of ['en', 'fr', 'nb']) {
    const ack = await gladys.fake.widgetGet('warnings', {
      settings: { device: dev(BERGEN) },
      language,
    });
    const content = ack.data.content;
    const report = validateWidgetContent(content);
    assert.deepEqual(report.errors ?? [], [], JSON.stringify(report));
    const tiles = content.components.filter((c) => c.type === 'value');
    assert.equal(tiles.length, 3);
    const cards = content.components.find((c) => c.type === 'card-list').items;
    const flood = cards[0].description;
    assert.ok(flood.length <= 2000);
    assert.match(flood, /Consequences: Consequences flood 4\./);
    assert.doesNotMatch(flood, /Advice: Long/, 'a part too long is not cut in the middle');
    assert.match(
      flood,
      /more parts? of this warning: read it in full on https:\/\/www\.varsom\.no/,
    );
    assert.match(content.components.at(-1).text, /Varsler fra Flomvarslingen/);
  }
  const none = await gladys.fake.widgetGet('warnings', { settings: { device: 'nope' } });
  assert.equal(validateWidgetContent(none.data.content).errors?.length ?? 0, 0);
});

test('scene action: levels, names and the whole warnings with the attribution', async (t) => {
  const { gladys, clock, nve } = await build(t);
  nve.levels.flood[BERGEN] = { [today(clock)]: 2 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  const ack = await gladys.fake.sceneAction('get_warnings', { device: dev(BERGEN) });
  const out = ack.data.outputs;
  assert.equal(out.municipality, 'Bergen');
  assert.equal(out.flood_level, 2);
  assert.equal(out.flood_level_name, 'Yellow');
  assert.equal(out.landslide_level, 1);
  assert.equal(out.avalanche_level, 1);
  assert.ok(out.text.length <= 10_000);
  assert.match(out.text, /Advice: Advice flood 2\./);
  assert.match(
    out.text,
    /Varsler fra Snøskredvarslingen i Norge og www\.varsom\.no\. NLOD \(read under 2\.0\)\.$/,
  );
  const bad = await gladys.fake.sceneAction('get_warnings', { device: 'nope' });
  assert.equal(bad.success, false);
});

test('Norwegian: texts asked with the language key 1, headings in Norwegian', async (t) => {
  const { gladys, clock, nve } = await build(t, { config: { ...CONFIG, language: 'nb' } });
  nve.levels.flood[BERGEN] = { [today(clock)]: 2 };
  await addDevice(gladys, BERGEN);
  await run(clock);
  assert.ok(nve.requests.filter((r) => r.kind === 'municipality').every((r) => r.lang === '1'));
  assert.match(gladys.fake.lastState(F('flood_text')), /^Flom – Gult\n\nGyldig: /);
  assert.equal(gladys.fake.discoveredDevices[0].name, 'Farevarsel – Bergen');
});

test('a language change reads the missing texts at once, the others wait for their turn', async (t) => {
  const { gladys, clock, nve } = await build(t);
  await addDevice(gladys, BERGEN);
  await run(clock);
  const before = nve.requests.filter((r) => r.kind !== 'list').length;
  await gladys.fake.configUpdated({ ...CONFIG, language: 'nb' });
  await run(clock);
  const after = nve.requests.filter((r) => r.kind !== 'list').slice(before);
  assert.deepEqual(
    after.map((r) => r.lang),
    ['1', '1', '1'],
  );
  // Same config saved again: nothing read.
  const count = nve.requests.length;
  await gladys.fake.configUpdated({ ...CONFIG, language: 'nb' });
  await run(clock);
  assert.equal(nve.requests.length, count);
});

test('buttons: test paced (30 s, never a reading of its own once read), search from the list', async (t) => {
  const { gladys, clock, nve } = await build(t);
  await addDevice(gladys, BERGEN);
  await run(clock);
  const count = nve.requests.length;
  const first = await gladys.fake.action('test_connection');
  assert.match(first.data.message.en, /4601 Bergen: flood Green, landslide Green, avalanche Low/);
  const second = await gladys.fake.action('test_connection');
  assert.match(second.data.message.en, /less than 30 seconds/);
  assert.equal(nve.requests.length, count);
  const search = await gladys.fake.action('search_municipality', { query: 'herøy' });
  assert.equal(search.data.message.en, '1515 Herøy (Møre og Romsdal)\n1818 Herøy (Nordland)');
  const none = await gladys.fake.action('search_municipality', { query: 'zzz' });
  assert.match(none.data.message.fr, /Aucune commune/);
});

test('the interval is kept: one full cycle per 30 min, never more', async (t) => {
  const { gladys, clock, nve } = await build(t);
  await addDevice(gladys, BERGEN);
  await clock.advance(3 * HOUR);
  const avalanche = nve.requests.filter((r) => r.kind === 'avalanche').map((r) => r.now);
  assert.ok(avalanche.length >= 6 && avalanche.length <= 7, `${avalanche.length}`);
  const gaps = avalanche.slice(1).map((x, i) => x - avalanche[i]);
  // The first reading (the device just added) comes up to 2 s after the list
  // read that set the interval (1 s apart per request): the next full cycle
  // keeps the interval of the list, never shorter than 30 min - 2 s.
  for (const gap of gaps) assert.ok(gap >= 30 * MINUTE - 2 * SECOND, `gap ${gap}`);
});

test('a device deleted is no longer read', async (t) => {
  const { gladys, clock, nve } = await build(t);
  await addDevice(gladys, BERGEN);
  await run(clock);
  const device = gladys.fake.devices.find((d) => d.external_id === dev(BERGEN));
  await gladys.fake.deviceDeleted(device);
  await settle(10);
  const reads = () => nve.requests.filter((r) => r.kind !== 'list').length;
  const count = reads();
  await clock.advance(DAY);
  assert.equal(reads(), count);
});
