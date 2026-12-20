// -----------------------------------------------------------------------------
// The widget alone: valid for the core in every language, cards beyond the 8
// Gladys shows are said, the attribution fits.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { HAZARDS } from '../src/constants.js';
import { warningsWidget } from '../src/widget.js';

const warning = (i, level) => ({
  hazard: 'avalanche',
  level,
  validFrom: Date.UTC(2026, 11, 19, 23),
  validTo: Date.UTC(2026, 11, 20, 22, 59, 59),
  parts: [`Avalanche danger – ${level} – Region ${i}`, 'Main text.'],
});

test('more than 8 warnings in force: 8 cards, the others said, never dropped silently', () => {
  const today = Array.from({ length: 11 }, (_, i) => warning(i, 2));
  for (const language of ['en', 'fr', 'nb']) {
    const content = warningsWidget(
      {
        name: 'Tromsø',
        hazards: HAZARDS,
        textLanguage: 'en',
        results: {
          flood: { level: 1, tomorrow: 1, today: [] },
          landslide: { level: null, tomorrow: null, today: [] },
          avalanche: { level: 2, tomorrow: 2, today },
        },
      },
      language,
    );
    assert.equal(validateWidgetContent(content).errors?.length ?? 0, 0);
    const cards = content.components.find((c) => c.type === 'card-list').items;
    assert.equal(cards.length, 8);
    const more = content.components.find(
      (c) => c.type === 'text' && /3/.test(c.text) && /varsom/.test(c.text),
    );
    assert.ok(more, `${language}: the 3 others are said`);
    const footer = content.components.at(-1).text;
    assert.ok(footer.includes('Varsler fra Snøskredvarslingen i Norge og www.varsom.no'));
    assert.ok(footer.length <= 300);
    const tile = content.components.find(
      (c) =>
        c.type === 'value' && c.value === { en: 'Unknown', fr: 'Inconnu', nb: 'Ukjent' }[language],
    );
    assert.ok(tile, 'an unknown level is said, not 0 nor green');
  }
});

test('not read yet: says so', () => {
  const content = warningsWidget({ name: 'Bergen', hazards: HAZARDS }, 'fr');
  assert.equal(validateWidgetContent(content).errors?.length ?? 0, 0);
  assert.match(content.components[1].text, /pas encore été lus/);
});
