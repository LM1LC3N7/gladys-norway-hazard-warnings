// -----------------------------------------------------------------------------
// The integration: configuration, /data, the reading cycle, the devices, the
// scene trigger, the scene action, the widget and the buttons.
//
// Reading (one cycle per interval, 30 min by default, 15 min at least):
//   - the list of municipalities of NVE, once a day (names -> numbers);
//   - per municipality whose device the user added: its flood and landslide
//     warnings (one request each, 4 days: yesterday, whose warning runs to
//     06:59 today, to the day after tomorrow);
//   - once for all: the avalanche warnings of every region, kept for the
//     regions that list a watched municipality.
// One request at a time, 1 s apart (across cycles too); a 429 or a 5xx
// pauses every request (Retry-After, else 1 min doubled up to 6 h), kept in
// /data; a restart never reads sooner than the interval (time of the attempt
// in /data, saved before the first request). Each reading key keeps the time
// of its last attempt (/data): a device added or updated, a reconnection or
// a saved configuration reads a key only when it has never been tried in
// that language, or not for an interval; a key in error waits its turn.
//
// What is in force is decided on the clock of NVE (its `Date` header, moved
// on by the monotonic clock), at each cycle and at each change of day of a
// warning. A level read more than max(2 h, 3 intervals) ago is unknown (0,
// and the text says since when): never kept as if it were current.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { DEFAULTS, normalizeConfig, warningLanguage } from './config.js';
import {
  API_HOST,
  API_PATHS,
  ATTRIBUTIONS,
  DAYS_READ,
  HAZARDS,
  LANG_KEYS,
  LIMITS,
  TIMINGS,
  UNKNOWN_LEVEL,
  USER_AGENT,
  WIDGETS,
} from './constants.js';
import { FEATURE_KEYS, buildDevice, ids, municipalityOf } from './devices.js';
import {
  NveError,
  errorReason,
  httpsTransport,
  parseDateHeader,
  parseJson,
  statusError,
} from './http.js';
import { HEADINGS, T, WIDGET_TEXT, attribution, levelName, levelsLine, pick } from './i18n.js';
import {
  evaluate,
  parseAvalancheSummary,
  parseMunicipalities,
  parseMunicipalityWarnings,
  resolveMunicipality,
  searchMunicipalities,
} from './model.js';
import { StatePublisher } from './publisher.js';
import { FileStore, normalizeMemory } from './store.js';
import { addDays, formatOslo, osloDate } from './time.js';
import { levelEvents, pruneFired, warningsText } from './triggers.js';
import { warningsWidget } from './widget.js';

/** Resolves with `promise`, or with `fallback` after `ms` (the timer cleared either way). */
function within(promise, ms, timers, fallback) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => timers.clearTimeout(timer)),
    new Promise((resolve) => {
      timer = timers.setTimeout(() => resolve(fallback), ms);
    }),
  ]);
}

/** Joins { en, fr } messages, each language on its own. */
const join = (...messages) => {
  const list = messages.filter(Boolean);
  return { en: list.map((m) => m.en).join(' '), fr: list.map((m) => m.fr).join(' ') };
};

/** The memory written to /data: under 1 MB always (the cache goes first). */
const SAVE_BUDGET = 900 * 1024;
/** A scene event is tried this many times at most (and never after its period). */
const EVENT_TRIES = 50;

export class HazardApp {
  constructor({
    gladys,
    logger = createLogger({ name: 'norway-hazard-warnings' }),
    transport = httpsTransport,
    now = Date.now,
    monotonic = () => performance.now(),
    timers = globalThis,
    store = new FileStore(),
  }) {
    this.gladys = gladys;
    this.logger = logger;
    this.transport = transport;
    this.now = now;
    this.monotonic = monotonic;
    this.timers = timers;
    this.store = store;
    this.publisher = new StatePublisher({ gladys, logger, now: monotonic, timers });
    this.config = normalizeConfig(DEFAULTS);
    this.memory = normalizeMemory(null, now());
    this.loaded = false;
    this.loading = undefined;
    this.storeTimer = undefined;
    this.configTimer = undefined;
    this.configFailures = 0;
    this.started = false;
    /** Set by stop() for good: no timer and no request after it. */
    this.closed = false;
    this.generation = 0;
    this.timer = undefined;
    this.running = undefined;
    this.inflight = undefined;
    this.gapWait = undefined;
    /** The monotonic time the last full cycle was decided (undefined: never). */
    this.lastReadAt = undefined;
    /** `{ due (monotonic) }` while NVE asked to slow down. */
    this.pause = undefined;
    /** The clock of NVE: `{ server (ms), mono }` from the last `Date` header read. */
    this.anchor = undefined;
    /** Reading key -> monotonic time of its last good read. */
    this.okMono = new Map();
    /** Reading key -> { mono, lang } of its last attempt (good or not). */
    this.attemptMono = new Map();
    /** The monotonic time the last request ended: the next waits 1 s after it. */
    this.lastRequestMono = undefined;
    /** Scene event key -> monotonic time before which it is not tried again. */
    this.outboxNext = new Map();
    /** The last scene event Gladys refused for good: { status } | undefined. */
    this.eventRefused = undefined;
    /** The resolved places of the configuration: [{ entry, place?, error?, matches? }]. */
    this.places = [];
    /** Device id -> { name, municipality, results } (the last evaluation). */
    this.views = new Map();
    /** The last failure of a cycle: { reason, since (wall), retired } | undefined. */
    this.problem = undefined;
    this.nextEvalMono = undefined;
    this.lastStatus = undefined;
    this.lastTestAt = -Infinity;
    this.lastTest = undefined;
    this.listFailedMono = undefined;
    this.discovered = undefined;
    this.saveWarned = false;
  }

  get staleMs() {
    return Math.max(TIMINGS.staleMin, 3 * this.config.pollMs);
  }

  get textLanguage() {
    return warningLanguage(this.config.language);
  }

  // --- Lifecycle -------------------------------------------------------------

  /**
   * Connected to Gladys. The first time, start; after a reconnection, the
   * configuration is read again and what Gladys keeps in memory only is sent
   * again (status, Discovery, states). getConfig() failing is tried again
   * without end (5 s, 10 s, 30 s, 1 min, then every 5 min).
   */
  async connected() {
    if (this.closed) return;
    this.clearConfigTimer();
    let raw;
    try {
      raw = await this.gladys.getConfig();
    } catch (err) {
      if (this.closed) return;
      this.logger.warn(`Reading the configuration failed: ${err?.message ?? err}`);
      const steps = TIMINGS.configRetry;
      const wait = steps[Math.min(this.configFailures, steps.length - 1)];
      this.configFailures += 1;
      this.configTimer = this.timers.setTimeout(() => {
        this.configTimer = undefined;
        this.connected().catch((e) => this.logger.error('Start failed', e));
      }, wait);
      await this.setStatus(false, T.configUnread, { force: true });
      return;
    }
    if (this.closed) return;
    this.configFailures = 0;
    if (!this.started) {
      this.started = true;
      await this.start(raw);
      return;
    }
    await this.configUpdated(raw);
    // Gladys may have restarted: what it holds in memory is sent again.
    this.discovered = undefined;
    this.gladys.forgetPublishedStates?.();
    await this.publishDevices();
    await this.evaluateAll();
    await this.publishStatus({ force: true });
  }

  async start(raw = {}) {
    if (this.closed) return;
    this.config = normalizeConfig(raw);
    this.publisher.start();
    if (!(await this.ensureLoaded())) {
      await this.publishStatus();
      return;
    }
    await this.afterLoad();
  }

  /** /data read: places, Discovery, the cached levels (dated), then the cycle. */
  async afterLoad() {
    if (this.closed) return;
    this.resolvePlaces();
    await this.publishDevices();
    await this.evaluateAll();
    await this.publishStatus();
    this.schedule();
  }

  /**
   * Stops every timer and the request in flight, for good; the last save
   * waits 2 s at most.
   */
  async stop() {
    this.closed = true;
    this.generation += 1;
    this.clearTimer();
    this.clearConfigTimer();
    this.cutGap();
    if (this.storeTimer) {
      this.timers.clearTimeout(this.storeTimer);
      this.storeTimer = undefined;
    }
    this.publisher.stop();
    this.inflight?.abort();
    if (this.loaded) {
      await within(
        this.store.save(this.memoryToSave()).catch(() => {}),
        TIMINGS.stopSave,
        this.timers,
        undefined,
      );
    }
  }

  clearTimer() {
    if (this.timer) {
      this.timers.clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  clearConfigTimer() {
    if (this.configTimer) {
      this.timers.clearTimeout(this.configTimer);
      this.configTimer = undefined;
    }
  }

  /**
   * Configuration saved. The interval is never shortened by a save: what is
   * already cached waits for its turn; only what is missing (a new
   * municipality, hazard or language) is read now.
   */
  async configUpdated(raw = {}) {
    if (this.closed) return;
    const previous = this.config;
    this.config = normalizeConfig(raw);
    if (!this.loaded) {
      await this.publishStatus();
      return;
    }
    this.resolvePlaces();
    if (
      previous.language !== this.config.language ||
      previous.hazards.join() !== this.config.hazards.join()
    ) {
      this.discovered = undefined;
    }
    await this.publishDevices();
    await this.evaluateAll();
    await this.publishStatus();
    if (this.missingKeys(this.monotonic()).length > 0) this.tick({ only: 'missing' });
    else this.schedule();
  }

  // --- /data -------------------------------------------------------------------

  startLoad() {
    if (this.loaded || this.loading) return this.loading;
    this.loading = Promise.resolve()
      .then(() => this.store.load())
      .then(
        (raw) => {
          this.loading = undefined;
          if (!this.loaded) this.applyMemory(raw);
        },
        (err) => {
          this.loading = undefined;
          this.logger.warn(`Reading /data failed: ${err?.message ?? 'error'}`);
        },
      );
    return this.loading;
  }

  /** Waits for /data at most `storeRetry`; otherwise says so and tries again every 10 s. */
  async ensureLoaded() {
    if (this.loaded) return true;
    await within(this.startLoad(), TIMINGS.storeRetry, this.timers, undefined);
    if (this.loaded) return true;
    if (!this.storeTimer && !this.closed) {
      this.storeTimer = this.timers.setTimeout(async () => {
        this.storeTimer = undefined;
        if (this.closed) return;
        if (await this.ensureLoaded()) await this.afterLoad();
        else await this.publishStatus();
      }, TIMINGS.storeRetry);
    }
    return false;
  }

  applyMemory(raw) {
    const now = this.now();
    const mono = this.monotonic();
    this.memory = normalizeMemory(raw, now);
    this.loaded = true;
    if (this.memory.pause && this.memory.pause.until > now) {
      this.pause = { due: mono + Math.min(this.memory.pause.until - now, TIMINGS.pauseMax) };
    }
    for (const [key, attempt] of Object.entries(this.memory.attempts)) {
      this.attemptMono.set(key, { mono: mono - (now - attempt.at), lang: attempt.lang });
    }
    // Wall times of /data brought onto the monotonic clock.
    if (this.memory.lastAttemptAt !== null) {
      this.lastReadAt = mono - (now - this.memory.lastAttemptAt);
    }
    for (const [key, reading] of Object.entries(this.memory.readings)) {
      this.okMono.set(key, mono - (now - reading.at));
    }
  }

  /**
   * The memory to write: under 1 MB, the cache of warnings dropped first.
   * The avalanche reading of every region stays in memory; /data keeps the
   * regions of the watched municipalities only.
   */
  memoryToSave() {
    let memory = this.memory;
    const avalanche = memory.readings.avalanche;
    if (avalanche?.complete) {
      const watched = this.watched().map((w) => w.municipality);
      const keep = new Set(watched);
      const warnings = [];
      for (const w of avalanche.warnings) {
        const municipalities = w.municipalities.filter((m) => keep.has(m));
        if (municipalities.length) warnings.push({ ...w, municipalities });
      }
      memory = {
        ...memory,
        readings: {
          ...memory.readings,
          avalanche: { ...avalanche, complete: false, municipalities: watched, warnings },
        },
      };
    }
    const text = JSON.stringify(memory);
    if (text.length <= SAVE_BUDGET) return memory;
    if (!this.saveWarned) {
      this.saveWarned = true;
      this.logger.warn('The cache of warnings is too large for /data: kept in memory only');
    }
    return { ...memory, readings: {} };
  }

  async save() {
    if (!this.loaded) return false;
    try {
      await this.store.save(this.memoryToSave());
      return true;
    } catch (err) {
      this.logger.warn(`Saving /data failed: ${err?.message ?? 'error'}`);
      return false;
    }
  }

  // --- Places and devices ---------------------------------------------------------

  resolvePlaces() {
    const list = this.memory.municipalities?.list;
    this.places = this.config.municipalities.map((entry) => ({
      entry,
      ...resolveMunicipality(entry, list),
    }));
  }

  /** The devices the user added: what the cycle reads. */
  watched() {
    const out = [];
    const seen = new Set();
    for (const device of this.gladys.devices ?? []) {
      const municipality = municipalityOf(device?.external_id);
      if (!municipality || seen.has(municipality)) continue;
      seen.add(municipality);
      out.push({ deviceId: device.external_id, municipality, name: this.nameOf(municipality) });
    }
    return out;
  }

  nameOf(municipality) {
    const known = this.memory.municipalities?.list.find((m) => m.id === municipality);
    if (known) return known.name;
    for (const hazard of ['flood', 'landslide']) {
      const name = this.memory.readings[`${hazard}:${municipality}`]?.name;
      if (name) return name;
    }
    return municipality;
  }

  offered() {
    const seen = new Set();
    return this.places
      .filter((p) => p.place && !seen.has(p.place.id) && seen.add(p.place.id))
      .map((p) => ({ ...p.place, name: p.place.name || this.nameOf(p.place.id) }));
  }

  async publishDevices() {
    const devices = this.offered().map((place) =>
      buildDevice(this.gladys, place, this.config.hazards, this.config.language),
    );
    const signature = JSON.stringify(devices);
    if (signature === this.discovered) return;
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discovered = signature;
    } catch (err) {
      this.logger.warn(`Publishing the devices failed: ${err?.message ?? err}`);
    }
  }

  async scan() {
    this.discovered = undefined;
    this.resolvePlaces();
    await this.publishDevices();
  }

  async deviceCreated(device) {
    if (!municipalityOf(device?.external_id) || this.closed || !this.loaded) return;
    await this.evaluateAll();
    await this.publishStatus();
    if (this.missingKeys(this.monotonic()).length > 0) this.tick({ only: 'missing' });
  }

  async deviceDeleted(device) {
    this.views.delete(device?.external_id);
    this.publisher.forget(device?.external_id ?? '');
    await this.publishStatus();
  }

  // --- Pacing --------------------------------------------------------------------

  pauseLeft(mono) {
    if (!this.pause) return 0;
    const left = Math.min(Math.max(0, this.pause.due - mono), TIMINGS.pauseMax);
    if (left <= 0) this.pause = undefined;
    return left;
  }

  /** The monotonic time of the next full cycle, from the caller's clock read. */
  dueAt(mono) {
    const due = this.lastReadAt === undefined ? mono : this.lastReadAt + this.config.pollMs;
    return Math.max(due, mono + this.pauseLeft(mono));
  }

  schedule() {
    this.clearTimer();
    if (this.closed || !this.loaded) return;
    const mono = this.monotonic();
    const due = this.dueAt(mono);
    const evalAt = this.nextEvalMono ?? Infinity;
    const at = Math.min(due, Math.max(evalAt, mono + TIMINGS.requestGap));
    const generation = this.generation;
    this.timer = this.timers.setTimeout(
      () => {
        this.timer = undefined;
        if (generation !== this.generation || this.closed) return;
        const now = this.monotonic();
        if (now >= this.dueAt(now)) this.tick();
        else
          this.evaluateAll()
            .catch((err) => this.logger.warn(`Evaluation failed: ${err?.message ?? err}`))
            .finally(() => this.schedule());
      },
      Math.max(0, at - mono),
    );
  }

  /** One cycle unless one is running; the next one is scheduled after it. */
  tick({ only } = {}) {
    if (this.closed) return Promise.resolve();
    if (this.running) {
      // Asked during a cycle (a device added): what is still missing is read right after.
      if (only === 'missing') this.again = true;
      return this.running;
    }
    this.running = this.cycle({ only })
      .catch((err) => this.logger.error('Read cycle failed', err))
      .finally(() => {
        this.running = undefined;
        if (this.again && !this.closed) {
          this.again = false;
          if (this.missingKeys(this.monotonic()).length > 0) {
            this.tick({ only: 'missing' });
            return;
          }
        }
        this.schedule();
      });
    return this.running;
  }

  cutGap() {
    if (this.gapWait) {
      this.timers.clearTimeout(this.gapWait.timer);
      this.gapWait.resolve();
      this.gapWait = undefined;
    }
  }

  gap(ms = TIMINGS.requestGap) {
    return new Promise((resolve) => {
      const timer = this.timers.setTimeout(() => {
        this.gapWait = undefined;
        resolve();
      }, ms);
      this.gapWait = { timer, resolve };
    });
  }

  /** What is left of the 1 s between two requests (a chained cycle too). */
  gapLeft(mono) {
    if (this.lastRequestMono === undefined) return 0;
    return Math.max(
      0,
      Math.min(TIMINGS.requestGap, this.lastRequestMono + TIMINGS.requestGap - mono),
    );
  }

  // --- Network -------------------------------------------------------------------

  /** The time of NVE now: its last `Date` header moved on by the monotonic clock. */
  sourceNow(mono = this.monotonic()) {
    return this.anchor ? this.anchor.server + (mono - this.anchor.mono) : this.now();
  }

  /** One GET to NVE -> the JSON; throws NveError. */
  async request(path, maxBytes) {
    if (this.closed) throw new NveError('aborted', 'stopped');
    const controller = new AbortController();
    this.inflight = controller;
    let answer;
    try {
      answer = await this.transport(`${API_HOST}${path}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        maxBytes,
        signal: controller.signal,
      });
    } finally {
      if (this.inflight === controller) this.inflight = undefined;
      this.lastRequestMono = this.monotonic();
    }
    const mono = this.monotonic();
    const server = parseDateHeader(answer.headers?.date);
    const error = statusError(answer, server ?? this.now());
    if (error) throw error;
    if (server !== undefined) this.anchor = { server, mono };
    const type = String(answer.headers?.['content-type'] ?? '');
    if (type && !/json/i.test(type)) throw new NveError('bad_response', 'answer is not JSON');
    return { json: parseJson(answer.body), server };
  }

  rangeOf(t) {
    const today = osloDate(t);
    return [addDays(today, -1), addDays(today, DAYS_READ - 1)];
  }

  /** The keys a cycle reads for the watched devices: "flood:4601", ..., "avalanche". */
  readingKeys() {
    const watched = this.watched();
    const keys = [];
    for (const hazard of this.config.hazards) {
      if (hazard === 'avalanche') {
        if (watched.length) keys.push('avalanche');
        continue;
      }
      for (const w of watched) keys.push(`${hazard}:${w.municipality}`);
    }
    return keys;
  }

  /**
   * Keys without a reading in the language of the texts (or, for avalanche,
   * the municipality), and not tried in that language for an interval: a key
   * in error is never read again sooner than the interval.
   */
  missingKeys(mono = this.monotonic()) {
    const lang = this.textLanguage;
    const watched = new Set(this.watched().map((w) => w.municipality));
    return this.readingKeys().filter((key) => {
      const tried = this.attemptMono.get(key);
      if (tried && tried.lang === lang && mono - tried.mono < this.config.pollMs) return false;
      const reading = this.memory.readings[key];
      if (!reading || reading.lang !== lang) return true;
      if (key === 'avalanche' && !reading.complete) {
        const covered = new Set(reading.municipalities ?? []);
        return [...watched].some((m) => !covered.has(m));
      }
      return false;
    });
  }

  async readList() {
    const { json } = await this.request(`${API_PATHS.flood}/Region/`, LIMITS.municipalitiesBytes);
    const list = parseMunicipalities(json);
    this.memory.municipalities = { at: this.now(), list };
    this.listFailedMono = undefined;
    return list;
  }

  async readKey(key, t) {
    const [start, end] = this.rangeOf(t);
    const lang = this.textLanguage;
    if (key === 'avalanche') {
      const { json, server } = await this.request(
        `${API_PATHS.avalanche}/RegionSummary/Detail/${LANG_KEYS[lang]}/${start}/${end}`,
        LIMITS.avalancheBytes,
      );
      // Every region kept (in memory): a municipality added later needs no new request.
      const warnings = parseAvalancheSummary(json, { language: lang });
      return { warnings, server, name: '', municipalities: [], complete: true };
    }
    const [hazard, municipality] = key.split(':');
    const { json, server } = await this.request(
      `${API_PATHS[hazard]}/Warning/Municipality/${municipality}/${LANG_KEYS[lang]}/${start}/${end}`,
      LIMITS.municipalityBytes,
    );
    try {
      const { name, warnings } = parseMunicipalityWarnings(json, {
        hazard,
        municipality,
        language: lang,
      });
      return { warnings, server, name };
    } catch (err) {
      // A number in NVE's own list that the answer does not name: a bad answer, not a wrong number.
      if (
        err.kind === 'unknown_place' &&
        this.memory.municipalities?.list.some((m) => m.id === municipality)
      ) {
        throw new NveError('bad_response', 'the answer names no warning for this municipality');
      }
      throw err;
    }
  }

  /** A 429 or a 5xx: every request paused (Retry-After, else growing), kept in /data (save it). */
  setPause(err) {
    const streak = (this.memory.pause?.streak ?? 0) + 1;
    const grown = TIMINGS.pauseMin * 2 ** Math.min(streak - 1, 12);
    const wait = Math.min(TIMINGS.pauseMax, Math.max(TIMINGS.pauseMin, err.retryAfter ?? 0, grown));
    this.pause = { due: this.monotonic() + wait };
    this.memory.pause = { until: this.now() + wait, streak };
  }

  /**
   * One cycle: the list when due, then every reading key (`only: 'missing'`:
   * only those not cached yet, the interval untouched).
   */
  async cycle({ only } = {}) {
    if (this.closed || !this.loaded) return;
    const generation = this.generation;
    const mono = this.monotonic();
    if (this.pauseLeft(mono) > 0) return;
    const keys = only === 'missing' ? this.missingKeys(mono) : this.readingKeys();
    const listDue =
      this.config.municipalities.length > 0 &&
      (!this.memory.municipalities ||
        this.now() - this.memory.municipalities.at >= TIMINGS.municipalitiesTtl) &&
      (this.listFailedMono === undefined ||
        mono - this.listFailedMono >= TIMINGS.municipalitiesRetry);
    if (keys.length === 0 && !listDue) {
      if (only !== 'missing') this.lastReadAt = mono;
      return;
    }
    const wall = this.now();
    if (only !== 'missing') {
      this.lastReadAt = mono;
      this.memory.lastAttemptAt = wall;
    }
    // The attempts reach /data before the first byte: a restart loop, a device
    // updated or a reconnection never reads a key faster than the interval.
    const lang = this.textLanguage;
    for (const key of keys) {
      this.attemptMono.set(key, { mono, lang });
      this.memory.attempts[key] = { at: wall, lang };
    }
    await this.save();
    const failures = [];
    const step = async (fn) => {
      const wait = this.gapLeft(this.monotonic());
      if (wait > 0) await this.gap(wait);
      if (this.closed || generation !== this.generation) throw new NveError('aborted', 'stopped');
      return fn();
    };
    try {
      if (listDue) {
        try {
          await step(() => this.readList());
          this.resolvePlaces();
          await this.publishDevices();
        } catch (err) {
          if (err.kind === 'rate_limited' || err.kind === 'unavailable' || err.kind === 'aborted') {
            throw err;
          }
          this.listFailedMono = this.monotonic();
          this.logger.warn(`The municipality list could not be read: ${errorReason(err)}`);
        }
      }
      for (const key of keys) {
        try {
          const t = this.sourceNow();
          const result = await step(() => this.readKey(key, t));
          this.memory.readings[key] = {
            at: this.now(),
            serverAt: result.server ?? null,
            name: result.name,
            lang: this.textLanguage,
            warnings: result.warnings,
            ...(key === 'avalanche'
              ? { municipalities: result.municipalities, complete: result.complete }
              : {}),
          };
          this.okMono.set(key, this.monotonic());
          this.memory.pause = null;
        } catch (err) {
          if (err.kind === 'rate_limited' || err.kind === 'unavailable' || err.kind === 'aborted') {
            throw err;
          }
          // One entry in error: only itself (the others are read).
          failures.push({ key, err });
          this.logger.warn(`Reading ${key} failed: ${errorReason(err)}`);
        }
      }
    } catch (err) {
      if (err.kind === 'aborted') return;
      this.setPause(err);
      failures.push({ key: 'all', err });
      this.logger.warn(`NVE paused the readings: ${errorReason(err)}`);
    }
    if (this.closed || generation !== this.generation) return;
    if (failures.length) {
      // Every failure of the cycle: the unknown places each said, the other reasons together.
      const places = [
        ...new Set(
          failures.filter((f) => f.err.kind === 'unknown_place').map((f) => f.key.split(':')[1]),
        ),
      ];
      const others = failures.filter((f) => f.err.kind !== 'unknown_place');
      const reasons = [...new Set(others.map((f) => errorReason(f.err)))];
      this.problem = {
        reason: reasons.slice(0, 3).join('; ') + (reasons.length > 3 ? '…' : ''),
        failing: others.length > 0,
        since: this.problem?.since ?? this.now(),
        retired: others.some((f) => f.err.kind === 'http' && f.err.status === 404),
        places,
      };
    } else {
      this.problem = undefined;
    }
    this.memory.fired = pruneFired(this.memory.fired, this.now());
    await this.save();
    await this.evaluateAll();
    await this.publishStatus();
  }

  // --- Evaluation ------------------------------------------------------------------

  /** The reading of a hazard for a municipality, or undefined when absent or too old. */
  freshReading(hazard, municipality, mono) {
    const key = hazard === 'avalanche' ? 'avalanche' : `${hazard}:${municipality}`;
    const reading = this.memory.readings[key];
    if (!reading || reading.lang !== this.textLanguage) return undefined;
    if (
      hazard === 'avalanche' &&
      !reading.complete &&
      !(reading.municipalities ?? []).includes(municipality)
    ) {
      return undefined;
    }
    const ok = this.okMono.get(key);
    if (ok === undefined || mono - ok > this.staleMs) return undefined;
    const warnings =
      hazard === 'avalanche'
        ? reading.warnings.filter((w) => w.municipalities.includes(municipality))
        : reading.warnings;
    return { ...reading, warnings };
  }

  /** The text feature of a hazard: the whole warnings in force, dated, attributed. */
  textOf(hazard, result, reading) {
    const h = HEADINGS[this.textLanguage];
    if (result.level === null) {
      return h.unknown(this.lastGoodAt(hazard));
    }
    const shown = result.today.filter((w) => hazard !== 'avalanche' || w.level > 0);
    const footer = `${h.read}: ${formatOslo(reading.at)} (${h.norwayTime}). ${ATTRIBUTIONS[hazard]}.`;
    if (shown.length === 0) return `${h.noRating}\n\n${footer}`;
    const body = warningsText(shown, LIMITS.stateText - footer.length - 2, this.textLanguage);
    return `${body}\n\n${footer}`;
  }

  lastGoodAt(hazard) {
    const ats = Object.entries(this.memory.readings)
      .filter(([key]) => key.split(':')[0] === hazard)
      .map(([, r]) => r.at);
    return ats.length ? Math.max(...ats) : undefined;
  }

  /**
   * Every watched device: levels, tomorrow, text; the scene events (saved to
   * /data first); the next instant a level can change without a reading.
   */
  evaluateAll() {
    const run = () => this.evaluateOnce();
    this.evaluating = (this.evaluating ?? Promise.resolve()).then(run, run);
    return this.evaluating;
  }

  async evaluateOnce() {
    if (!this.loaded || this.closed) return;
    const mono = this.monotonic();
    const t = this.sourceNow(mono);
    let nextChange = Infinity;
    const pending = [];
    const watched = this.watched();
    for (const w of watched) {
      const results = {};
      for (const hazard of this.config.hazards) {
        const reading = this.freshReading(hazard, w.municipality, mono);
        const key = hazard === 'avalanche' ? 'avalanche' : `${hazard}:${w.municipality}`;
        const ok = this.okMono.get(key);
        if (ok !== undefined) nextChange = Math.min(nextChange, ok + this.staleMs - mono + 1);
        let result = { level: null, tomorrow: null, today: [], next: [] };
        if (reading) {
          result = evaluate(reading.warnings, t, hazard);
          // A fresh avalanche reading without a rated region: "not rated" (0), known.
          if (hazard === 'avalanche' && result.level === null && result.today.length === 0) {
            result = { ...result, level: 0, tomorrow: result.tomorrow ?? 0 };
          }
          for (const x of reading.warnings) {
            for (const edge of [x.validFrom, x.validTo + 1000]) {
              if (edge > t) nextChange = Math.min(nextChange, edge - t);
            }
          }
        }
        results[hazard] = result;
        const keys = FEATURE_KEYS(hazard);
        this.publisher.push(ids.feature(w.deviceId, keys.today), {
          state: result.level ?? UNKNOWN_LEVEL,
        });
        this.publisher.push(ids.feature(w.deviceId, keys.tomorrow), {
          state: result.tomorrow ?? UNKNOWN_LEVEL,
        });
        this.publisher.push(ids.feature(w.deviceId, keys.text), {
          text: this.textOf(hazard, result, reading),
        });
        if (reading) {
          pending.push(
            ...levelEvents({
              deviceId: w.deviceId,
              municipality: w.municipality,
              placeName: w.name,
              hazard,
              evaluation: result,
              fired: { ...this.memory.fired, ...this.memory.outbox },
              language: this.config.language,
            }),
          );
        }
      }
      const before = JSON.stringify(this.views.get(w.deviceId)?.results);
      this.views.set(w.deviceId, { name: w.name, municipality: w.municipality, results });
      if (before !== JSON.stringify(results)) this.gladys.requestWidgetRefresh?.(WIDGETS.WARNINGS);
    }
    this.nextEvalMono = Number.isFinite(nextChange) ? mono + nextChange : undefined;
    await this.publisher.flush().catch((err) => this.logger.warn(`States: ${err.message}`));
    await this.sendEvents(pending);
  }

  /**
   * The scene events: each one goes first to the outbox of /data ("to send"),
   * and only once that is saved is it sent; it is marked sent ("fired") only
   * after Gladys accepted it. A failure that may pass (network, 5xx, 429,
   * timeout) is tried again at the next evaluations, 1 min apart at least,
   * until the end of its warning period (and 50 tries at most); a refusal for
   * good (400, 404) is not sent again and is said in the status.
   */
  async sendEvents(pending) {
    const fresh = pending.filter((p) => !this.memory.outbox[p.key]);
    if (fresh.length) {
      for (const p of fresh) {
        this.memory.outbox[p.key] = { event: p.event, until: p.until, tries: 0 };
      }
      if (!(await this.save())) {
        // Not saved: not sent (sent later, once /data takes it).
        for (const p of fresh) delete this.memory.outbox[p.key];
        return;
      }
    }
    await this.flushOutbox();
  }

  async flushOutbox() {
    let changed = false;
    for (const [key, entry] of Object.entries(this.memory.outbox)) {
      if (this.closed) break;
      const mono = this.monotonic();
      if (entry.until <= this.sourceNow(mono) || entry.tries >= EVENT_TRIES) {
        delete this.memory.outbox[key];
        this.outboxNext.delete(key);
        changed = true;
        this.logger.warn(`Scene event ${key} given up after ${entry.tries} tries`);
        continue;
      }
      if ((this.outboxNext.get(key) ?? -Infinity) > mono) continue;
      entry.tries += 1;
      changed = true;
      try {
        await this.gladys.publishSceneEvent(entry.event.key, entry.event.data);
        delete this.memory.outbox[key];
        this.outboxNext.delete(key);
        this.memory.fired[key] = this.now();
      } catch (err) {
        const status = err?.status;
        if (
          Number.isInteger(status) &&
          status >= 400 &&
          status < 500 &&
          status !== 408 &&
          status !== 429
        ) {
          delete this.memory.outbox[key];
          this.outboxNext.delete(key);
          this.memory.fired[key] = this.now();
          this.eventRefused = { status };
          this.logger.warn(`Scene event ${key} refused by Gladys (HTTP ${status}): not sent again`);
        } else {
          this.outboxNext.set(key, this.monotonic() + TIMINGS.eventRetry);
          this.logger.warn(`Scene event ${key} failed, tried again later: ${err?.message ?? err}`);
        }
      }
    }
    if (changed) {
      await this.save();
      if (this.eventRefused) await this.publishStatus();
    }
  }

  // --- Status ----------------------------------------------------------------------

  async setStatus(connected, message, { force = false } = {}) {
    const signature = JSON.stringify([connected, message]);
    if (!force && signature === this.lastStatus) return;
    this.lastStatus = signature;
    await this.gladys
      .setConnectionStatus(connected, message)
      .catch((err) => this.logger.warn(`setConnectionStatus failed: ${err.message}`));
  }

  placeNotes() {
    const notes = [];
    for (const p of this.places) {
      if (p.error === 'unknown') notes.push(T.unknownPlace(p.entry));
      else if (p.error === 'ambiguous') notes.push(T.ambiguousPlace(p.entry, p.matches));
      else if (p.error === 'no_list') notes.push(T.noList(p.entry));
    }
    for (const place of this.problem?.places ?? []) notes.push(T.unknownPlace(place));
    if (this.eventRefused) notes.push(T.eventRefused(this.eventRefused.status));
    if (this.config.invalid.length) notes.push(T.invalidEntries(this.config.invalid));
    if (this.config.dropped) notes.push(T.tooMany(this.config.municipalities.length));
    return notes;
  }

  async publishStatus({ force = false } = {}) {
    if (this.closed) return;
    if (!this.loaded) return this.setStatus(false, T.storeUnreadable, { force });
    const watched = this.watched();
    const notes = this.placeNotes();
    if (watched.length === 0) {
      const offered = this.offered().length;
      if (offered > 0) return this.setStatus(true, join(T.noDevice(offered), ...notes), { force });
      return this.setStatus(false, join(notes.length ? undefined : T.noPlace, ...notes), {
        force,
      });
    }
    const mono = this.monotonic();
    if (this.pauseLeft(mono) > 0) {
      const until = this.now() + this.pauseLeft(mono);
      return this.setStatus(true, join(T.paused(until), ...notes), { force });
    }
    if (this.problem?.retired) return this.setStatus(false, T.retired, { force });
    if (this.problem?.failing) {
      const fresh = this.readingKeys().some((k) => {
        const ok = this.okMono.get(k);
        return ok !== undefined && mono - ok <= this.staleMs;
      });
      return this.setStatus(
        fresh,
        join(T.failing(this.problem.reason, this.problem.since), ...notes),
        {
          force,
        },
      );
    }
    return this.setStatus(true, join(T.ok(watched.length, this.config.hazards), ...notes), {
      force,
    });
  }

  // --- Scene action ------------------------------------------------------------------

  /** "Hazard warnings": the last evaluation of a municipality (no request). */
  async getWarnings(fields = {}) {
    const view = this.views.get(fields.device);
    if (!view) throw new Error('Unknown device: pick a municipality of this integration');
    const lang = this.config.language;
    const out = { municipality: view.name };
    const texts = [];
    for (const hazard of HAZARDS) {
      const r = view.results[hazard];
      out[`${hazard}_level`] = r?.level ?? UNKNOWN_LEVEL;
      out[`${hazard}_level_name`] = levelName(hazard, r ? r.level : null, lang);
      if (!r) continue;
      const shown = r.today.filter((w) => hazard !== 'avalanche' || w.level > 0);
      if (shown.length) texts.push(shown);
    }
    const credit = attribution(this.config.hazards);
    const room = LIMITS.actionText - credit.length - 2;
    const each = Math.floor(room / Math.max(1, texts.length)) - 2;
    const body = texts.map((list) => warningsText(list, each, this.textLanguage)).join('\n\n');
    out.text = body ? `${body}\n\n${credit}` : credit;
    return out;
  }

  // --- Widget -------------------------------------------------------------------------

  async getWidget({ settings = {}, language } = {}) {
    const view = this.views.get(settings.device);
    const lang = ['en', 'fr', 'nb'].includes(language) ? language : this.config.language;
    if (!view) {
      return {
        ttl_seconds: 300,
        components: [{ type: 'text', text: pick(WIDGET_TEXT.pick, lang), variant: 'body' }],
      };
    }
    return warningsWidget(
      {
        name: view.name,
        hazards: this.config.hazards,
        textLanguage: this.textLanguage,
        results: view.results,
      },
      lang,
    );
  }

  // --- Buttons ----------------------------------------------------------------------

  /**
   * "Test": what is known, from the last readings (the button never reads
   * faster than the interval; it starts the first reading when none was made).
   */
  async testConnection() {
    const mono = this.monotonic();
    if (mono - this.lastTestAt < TIMINGS.testGap && this.lastTest) {
      return join(T.test.tooSoon, this.lastTest);
    }
    this.lastTestAt = mono;
    if (this.loaded && this.lastReadAt === undefined && this.pauseLeft(mono) === 0) {
      await within(this.tick(), 25_000, this.timers, undefined);
    }
    const lines = [];
    const list = this.memory.municipalities;
    lines.push(list ? T.test.list(list.list.length) : T.test.listFailed('not read yet'));
    lines.push(...this.placeNotes());
    const watched = this.watched();
    for (const w of watched) {
      const view = this.views.get(w.deviceId);
      const levels = {};
      for (const hazard of this.config.hazards)
        levels[hazard] = view?.results[hazard]?.level ?? null;
      lines.push(T.test.place({ id: w.municipality, name: w.name }, levelsLine(levels)));
    }
    if (watched.length === 0 && this.places.length === 0) lines.push(T.test.none);
    if (this.problem?.failing) lines.push(T.failing(this.problem.reason, this.problem.since));
    this.lastTest = join(...lines);
    return this.lastTest;
  }

  /** "Search a municipality": from the list of NVE (read now only when absent, paced). */
  async searchMunicipality(fields = {}) {
    const query = String(fields.query ?? '')
      .slice(0, 60)
      .trim();
    let list = this.memory.municipalities?.list;
    const mono = this.monotonic();
    if (
      !list &&
      this.loaded &&
      this.pauseLeft(mono) === 0 &&
      (this.listFailedMono === undefined ||
        mono - this.listFailedMono >= TIMINGS.municipalitiesRetry)
    ) {
      try {
        list = await this.readList();
        await this.save();
        this.resolvePlaces();
      } catch (err) {
        this.listFailedMono = mono;
        if (err.kind === 'rate_limited' || err.kind === 'unavailable') {
          this.setPause(err);
          await this.save();
        }
        return T.search.failed(errorReason(err));
      }
    }
    if (!list) return T.search.failed('not read yet');
    const matches = searchMunicipalities(query, list);
    if (matches.length === 0) return T.search.none(query);
    const text = matches
      .map((m) => `${m.id} ${m.name}${m.county ? ` (${m.county})` : ''}`)
      .join('\n');
    return { en: text, fr: text };
  }
}
