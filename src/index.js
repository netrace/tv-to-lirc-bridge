'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const lircNode = require('./lib/load-module')(['lirc_node', './lirc_node/lib/lirc_node.js']);

const config = {
  tvPlugin: process.env.TV_PLUGIN || 'lg',
  tvPluginConfigPath: process.env.TV_PLUGIN_CONFIG || null,
  lircRemoteName: process.env.LIRC_REMOTE_NAME,
  maxEventsPerSec: Number(process.env.MAX_EVENTS_PER_SEC || 15),
  floodWindowMs: Number(process.env.FLOOD_WINDOW_MS || 1000),
  floodCooldownMs: Number(process.env.FLOOD_COOLDOWN_MS || 2000),
  appDataDir: process.env.APP_DATA_DIR || path.join(process.cwd(), '.data'),
};

const COMMANDS = {
  ampOn: 'AMP_ON',
  ampOff: 'AMP_OFF',
  muteOn: 'MUTE_ON',
  muteOff: 'MUTE_OFF',
  volumeUp: 'VOL_UP',
  volumeDown: 'VOL_DOWN',
};

let muteStatus = null;
let windowStart = Date.now();
let eventCount = 0;
let floodUntil = 0;

function loadTvPlugin(pluginName) {
  if (pluginName === 'lg') {
    return require('./tv-plugins/lg');
  }

  return require(path.resolve(pluginName));
}

function resolvePluginConfigPath(pluginName) {
  if (config.tvPluginConfigPath) {
    return path.resolve(config.tvPluginConfigPath);
  }

  if (pluginName === 'lg') {
    return path.resolve(process.cwd(), 'config/plugins/lg.json');
  }

  return null;
}

function loadPluginConfig(pluginName) {
  const configPath = resolvePluginConfigPath(pluginName);

  if (!configPath) {
    return {
      configPath: null,
      values: {},
    };
  }

  if (!fs.existsSync(configPath)) {
    throw new Error(`Missing plugin config file: ${configPath}`);
  }

  return {
    configPath,
    values: JSON.parse(fs.readFileSync(configPath, 'utf8')),
  };
}

function sendIrCommand(commandName) {
  lircNode.irsend.send_once(config.lircRemoteName, commandName, () => {
    console.log(`Sent ${commandName} command`);
  });
}

function isVolumeEventAllowed() {
  const now = Date.now();

  if (now < floodUntil) {
    return false;
  }

  if (now - windowStart >= config.floodWindowMs) {
    windowStart = now;
    eventCount = 0;
  }

  eventCount += 1;

  if (eventCount > config.maxEventsPerSec) {
    floodUntil = now + config.floodCooldownMs;
    console.log(
      `[FloodGuard] Too many volume events (${eventCount}/${config.floodWindowMs}ms). Ignoring for ${config.floodCooldownMs}ms`
    );
    return false;
  }

  return true;
}

function syncMuteState(nextMuteStatus) {
  if (muteStatus === nextMuteStatus) {
    return;
  }

  sendIrCommand(nextMuteStatus ? COMMANDS.muteOn : COMMANDS.muteOff);
  muteStatus = nextMuteStatus;
}

function handleVolumeStep(direction) {
  if (!isVolumeEventAllowed()) {
    return;
  }

  if (direction === 'up') {
    sendIrCommand(COMMANDS.volumeUp);
  }

  if (direction === 'down') {
    sendIrCommand(COMMANDS.volumeDown);
  }
}

function handleTvEvent(event) {
  switch (event.type) {
    case 'connected':
      console.log(`Connected to TV via ${config.tvPlugin} plugin`);
      sendIrCommand(COMMANDS.ampOn);
      break;
    case 'disconnected':
      console.log('TV connection closed');
      sendIrCommand(COMMANDS.ampOff);
      break;
    case 'prompt':
      console.log(event.message || 'Please authorize the TV plugin');
      break;
    case 'error':
      console.error(event.message || 'TV plugin error', event.error);
      sendIrCommand(COMMANDS.ampOff);
      break;
    case 'mute':
      syncMuteState(event.muted);
      break;
    case 'volume':
      handleVolumeStep(event.direction);
      break;
    case 'log':
      console.log(event.message);
      break;
    default:
      console.warn('Unknown TV event', event);
  }
}

function attachPlugin(plugin) {
  if (!(plugin instanceof EventEmitter)) {
    throw new Error('TV plugin must return an EventEmitter');
  }

  plugin.on('tv-event', handleTvEvent);
}

function main() {
  if (!config.lircRemoteName) {
    throw new Error('Missing required environment variable: LIRC_REMOTE_NAME');
  }

  fs.mkdirSync(config.appDataDir, { recursive: true });
  lircNode.init();

  const createPlugin = loadTvPlugin(config.tvPlugin);
  const pluginConfig = loadPluginConfig(config.tvPlugin);
  const plugin = createPlugin({
    appDataDir: config.appDataDir,
    pluginConfig: pluginConfig.values,
    pluginConfigPath: pluginConfig.configPath,
  });

  attachPlugin(plugin);
  plugin.start();
}

main();
