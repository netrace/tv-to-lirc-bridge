# TV to LIRC Bridge

Run this on a Raspberry Pi to translate TV volume and mute events into `lircd` IR commands.

The project is generic:
- the IR output is handled by the core app
- TV integrations are handled by plugins
- LG webOS is included as the built-in plugin

## What it does

- powers the IR device on when the TV connects
- powers it off when the TV disconnects
- maps TV mute to IR mute
- maps TV volume up/down to IR volume commands
- stores plugin data locally, for example TV pairing keys

## Requirements

- Raspberry Pi
- `lircd` configured for IR transmit on a Raspberry Pi GPIO pin
- a TV supported by a plugin
- an IR-controlled amplifier or receiver

Important: this project targets `lircd` `0.9.4c`.

Newer Raspberry Pi OS and Debian releases usually ship `lirc` `0.10.x`, which may behave differently. If you need the old behavior, the simplest path is:
- use a Stretch-era Raspberry Pi OS / Raspbian image
- or build `lircd` `0.9.4c` manually

## Hardware

Do not drive the IR LED directly from a GPIO pin. Use a transistor stage.

Typical parts:
- 1 x IR LED
- 1 x NPN transistor such as `2N2222` or `BC547`
- 1 x `1k` resistor for the transistor base
- 1 x `100` to `220 ohm` resistor for the IR LED
- jumper wires

Typical wiring:
1. Connect the chosen GPIO pin to the transistor base through the `1k` resistor.
2. Connect the transistor emitter to Raspberry Pi ground.
3. Connect the transistor collector to the IR LED cathode.
4. Connect the IR LED anode to `5V` through the LED resistor.
5. Share ground between the Raspberry Pi and the IR circuit.

Any GPIO pin supported by your `lircd` transmit configuration is fine.

## Files

- [`src/index.js`](src/index.js): app entrypoint
- [`src/tv-plugins/lg.js`](src/tv-plugins/lg.js): built-in LG plugin
- [`config/plugins/lg.example.json`](config/plugins/lg.example.json): example LG plugin config
- [`config/lircd/ca540.lircd.conf`](config/lircd/ca540.lircd.conf): example IR commands
- [`config/systemd/tv-to-lirc-bridge.service`](config/systemd/tv-to-lirc-bridge.service): example `systemd` service
- [`.env.example`](.env.example): core config template

## Quick start

### 1. Install `lircd`

Install `lircd` `0.9.4c` and verify that `irsend` works.

### 2. Install the IR remote definition

```bash
sudo cp config/lircd/ca540.lircd.conf /etc/lirc/lircd.conf.d/
sudo systemctl restart lircd
```

Test IR transmit:

```bash
irsend SEND_ONCE CA540Rv2 AMP_ON
irsend SEND_ONCE CA540Rv2 VOL_UP
irsend SEND_ONCE CA540Rv2 MUTE_ON
```

If you use a different amplifier, replace the example config and set `LIRC_REMOTE_NAME` to match.

### 3. Install the app

```bash
git clone <your-repo-url> /opt/tv-to-lirc-bridge
cd /opt/tv-to-lirc-bridge
npm install
cp .env.example .env
mkdir -p config/plugins
cp config/plugins/lg.example.json config/plugins/lg.json
mkdir -p .data
```

### 4. Configure the core app

Edit `.env`.

Required:
- `TV_PLUGIN`
- `LIRC_REMOTE_NAME`

Optional:
- `TV_PLUGIN_CONFIG`
- `MAX_EVENTS_PER_SEC`
- `FLOOD_WINDOW_MS`
- `FLOOD_COOLDOWN_MS`
- `APP_DATA_DIR`

Recommended defaults:
- `TV_PLUGIN=lg`
- `TV_PLUGIN_CONFIG=config/plugins/lg.json`
- `APP_DATA_DIR=.data`

Core settings belong in `.env`. Plugin-specific settings belong in `config/plugins/`.

### 5. Configure the plugin

For the built-in LG plugin, edit:

- `config/plugins/lg.json`

Example:

```json
{
  "url": "wss://192.168.1.20:3001"
}
```

### 6. Start the app

```bash
npm start
```

On first run, the TV should ask you to authorize the app.

## TV plugins

The core app only reacts to normalized TV events:

- `connected`
- `disconnected`
- `mute`
- `volume`
- `prompt`
- `error`

Built-in plugin:
- `lg`

To support another TV, set `TV_PLUGIN` to a local plugin file path.

Your plugin must export a factory function that returns an `EventEmitter` with a `start()` method:

```js
module.exports = function createPlugin({ appDataDir, pluginConfig, pluginConfigPath }) {
  return plugin;
};
```

Your plugin should emit `tv-event` events like these:

```js
{ type: 'connected' }
{ type: 'disconnected' }
{ type: 'mute', muted: true }
{ type: 'volume', direction: 'up' }
{ type: 'volume', direction: 'down' }
{ type: 'prompt', message: 'Authorize the app on the TV' }
{ type: 'error', message: 'TV connection error', error }
```

Recommended convention:
- keep core settings in `.env`
- keep plugin settings in `config/plugins/<plugin>.json`

## Run as a service

Example service:
- [`config/systemd/tv-to-lirc-bridge.service`](config/systemd/tv-to-lirc-bridge.service)

Recommended deployment:
- project directory: `/opt/tv-to-lirc-bridge`
- service user: `pi`
- app data directory: `.data`

Setup:

```bash
sudo chown -R pi:pi /opt/tv-to-lirc-bridge
sudo cp config/systemd/tv-to-lirc-bridge.service /etc/systemd/system/tv-to-lirc-bridge.service
sudo systemctl daemon-reload
sudo systemctl enable tv-to-lirc-bridge.service
sudo systemctl start tv-to-lirc-bridge.service
```

With the default setup:
- `WorkingDirectory=/opt/tv-to-lirc-bridge`
- `ExecStart=/usr/bin/node /opt/tv-to-lirc-bridge/src/index.js`
- `User=pi`
- `APP_DATA_DIR=.data`

plugin data will be stored in:
- `/opt/tv-to-lirc-bridge/.data`

The service user must be able to write there.

Useful commands:

```bash
sudo systemctl status tv-to-lirc-bridge.service
sudo journalctl -u tv-to-lirc-bridge.service -f
sudo systemctl restart tv-to-lirc-bridge.service
```

## Troubleshooting

- If the TV keeps asking for authorization, delete the relevant pairing key inside `APP_DATA_DIR` and restart the app.
- If the Raspberry Pi does not transmit IR, verify that `lircd` is using the same GPIO pin you wired.
- If `irsend` does not work manually, fix `lircd` first.
- If `irsend` works manually but not from the service, check access to the `lircd` socket and write access to `APP_DATA_DIR`.
- If your setup depends on `lircd` `0.9.4c`, do not expect the same behavior from `0.10.x`.

## License

GPL-3.0-or-later. See [`LICENSE`](LICENSE).
