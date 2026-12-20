// -----------------------------------------------------------------------------
// The Gladys devices and their states. Pure.
//
// One device per municipality watched. External ids (forever):
//   <prefix>municipality:<4 digits>            the device
//   <device>:<hazard>_today|_tomorrow|_text      its features
// The levels are `risk` integers: 1 to 4 (flood, landslide: green to red),
// 1 to 5 (avalanche: low to very high), 0 = not assessed or unknown (never
// "no danger": that is 1). The text holds the whole warning in force.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
} from '@gladysassistant/integration-sdk';
import { MAX_LEVEL } from './constants.js';
import { FEATURE_NAMES, deviceName } from './i18n.js';
import { MUNICIPALITY } from './model.js';

export const ids = {
  device: (gladys, municipality) => gladys.externalId(`municipality:${municipality}`),
  feature: (deviceId, key) => `${deviceId}:${key}`,
};

export const FEATURE_KEYS = (hazard) => ({
  today: `${hazard}_today`,
  tomorrow: `${hazard}_tomorrow`,
  text: `${hazard}_text`,
});

/** The municipality of a device external id, or undefined (not one of ours). */
export function municipalityOf(externalId) {
  const m = /:municipality:(\d{4})$/.exec(String(externalId ?? ''));
  return m && MUNICIPALITY.test(m[1]) ? m[1] : undefined;
}

const level = (deviceId, key, name, hazard) => ({
  name,
  external_id: ids.feature(deviceId, key),
  category: C.RISK,
  type: T.RISK.INTEGER,
  read_only: true,
  has_feedback: false,
  keep_history: true,
  min: 0,
  max: MAX_LEVEL[hazard],
});

const text = (deviceId, key, name) => ({
  name,
  external_id: ids.feature(deviceId, key),
  category: C.TEXT,
  type: T.TEXT.TEXT,
  read_only: true,
  has_feedback: false,
  keep_history: false,
  min: 0,
  max: 0,
});

/** The device of a municipality: three features per hazard watched. */
export function buildDevice(gladys, place, hazards, language = 'en') {
  const id = ids.device(gladys, place.id);
  const features = [];
  for (const hazard of hazards) {
    const keys = FEATURE_KEYS(hazard);
    const name = (kind) => FEATURE_NAMES[kind][hazard][language] ?? FEATURE_NAMES[kind][hazard].en;
    features.push(level(id, keys.today, name('today'), hazard));
    features.push(level(id, keys.tomorrow, name('tomorrow'), hazard));
    features.push(text(id, keys.text, name('text')));
  }
  return {
    name: deviceName(place, language),
    external_id: id,
    features,
    params: [
      { name: 'municipality', value: place.id },
      ...(place.name ? [{ name: 'name', value: place.name }] : []),
      ...(place.county ? [{ name: 'county', value: place.county }] : []),
    ],
  };
}
