# LG TV to LIRC Hi-Fi Bridge

This project listens to volume and mute events from an LG webOS TV and translates them into infrared commands sent through `lircd`. It is useful when your TV controls audio output, but your amplifier only accepts IR commands.

Typical use case:

- LG TV with webOS
- Raspberry Pi on the same network
- `lircd` configured to drive an IR LED or IR transmitter from a Raspberry Pi GPIO pin
- Hi-Fi amplifier controlled through a custom LIRC remote definition

The example configuration in this repository is based on a Cambridge Audio 540R amplifier, but the same approach works with other amplifiers as long as you provide the correct LIRC remote definition.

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

- Raspberry Pi with network access to the LG TV
- Node.js 18+ recommended
- `lircd` 0.9.4c installed and working
- An LG webOS TV reachable over the local network
- An IR LED or IR blaster connected to a Raspberry Pi GPIO pin supported by your `lircd` setup
- A valid LIRC remote configuration for your amplifier
- The app can use either npm-installed modules or the original locally vendored `lgtv2` and `lirc_node` folders

## Repository layout

- [`src/index.js`](src/index.js): main application logic
- [`config/lircd/ca540.lircd.conf`](config/lircd/ca540.lircd.conf): example LIRC remote definition for Cambridge Audio 540R
- [`config/systemd/retrohifi.service`](config/systemd/retrohifi.service): example `systemd` service
- [`.env.example`](.env.example): runtime configuration template

## Installation

### 1. Choose the Raspberry Pi OS base

This project is intended for Raspberry Pi, but there is an important version constraint:

- `lirc` 0.9.4c is the target version for this setup
- newer Debian and Raspberry Pi OS releases usually ship `lirc` 0.10.x
- if your IR setup only works correctly with `lirc` 0.9.4c, do not assume a current Raspberry Pi OS image will behave the same way

Practical recommendation:

- if you need the exact historical behavior of `lirc` 0.9.4c, use a Stretch-era Raspberry Pi OS / Raspbian image or build `lirc` 0.9.4c manually from source on Raspberry Pi
- if you test on a newer Raspberry Pi OS release, expect `lirc` behavior and configuration details to differ

### 2. Install system dependencies

Install `lircd` 0.9.4c and verify `irsend` works from the command line.

On Debian or Raspberry Pi OS, the package name is usually `lirc`, but the exact version available depends on the distribution. If you specifically need `lircd` 0.9.4c, use the package or build method that matches your environment.

### 3. Build the IR transmitter hardware

The safest way to drive an IR LED from a Raspberry Pi is to use a transistor stage instead of connecting the LED directly to a GPIO pin.

Typical parts:

- 1 x IR LED
- 1 x NPN transistor such as `2N2222` or `BC547`
- 1 x resistor for the transistor base, typically `1k`
- 1 x resistor for the IR LED, typically `100` to `220 ohm`
- jumper wires and common ground

Typical wiring:

1. Choose the Raspberry Pi GPIO pin you want to use for IR transmit.
2. Connect that GPIO pin to the transistor base through the `1k` resistor.
3. Connect the transistor emitter to Raspberry Pi ground.
4. Connect the transistor collector to the cathode of the IR LED.
5. Connect the IR LED anode to `5V` through the LED resistor.
6. Make sure Raspberry Pi ground and the IR circuit ground are shared.

Notes:

- Do not drive the IR LED directly from a GPIO pin at high current.
- A transistor stage gives stronger IR output and protects the Raspberry Pi GPIO.
- If your hardware uses a different pin, that is fine; the project does not depend on one specific GPIO number.

### 4. Configure the Raspberry Pi IR output

Set up your IR LED or IR transmitter on one of the Raspberry Pi GPIO pins supported by your `lircd` configuration.

The exact pin, transistor, resistor, and kernel overlay depend on your hardware and Raspberry Pi OS image, but the overall flow is always:

1. Wire the IR transmitter to a GPIO pin on the Raspberry Pi.
2. Configure the OS and `lircd` to transmit on that GPIO pin.
3. Restart `lircd`.
4. Verify that `irsend` can transmit a command successfully.

This project does not require a specific GPIO number. Use whichever Raspberry Pi pin you configured for IR transmission, then make sure `lircd` is using that same pin.

### 5. Configure the IR remote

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

### 6. Install Node.js dependencies

```bash
npm install
```

### 7. Configure the app

Create your local environment file:

```bash
cp .env.example .env
```

Then edit these values:

- `LG_TV_URL`: required, LG TV secure WebSocket endpoint, for example `wss://192.168.1.20:3001`
- `LIRC_REMOTE_NAME`: required, remote name defined in the LIRC config
- `MAX_EVENTS_PER_SEC`: flood protection threshold
- `FLOOD_WINDOW_MS`: flood protection time window
- `FLOOD_COOLDOWN_MS`: cooldown after flood detection
- `APP_DATA_DIR`: directory used to store the LG pairing key, default `.data`

For the easiest setup, leave `APP_DATA_DIR=.data`.

When you run the app with `systemd`, `.data` will be created inside the project `WorkingDirectory`, and the service user must be able to write there.

### 8. Start the bridge

```bash
npm start
```

The first time, the TV should show an authorization prompt. Accept it on screen.

### 9. Configure the systemd service

If you want the bridge to start automatically on boot, the repository includes a sample service:

- [`config/systemd/retrohifi.service`](config/systemd/retrohifi.service)

Copy it into `systemd` and adjust the paths and user for your machine:

```bash
sudo cp config/systemd/retrohifi.service /etc/systemd/system/retrohifi.service
sudo systemctl daemon-reload
sudo systemctl enable retrohifi.service
sudo systemctl start retrohifi.service
```

Before enabling it, review these values inside the service file:

- `WorkingDirectory`: the absolute path of the project directory, for example `/opt/lg-tv-lircd-bridge`
- `ExecStart`: the absolute path to `node` and `src/index.js`
- `User`: the Linux user that should run the bridge

A typical Raspberry Pi deployment looks like this:

```bash
sudo mkdir -p /opt/lg-tv-lircd-bridge
sudo chown -R pi:pi /opt/lg-tv-lircd-bridge
git clone <your-repo-url> /opt/lg-tv-lircd-bridge
cd /opt/lg-tv-lircd-bridge
npm install
cp .env.example .env
mkdir -p .data
chown -R pi:pi /opt/lg-tv-lircd-bridge
```

This is the simplest approach:

- keep `APP_DATA_DIR=.data`
- keep `WorkingDirectory=/opt/lg-tv-lircd-bridge`
- run the service as `User=pi`

With this setup, the LG pairing key will be stored in `/opt/lg-tv-lircd-bridge/.data`, and no extra path configuration is needed.

Useful commands for service management:

```bash
sudo systemctl status retrohifi.service
sudo journalctl -u retrohifi.service -f
sudo systemctl restart retrohifi.service
```

## Example LIRC remote config

The repository includes the Cambridge Audio 540R definition used by this project:

- [`config/lircd/ca540.lircd.conf`](config/lircd/ca540.lircd.conf)

If your amplifier is different, replace this file with your own remote definition and update `LIRC_REMOTE_NAME` accordingly.

## Troubleshooting

- If you are on a newer Raspberry Pi OS release and IR transmission behaves differently, verify the installed `lirc` version first.
- If you need exact `lirc` 0.9.4c behavior, prefer a Stretch-era Raspberry Pi OS image or a manual build of `lirc` 0.9.4c.
- If the TV asks for authorization repeatedly, remove old pairing data for the app and reconnect.
- If you want to reset the LG pairing, delete the stored key file inside `APP_DATA_DIR` and restart the app.
- If the Raspberry Pi is not transmitting IR, first confirm that `lircd` is bound to the same GPIO pin you wired for the IR transmitter.
- If `irsend` works manually but not from Node.js, verify the user running Node can access the `lircd` socket.
- If volume commands are duplicated, increase `MAX_EVENTS_PER_SEC` or `FLOOD_COOLDOWN_MS`.
- If mute status starts out wrong, toggle mute once to resync the state.

## Open source readiness checklist

- Review `package.json` and set your preferred license before publishing.
- Replace the placeholder values in `.env.example` with the settings for your environment.
- Add screenshots, diagrams, or wiring photos if you want the repository page to be easier to understand.

## License

This project is released under the GNU General Public License v3.0 or later. See the [`LICENSE`](LICENSE) file for details.
