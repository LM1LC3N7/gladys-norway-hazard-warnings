// -----------------------------------------------------------------------------
// The configuration the user fills (manifest `config_schema`), normalized.
// Pure.
// -----------------------------------------------------------------------------

import { HAZARDS, MAX_PLACES, MINUTE, POLL_MINUTES } from './constants.js';

/** Languages of the integration (texts of Gladys); NVE writes in English or Norwegian. */
export const LANGUAGES = ['en', 'fr', 'nb'];

// Defaults: they MUST match the `default` values of the manifest.
export const DEFAULTS = {
  hazards: [...HAZARDS],
  language: 'en',
  poll_minutes: POLL_MINUTES.default,
};

/** The NVE language of the warning texts: Norwegian for nb, English otherwise. */
export const warningLanguage = (language) => (language === 'nb' ? 'nb' : 'en');

/**
 * The hazards to watch: the multi_select array, or a text ("flood, avalanche"
 * or a JSON array). Nothing checked means all of them: a warning integration
 * that watches nothing would be worse than useless.
 */
export function parseHazards(value) {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      list = value.split(',');
    }
  }
  const wanted = new Set((Array.isArray(list) ? list : []).map((s) => String(s).trim()));
  const hazards = HAZARDS.filter((h) => wanted.has(h));
  return hazards.length > 0 ? hazards : [...HAZARDS];
}

/** Letters (any script), digits, spaces, hyphens, apostrophes, dots, commas inside a name. */
const ENTRY = /^[\p{L}\p{N} .'’()-]{1,60}$/u;

/**
 * The typed municipalities: numbers (4 digits) or names, separated by commas,
 * semicolons or lines; duplicates removed; at most MAX_PLACES. An entry with
 * other characters is set aside (shown in the status), never sent anywhere.
 */
export function parseMunicipalities(value) {
  const seen = new Set();
  const list = [];
  const invalid = [];
  for (const entry of String(value ?? '').split(/[,;\n]/)) {
    const text = entry.trim().replace(/\s+/g, ' ');
    if (!text) continue;
    if (!ENTRY.test(text)) {
      if (invalid.length < 3) invalid.push(text.slice(0, 30).replace(/[^\p{L}\p{N} ]/gu, '?'));
      continue;
    }
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(text);
    }
  }
  return {
    municipalities: list.slice(0, MAX_PLACES),
    dropped: Math.max(0, list.length - MAX_PLACES),
    invalid,
  };
}

const integer = (value, fallback, min, max) => {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return fallback;
  }
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

export function normalizeConfig(raw = {}) {
  const language = String(raw?.language ?? DEFAULTS.language).toLowerCase();
  const { municipalities, dropped, invalid } = parseMunicipalities(raw?.municipalities);
  const minutes = integer(
    raw?.poll_minutes,
    DEFAULTS.poll_minutes,
    POLL_MINUTES.min,
    POLL_MINUTES.max,
  );
  return {
    municipalities,
    dropped,
    invalid,
    hazards: parseHazards(raw?.hazards ?? DEFAULTS.hazards),
    language: LANGUAGES.includes(language) ? language : DEFAULTS.language,
    pollMs: minutes * MINUTE,
  };
}
