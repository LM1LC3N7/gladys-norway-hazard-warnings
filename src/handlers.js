// -----------------------------------------------------------------------------
// The SDK handlers, wired to the app. Shared by index.js and the end-to-end
// tests, so the tests run the exact wiring of the container.
// -----------------------------------------------------------------------------

import { ACTIONS, SCENE_ACTIONS, WIDGETS } from './constants.js';

export function registerHandlers(gladys, app, logger) {
  // Discovery: one device per municipality typed in the configuration.
  gladys.onScanRequest(() => app.scan());
  gladys.onDeviceCreated((device) => app.deviceCreated(device));
  gladys.onDeviceUpdated((device) => app.deviceCreated(device));
  gladys.onDeviceDeleted((device) => app.deviceDeleted(device));

  // Scene action and dashboard widget.
  gladys.onSceneAction(SCENE_ACTIONS.WARNINGS, (fields) => app.getWarnings(fields));
  gladys.onWidgetGet(WIDGETS.WARNINGS, (request) => app.getWidget(request));

  // Configuration screen buttons.
  gladys.onAction(ACTIONS.TEST, () => app.testConnection());
  gladys.onAction(ACTIONS.SEARCH, (fields) => app.searchMunicipality(fields));

  // Configuration changed by the user.
  gladys.onConfigUpdated((config) => app.configUpdated(config));

  // Connection lifecycle: the first connection starts, a reconnection resends.
  // getConfig() is read by the app (tried again without end when it fails).
  gladys.on('connected', () => app.connected().catch((err) => logger?.error('Start failed', err)));
}
