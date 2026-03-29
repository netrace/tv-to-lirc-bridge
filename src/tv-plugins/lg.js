'use strict';

const path = require('path');
const { EventEmitter } = require('events');
const loadModule = require('../lib/load-module');

const createLgTvClient = loadModule(['lgtv2', './lgtv2/index.js']);

module.exports = function createLgPlugin({ appDataDir, pluginConfig, pluginConfigPath }) {
  if (!pluginConfig.url) {
    throw new Error(
      `Missing required "url" in LG plugin config${pluginConfigPath ? `: ${pluginConfigPath}` : ''}`
    );
  }

  const plugin = new EventEmitter();

  plugin.start = function start() {
    const lgtv = createLgTvClient({
      url: pluginConfig.url,
      keyFile: path.join(appDataDir, 'lgtv2-client-key'),
    });

    lgtv.on('error', (error) => {
      plugin.emit('tv-event', {
        type: 'error',
        message: 'LG TV connection error',
        error,
      });
    });

    lgtv.on('connecting', () => {
      plugin.emit('tv-event', {
        type: 'log',
        message: 'Connecting to LG TV',
      });
    });

    lgtv.on('connect', () => {
      plugin.emit('tv-event', { type: 'connected' });

      lgtv.subscribe('ssap://audio/getVolume', (error, response) => {
        if (error) {
          plugin.emit('tv-event', {
            type: 'error',
            message: 'Unable to read LG TV volume state',
            error,
          });
          return;
        }

        if (!response || !response.volumeStatus) {
          plugin.emit('tv-event', {
            type: 'log',
            message: `Unexpected LG TV volume payload: ${JSON.stringify(response)}`,
          });
          return;
        }

        plugin.emit('tv-event', {
          type: 'mute',
          muted: response.volumeStatus.muteStatus,
        });

        if (response.volumeStatus.cause === 'volumeUp') {
          plugin.emit('tv-event', {
            type: 'volume',
            direction: 'up',
          });
        }

        if (response.volumeStatus.cause === 'volumeDown') {
          plugin.emit('tv-event', {
            type: 'volume',
            direction: 'down',
          });
        }
      });
    });

    lgtv.on('prompt', () => {
      plugin.emit('tv-event', {
        type: 'prompt',
        message: 'Please authorize the app on the LG TV screen',
      });
    });

    lgtv.on('close', () => {
      plugin.emit('tv-event', { type: 'disconnected' });
    });
  };

  return plugin;
};
