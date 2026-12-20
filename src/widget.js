// -----------------------------------------------------------------------------
// The dashboard widget "warnings" of a municipality: one tile per hazard
// (the level in force, in its colour), then one card per warning in force
// with its whole text (Gladys shows 2000 characters at most in a card: the
// text then stops between two parts and says the rest is on varsom.no, with
// the link), and the attribution. Pure.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { LIMITS } from './constants.js';
import { HAZARD_NAMES, WIDGET_TEXT, levelName, pick } from './i18n.js';
import { linkOf } from './model.js';
import { formatOslo } from './time.js';
import { warningsText } from './triggers.js';

const FLOOD_COLORS = [
  WIDGET_COLORS.NEUTRAL,
  WIDGET_COLORS.SUCCESS,
  WIDGET_COLORS.WARNING,
  WIDGET_COLORS.DANGER,
  WIDGET_COLORS.DANGER,
];
const AVALANCHE_COLORS = [
  WIDGET_COLORS.NEUTRAL,
  WIDGET_COLORS.SUCCESS,
  WIDGET_COLORS.WARNING,
  WIDGET_COLORS.WARNING,
  WIDGET_COLORS.DANGER,
  WIDGET_COLORS.DANGER,
];
export const colorOf = (hazard, level) =>
  level === null || level === undefined
    ? WIDGET_COLORS.NEUTRAL
    : ((hazard === 'avalanche' ? AVALANCHE_COLORS : FLOOD_COLORS)[level] ?? WIDGET_COLORS.NEUTRAL);

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function card(warning, hazard, language, textLanguage) {
  return {
    title: cut(warning.parts[0], 60),
    subtitle: cut(`${formatOslo(warning.validFrom)} – ${formatOslo(warning.validTo)}`, 60),
    badge: {
      text: cut(levelName(hazard, warning.level, language), 16),
      color: colorOf(hazard, warning.level),
    },
    description: warningsText([warning], LIMITS.cardText, textLanguage),
    links: [{ url: linkOf(hazard, textLanguage), label: pick(WIDGET_TEXT.readOn, language) }],
  };
}

/**
 * `view`: { name, hazards, textLanguage (of the NVE texts: en or nb), results:
 * { [hazard]: { level, tomorrow, today } } } (results undefined: not read yet).
 */
export function warningsWidget(view, language = 'en') {
  const components = [{ type: 'text', text: cut(view.name, 40), variant: 'heading' }];
  if (!view.results) {
    components.push({ type: 'text', text: pick(WIDGET_TEXT.notRead, language), variant: 'body' });
    return { ttl_seconds: 60, components };
  }
  const items = [];
  for (const hazard of view.hazards) {
    const r = view.results[hazard] ?? { level: null, tomorrow: null, today: [] };
    components.push({
      type: 'value',
      value: cut(levelName(hazard, r.level, language), 12),
      label: cut(pick(HAZARD_NAMES[hazard], language), 24),
      icon: r.level !== null && r.level >= 2 ? 'alert-triangle' : 'info',
      color: colorOf(hazard, r.level),
    });
    for (const w of r.today) {
      // Avalanche regions not rated by NVE (level 0) have no warning to show.
      if (hazard === 'avalanche' && w.level === 0) continue;
      items.push(card(w, hazard, language, view.textLanguage ?? 'en'));
    }
  }
  if (items.length) {
    components.push({ type: 'card-list', display: 'list', items: items.slice(0, 8) });
  }
  if (items.length > 8) {
    // Gladys shows 8 cards: the others are said, never dropped silently.
    components.push({
      type: 'text',
      text: pick(WIDGET_TEXT.more(items.length - 8), language),
      variant: 'body',
    });
  }
  components.push({
    type: 'text',
    text: cut(pick(WIDGET_TEXT.footer(view.hazards), language), 300),
    variant: 'body',
  });
  return { ttl_seconds: 300, components };
}
