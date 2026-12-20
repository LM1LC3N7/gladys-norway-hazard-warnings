// -----------------------------------------------------------------------------
// NVE answers -> warnings: whole, in order, strict levels, the municipality
// checked; avalanche regions; what is in force; whole parts only when bounded.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanText,
  evaluate,
  expositions,
  joinParts,
  parseAvalancheSummary,
  parseLevel,
  parseMunicipalities,
  parseMunicipalityWarnings,
  resolveMunicipality,
  searchMunicipalities,
} from '../src/model.js';
import { BERGEN, REGIONS, TROMSO, avalancheItem, municipalityItem } from './helpers/app.js';

const parse = (items, municipality = BERGEN, language = 'en') =>
  parseMunicipalityWarnings(items, { hazard: 'flood', municipality, language });

test('levels are strict: "2" and 2, never "", "x", 2.5, 7 nor a negative', () => {
  assert.equal(parseLevel('2', 'flood'), 2);
  assert.equal(parseLevel(4, 'flood'), 4);
  assert.equal(parseLevel('0', 'flood'), 0);
  assert.equal(parseLevel('5', 'avalanche'), 5);
  for (const v of ['', ' ', 'x', '2.5', 2.5, '5', -1, null, undefined, '12']) {
    assert.equal(parseLevel(v, 'flood'), null, String(v));
  }
});

test('a warning keeps every part, in order; an unreadable level is null, not green', () => {
  const items = [
    municipalityItem('flood', BERGEN, '2026-12-20', 3, {
      ExposedHeightType: 1,
      ExposedHeightValue: 300,
      StationList: [{ Id: '160.7.0', Name: 'Elva' }],
      ImageUrlList: ['https://example.org/a.png', 'javascript:alert(1)'],
    }),
    municipalityItem('flood', BERGEN, '2026-12-21', 1, { ActivityLevel: '' }),
  ];
  const { name, warnings } = parse(items);
  assert.equal(name, 'Bergen');
  assert.equal(warnings[0].level, 3);
  assert.equal(warnings[1].level, null);
  const parts = warnings[0].parts;
  assert.equal(parts[0], 'Flood – Orange');
  assert.ok(parts.includes('Exposed heights: above 300 m'));
  assert.ok(parts.includes('Stations: Elva'));
  assert.ok(parts.includes('Images: https://example.org/a.png'));
  assert.ok(
    parts.indexOf('Update 2026-12-20 08:15: Update two.') <
      parts.indexOf('Update 2026-12-19 16:00: Update one.'),
  );
});

test('a municipality NVE does not name is unknown (NVE answers "green" for any number)', () => {
  const unknown = [{ ...municipalityItem('flood', '9999', '2026-12-20', 1), MunicipalityList: [] }];
  assert.throws(
    () => parse(unknown, '9999'),
    (err) => err.kind === 'unknown_place',
  );
  assert.throws(
    () => parse([municipalityItem('flood', TROMSO, '2026-12-20', 1)]),
    (err) => err.kind === 'unknown_place',
  );
});

test('not a list, or items of another shape: bad_response', () => {
  for (const json of [{}, 'x', null, 42]) {
    assert.throws(
      () => parse(json),
      (err) => err.kind === 'bad_response',
    );
  }
  assert.throws(
    () => parse([null, 1, 'a']),
    (err) => err.kind === 'unknown_place',
  );
});

test('texts: control characters removed, line breaks kept, bounded', () => {
  assert.equal(cleanText('a\r\nb\u0007c d'), 'a\nb c d');
  assert.equal(cleanText(42), '');
  assert.equal(cleanText('x'.repeat(30), 10), `${'x'.repeat(9)}…`);
});

test('avalanche: the regions of the municipalities watched only; B regions rated 0; problem in words', () => {
  const json = REGIONS.map((r) => ({
    Id: r.id,
    Name: r.name,
    TypeName: r.type,
    AvalancheWarningList: [avalancheItem(r, '2026-12-20', r.type === 'B' ? 0 : 2)],
  }));
  const warnings = parseAvalancheSummary(json, {
    municipalities: [TROMSO, '0301'],
    language: 'en',
  });
  assert.deepEqual(
    warnings.map((w) => [w.region, w.level, w.rated]),
    [
      ['Tromsø', 2, true],
      ['Lyngen', 2, true],
      ['Oslo', 0, false],
    ],
  );
  const problem = warnings[0].parts.find((p) => p.startsWith('Avalanche problem 1'));
  assert.match(problem, /Trigger: Difficult to trigger\. Probability: Possible/);
  assert.match(problem, /Exposed heights: above 600 m\. Aspects: N, NE, NW/);
  assert.throws(
    () => parseAvalancheSummary([], { municipalities: [], language: 'en' }),
    (e) => e.kind === 'bad_response',
  );
  assert.throws(
    () => parseAvalancheSummary({}, { municipalities: [], language: 'en' }),
    (e) => e.kind === 'bad_response',
  );
});

test('expositions: 8 directions from the north, clockwise', () => {
  assert.equal(expositions('10000000'), 'N');
  assert.equal(expositions('00001000'), 'S');
  assert.equal(expositions('11111111'), 'N, NE, E, SE, S, SW, W, NW');
  assert.equal(expositions('1111'), '');
  assert.equal(expositions(null), '');
});

test('in force: 07:00 to 06:59:59 included; tomorrow is the next period; nothing known is null', () => {
  const { warnings } = parse([
    municipalityItem('flood', BERGEN, '2026-12-19', 2),
    municipalityItem('flood', BERGEN, '2026-12-20', 3),
  ]);
  const at = (h, m, s = 0) => Date.UTC(2026, 11, 20, h - 1, m, s);
  assert.equal(evaluate(warnings, at(6, 59, 59), 'flood').level, 2);
  assert.equal(evaluate(warnings, at(6, 59, 59), 'flood').tomorrow, 3);
  assert.equal(evaluate(warnings, at(7, 0, 0), 'flood').level, 3);
  assert.equal(evaluate(warnings, at(7, 0, 0), 'flood').tomorrow, null);
  assert.equal(evaluate(warnings, Date.UTC(2026, 11, 25), 'flood').level, null);
});

test('avalanche level: the highest rated region; only unrated ones: 0', () => {
  const w = (level, rated = true) => ({
    level,
    rated,
    validFrom: 0,
    validTo: 10_000,
    parts: ['x'],
  });
  assert.equal(evaluate([w(2), w(4), w(0, false)], 5000, 'avalanche').level, 4);
  assert.equal(evaluate([w(0, false)], 5000, 'avalanche').level, 0);
  assert.equal(evaluate([w(null)], 5000, 'avalanche').level, null);
});

test('joinParts: whole parts only; the rest said with the link; a part too long is never cut', () => {
  const note = (n) => `[${n} more]`;
  const parts = ['Title', 'a'.repeat(50), 'b'.repeat(50), 'c'.repeat(10)];
  assert.equal(joinParts(parts, 1000, note), parts.join('\n\n'));
  // Room for a part but not for the note after it: the part waits for varsom.no.
  assert.equal(joinParts(parts, 60, note), `Title\n\n[3 more]`);
  const cut = joinParts(parts, 80, note);
  assert.equal(cut, `Title\n\n${'a'.repeat(50)}\n\n[2 more]`);
  assert.ok(cut.length <= 80);
  // A long part stops the text there (never skipped to show a later one).
  const long = joinParts(['Title', 'x'.repeat(500), 'short'], 100, note);
  assert.equal(long, 'Title\n\n[2 more]');
  assert.ok(joinParts(['y'.repeat(500)], 20, note).length <= 20);
});

test('the municipality list; names resolved, homonyms and unknown ones said; numbers checked against it', () => {
  const list = parseMunicipalities([
    {
      Id: '46',
      Name: 'Vestland',
      MunicipalityList: [
        { Id: '4601', Name: 'Bergen' },
        { Id: 'x', Name: 'Bad' },
      ],
    },
    { Id: '15', Name: 'Møre og Romsdal', MunicipalityList: [{ Id: 1515, Name: 'Herøy' }] },
    { Id: '18', Name: 'Nordland', MunicipalityList: [{ Id: '1818', Name: 'Herøy' }] },
    { Id: '55', Name: 'Troms', MunicipalityList: [{ Id: '5501', Name: 'Tromsø' }] },
  ]);
  assert.deepEqual(
    list.map((m) => m.id),
    ['1515', '1818', '4601', '5501'],
  );
  assert.equal(resolveMunicipality('bergen', list).place.id, '4601');
  assert.equal(resolveMunicipality('Tromso', list).place.id, '5501');
  assert.equal(resolveMunicipality('Herøy', list).error, 'ambiguous');
  assert.equal(resolveMunicipality('Atlantis', list).error, 'unknown');
  assert.equal(resolveMunicipality('9999', list).error, 'unknown');
  assert.equal(resolveMunicipality('9999', undefined).place.id, '9999');
  assert.equal(resolveMunicipality('Bergen', undefined).error, 'no_list');
  assert.deepEqual(
    searchMunicipalities('her', list).map((m) => m.id),
    ['1515', '1818'],
  );
  assert.throws(
    () => parseMunicipalities([]),
    (e) => e.kind === 'bad_response',
  );
});
