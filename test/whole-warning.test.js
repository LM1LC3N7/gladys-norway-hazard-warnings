// -----------------------------------------------------------------------------
// Review r1: the whole warning (every field that carries meaning, lists never
// cut silently, NVE's text unchanged), the level of several warnings in force,
// CapStatus, and the scene event (key, rated regions only, bounded text).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, parseAvalancheSummary, parseMunicipalityWarnings } from '../src/model.js';
import { normalizeMemory } from '../src/store.js';
import { levelEvents } from '../src/triggers.js';
import { BERGEN, REGIONS, TROMSO, avalancheItem, municipalityItem } from './helpers/app.js';

const DAY = '2026-12-20';
const parse = (items, language = 'en') =>
  parseMunicipalityWarnings(items, { hazard: 'flood', municipality: BERGEN, language });
const region = (items) => [
  { Id: 3011, Name: 'Tromsø', TypeName: 'A', AvalancheWarningList: items },
];

test('the example of NVE (type 1, 300 m, upper level 1000 m) is never "above 300 m" alone; times, municipalities and counties shown', () => {
  const [w] = parse([
    municipalityItem('flood', BERGEN, DAY, 3, {
      ExposedHeightType: 1,
      ExposedHeightValue: 300,
      ExposedHeightValue2: 1000,
    }),
  ]).warnings;
  const text = w.parts.join('\n');
  assert.ok(w.parts.includes('Exposed heights: above 300 m, upper level 1000 m'), text);
  assert.ok(w.parts.includes('Municipalities: Bergen'), text);
  assert.ok(w.parts.includes('Counties: Vestland'), text);
  assert.ok(w.parts.includes('Published: 2026-12-20 09:58. Next warning: 2026-12-20 15:30'), text);
  // Without an upper level: the lower one alone; Norwegian headings.
  const [nb] = parse(
    [
      municipalityItem('flood', BERGEN, DAY, 3, {
        ExposedHeightType: 2,
        ExposedHeightValue: 300,
        ExposedHeightValue2: -1,
      }),
    ],
    'nb',
  ).warnings;
  assert.ok(nb.parts.includes('Utsatte høyder: under 300 m'), nb.parts.join('\n'));
  assert.ok(nb.parts.some((p) => p.startsWith('Publisert: 2026-12-20 09:58. Neste varsel: ')));
});

test('a reduced bulletin (IsTendency) says so; problem levels, advice images and the heights of the bulletin are shown', () => {
  const item = avalancheItem(REGIONS[0], DAY, 2, {
    IsTendency: true,
    ExposedHeightFill: 1,
    ExposedHeight1: 800,
    AvalancheAdvices: [
      { AdviceID: 0, ImageUrl: 'https://api01.nve.no/x/3.jpg', Text: 'Avoid steep slopes.' },
    ],
  });
  item.AvalancheProblems[0].DangerLevelName = '2 Moderate';
  const [w] = parseAvalancheSummary(region([item]), { municipalities: [TROMSO], language: 'en' });
  const text = w.parts.join('\n');
  assert.equal(w.parts[2].startsWith('Reduced bulletin (tendency)'), true, text);
  assert.ok(w.parts.includes('Exposed heights: above 800 m'), text);
  assert.match(
    text,
    /Avalanche problem 1: Wind drifted snow \(slab avalanches\)\. Danger level: 2 Moderate\./,
  );
  assert.ok(
    w.parts.includes('Advice: Avoid steep slopes. (image: https://api01.nve.no/x/3.jpg)'),
    text,
  );
  assert.match(text, /Published: 2026-12-19 15:24\. Next warning: 2026-12-20 16:00/);
  // A full bulletin never says "reduced".
  const [full] = parseAvalancheSummary(region([avalancheItem(REGIONS[0], DAY, 2)]), {
    language: 'en',
  });
  assert.doesNotMatch(full.parts.join('\n'), /Reduced bulletin/);
});

test('exposed heights of a problem: fill 3 below and above, fill 4 between', () => {
  const heights = (fill) => {
    const item = avalancheItem(REGIONS[0], DAY, 3);
    Object.assign(item.AvalancheProblems[0], {
      ExposedHeightFill: fill,
      ExposedHeight1: 1200,
      ExposedHeight2: 600,
    });
    const [w] = parseAvalancheSummary(region([item]), { language: 'en' });
    return w.parts.find((p) => p.startsWith('Avalanche problem 1'));
  };
  assert.match(heights(3), /Exposed heights: below 600 m and above 1200 m/);
  assert.doesNotMatch(heights(3), /between/);
  assert.match(heights(4), /Exposed heights: between 600 – 1200 m/);
});

test("NVE's text is never changed: an ellipsis or a double period stays; a period is added only between fields", () => {
  const item = avalancheItem(REGIONS[0], DAY, 3);
  item.AvalancheProblems[0].TriggerSenitivityPropagationDestuctiveSizeText =
    'Wait... it may release.. really.';
  item.MountainWeather.Comment = 'Calm... then wind..';
  const [w] = parseAvalancheSummary(region([item]), { language: 'en' });
  const text = w.parts.join('\n');
  assert.match(
    text,
    /Few steep slopes\. Exposed heights: above 600 m\. Aspects: N, NE, NW\. Wait\.\.\. it may release\.\. really\./,
  );
  assert.match(text, /Wind: Direction SW\. Calm\.\.\. then wind\.\./);
  assert.match(text, /Trigger: Difficult to trigger\. Probability/);
});

test('a list longer than its bound says how many items are left and gives the link (never dropped silently)', () => {
  const posts = Array.from({ length: 53 }, (_, i) => ({
    Id: i,
    DateTime: '2026-12-20T08:00:00',
    Text: `Post ${i}.`,
  }));
  const [w] = parse([
    municipalityItem('flood', BERGEN, DAY, 3, { MicroBlogPostList: posts }),
  ]).warnings;
  assert.equal(w.parts.filter((p) => p.startsWith('Update ')).length, 50);
  assert.ok(
    w.parts.includes(
      '[3 more updates: see https://www.varsom.no/en/flood-and-landslide-warning-service/]',
    ),
    w.parts.join('\n'),
  );
  const item = avalancheItem(REGIONS[0], DAY, 3);
  item.AvalancheProblems = Array.from({ length: 12 }, () => item.AvalancheProblems[0]);
  const [a] = parseAvalancheSummary(region([item]), { language: 'en' });
  assert.ok(
    a.parts.includes(
      '[2 more avalanche problems: see https://www.varsom.no/en/avalanches/avalanche-warnings/]',
    ),
  );
});

test('two warnings in force: the higher level, whatever their order; an unreadable one never hides a warning, never makes green', () => {
  const t = Date.UTC(2026, 11, 20, 12);
  const w = (level, fromHour) => ({
    hazard: 'flood',
    level,
    validFrom: Date.UTC(2026, 11, 20, fromHour),
    validTo: Date.UTC(2026, 11, 21, 5, 59, 59),
    parts: ['x'],
  });
  assert.equal(evaluate([w(2, 6), w(4, 9)], t, 'flood').level, 4);
  assert.equal(evaluate([w(4, 6), w(2, 9)], t, 'flood').level, 4);
  assert.equal(evaluate([w(null, 6), w(4, 9)], t, 'flood').level, 4);
  assert.equal(evaluate([w(null, 6), w(1, 9)], t, 'flood').level, null);
  assert.equal(evaluate([w(null, 6)], t, 'flood').level, null);
  assert.equal(evaluate([w(1, 6)], t, 'flood').level, 1);
});

test('a warning whose CapStatus is not "actual" (a test of NVE) is never shown as a warning', () => {
  const { warnings } = parse([
    municipalityItem('flood', BERGEN, DAY, 4, { CapStatus: 'test' }),
    municipalityItem('flood', BERGEN, '2026-12-21', 2, { CapStatus: 'Actual' }),
  ]);
  assert.deepEqual(
    warnings.map((w) => w.level),
    [2],
  );
  const regions = parseAvalancheSummary(
    region([avalancheItem(REGIONS[0], DAY, 4, { CapStatus: 'exercise' })]),
    { language: 'en' },
  );
  assert.equal(regions.length, 0);
});

test('/data: an ended pause keeps its streak (doubled on after a restart); attempts and the outbox are read back, junk dropped', () => {
  const now = Date.UTC(2026, 11, 20, 9);
  const memory = normalizeMemory(
    {
      pause: { until: now - 60_000, streak: 3 },
      attempts: { 'flood:4601': { at: now - 1000, lang: 'en' }, bad: { at: 1, lang: 'en' } },
      outbox: {
        '4601|flood|1|2': {
          event: { key: 'warning_level_reached', data: { level: 2, text: 'a\nb' } },
          until: now + 1000,
          tries: 1,
        },
        '4601|flood|1|3': { event: { key: 'other', data: {} }, until: now, tries: 0 },
      },
    },
    now,
  );
  assert.equal(memory.pause.streak, 3);
  assert.deepEqual(memory.attempts, { 'flood:4601': { at: now - 1000, lang: 'en' } });
  assert.deepEqual(Object.keys(memory.outbox), ['4601|flood|1|2']);
});

// --- The scene event -------------------------------------------------------------

const warning = (extra) => ({
  hazard: 'avalanche',
  level: 3,
  validFrom: Date.UTC(2026, 11, 19, 23),
  validTo: Date.UTC(2026, 11, 20, 22, 59, 59),
  parts: ['Avalanche danger – 3 Considerable – Lyngen', 'Valid: …', 'Main text.'],
  ...extra,
});

const events = (today, fired = {}) =>
  levelEvents({
    deviceId: 'dev',
    municipality: TROMSO,
    placeName: 'Tromsø',
    hazard: today[0].hazard,
    evaluation: { level: Math.max(...today.map((w) => w.level)), today },
    fired,
    language: 'en',
  });

test('scene event: an unrated avalanche region (0) is never its title, text or period', () => {
  const unrated = warning({
    level: 0,
    validFrom: Date.UTC(2026, 11, 19, 20),
    parts: ['Avalanche danger – Not rated – Oslo', 'No Rating'],
  });
  const [first] = events([unrated, warning()]);
  assert.equal(first.event.data.title, 'Avalanche danger – 3 Considerable – Lyngen');
  assert.doesNotMatch(first.event.data.text, /No Rating|Oslo/);
  assert.equal(first.event.data.valid_from, '2026-12-19T23:00:00.000Z');
});

test('scene event: the key is the start of the period (the earliest warning), kept when a later warning joins', () => {
  const morning = warning({ hazard: 'flood', validFrom: Date.UTC(2026, 11, 20, 6) });
  const noon = warning({ hazard: 'flood', level: 2, validFrom: Date.UTC(2026, 11, 20, 11) });
  const [a] = events([morning]);
  const [b] = events([morning, noon]);
  assert.equal(a.key, b.key);
  assert.equal(a.key, `${TROMSO}|flood|${Date.UTC(2026, 11, 20, 6)}|2`);
  // Already sent (or in the outbox): nothing more.
  assert.deepEqual(events([morning, noon], { [a.key]: 1, [a.key.replace(/2$/, '3')]: 1 }), []);
});

test('scene event: a text of 2000 characters gives an event of 1000 at most, cut between parts with the link', () => {
  const long = warning({
    parts: ['Avalanche danger – 3 Considerable – Lyngen', 'Valid: …', 'A'.repeat(2000), 'End.'],
  });
  const [e] = events([long]);
  assert.ok(e.event.data.text.length <= 1000, String(e.event.data.text.length));
  assert.ok(e.event.data.title.length <= 1000);
  assert.match(e.event.data.text, /2 more parts of this warning: read it in full on https:/);
  assert.equal(e.until, long.validTo + 1000);
});
