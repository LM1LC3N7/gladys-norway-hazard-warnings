// -----------------------------------------------------------------------------
// The scene trigger "warning_level_reached". Pure.
//
// When the level in force of a hazard for a municipality is 2 or more
// (yellow / moderate and above), one event per level mark reached, once per
// warning period (its start, `validFrom`; NVE publishes one warning per day,
// so an orange warning over 3 days fires on each of the 3 days): the trigger
// field `min_level` is matched by equality, so "at least orange" is the event
// of mark 3. An event goes to the outbox of /data first and is sent only once
// that is saved; it is marked sent only after Gladys accepted it, tried again
// until the end of the period otherwise (src/app.js): a restart, a
// reconnection or the same warning read again never sends it twice. A level
// that rises during the period sends the marks newly reached; one that falls
// sends nothing.
// -----------------------------------------------------------------------------

import { LIMITS, SCENE_TRIGGERS } from './constants.js';
import { HEADINGS, levelName } from './i18n.js';
import { joinParts, linkOf } from './model.js';

export const firedKey = (municipality, hazard, validFrom, mark) =>
  `${municipality}|${hazard}|${validFrom}|${mark}`;

/** The whole warnings of `list` as one text of `max` characters at most (whole parts only). */
export function warningsText(list, max, language) {
  const h = HEADINGS[language === 'nb' ? 'nb' : 'en'];
  const parts = list.flatMap((w) => w.parts);
  const hazard = list[0]?.hazard ?? 'flood';
  return joinParts(parts, max, (n) => h.rest(n, linkOf(hazard, language)));
}

/**
 * The events to send for one hazard of one municipality:
 * [{ key (to save first), until (end of the period), event: { key, data } }].
 * Only the rated warnings count (an unrated avalanche region is no warning).
 */
export function levelEvents({
  deviceId,
  municipality,
  placeName,
  hazard,
  evaluation,
  fired,
  language,
}) {
  const level = evaluation.level;
  if (level === null || level < 2 || evaluation.today.length === 0) return [];
  const rated = evaluation.today.filter((w) => hazard !== 'avalanche' || w.level > 0);
  const validFrom = Math.min(...rated.map((w) => w.validFrom));
  const validTo = Math.max(...rated.map((w) => w.validTo));
  const textLanguage = language === 'nb' ? 'nb' : 'en';
  const out = [];
  for (let mark = 2; mark <= level; mark += 1) {
    const key = firedKey(municipality, hazard, validFrom, mark);
    if (fired[key]) continue;
    out.push({
      key,
      until: validTo + 1000,
      event: {
        key: SCENE_TRIGGERS.RAISED,
        data: {
          device: deviceId,
          hazard,
          min_level: String(mark),
          level,
          level_name: levelName(hazard, level, language),
          municipality: placeName,
          title: rated[0].parts[0].slice(0, LIMITS.eventText),
          text: warningsText(rated, LIMITS.eventText, textLanguage),
          valid_from: new Date(validFrom).toISOString(),
          valid_to: new Date(validTo + 1000).toISOString(),
          link: linkOf(hazard, textLanguage),
        },
      },
    });
  }
  return out;
}

/** Keys of periods that ended more than 3 days ago are forgotten. */
export function pruneFired(fired, now) {
  const kept = {};
  for (const [key, at] of Object.entries(fired)) {
    const validFrom = Number(key.split('|')[2]);
    if (validFrom > now - 4 * 86_400_000) kept[key] = at;
  }
  return kept;
}
