'use strict';

const fs = require('fs');
const path = require('path');

function loadModule(candidates) {
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') {
        throw error;
      }
    }
  }

  throw new Error(`Unable to load one of these modules: ${candidates.join(', ')}`);
}

const lircNode = loadModule(['lirc_node', './lirc_node/lib/lirc_node.js']);
const createLgTvClient = loadModule(['lgtv2', './lgtv2/index.js']);

const config = {
  tvWebSocketUrl: process.env.LG_TV_URL,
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

function syncVolumeChange(cause) {
  if (cause === 'volumeUp') {
    sendIrCommand(COMMANDS.volumeUp);
  }

  if (cause === 'volumeDown') {
    sendIrCommand(COMMANDS.volumeDown);
  }
}

function handleVolumeUpdate(volumeStatus) {
  if (!isVolumeEventAllowed()) {
    return;
  }

  syncMuteState(volumeStatus.muteStatus);
  syncVolumeChange(volumeStatus.cause);

  console.log('Volume status changed', volumeStatus);
}

function main() {
  if (!config.tvWebSocketUrl) {
    throw new Error('Missing required environment variable: LG_TV_URL');
  }

  if (!config.lircRemoteName) {
    throw new Error('Missing required environment variable: LIRC_REMOTE_NAME');
  }

  lircNode.init();

  fs.mkdirSync(config.appDataDir, { recursive: true });

  const lgtv = createLgTvClient({
    url: config.tvWebSocketUrl,
    keyFile: path.join(config.appDataDir, 'lgtv2-client-key'),
  });

  lgtv.on('error', (error) => {
    console.error('LG TV connection error', error);
    sendIrCommand(COMMANDS.ampOff);
  });

  lgtv.on('connecting', () => {
    console.log('Connecting to LG TV');
  });

  lgtv.on('connect', () => {
    console.log('Connected to LG TV');
    sendIrCommand(COMMANDS.ampOn);

    lgtv.subscribe('ssap://audio/getVolume', (error, response) => {
      if (error) {
        console.error('Unable to read LG TV volume state', error);
        return;
      }

      if (!response || !response.volumeStatus) {
        console.warn('Unexpected volume payload', response);
        return;
      }

      handleVolumeUpdate(response.volumeStatus);
    });
  });

  lgtv.on('prompt', () => {
    console.log('Please authorize the app on the LG TV screen');
  });

  lgtv.on('close', () => {
    console.log('LG TV connection closed');
    sendIrCommand(COMMANDS.ampOff);
  });
}

main();
