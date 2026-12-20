// -----------------------------------------------------------------------------
// Norwegian time: NVE writes local times without an offset; they are read in
// Europe/Oslo whatever the zone of the machine, across the changes of time.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, formatOslo, osloDate, osloOffset, parseNveTime } from '../src/time.js';

test('winter (CET) and summer (CEST)', () => {
  assert.equal(parseNveTime('2026-12-20T07:00:00'), Date.UTC(2026, 11, 20, 6, 0, 0));
  assert.equal(parseNveTime('2026-07-01T07:00:00'), Date.UTC(2026, 6, 1, 5, 0, 0));
  assert.equal(parseNveTime('2026-12-21T06:59:59'), Date.UTC(2026, 11, 21, 5, 59, 59));
  assert.equal(parseNveTime('2026-12-19T09:58:01.9568477'), Date.UTC(2026, 11, 19, 8, 58, 1));
});

test('the days of the changes of time (2026-03-29 and 2026-10-25)', () => {
  // Spring: 02:00 -> 03:00. 07:00 is CEST already.
  assert.equal(parseNveTime('2026-03-29T07:00:00'), Date.UTC(2026, 2, 29, 5, 0, 0));
  assert.equal(parseNveTime('2026-03-29T00:00:00'), Date.UTC(2026, 2, 28, 23, 0, 0));
  assert.equal(parseNveTime('2026-03-29T23:59:59'), Date.UTC(2026, 2, 29, 21, 59, 59));
  // 01:30 is still winter time, though 01:30 UTC is summer time in Oslo.
  assert.equal(parseNveTime('2026-03-29T01:30:00'), Date.UTC(2026, 2, 29, 0, 30, 0));
  // Autumn: 03:00 -> 02:00. 07:00 is CET again.
  assert.equal(parseNveTime('2026-10-25T07:00:00'), Date.UTC(2026, 9, 25, 6, 0, 0));
  assert.equal(parseNveTime('2026-10-25T00:00:00'), Date.UTC(2026, 9, 24, 22, 0, 0));
  assert.equal(parseNveTime('2026-10-26T06:59:59'), Date.UTC(2026, 9, 26, 5, 59, 59));
  assert.equal(osloOffset(Date.UTC(2026, 2, 29, 0, 30)), 3_600_000);
  assert.equal(osloOffset(Date.UTC(2026, 2, 29, 1, 30)), 7_200_000);
});

test('an offset is read as written', () => {
  assert.equal(
    parseNveTime('2026-12-20T01:41:04.18174+01:00'),
    Date.UTC(2026, 11, 20, 0, 41, 4, 181),
  );
  assert.equal(parseNveTime('2026-12-20T00:00:00Z'), Date.UTC(2026, 11, 20));
});

test('unreadable is null, never now nor 0', () => {
  for (const v of [
    null,
    undefined,
    '',
    '22/12/2017 07:00:00',
    '2026-02-30T07:00:00',
    '2026-12-20T24:00:00',
    'x'.repeat(50),
    42,
  ]) {
    assert.equal(parseNveTime(v), null, String(v));
  }
});

test('the date in Oslo at midnight, west and east of it; days added across months and years', () => {
  // 23:30 UTC on the 19th is 00:30 on the 20th in Oslo.
  assert.equal(osloDate(Date.UTC(2026, 11, 19, 23, 30)), '2026-12-20');
  assert.equal(osloDate(Date.UTC(2026, 11, 19, 22, 59)), '2026-12-19');
  assert.equal(osloDate(Date.UTC(2026, 5, 19, 22, 30)), '2026-06-20');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(formatOslo(Date.UTC(2026, 11, 20, 6, 0)), '2026-12-20 07:00');
  assert.equal(formatOslo(Number.NaN), '?');
});
