// -----------------------------------------------------------------------------
// Manifest keys, API constants, limits and timings.
//
// The data: the open API of NVE (Norwegian Water Resources and Energy
// Directorate), https://api.nve.no/doc/, licensed under the Norwegian Licence
// for Open Government Data (NLOD; NVE gives no version, read under 2.0). Three warning services, read without a
// key nor an account:
//   flood       /hydrology/forecast/flood/v1.0.10       per municipality
//   landslide   /hydrology/forecast/landslide/v1.0.10   per municipality
//   avalanche   /hydrology/forecast/avalanche/v6.3.2    per forecast region
// Their documentation asks for two things, kept everywhere in this module:
//   - "a warning is not complete unless all its data is presented": a
//     warning is shown whole (level, texts, consequences, advice...), never
//     filtered nor cut in the middle; where a bound applies, the cut falls
//     between two whole parts and says so, with the link to varsom.no;
//   - the attribution "Varsler fra <service> i Norge og www.varsom.no".
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** The version of this integration, read from package.json (never written by hand here). */
export const VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;

export const USER_AGENT = `gladys-norway-hazard-warnings/${VERSION} (+https://github.com/LM1LC3N7/gladys-norway-hazard-warnings)`;

export const API_HOST = 'https://api01.nve.no';

/** The base path of each warning service (the latest versions of api.nve.no/doc on 2026-12-20). */
export const API_PATHS = {
  flood: '/hydrology/forecast/flood/v1.0.10/api',
  landslide: '/hydrology/forecast/landslide/v1.0.10/api',
  avalanche: '/hydrology/forecast/avalanche/v6.3.2/api',
};

/** The hazards, in the order they are shown. Keys forever (external ids, scenes). */
export const HAZARDS = ['flood', 'landslide', 'avalanche'];

/**
 * Levels. Flood and landslide: the awareness levels 1 (green) to 4 (red);
 * avalanche: the European danger scale 1 (low) to 5 (very high). 0 is NVE's
 * own "not assessed" code, also used here when the level is not known (not
 * read, too old, unreadable): never "no danger" (that is level 1).
 */
export const MAX_LEVEL = { flood: 4, landslide: 4, avalanche: 5 };
export const UNKNOWN_LEVEL = 0;

/** The NVE language keys: 1 Norwegian (bokmål), 2 English. */
export const LANG_KEYS = { nb: 1, en: 2 };

/** The pages of varsom.no a user opens to read a warning there (checked on 2026-12-20). */
export const VARSOM_LINKS = {
  flood: {
    en: 'https://www.varsom.no/en/flood-and-landslide-warning-service/',
    nb: 'https://www.varsom.no/flom-og-jordskred/varsling/',
  },
  landslide: {
    en: 'https://www.varsom.no/en/flood-and-landslide-warning-service/',
    nb: 'https://www.varsom.no/flom-og-jordskred/varsling/',
  },
  avalanche: {
    en: 'https://www.varsom.no/en/avalanches/avalanche-warnings/',
    nb: 'https://www.varsom.no/snoskred/',
  },
};
export const VARSOM = 'https://www.varsom.no';
export const NLOD_LINK = 'https://data.norge.no/nlod/en/2.0';

/** The attributions the documentation of each service asks for, word for word. */
export const ATTRIBUTIONS = {
  flood: 'Varsler fra Flomvarslingen i Norge og www.varsom.no',
  landslide: 'Varsler fra Jordskredvarslingen i Norge og www.varsom.no',
  avalanche: 'Varsler fra Snøskredvarslingen i Norge og www.varsom.no',
};

/** Days read: today and the two next ones (what NVE publishes). */
export const DAYS_READ = 3;

/** Poll interval (minutes): default, minimum and maximum. */
export const POLL_MINUTES = { default: 30, min: 15, max: 180 };

/** At most this many municipalities watched. */
export const MAX_PLACES = 10;

export const TIMINGS = {
  /** The whole exchange of one request, body included. */
  requestTimeout: 30 * SECOND,
  /** Between two requests of one cycle. */
  requestGap: 1 * SECOND,
  /** /data unreadable: read again this often. */
  storeRetry: 10 * SECOND,
  /** stop() waits for the last save this long at most. */
  stopSave: 2 * SECOND,
  /** getConfig() failing: tried again after these waits (the last one repeats). */
  configRetry: [5 * SECOND, 10 * SECOND, 30 * SECOND, 60 * SECOND, 5 * MINUTE],
  /** The municipality list of NVE is read again after this long. */
  municipalitiesTtl: DAY,
  /** ...and after a failure, not before this long. */
  municipalitiesRetry: 30 * MINUTE,
  /** A pause after a 429 or a 5xx: from the first, doubled, bounded. */
  pauseMin: MINUTE,
  pauseMax: 6 * HOUR,
  /** States re-sent unchanged after this long. */
  stateHeartbeat: 60 * MINUTE,
  flushInterval: 1 * SECOND,
  /** The test button reads the network at most this often. */
  testGap: 30 * SECOND,
  /** A scene event that failed (network, 5xx, 429) is tried again after this long at least. */
  eventRetry: 1 * MINUTE,
  /** A level is unknown when its last good read is older than this, at least. */
  staleMin: 2 * HOUR,
};

export const LIMITS = {
  /** A municipality answer (3 days, ~4 KB seen; a long red warning stays far under). */
  municipalityBytes: 512 * 1024,
  /** The avalanche summary of every region (~360 KB for 3 days seen). */
  avalancheBytes: 4 * 1024 * 1024,
  /** The municipality list (~19 KB seen). */
  municipalitiesBytes: 512 * 1024,
  /** Gladys: 100 states per request, 300 per minute. */
  statesPerRequest: 100,
  statesPerMinute: 300,
  /** The text feature of a hazard: whole parts only, then the link. */
  stateText: 16_000,
  /** A scene event string (Gladys: 1000 characters). */
  eventText: 1000,
  /** The scene action output (Gladys: 10,000 characters in all). */
  actionText: 9000,
  /** A widget card description (Gladys: 2000 characters). */
  cardText: 2000,
  /** One text field of a warning, read from the API. */
  field: 20_000,
  /** Avalanche regions kept per municipality, warnings per answer. */
  regions: 12,
  warnings: 400,
};

/** Manifest keys (forever: stored in user scenes and dashboards). */
export const ACTIONS = { TEST: 'test_connection', SEARCH: 'search_municipality' };
export const SCENE_ACTIONS = { WARNINGS: 'get_warnings' };
export const SCENE_TRIGGERS = { RAISED: 'warning_level_reached' };
export const WIDGETS = { WARNINGS: 'warnings' };
