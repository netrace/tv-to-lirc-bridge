# LG TV to LIRC Hi-Fi Bridge

This project listens to volume and mute events from an LG webOS TV and translates them into infrared commands sent through `lircd`. It is useful when your TV controls audio output, but your amplifier only accepts IR commands.

Typical use case:

- LG TV with webOS
- Linux machine or Raspberry Pi on the same network
- `lircd` configured to drive an IR emitter
- Hi-Fi amplifier controlled through a custom LIRC remote definition

In the original setup, this bridge is used to control a Cambridge Audio 540R amplifier from an LG TV.

## How it works

1. The Node.js app connects to the LG TV through the webOS WebSocket API.
2. It subscribes to `ssap://audio/getVolume`.
3. When the TV volume or mute status changes, the app sends the matching LIRC command with `irsend`.
4. A simple flood guard avoids sending too many IR commands when the TV emits rapid updates.

Mapped commands:

- `AMP_ON` when the TV connection is established
- `AMP_OFF` when the TV connection closes or errors out
- `MUTE_ON` and `MUTE_OFF` when mute changes
- `VOL_UP` and `VOL_DOWN` when the TV reports volume changes

## Requirements

- Node.js 18+ recommended
- `lircd` 0.9.4c installed and working
- An LG webOS TV reachable over the local network
- An IR blaster or transmitter supported by your `lircd` setup
- A valid LIRC remote configuration for your amplifier
- The app can use either npm-installed modules or the original locally vendored `lgtv2` and `lirc_node` folders

## Repository layout

- [`src/index.js`](src/index.js): main application logic
- [`hifi.js`](hifi.js): compatibility entrypoint
- [`config/lircd/ca540.lircd.conf`](config/lircd/ca540.lircd.conf): example LIRC remote definition for Cambridge Audio 540R
- [`.env.example`](.env.example): runtime configuration template

## Installation

### 1. Install system dependencies

Install `lircd` 0.9.4c and verify `irsend` works from the command line.

On Debian or Raspberry Pi OS, the package name is usually `lirc`, but the exact version available depends on the distribution. If you specifically need `lircd` 0.9.4c, use the package or build method that matches your environment.

### 2. Configure the IR remote

Copy the example config into your LIRC configuration directory:

```bash
sudo cp config/lircd/ca540.lircd.conf /etc/lirc/lircd.conf.d/
sudo systemctl restart lircd
```

Test that the commands work:

```bash
irsend SEND_ONCE CA540Rv2 AMP_ON
irsend SEND_ONCE CA540Rv2 VOL_UP
irsend SEND_ONCE CA540Rv2 MUTE_ON
```

### 3. Install Node.js dependencies

```bash
npm install
```

### 4. Configure the app

Create your local environment file:

```bash
cp .env.example .env
```

Then edit these values:

- `LG_TV_URL`: LG TV secure WebSocket endpoint, for example `wss://192.168.1.20:3001`
- `LIRC_REMOTE_NAME`: remote name defined in the LIRC config, default `CA540Rv2`
- `MAX_EVENTS_PER_SEC`: flood protection threshold
- `FLOOD_WINDOW_MS`: flood protection time window
- `FLOOD_COOLDOWN_MS`: cooldown after flood detection
- `APP_DATA_DIR`: directory used to store the LG pairing key, default `.data`

### 5. Start the bridge

```bash
npm start
```

The first time, the TV should show an authorization prompt. Accept it on screen.

## Example LIRC remote config

The repository includes the Cambridge Audio 540R definition used by this project:

- [`config/lircd/ca540.lircd.conf`](config/lircd/ca540.lircd.conf)

If your amplifier is different, replace this file with your own remote definition and update `LIRC_REMOTE_NAME` accordingly.

## Troubleshooting

- If the TV asks for authorization repeatedly, remove old pairing data for the app and reconnect.
- If you want to reset the LG pairing, delete the stored key file inside `APP_DATA_DIR` and restart the app.
- If `irsend` works manually but not from Node.js, verify the user running Node can access the `lircd` socket.
- If volume commands are duplicated, increase `MAX_EVENTS_PER_SEC` or `FLOOD_COOLDOWN_MS`.
- If mute status starts out wrong, toggle mute once to resync the state.

## Open source readiness checklist

- Review `package.json` and set your preferred license before publishing.
- Replace the placeholder values in `.env.example` with the settings for your environment.
- Add screenshots, diagrams, or wiring photos if you want the repository page to be easier to understand.

## License

This project is released under the GNU General Public License v3.0 or later. See the [`LICENSE`](LICENSE) file for details.
