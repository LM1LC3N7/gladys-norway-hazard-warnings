// -----------------------------------------------------------------------------
// NVE answers -> warnings, and warnings -> what is in force now. Pure.
//
// A warning keeps every part NVE gives that carries information, in a fixed
// order and with NVE's text unchanged (the services ask that a warning be
// presented whole, without filtering): title and level, validity, main text,
// warning text, consequences, advice, what the level means, causes, danger
// type, exposed heights (lower and upper level), updates ("microblog"),
// stations, images, municipalities and counties, publication time and next
// warning; for an avalanche warning also "reduced bulletin (tendency)", its
// danger assessment, emergency warning, exposed heights, problems (each with
// its level), advice (with its image), snow surface, weak layers, activity,
// observations, mountain weather. Left out: ids and map coordinates (RegId,
// UtmEast...), never text for a reader. A list longer than its bound says how
// many items are left and gives the link. `parts` is that list of whole
// parts: a bounded text only ever stops between two parts, and says so.
// A warning whose CapStatus is given and is not "actual" (a test) is skipped.
//
// Level 0 is NVE's "not assessed" (a day not yet published, an avalanche
// region of type B): never "no danger". An unreadable level is null.
// -----------------------------------------------------------------------------

import { LIMITS, MAX_LEVEL, VARSOM_LINKS } from './constants.js';
import { NveError } from './http.js';
import { HEADINGS, levelName } from './i18n.js';
import { formatOslo, parseNveTime } from './time.js';

/** A municipality number of Norway: 4 digits. */
export const MUNICIPALITY = /^\d{4}$/;

/** A text of the API: a string, control characters removed (line breaks kept), bounded. */
export function cleanText(value, max = LIMITS.field) {
  if (typeof value !== 'string') return '';
  const text = value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A level, strictly ("2" or 2); null when unreadable or out of the scale. */
export function parseLevel(value, hazard) {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '';
  if (!/^\d$/.test(text.trim())) return null;
  const n = Number(text.trim());
  return n >= 0 && n <= MAX_LEVEL[hazard] ? n : null;
}

const list = (v) => (Array.isArray(v) ? v : []);
const namesOf = (v) =>
  list(v)
    .map((x) => cleanText(typeof x === 'string' ? x : x?.Name, 200))
    .filter(Boolean);

/** The municipality ids an item lists (strings of 4 digits). */
function municipalitiesOf(item) {
  const ids = [];
  for (const m of list(item?.MunicipalityList)) {
    const id = typeof m?.Id === 'number' ? String(m.Id).padStart(4, '0') : m?.Id;
    if (typeof id === 'string' && MUNICIPALITY.test(id)) ids.push(id);
  }
  return ids;
}

const nameOfMunicipality = (item, id) =>
  cleanText(
    list(item?.MunicipalityList).find(
      (m) => (typeof m?.Id === 'number' ? String(m.Id).padStart(4, '0') : m?.Id) === id,
    )?.Name,
    60,
  );

const line = (label, text) => (text ? `${label}: ${text}` : '');

/** Joins sentences of NVE with ". ", never doubling the period one already ends with. */
export function sentences(fields) {
  let out = '';
  for (const field of fields.filter(Boolean)) {
    if (!out) out = field;
    else out += /[.!?…:]$/.test(out) ? ` ${field}` : `. ${field}`;
  }
  return out;
}

/** The first `max` items of a list, and a note part when some are left (never dropped silently). */
function bounded(items, max, h, what, link) {
  const all = list(items);
  return {
    shown: all.slice(0, max),
    note: all.length > max ? h.more(all.length - max, what, link) : '',
  };
}

const namesList = (items, max, h, what, label, link) => {
  const { shown, note } = bounded(items, max, h, what, link);
  const names = namesOf(shown);
  return [names.length ? line(label, names.join(', ')) : '', note];
};

/** Published and next warning (NVE's own times). */
function timesPart(item, h) {
  const published = parseNveTime(item?.PublishTime);
  const next = parseNveTime(item?.NextWarningTime);
  return sentences([
    published === null ? '' : `${h.published}: ${formatOslo(published)}`,
    next === null ? '' : `${h.nextWarning}: ${formatOslo(next)}`,
  ]);
}

/** Not a live warning: CapStatus given and other than "actual" (a test, an exercise). */
const notActual = (item) =>
  typeof item?.CapStatus === 'string' &&
  item.CapStatus.trim() !== '' &&
  item.CapStatus.trim().toLowerCase() !== 'actual';

function validity(h, validFrom, validTo) {
  return `${h.valid}: ${formatOslo(validFrom)} – ${formatOslo(validTo)} (${h.norwayTime})`;
}

/**
 * Exposed heights of a flood or landslide warning: type 1 above, 2 below the
 * value (the lower level), type 0 not given; `ExposedHeightValue2` is the
 * upper level (NVE v1.0.5), always said when given: "above 300 m" alone
 * would be wider than NVE's warning.
 */
function floodHeights(item, h) {
  const type = item?.ExposedHeightType;
  const value = item?.ExposedHeightValue;
  const upper = item?.ExposedHeightValue2;
  if (!Number.isFinite(value) || value < 0) return '';
  const word = type === 1 ? h.above : type === 2 ? h.below : '';
  if (!word) return '';
  const top = Number.isFinite(upper) && upper >= 0 && upper !== value ? upper : null;
  return line(
    h.exposedHeights,
    top === null ? `${word} ${value} m` : `${word} ${value} m, ${h.upperLevel} ${top} m`,
  );
}

/** The parts of a flood or landslide warning, in a fixed order, each one whole. */
function floodParts(item, hazard, level, validFrom, validTo, h, language) {
  const parts = [];
  const link = linkOf(hazard, language);
  const main = cleanText(item?.MainText);
  parts.push(`${h.hazard[hazard]} – ${levelName(hazard, level, language)}`);
  parts.push(validity(h, validFrom, validTo));
  if (main) parts.push(main);
  for (const [label, key] of [
    [h.warning, 'WarningText'],
    [h.consequences, 'ConsequenceText'],
    [h.advice, 'AdviceText'],
    [h.levelMeaning, 'LevelMeaningText'],
    [h.cause, 'CauseText'],
  ]) {
    const text = cleanText(item?.[key]);
    if (text) parts.push(`${label}: ${text}`);
  }
  const causes = namesOf(item?.CauseList);
  if (causes.length) parts.push(line(h.causes, causes.join(', ')));
  const danger = cleanText(item?.DangerTypeName, 200);
  if (danger) parts.push(line(h.dangerType, danger));
  const types = namesOf(item?.LandSlideTypeList);
  if (types.length) parts.push(line(h.landslideTypes, types.join(', ')));
  const area = cleanText(item?.Area, 2000);
  if (area) parts.push(line(h.area, area));
  const heights = floodHeights(item, h);
  if (heights) parts.push(heights);
  const up = parseNveTime(item?.DangerIncreaseDateTime);
  const down = parseNveTime(item?.DangerDecreaseDateTime);
  if (up !== null) parts.push(line(h.increase, formatOslo(up)));
  if (down !== null) parts.push(line(h.decrease, formatOslo(down)));
  // The updates, in the order NVE gives them.
  const posts = bounded(item?.MicroBlogPostList, 50, h, h.what.updates, link);
  for (const post of posts.shown) {
    const text = cleanText(post?.Text, 4000);
    if (!text) continue;
    const at = parseNveTime(post?.DateTime);
    parts.push(`${h.update}${at === null ? '' : ` ${formatOslo(at)}`}: ${text}`);
  }
  parts.push(posts.note);
  const stationList = bounded(item?.StationList, 50, h, h.what.stations, link);
  const stations = stationList.shown
    .map((s) => cleanText(typeof s === 'string' ? s : (s?.Name ?? s?.Id), 100))
    .filter(Boolean);
  if (stations.length) parts.push(line(h.stations, stations.join(', ')));
  parts.push(stationList.note);
  const imageList = bounded(item?.ImageUrlList, 10, h, h.what.images, link);
  const images = imageList.shown
    .map((u) => cleanText(typeof u === 'string' ? u : (u?.Url ?? u?.ImageUrl), 500))
    .filter((u) => /^https?:\/\//.test(u));
  if (images.length) parts.push(line(h.images, images.join(' ')));
  parts.push(imageList.note);
  parts.push(...placesParts(item, h, link));
  parts.push(timesPart(item, h));
  return parts.filter(Boolean);
}

/** The municipalities and counties a warning names (NVE's list, bounded and said). */
function placesParts(item, h, link) {
  return [
    ...namesList(item?.MunicipalityList, 400, h, h.what.municipalities, h.municipalities, link),
    ...namesList(item?.CountyList, 30, h, h.what.counties, h.counties, link),
  ];
}

/**
 * A flood or landslide answer for one municipality -> its warnings, ordered
 * by start. Throws NveError `bad_response` when it is not a list of
 * warnings, and `unknown_place` when no warning names the municipality (NVE
 * answers "green" for a number it does not know: that is never a level).
 */
export function parseMunicipalityWarnings(json, { hazard, municipality, language }) {
  if (!Array.isArray(json)) throw new NveError('bad_response', 'not a list of warnings');
  const h = HEADINGS[language];
  const warnings = [];
  let named = false;
  let name = '';
  for (const item of json.slice(0, LIMITS.warnings)) {
    if (!item || typeof item !== 'object') continue;
    if (!municipalitiesOf(item).includes(municipality)) continue;
    named = true;
    // A test or exercise of NVE is never shown as a live warning.
    if (notActual(item)) continue;
    name ||= nameOfMunicipality(item, municipality);
    const validFrom = parseNveTime(item.ValidFrom);
    const validTo = parseNveTime(item.ValidTo);
    if (validFrom === null || validTo === null || validTo < validFrom) continue;
    const level = parseLevel(item.ActivityLevel, hazard);
    warnings.push({
      hazard,
      level,
      validFrom,
      validTo,
      published: parseNveTime(item.PublishTime),
      next: parseNveTime(item.NextWarningTime),
      parts: floodParts(item, hazard, level, validFrom, validTo, h, language),
    });
  }
  if (!named) throw new NveError('unknown_place', `municipality ${municipality} unknown to NVE`);
  warnings.sort((a, b) => a.validFrom - b.validFrom);
  return { name, warnings };
}

// --- Avalanche -------------------------------------------------------------------

const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** "11000001" (N first, clockwise) -> "N, NE, NW"; '' when unreadable. */
export function expositions(value) {
  if (typeof value !== 'string' || !/^[01]{8}$/.test(value)) return '';
  return DIRECTIONS.filter((_, i) => value[i] === '1').join(', ');
}

/**
 * The exposed heights of an avalanche problem or bulletin (fill 0: not given;
 * NVE: 1 "white at the bottom", 2 "black at the bottom", 3 "white in the
 * middle", 4 "black in the middle"; black is the exposed part).
 */
function avalancheHeights(p, h) {
  const a = p?.ExposedHeight1;
  const b = p?.ExposedHeight2;
  const ok = (v) => Number.isFinite(v) && v >= 0;
  switch (p?.ExposedHeightFill) {
    case 1:
      return ok(a) ? `${h.above} ${a} m` : '';
    case 2:
      return ok(a) ? `${h.below} ${a} m` : '';
    case 3:
      return ok(a) && ok(b)
        ? `${h.below} ${Math.min(a, b)} m ${h.and} ${h.above} ${Math.max(a, b)} m`
        : '';
    case 4:
      return ok(a) && ok(b) ? `${h.between} ${Math.min(a, b)} – ${Math.max(a, b)} m` : '';
    default:
      return '';
  }
}

function problemPart(p, index, h) {
  const fields = [
    cleanText(p?.AvalancheProblemTypeName, 200) || cleanText(p?.AvalancheExtName, 200),
    line(h.dangerLevel, cleanText(p?.DangerLevelName, 60)),
    line(h.cause, cleanText(p?.AvalCauseName, 200)),
    line(h.avalancheType, cleanText(p?.AvalancheTypeName, 200)),
    line(h.trigger, cleanText(p?.AvalTriggerSensitivityName ?? p?.AvalTriggerSimpleName, 200)),
    line(h.probability, cleanText(p?.AvalProbabilityName, 200)),
    line(h.size, cleanText(p?.DestructiveSizeExtName, 200)),
    line(h.propagation, cleanText(p?.AvalPropagationName, 200)),
    line(h.exposedHeights, avalancheHeights(p, h)),
    line(h.aspects, expositions(p?.ValidExpositions)),
    cleanText(p?.TriggerSenitivityPropagationDestuctiveSizeText, 2000),
  ];
  return `${h.problem} ${index + 1}: ${sentences(fields)}`;
}

function weatherPart(w, h, link) {
  if (!w || typeof w !== 'object') return '';
  const bits = [];
  const cloud = cleanText(w.CloudCoverName, 100);
  if (cloud) bits.push(cloud);
  const texts = bounded(w.MeasurementTexts, 20, h, h.what.weather, link);
  for (const t of texts.shown) {
    const text = cleanText(t?.Text, 500);
    if (text) bits.push(text);
  }
  bits.push(texts.note);
  const types = bounded(w.MeasurementTypes, 20, h, h.what.weather, link);
  for (const type of types.shown) {
    const subs = bounded(type?.MeasurementSubTypes, 20, h, h.what.weather, link);
    const values = subs.shown
      .filter((s) => s?.Value !== null && s?.Value !== undefined && String(s.Value).trim())
      .map((s) => `${cleanText(s?.Name, 60)} ${cleanText(String(s.Value), 60)}`);
    if (values.length) bits.push(`${cleanText(type?.Name, 60)}: ${values.join(', ')}`);
    bits.push(subs.note);
  }
  bits.push(types.note);
  const comment = cleanText(w.Comment, 2000);
  if (comment) bits.push(comment);
  const text = sentences(bits);
  return text ? `${h.mountainWeather}: ${text}` : '';
}

function avalancheParts(item, level, validFrom, validTo, h, language) {
  const region = cleanText(item?.RegionName, 100);
  const link = linkOf('avalanche', language);
  const parts = [
    `${h.hazard.avalanche} – ${cleanText(item?.DangerLevelName, 60) || levelName('avalanche', level, language)} – ${region}`,
    validity(h, validFrom, validTo),
  ];
  // NVE: a reduced bulletin, the main message only (a day ahead, mostly).
  if (item?.IsTendency === true) parts.push(h.tendency);
  const main = cleanText(item?.MainText);
  if (main) parts.push(main);
  const assessment = cleanText(item?.AvalancheDanger);
  if (assessment) parts.push(line(h.assessment, assessment));
  const emergency = cleanText(item?.EmergencyWarning, 2000);
  if (emergency) parts.push(line(h.emergency, emergency));
  parts.push(line(h.exposedHeights, avalancheHeights(item, h)));
  const problems = bounded(item?.AvalancheProblems, 10, h, h.what.problems, link);
  for (const [i, p] of problems.shown.entries()) {
    parts.push(problemPart(p, i, h));
  }
  parts.push(problems.note);
  const advices = bounded(item?.AvalancheAdvices, 20, h, h.what.advice, link);
  for (const a of advices.shown) {
    const text = cleanText(a?.Text, 2000);
    const image = cleanText(a?.ImageUrl, 500);
    const picture = /^https?:\/\//.test(image) ? `(${h.image}: ${image})` : '';
    if (text) parts.push(line(h.advice, picture ? `${text} ${picture}` : text));
  }
  parts.push(advices.note);
  for (const [label, key] of [
    [h.snowSurface, 'SnowSurface'],
    [h.weakLayers, 'CurrentWeaklayers'],
    [h.activity, 'LatestAvalancheActivity'],
    [h.observations, 'LatestObservations'],
  ]) {
    const text = cleanText(item?.[key]);
    if (text) parts.push(`${label}: ${text}`);
  }
  const weather = weatherPart(item?.MountainWeather, h, link);
  if (weather) parts.push(weather);
  const extreme = cleanText(item?.ExtremWeatherName, 200);
  if (extreme) parts.push(line(h.extremeWeather, extreme));
  const up = parseNveTime(item?.DangerIncreaseTime);
  const down = parseNveTime(item?.DangerDecreaseTime);
  if (up !== null) parts.push(line(h.increase, formatOslo(up)));
  if (down !== null) parts.push(line(h.decrease, formatOslo(down)));
  const author = cleanText(item?.Author, 100);
  if (author) parts.push(line(h.forecaster, author));
  parts.push(...placesParts(item, h, link));
  parts.push(timesPart(item, h));
  return parts.filter(Boolean);
}

/**
 * The avalanche summary of every region -> the warnings of the regions that
 * list one of `municipalities` (every municipality when not given: the
 * reading then serves any municipality added later), in the order NVE gives
 * them. Throws NveError `bad_response` when it is not the expected list.
 */
export function parseAvalancheSummary(json, { municipalities, language }) {
  if (!Array.isArray(json)) throw new NveError('bad_response', 'not a list of regions');
  const wanted = municipalities ? new Set(municipalities) : undefined;
  const h = HEADINGS[language];
  const warnings = [];
  let regions = 0;
  for (const region of json.slice(0, 200)) {
    if (!region || typeof region !== 'object' || !Array.isArray(region.AvalancheWarningList)) {
      continue;
    }
    regions += 1;
    for (const item of region.AvalancheWarningList.slice(0, 10)) {
      const ids = municipalitiesOf(item).filter((id) => !wanted || wanted.has(id));
      if (ids.length === 0 || notActual(item)) continue;
      const validFrom = parseNveTime(item.ValidFrom);
      const validTo = parseNveTime(item.ValidTo);
      if (validFrom === null || validTo === null || validTo < validFrom) continue;
      const level = parseLevel(item.DangerLevel, 'avalanche');
      const regionId = Number.isInteger(item.RegionId) ? item.RegionId : region.Id;
      warnings.push({
        hazard: 'avalanche',
        regionId: Number.isInteger(regionId) ? regionId : null,
        region: cleanText(item.RegionName ?? region.Name, 100),
        rated: item.RegionTypeName === 'A' || region.TypeName === 'A',
        municipalities: ids,
        level,
        validFrom,
        validTo,
        published: parseNveTime(item.PublishTime),
        next: parseNveTime(item.NextWarningTime),
        parts: avalancheParts(item, level, validFrom, validTo, h, language),
      });
    }
  }
  if (regions === 0) throw new NveError('bad_response', 'no avalanche region in the answer');
  return warnings;
}

// --- The municipality list ----------------------------------------------------------

/** The list of counties and municipalities -> [{ id, name, county }], sorted by id. */
export function parseMunicipalities(json) {
  if (!Array.isArray(json)) throw new NveError('bad_response', 'not a list of counties');
  const seen = new Map();
  for (const county of json.slice(0, 100)) {
    for (const m of list(county?.MunicipalityList).slice(0, 1000)) {
      const id = typeof m?.Id === 'number' ? String(m.Id).padStart(4, '0') : m?.Id;
      const name = cleanText(m?.Name, 60);
      if (typeof id === 'string' && MUNICIPALITY.test(id) && name && !seen.has(id)) {
        seen.set(id, { id, name, county: cleanText(county?.Name, 60) });
      }
    }
  }
  if (seen.size === 0) throw new NveError('bad_response', 'no municipality in the list');
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

const fold = (text) =>
  String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/å/g, 'a');

/**
 * A typed entry -> { place } | { error: 'unknown' | 'ambiguous', matches }.
 * A number is kept even without the list (checked by the warnings answer).
 */
export function resolveMunicipality(entry, directory) {
  const text = String(entry).trim();
  if (MUNICIPALITY.test(text)) {
    if (!directory) return { place: { id: text, name: '', county: '' } };
    const known = directory.find((m) => m.id === text);
    return known ? { place: known } : { error: 'unknown', matches: [] };
  }
  if (!directory) return { error: 'no_list', matches: [] };
  const q = fold(text);
  const exact = directory.filter((m) => fold(m.name) === q);
  if (exact.length === 1) return { place: exact[0] };
  if (exact.length > 1) return { error: 'ambiguous', matches: exact.slice(0, 5) };
  return { error: 'unknown', matches: [] };
}

/** Municipalities whose name contains the query (the search button). */
export function searchMunicipalities(query, directory, max = 15) {
  const q = fold(String(query ?? '').trim());
  if (!q || !directory) return [];
  return directory.filter((m) => fold(m.name).includes(q) || m.id === q).slice(0, max);
}

// --- In force ---------------------------------------------------------------------

/** Whether `w` is in force at `t` (validTo is the last second of the day: 06:59:59). */
export const inForceAt = (w, t) => w.validFrom <= t && t < w.validTo + 1000;

/**
 * What a hazard says for one municipality at `t` (source time):
 * { level, tomorrow, today: [warnings], next: [warnings] }. `level` is null
 * when nothing in force is known (no warning covers `t`, or its level is
 * unreadable); avalanche: the highest level of the rated regions, 0 when
 * none is rated.
 */
export function evaluate(warnings, t, hazard) {
  const today = warnings.filter((w) => inForceAt(w, t));
  const end = today.length ? Math.max(...today.map((w) => w.validTo)) + 1000 : t + 86_400_000;
  const next = warnings.filter((w) => inForceAt(w, end));
  return { level: levelOf(today, hazard), tomorrow: levelOf(next, hazard), today, next };
}

/**
 * The highest level in force (flood and landslide too: two warnings in force
 * give the higher one). An unreadable level hides nothing: the highest
 * readable one stands when it is a warning (2 or more), otherwise the level
 * is unknown (null), never green over a warning that could not be read.
 */
function levelOf(warnings, hazard) {
  if (warnings.length === 0) return null;
  const readable = warnings.map((w) => w.level).filter((l) => l !== null);
  const top = readable.length ? Math.max(...readable) : null;
  if (readable.length < warnings.length) return top !== null && top >= 2 ? top : null;
  // Avalanche: unrated regions (0) never raise it.
  return hazard === 'avalanche' ? Math.max(0, top) : top;
}

/**
 * Whole parts joined until `max` characters. When they do not all fit, the
 * text stops BETWEEN two parts and ends with `note(partsLeft)` (which says
 * so and gives the link): a part is never cut.
 */
export function joinParts(parts, max, note) {
  const full = parts.join('\n\n');
  if (full.length <= max) return full;
  const reserve = note(parts.length).length + 2;
  const out = [];
  let size = 0;
  for (const part of parts) {
    const add = (out.length ? 2 : 0) + part.length;
    if (size + add + reserve > max) break;
    out.push(part);
    size += add;
  }
  const tail = note(parts.length - out.length);
  return out.length ? `${out.join('\n\n')}\n\n${tail}` : tail.slice(0, max);
}

/** The link to varsom.no of a hazard, in the language of the warning texts. */
export const linkOf = (hazard, language) => VARSOM_LINKS[hazard][language === 'nb' ? 'nb' : 'en'];
