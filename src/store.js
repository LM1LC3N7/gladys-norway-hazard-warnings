// -----------------------------------------------------------------------------
// What /data keeps across restarts (/data/norway-hazard-warnings.json, mode
// 0600): the pause after a 429 or a 5xx; when the last reading started (a
// restart never reads sooner) and of each reading key; the list of municipalities of NVE with its
// date; the last warnings read, with the time they were read (the cache,
// shown with its date, unknown once too old); the scene events still to send
// (outbox) and those already sent.
// No secret: the API is open. Written through a temporary file (fsync), a
// rename and an fsync of the directory, one save after the other. A missing file is empty;
// a file that cannot be read (EACCES, EIO, EISDIR, too large) is NOT empty:
// never overwritten; one that does not parse is moved aside to `.bad` first.
// -----------------------------------------------------------------------------

import { open, readFile, rename, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { HAZARDS, LIMITS, MAX_LEVEL, SCENE_TRIGGERS, TIMINGS } from './constants.js';

const MAX_BYTES = 1024 * 1024;

export class StoreUnreadable extends Error {
  constructor(reason) {
    super(`/data unreadable (${reason})`);
    this.name = 'StoreUnreadable';
  }
}

export class FileStore {
  constructor({
    dir = process.env.DATA_DIR || '/data',
    name = 'norway-hazard-warnings.json',
    fs = { open, readFile, rename, stat },
  } = {}) {
    this.path = join(dir, name);
    this.fs = fs; // injected by the tests (the fsync calls are counted there)
    this.queue = Promise.resolve();
  }

  /** The saved object; {} when the file does not exist; throws when it cannot be read. */
  async load() {
    let text;
    try {
      // The size first: a huge file is never read into memory.
      const info = await this.fs.stat(this.path);
      if (info.isDirectory?.()) throw Object.assign(new Error('EISDIR'), { code: 'EISDIR' });
      if (!(info.size <= MAX_BYTES)) throw new StoreUnreadable('too large');
      text = await this.fs.readFile(this.path, 'utf8');
    } catch (err) {
      if (err instanceof StoreUnreadable) throw err;
      if (err?.code === 'ENOENT') return {};
      throw new StoreUnreadable(err?.code ?? 'error');
    }
    // Grown between the two calls: still bounded.
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new StoreUnreadable('too large');
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      // A torn or foreign file: set aside as `.bad` (kept for a look), never
      // overwritten in place; when it cannot be moved, it is unreadable.
      await this.setAside();
      return {};
    }
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    // Valid JSON but not ours (an array, a number): set aside like a torn file.
    await this.setAside();
    return {};
  }

  /** Moves the file to `.bad`; when it cannot be moved, it is unreadable. */
  async setAside() {
    try {
      await this.fs.rename(this.path, `${this.path}.bad`);
    } catch (err) {
      throw new StoreUnreadable(err?.code ?? 'unparsable');
    }
  }

  /** Saves after the previous save (the last one always lands last). */
  save(data) {
    const write = async () => {
      const tmp = `${this.path}.tmp`;
      const handle = await this.fs.open(tmp, 'w', 0o600);
      try {
        await handle.writeFile(JSON.stringify(data), 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await this.fs.rename(tmp, this.path);
      // The rename itself reaches the disk only with the directory.
      const dir = await this.fs.open(dirname(this.path), 'r');
      try {
        await dir.sync();
      } finally {
        await dir.close();
      }
    };
    const job = this.queue.then(write, write);
    this.queue = job.catch(() => {});
    return job;
  }

  flush() {
    return this.queue;
  }
}

/** The same in memory (tests): `fail`, `hang` and `unreadable` simulate a bad volume. */
export function createMemoryStore(initial = {}) {
  const store = {
    data: structuredClone(initial),
    saves: 0,
    loads: 0,
    unreadable: false,
    hang: false,
    failSave: false,
    async load() {
      store.loads += 1;
      if (store.hang) return new Promise(() => {});
      if (store.unreadable) throw new StoreUnreadable('EIO');
      return structuredClone(store.data);
    },
    async save(next) {
      if (store.failSave) throw new Error('EROFS');
      store.saves += 1;
      store.data = structuredClone(next);
    },
    flush: async () => {},
  };
  return store;
}

// --- The state, repaired -------------------------------------------------------

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const MUNI = /^\d{4}$/;
/** A reading key: "flood:4601", "landslide:4601" or "avalanche". */
const READING_KEY = /^(?:(?:flood|landslide):\d{4}|avalanche)$/;
/** A scene event already sent: "4601|flood|<validFrom ms>|<mark>". */
const FIRED_KEY = /^\d{4}\|(?:flood|landslide|avalanche)\|\d{1,15}\|[2-5]$/;

/** A wall time read back from /data: never in the future (a clock set back since). */
const past = (value, now) => (finite(value) && value > 0 ? Math.min(value, now) : null);

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f]/;
const shortText = (v, max) =>
  typeof v === 'string' && v.length <= max && !CONTROL.test(v) ? v : null;

function warningOf(raw) {
  if (!isObject(raw) || !HAZARDS.includes(raw.hazard)) return null;
  const level =
    raw.level === null
      ? null
      : Number.isInteger(raw.level) && raw.level >= 0 && raw.level <= MAX_LEVEL[raw.hazard]
        ? raw.level
        : undefined;
  if (level === undefined || !finite(raw.validFrom) || !finite(raw.validTo)) return null;
  if (raw.validTo < raw.validFrom || !Array.isArray(raw.parts) || raw.parts.length > 200) {
    return null;
  }
  const parts = raw.parts.map((p) => shortText(p, LIMITS.field + 200));
  if (parts.length === 0 || parts.some((p) => p === null)) return null;
  const warning = {
    hazard: raw.hazard,
    level,
    validFrom: raw.validFrom,
    validTo: raw.validTo,
    published: finite(raw.published) ? raw.published : null,
    next: finite(raw.next) ? raw.next : null,
    parts,
  };
  if (raw.hazard === 'avalanche') {
    const munis = Array.isArray(raw.municipalities) ? raw.municipalities : [];
    if (munis.length === 0 || munis.length > 50 || !munis.every((m) => MUNI.test(m))) return null;
    warning.municipalities = [...munis];
    warning.region = shortText(raw.region, 100) ?? '';
    warning.regionId = Number.isInteger(raw.regionId) ? raw.regionId : null;
    warning.rated = raw.rated === true;
  }
  return warning;
}

function readingOf(key, raw, now) {
  if (!isObject(raw) || !Array.isArray(raw.warnings)) return null;
  const at = past(raw.at, now);
  if (at === null) return null;
  const hazard = key.split(':')[0];
  const warnings = raw.warnings
    .slice(0, LIMITS.warnings)
    .map(warningOf)
    .filter((w) => w && w.hazard === hazard);
  const reading = {
    at,
    serverAt: finite(raw.serverAt) && raw.serverAt > 0 ? raw.serverAt : null,
    name: shortText(raw.name, 60) ?? '',
    lang: raw.lang === 'nb' ? 'nb' : 'en',
    warnings,
  };
  if (hazard === 'avalanche') {
    const munis = Array.isArray(raw.municipalities) ? raw.municipalities.slice(0, 50) : [];
    reading.municipalities = munis.filter((m) => typeof m === 'string' && MUNI.test(m));
  }
  return reading;
}

const EVENT_VALUE = (v) =>
  (typeof v === 'string' && v.length <= 2000 && !CONTROL.test(v.replace(/\n/g, ''))) ||
  (typeof v === 'number' && Number.isFinite(v));

/** A scene event of the outbox: { event: { key, data }, until, tries }; null when not one. */
function outboxOf(raw) {
  if (!isObject(raw) || !isObject(raw.event) || !isObject(raw.event.data)) return null;
  if (raw.event.key !== SCENE_TRIGGERS.RAISED || !finite(raw.until)) return null;
  if (!Number.isInteger(raw.tries) || raw.tries < 0) return null;
  const entries = Object.entries(raw.event.data);
  if (entries.length > 20 || !entries.every(([, v]) => EVENT_VALUE(v))) return null;
  return {
    event: { key: raw.event.key, data: Object.fromEntries(entries) },
    until: raw.until,
    tries: Math.min(raw.tries, 1000),
  };
}

/** The persisted state, repaired; wall dates of the future brought back to `now`. */
export function normalizeMemory(raw, now) {
  const pause = raw?.pause;
  const munis = raw?.municipalities;
  const memory = {
    // An ended pause keeps its streak: the next failure after a restart doubles on.
    pause:
      pause && finite(pause.until) && Number.isInteger(pause.streak) && pause.streak >= 0
        ? {
            until: Math.min(pause.until, now + TIMINGS.pauseMax),
            streak: Math.min(pause.streak, 20),
          }
        : null,
    lastAttemptAt: past(raw?.lastAttemptAt, now),
    attempts: {},
    municipalities: null,
    readings: {},
    outbox: {},
    fired: {},
  };
  for (const [key, value] of Object.entries(isObject(raw?.attempts) ? raw.attempts : {}).slice(
    0,
    2 * 50 + 1,
  )) {
    const at = past(value?.at, now);
    if (READING_KEY.test(key) && at !== null && ['en', 'nb'].includes(value.lang)) {
      memory.attempts[key] = { at, lang: value.lang };
    }
  }
  for (const [key, value] of Object.entries(isObject(raw?.outbox) ? raw.outbox : {}).slice(
    0,
    200,
  )) {
    const entry = FIRED_KEY.test(key) ? outboxOf(value) : null;
    if (entry) memory.outbox[key] = entry;
  }
  if (isObject(munis) && Array.isArray(munis.list) && past(munis.at, now) !== null) {
    const list = munis.list
      .slice(0, 1000)
      .filter((m) => isObject(m) && MUNI.test(m.id) && shortText(m.name, 60))
      .map((m) => ({ id: m.id, name: m.name, county: shortText(m.county, 60) ?? '' }));
    if (list.length) memory.municipalities = { at: past(munis.at, now), list };
  }
  for (const [key, value] of Object.entries(isObject(raw?.readings) ? raw.readings : {}).slice(
    0,
    2 * 50 + 1,
  )) {
    if (!READING_KEY.test(key)) continue;
    const reading = readingOf(key, value, now);
    if (reading) memory.readings[key] = reading;
  }
  for (const [key, at] of Object.entries(isObject(raw?.fired) ? raw.fired : {}).slice(-2000)) {
    if (FIRED_KEY.test(key) && past(at, now) !== null) memory.fired[key] = past(at, now);
  }
  return memory;
}
