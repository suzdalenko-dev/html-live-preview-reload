'use strict';

const vscode = require('vscode');

const configurationSection = 'htmlLivePreviewReload';

function getPreviewConfiguration(resource) {
  const configuration = vscode.workspace.getConfiguration(
    configurationSection,
    resource
  );
  const configuredPort = configuration.get('startingPort', 3001);
  const configuredMode = configuration.get('reloadMode', 'onSave');
  const configuredDelay = configuration.get('reloadDelay', 150);
  const configuredRoot = configuration.get('serverRoot', '').trim();
  const configuredExclusions = configuration.get(
    'excludeDirectories',
    ['.git', 'node_modules']
  );

  return {
    excludeDirectories: configuredExclusions
      .filter((value) => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean),
    reloadDelay: clampNumber(configuredDelay, 0, 5000, 150),
    reloadMode: ['off', 'onSave', 'onType'].includes(configuredMode)
      ? configuredMode
      : 'onSave',
    serverRoot: configuredRoot,
    startingPort: clampNumber(configuredPort, 1024, 65_535, 3001)
  };
}

function clampNumber(value, minimum, maximum, fallback) {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(Math.max(Math.trunc(value), minimum), maximum);
}

module.exports = {
  configurationSection,
  getPreviewConfiguration
};
