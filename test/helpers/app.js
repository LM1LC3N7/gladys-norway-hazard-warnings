// -----------------------------------------------------------------------------
// The app against the SDK's fake Gladys, a fake NVE API behind the transport
// and a virtual clock (test/helpers/clock.js). The answers are SYNTHETIC,
// shaped after the documentation of api.nve.no (flood, landslide, avalanche)
// and the field names seen live on 2026-12-20: never a captured answer.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { HazardApp } from '../../src/app.js';
import { registerHandlers } from '../../src/handlers.js';
import { createMemoryStore } from '../../src/store.js';
import { addDays, osloDate } from '../../src/time.js';
import { settle, testClock } from './clock.js';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** 2026-12-20 10:00 in Oslo (09:00 UTC, winter time). */
export const START = Date.UTC(2026, 11, 20, 9, 0, 0);
export const SELECTOR = 'test-integration';
export const BERGEN = '4601';
export const TROMSO = '5501';
export const dev = (id = BERGEN) => `ext:${SELECTOR}:municipality:${id}`;
export const F = (key, id = BERGEN) => `${dev(id)}:${key}`;
export const CONFIG = { municipalities: 'Bergen, 5501', language: 'en', poll_minutes: 30 };

export const MUNICIPALITIES = [
  { id: BERGEN, name: 'Bergen', county: 'Vestland', countyId: '46' },
  { id: TROMSO, name: 'Tromsø', county: 'Troms', countyId: '55' },
  { id: '1515', name: 'Herøy', county: 'Møre og Romsdal', countyId: '15' },
  { id: '1818', name: 'Herøy', county: 'Nordland', countyId: '18' },
  { id: '0301', name: 'Oslo', county: 'Oslo', countyId: '03' },
];

/** A logger keeping every line. */
export function memoryLogger() {
  const lines = [];
  const log =
    (level) =>
    (...args) =>
      lines.push(
        `${level} ${args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' ')}`,
      );
  return { lines, debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}

export const reply = (status, body, headers = {}) => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

const local = (date, time) => `${date}T${time}`;

/** The full text fields of a flood or landslide warning above green (synthetic). */
export function warningTexts(hazard, level, tag = '') {
  if (level <= 1) return { MainText: 'Green level' };
  return {
    MainText: `${hazard} warning level ${level}${tag}`,
    WarningText: `Warning text ${hazard} ${level}${tag}.`,
    ConsequenceText: `Consequences ${hazard} ${level}${tag}.`,
    AdviceText: `Advice ${hazard} ${level}${tag}.`,
    LevelMeaningText: `Meaning of level ${level}.`,
    CauseText: '',
    CauseList: [
      { Id: 1, Name: 'Rain' },
      { Id: 3, Name: 'Snowmelt' },
    ],
    DangerTypeName: hazard === 'flood' ? 'Flood' : 'Debris flows',
    MicroBlogPostList: [
      { Id: 2, DateTime: '2026-12-20T08:15:00', Text: `Update two${tag}.` },
      { Id: 1, DateTime: '2026-12-19T16:00:00', Text: `Update one${tag}.` },
    ],
  };
}

/** One flood/landslide item of a municipality for the day starting `date` 07:00. */
export function municipalityItem(hazard, id, date, level, extra = {}) {
  const m = MUNICIPALITIES.find((x) => x.id === id);
  return {
    EventId: level > 1 ? '9001' : 'xxx',
    Id: level > 1 ? '9002' : 'xxx',
    MasterId: level > 1 ? '9001' : 'xxx',
    Version: 1,
    LangKey: 2,
    CapStatus: 'actual',
    CountyList: m ? [{ Id: m.countyId, Name: m.county, MunicipalityList: null }] : [],
    MunicipalityList: m ? [{ Id: id, Name: m.name, WarningList: null }] : [],
    MunicipalityCsvString: m ? id : '',
    ActivityLevel: String(level),
    ValidFrom: local(date, '07:00:00'),
    ValidTo: local(addDays(date, 1), '06:59:59'),
    NextWarningTime: local(date, '15:30:00'),
    PublishTime: local(date, '09:58:01.9568477'),
    ExposedHeightType: 0,
    ExposedHeightValue: -1,
    ExposedHeightValue2: -1,
    CauseList: [],
    MicroBlogPostList: [],
    StationList: [],
    ImageUrlList: [],
    ...warningTexts(hazard, level),
    ...extra,
  };
}

/** One avalanche warning of a region for the day `date`. */
export function avalancheItem(region, date, level, extra = {}) {
  return {
    CountyList: [{ Id: '55', Name: 'Troms' }],
    MunicipalityList: region.municipalities.map((id) => ({
      Id: id,
      Name: MUNICIPALITIES.find((m) => m.id === id)?.name ?? id,
    })),
    DangerLevelName: level > 0 ? `${level} Level` : null,
    AvalancheDanger: level > 0 ? `Assessment ${region.name} ${level}.` : null,
    EmergencyWarning: level > 0 ? 'Not given' : null,
    SnowSurface: level > 0 ? 'Hard surface.' : null,
    CurrentWeaklayers: null,
    LatestAvalancheActivity: null,
    LatestObservations: level > 0 ? 'Little snow.' : null,
    MountainWeather:
      level > 0
        ? {
            CloudCoverName: 'Partly cloudy',
            MeasurementTexts: [{ SortOrder: 10, Text: 'No precipitation.' }],
            MeasurementTypes: [
              {
                Id: 20,
                Name: 'Wind',
                MeasurementSubTypes: [
                  { Id: 50, Name: 'Direction', Value: 'SW' },
                  { Id: 20, Name: 'Speed', Value: null },
                ],
              },
            ],
          }
        : null,
    AvalancheProblems:
      level > 0
        ? [
            {
              AvalancheProblemTypeName: 'Wind drifted snow (slab avalanches)',
              AvalCauseName: 'Buried weak layer of new snow',
              AvalancheTypeName: 'Slab avalanche',
              AvalTriggerSensitivityName: 'Difficult to trigger\r\n',
              AvalProbabilityName: 'Possible',
              DestructiveSizeExtName: '1 - Small',
              AvalPropagationName: 'Few steep slopes',
              ValidExpositions: '11000001',
              ExposedHeight1: 600,
              ExposedHeight2: 0,
              ExposedHeightFill: 1,
              TriggerSenitivityPropagationDestuctiveSizeText: 'You can trigger avalanches.',
            },
          ]
        : null,
    AvalancheAdvices: level > 0 ? [{ AdviceID: 0, Text: 'Avoid steep slopes. ' }] : null,
    RegId: level > 0 ? 470000 : 0,
    RegionId: region.id,
    RegionName: region.name,
    RegionTypeId: region.type === 'A' ? 10 : 20,
    RegionTypeName: region.type,
    DangerLevel: String(level),
    ValidFrom: local(date, '00:00:00'),
    ValidTo: local(date, '23:59:59'),
    NextWarningTime: local(date, '16:00:00'),
    PublishTime: local(addDays(date, -1), '15:24:36.797'),
    MainText: level > 0 ? `Main avalanche text ${region.name} ${level}.` : 'No Rating',
    LangKey: 2,
    ...extra,
  };
}

export const REGIONS = [
  { id: 3011, name: 'Tromsø', type: 'A', municipalities: [TROMSO] },
  { id: 3010, name: 'Lyngen', type: 'A', municipalities: [TROMSO] },
  { id: 3045, name: 'Oslo', type: 'B', municipalities: ['0301'] },
  { id: 3022, name: 'Voss', type: 'A', municipalities: [BERGEN] },
];

const dates = (start, end) => {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
};

/**
 * The fake NVE API. `levels` sets a level: `levels.flood[id][date]`,
 * `levels.avalanche[regionId][date]` (default 1). `routes.<kind>(ctx)` may
 * replace an answer (`ctx`: { url, kind, id, lang, start, end, now }):
 * an answer object, 'hang' (until aborted), or throw. Every request is kept.
 */
export function fakeNve(clock, routes = {}) {
  const nve = {
    requests: [],
    inFlight: 0,
    peak: 0,
    aborted: 0,
    levels: { flood: {}, landslide: {}, avalanche: {} },
    extra: { flood: {}, landslide: {} },
    date: () => new Date(clock.now()).toUTCString(),
    routes: {
      list: () =>
        reply(
          200,
          [...new Set(MUNICIPALITIES.map((m) => m.countyId))].map((c) => ({
            Id: c,
            Name: MUNICIPALITIES.find((m) => m.countyId === c).county,
            MunicipalityList: MUNICIPALITIES.filter((m) => m.countyId === c).map((m) => ({
              Id: m.id,
              Name: m.name,
              WarningList: [],
            })),
          })),
          { date: nve.date() },
        ),
      municipality: ({ hazard, id, start, end }) =>
        reply(
          200,
          dates(start, end).map((d) =>
            municipalityItem(
              hazard,
              id,
              d,
              nve.levels[hazard][id]?.[d] ?? 1,
              nve.extra[hazard][id]?.[d] ?? {},
            ),
          ),
          { date: nve.date() },
        ),
      avalanche: ({ start, end }) =>
        reply(
          200,
          REGIONS.map((r) => ({
            Id: r.id,
            Name: r.name,
            TypeId: r.type === 'A' ? 10 : 20,
            TypeName: r.type,
            AvalancheWarningList: dates(start, end).map((d) =>
              avalancheItem(r, d, r.type === 'B' ? 0 : (nve.levels.avalanche[r.id]?.[d] ?? 1)),
            ),
          })),
          { date: nve.date() },
        ),
      ...routes,
    },
    count: (kind) => nve.requests.filter((r) => r.kind === kind).length,
    async transport(url, options = {}) {
      const path = new URL(url).pathname;
      let ctx = { url, path, now: clock.now(), headers: options.headers };
      let m;
      if (path.endsWith('/flood/v1.0.10/api/Region/')) ctx = { ...ctx, kind: 'list' };
      else if (
        (m =
          /\/(flood|landslide)\/v1\.0\.10\/api\/Warning\/Municipality\/(\d{4})\/([12])\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/.exec(
            path,
          ))
      ) {
        ctx = {
          ...ctx,
          kind: 'municipality',
          hazard: m[1],
          id: m[2],
          lang: m[3],
          start: m[4],
          end: m[5],
        };
      } else if (
        (m =
          /\/avalanche\/v6\.3\.2\/api\/RegionSummary\/Detail\/([12])\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/.exec(
            path,
          ))
      ) {
        ctx = { ...ctx, kind: 'avalanche', lang: m[1], start: m[2], end: m[3] };
      } else {
        ctx = { ...ctx, kind: 'other' };
      }
      nve.requests.push(ctx);
      nve.inFlight += 1;
      nve.peak = Math.max(nve.peak, nve.inFlight);
      try {
        const route = nve.routes[ctx.kind];
        const answer = route ? await route(ctx) : reply(404, '<html>Not found</html>');
        if (answer === 'hang') {
          return await new Promise((_, reject) => {
            options.signal?.addEventListener('abort', () => {
              nve.aborted += 1;
              reject(Object.assign(new Error('aborted'), { kind: 'aborted' }));
            });
          });
        }
        return answer;
      } finally {
        nve.inFlight -= 1;
      }
    },
  };
  return nve;
}

/** A device as Gladys returns it once the user added the discovered one. */
export const created = (discovered) => ({
  ...discovered,
  id: `id-${discovered.external_id}`,
  features: discovered.features.map((f) => ({ ...f })),
});

/**
 * The app on a virtual clock: `t.after` stops it. `devices`: municipalities
 * already added in Gladys. Returns { app, gladys, clock, nve, store, logger }.
 */
export async function build(
  t,
  {
    config = CONFIG,
    devices = [],
    store = createMemoryStore(),
    routes,
    start = START,
    connect = true,
  } = {},
) {
  const clock = testClock({ start });
  const nve = fakeNve(clock, routes);
  const logger = memoryLogger();
  const gladys = createFakeGladys({ selector: SELECTOR, config });
  const app = new HazardApp({
    gladys,
    logger,
    transport: (url, options) => nve.transport(url, options),
    now: clock.now,
    monotonic: clock.monotonic,
    timers: clock.timers,
    store,
  });
  registerHandlers(gladys, app);
  t.after(() => app.stop());
  if (connect) {
    await gladys.connect();
    await settle(20);
    // The first cycle (the list of municipalities) runs on the first timer.
    await clock.advance(SECOND);
    for (const id of devices) await addDevice(gladys, id);
    await settle(20);
  }
  return { app, gladys, clock, nve, store, logger };
}

/** The user adds the discovered device of a municipality. */
export async function addDevice(gladys, id) {
  const found = gladys.fake.discoveredDevices.find((d) => d.external_id === dev(id));
  if (!found) throw new Error(`${id} not discovered`);
  await gladys.fake.deviceCreated(created(found));
  await settle(20);
}

/** Today in Oslo for the clock, and the next days. */
export const today = (clock) => osloDate(clock.now());
export { settle };
