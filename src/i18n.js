// -----------------------------------------------------------------------------
// Texts. Three groups:
//   - HEADINGS: the labels inside a warning text, in the language NVE wrote
//     it (English or Norwegian), so a text reads in one language;
//   - names of devices, features, levels and the widget: en, fr, nb (the
//     language of the configuration);
//   - T: the status line and the buttons, { en, fr } (Gladys shows the one
//     of the user).
// No brand in any name: NVE and Varsom appear only to say where the data
// comes from (NLOD, read under version 2.0: names and marks of the licensor never used to market
// a product).
// -----------------------------------------------------------------------------

import { ATTRIBUTIONS, HAZARDS, VARSOM } from './constants.js';
import { formatOslo } from './time.js';

export const HEADINGS = {
  en: {
    hazard: { flood: 'Flood', landslide: 'Landslide', avalanche: 'Avalanche danger' },
    valid: 'Valid',
    norwayTime: 'Norwegian time',
    warning: 'Warning',
    consequences: 'Consequences',
    advice: 'Advice',
    levelMeaning: 'What the level means',
    cause: 'Cause',
    causes: 'Causes',
    dangerType: 'Danger type',
    landslideTypes: 'Landslide types',
    area: 'Area',
    exposedHeights: 'Exposed heights',
    above: 'above',
    below: 'below',
    between: 'between',
    and: 'and',
    increase: 'Danger increases',
    decrease: 'Danger decreases',
    update: 'Update',
    stations: 'Stations',
    images: 'Images',
    assessment: 'Danger assessment',
    emergency: 'Emergency warning',
    problem: 'Avalanche problem',
    avalancheType: 'Avalanche type',
    trigger: 'Trigger',
    probability: 'Probability',
    size: 'Size',
    propagation: 'Propagation',
    aspects: 'Aspects',
    snowSurface: 'Snow surface',
    weakLayers: 'Weak layers',
    activity: 'Latest avalanche activity',
    observations: 'Latest observations',
    mountainWeather: 'Mountain weather',
    extremeWeather: 'Extreme weather',
    forecaster: 'Forecaster',
    published: 'Published',
    nextWarning: 'Next warning',
    upperLevel: 'upper level',
    dangerLevel: 'Danger level',
    image: 'image',
    municipalities: 'Municipalities',
    counties: 'Counties',
    tendency:
      'Reduced bulletin (tendency): NVE gives only the main message of this day; the full bulletin follows later.',
    what: {
      updates: 'updates',
      stations: 'stations',
      images: 'images',
      municipalities: 'municipalities',
      counties: 'counties',
      problems: 'avalanche problems',
      advice: 'pieces of advice',
      weather: 'weather items',
    },
    more: (n, what, link) => `[${n} more ${what}: see ${link}]`,
    read: 'Read from NVE',
    noRating: 'No avalanche forecast for this area today (region not rated by NVE).',
    unknown: (since) =>
      since
        ? `Unknown: the NVE warnings could not be read since ${formatOslo(since)} (Norwegian time). Check varsom.no.`
        : 'Unknown: the NVE warnings have not been read yet. Check varsom.no.',
    rest: (n, link) =>
      `[${n} more part${n > 1 ? 's' : ''} of this warning: read it in full on ${link}]`,
  },
  nb: {
    hazard: { flood: 'Flom', landslide: 'Jordskred', avalanche: 'Snøskredfare' },
    valid: 'Gyldig',
    norwayTime: 'norsk tid',
    warning: 'Varsel',
    consequences: 'Konsekvenser',
    advice: 'Råd',
    levelMeaning: 'Hva nivået betyr',
    cause: 'Årsak',
    causes: 'Årsaker',
    dangerType: 'Faretype',
    landslideTypes: 'Skredtyper',
    area: 'Område',
    exposedHeights: 'Utsatte høyder',
    above: 'over',
    below: 'under',
    between: 'mellom',
    and: 'og',
    increase: 'Faren øker',
    decrease: 'Faren avtar',
    update: 'Oppdatering',
    stations: 'Stasjoner',
    images: 'Bilder',
    assessment: 'Skredfarevurdering',
    emergency: 'Farevarsel',
    problem: 'Skredproblem',
    avalancheType: 'Skredtype',
    trigger: 'Utløsning',
    probability: 'Sannsynlighet',
    size: 'Størrelse',
    propagation: 'Utbredelse',
    aspects: 'Himmelretninger',
    snowSurface: 'Snøoverflate',
    weakLayers: 'Svake lag',
    activity: 'Siste skredaktivitet',
    observations: 'Siste observasjoner',
    mountainWeather: 'Fjellvær',
    extremeWeather: 'Ekstremvær',
    forecaster: 'Varsler',
    published: 'Publisert',
    nextWarning: 'Neste varsel',
    upperLevel: 'øvre nivå',
    dangerLevel: 'Faregrad',
    image: 'bilde',
    municipalities: 'Kommuner',
    counties: 'Fylker',
    tendency:
      'Redusert varsel (tendens): NVE gir bare hovedbudskapet for denne dagen; det fullstendige varselet kommer senere.',
    what: {
      updates: 'oppdateringer',
      stations: 'stasjoner',
      images: 'bilder',
      municipalities: 'kommuner',
      counties: 'fylker',
      problems: 'skredproblemer',
      advice: 'råd',
      weather: 'værelementer',
    },
    more: (n, what, link) => `[${n} ${what} til: se ${link}]`,
    read: 'Hentet fra NVE',
    noRating: 'Ingen snøskredvarsel for dette området i dag (regionen er ikke vurdert av NVE).',
    unknown: (since) =>
      since
        ? `Ukjent: NVE-varslene har ikke kunnet hentes siden ${formatOslo(since)} (norsk tid). Se varsom.no.`
        : 'Ukjent: NVE-varslene er ikke hentet ennå. Se varsom.no.',
    rest: (n, link) => `[${n} del${n > 1 ? 'er' : ''} til av varselet: les hele på ${link}]`,
  },
};

const LEVELS = {
  flood: {
    en: ['Not assessed', 'Green', 'Yellow', 'Orange', 'Red'],
    fr: ['Non évalué', 'Vert', 'Jaune', 'Orange', 'Rouge'],
    nb: ['Ikke vurdert', 'Grønt', 'Gult', 'Oransje', 'Rødt'],
  },
  avalanche: {
    en: ['Not rated', 'Low', 'Moderate', 'Considerable', 'High', 'Very high'],
    fr: ['Non évalué', 'Faible', 'Limité', 'Marqué', 'Fort', 'Très fort'],
    nb: ['Ikke vurdert', 'Liten', 'Moderat', 'Betydelig', 'Stor', 'Meget stor'],
  },
};

const UNKNOWN = { en: 'Unknown', fr: 'Inconnu', nb: 'Ukjent' };

/** The name of a level ("Yellow", "Considerable"); null (not known) is "Unknown". */
export function levelName(hazard, level, language = 'en') {
  const lang = UNKNOWN[language] ? language : 'en';
  if (level === null || level === undefined) return UNKNOWN[lang];
  const names = (hazard === 'avalanche' ? LEVELS.avalanche : LEVELS.flood)[lang];
  return names[level] ?? String(level);
}

export const HAZARD_NAMES = {
  flood: { en: 'Flood', fr: 'Crue', nb: 'Flom' },
  landslide: { en: 'Landslide', fr: 'Glissement de terrain', nb: 'Jordskred' },
  avalanche: { en: 'Avalanche', fr: 'Avalanche', nb: 'Snøskred' },
};

/** Feature names (30 characters at most). */
export const FEATURE_NAMES = {
  today: {
    flood: { en: 'Flood level today', fr: 'Niveau crue aujourd’hui', nb: 'Flomnivå i dag' },
    landslide: {
      en: 'Landslide level today',
      fr: 'Niveau glissement aujourd’hui',
      nb: 'Jordskrednivå i dag',
    },
    avalanche: {
      en: 'Avalanche danger today',
      fr: 'Risque avalanche aujourd’hui',
      nb: 'Snøskredfare i dag',
    },
  },
  tomorrow: {
    flood: { en: 'Flood level tomorrow', fr: 'Niveau crue demain', nb: 'Flomnivå i morgen' },
    landslide: {
      en: 'Landslide level tomorrow',
      fr: 'Niveau glissement demain',
      nb: 'Jordskrednivå i morgen',
    },
    avalanche: {
      en: 'Avalanche danger tomorrow',
      fr: 'Risque avalanche demain',
      nb: 'Snøskredfare i morgen',
    },
  },
  text: {
    flood: { en: 'Flood warning', fr: 'Avertissement crue', nb: 'Flomvarsel' },
    landslide: {
      en: 'Landslide warning',
      fr: 'Avertissement glissement',
      nb: 'Jordskredvarsel',
    },
    avalanche: { en: 'Avalanche warning', fr: 'Bulletin avalanche', nb: 'Snøskredvarsel' },
  },
};

/** The device name: "Hazards – Bergen" (30 characters at most). */
export const DEVICE_PREFIX = { en: 'Hazards – ', fr: 'Risques – ', nb: 'Farevarsel – ' };
export function deviceName(place, language) {
  const prefix = DEVICE_PREFIX[language] ?? DEVICE_PREFIX.en;
  const name = place.name || place.id;
  const room = 30 - prefix.length;
  return `${prefix}${name.length > room ? `${name.slice(0, room - 1)}…` : name}`;
}

export const pick = (text, language) =>
  typeof text === 'string' ? text : (text[language] ?? text.en);

const both = (en, fr) => ({ en, fr });

/** The attribution of the hazards watched (status, widget, scene action). */
/** NVE names the NLOD without a version; the text read is 2.0 (said so, never as NVE's word). */
export const LICENCE = 'NLOD (read under 2.0)';
export function attribution(hazards) {
  return `${hazards.map((h) => ATTRIBUTIONS[h]).join('. ')}. ${LICENCE}.`;
}

export const T = {
  ok: (places, hazards) =>
    both(
      `Watching ${places} municipalit${places > 1 ? 'ies' : 'y'}. ${attribution(hazards)}`,
      `${places} commune${places > 1 ? 's' : ''} surveillée${places > 1 ? 's' : ''}. ${attribution(hazards)}`,
    ),
  noDevice: (offered) =>
    both(
      `${offered} municipalit${offered > 1 ? 'ies are' : 'y is'} waiting in the Discovery tab: add ${offered > 1 ? 'them' : 'it'} to read the warnings.`,
      `${offered} commune${offered > 1 ? 's attendent' : ' attend'} dans l’onglet Découverte : ajoutez-${offered > 1 ? 'les' : 'la'} pour lire les avertissements.`,
    ),
  noPlace: both(
    'Type the municipalities to watch (number or name, e.g. 4601 or Bergen), then save.',
    'Indiquez les communes à surveiller (numéro ou nom, ex. 4601 ou Bergen), puis enregistrez.',
  ),
  unknownPlace: (query) =>
    both(
      `“${query}” is not a municipality of Norway known to NVE: use the “Search a municipality” button.`,
      `« ${query} » n’est pas une commune de Norvège connue de NVE : utilisez le bouton « Chercher une commune ».`,
    ),
  ambiguousPlace: (query, matches) =>
    both(
      `“${query}” names several municipalities (${matches.map((m) => `${m.id} ${m.name}`).join(', ')}): type the number.`,
      `« ${query} » désigne plusieurs communes (${matches.map((m) => `${m.id} ${m.name}`).join(', ')}) : tapez le numéro.`,
    ),
  noList: (query) =>
    both(
      `The list of municipalities could not be read yet: “${query}” is checked later, or type its number.`,
      `La liste des communes n’a pas pu être lue : « ${query} » sera vérifiée plus tard, ou tapez son numéro.`,
    ),
  invalidEntries: (entries) =>
    both(
      `Ignored (not a municipality number or name): ${entries.join(', ')}.`,
      `Ignoré (ni numéro ni nom de commune) : ${entries.join(', ')}.`,
    ),
  tooMany: (max) =>
    both(
      `Only the first ${max} municipalities are watched.`,
      `Seules les ${max} premières communes sont surveillées.`,
    ),
  failing: (reason, since) =>
    both(
      `The NVE warnings could not be read (${reason})${since ? ` since ${formatOslo(since)}` : ''}: the levels are shown as unknown (0) once too old. Check varsom.no.`,
      `Les avertissements NVE n’ont pas pu être lus (${reason})${since ? ` depuis ${formatOslo(since)}` : ''} : les niveaux passent à inconnu (0) une fois trop anciens. Consultez varsom.no.`,
    ),
  paused: (until) =>
    both(
      `NVE asked to slow down (or is unavailable): next reading after ${formatOslo(until)} (Norwegian time).`,
      `NVE a demandé de ralentir (ou est indisponible) : prochaine lecture après ${formatOslo(until)} (heure norvégienne).`,
    ),
  retired: both(
    'This version of the NVE API is no longer served: update the integration.',
    'Cette version de l’API NVE n’est plus servie : mettez l’intégration à jour.',
  ),
  eventRefused: (status) =>
    both(
      `Gladys refused a scene event of this integration (HTTP ${status}): it is not sent again.`,
      `Gladys a refusé un événement de scène de cette intégration (HTTP ${status}) : il n’est pas renvoyé.`,
    ),
  storeUnreadable: both(
    'The data folder of the integration (/data) cannot be read: nothing is read from NVE until it can (tried again every 10 s).',
    'Le dossier de données de l’intégration (/data) est illisible : rien n’est lu chez NVE tant qu’il l’est (nouvel essai toutes les 10 s).',
  ),
  configUnread: both(
    'The configuration could not be read from Gladys: trying again.',
    'La configuration n’a pas pu être lue depuis Gladys : nouvel essai.',
  ),
  test: {
    list: (n) => both(`NVE list: ${n} municipalities.`, `Liste NVE : ${n} communes.`),
    listFailed: (reason) =>
      both(
        `The NVE list of municipalities could not be read (${reason}).`,
        `La liste NVE des communes n’a pas pu être lue (${reason}).`,
      ),
    place: (place, levels) =>
      both(`${place.id} ${place.name}: ${levels.en}.`, `${place.id} ${place.name} : ${levels.fr}.`),
    failed: (label, reason) =>
      both(`${label}: not read (${reason}).`, `${label} : non lu (${reason}).`),
    tooSoon: both(
      'Tested less than 30 seconds ago: the last results stand.',
      'Testé il y a moins de 30 secondes : les derniers résultats restent valables.',
    ),
    none: both(
      'No municipality to test: type one above and save first.',
      'Aucune commune à tester : indiquez-en une ci-dessus et enregistrez d’abord.',
    ),
  },
  search: {
    none: (q) =>
      both(
        `No municipality of Norway matches “${q}”.`,
        `Aucune commune de Norvège ne correspond à « ${q} ».`,
      ),
    failed: (reason) =>
      both(
        `The NVE list of municipalities could not be read (${reason}).`,
        `La liste NVE des communes n’a pas pu être lue (${reason}).`,
      ),
  },
};

/** "flood Yellow, landslide Green, avalanche Low" in en and fr. */
export function levelsLine(levels) {
  const out = {};
  for (const lang of ['en', 'fr']) {
    out[lang] = HAZARDS.filter((h) => h in levels)
      .map((h) => `${HAZARD_NAMES[h][lang].toLowerCase()} ${levelName(h, levels[h], lang)}`)
      .join(', ');
  }
  return out;
}

export const WIDGET_TEXT = {
  pick: {
    en: 'Pick a municipality in the settings of this widget.',
    fr: 'Choisissez une commune dans les réglages de ce widget.',
    nb: 'Velg en kommune i innstillingene til denne widgeten.',
  },
  notRead: {
    en: 'The warnings have not been read yet.',
    fr: 'Les avertissements n’ont pas encore été lus.',
    nb: 'Varslene er ikke hentet ennå.',
  },
  readOn: {
    en: 'Read on varsom.no',
    fr: 'Lire sur varsom.no',
    nb: 'Les på varsom.no',
  },
  more: (n) => ({
    en: `${n} more warning${n > 1 ? 's' : ''} in force: read ${n > 1 ? 'them' : 'it'} on varsom.no.`,
    fr: `${n} autre${n > 1 ? 's' : ''} avertissement${n > 1 ? 's' : ''} en cours : à lire sur varsom.no.`,
    nb: `${n} varsel til gjelder: les på varsom.no.`,
  }),
  footer: (hazards) => ({
    en: `${attribution(hazards)} Not a safety system: follow the authorities. ${VARSOM}`,
    fr: `${attribution(hazards)} Pas un système de sécurité : suivez les autorités. ${VARSOM}`,
    nb: `${attribution(hazards)} Ikke et sikkerhetssystem: følg myndighetene. ${VARSOM}`,
  }),
};
