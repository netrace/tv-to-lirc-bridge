# LG TV to LIRC Hi-Fi Bridge

Use an LG webOS TV remote to control a Hi-Fi amplifier over infrared.

This app runs on a Raspberry Pi, listens to LG TV volume and mute events, and sends matching IR commands through `lircd`.

## What it does

- turns the amplifier on when the TV connects
- turns the amplifier off when the TV disconnects
- maps TV mute to amplifier mute
- maps TV volume up/down to amplifier IR volume commands
- stores the LG pairing key locally so the TV only needs to be authorized once

## Target setup

- Raspberry Pi
- Raspberry Pi GPIO pin used for IR transmit
- `lircd` configured for IR output
- LG webOS TV on the same network
- amplifier controlled by IR

The example IR config in this repository is for a Cambridge Audio 540R, but you can replace it with your own LIRC remote definition.

## Important note about `lircd`

This project is intended for `lircd` `0.9.4c`.

Newer Raspberry Pi OS and Debian releases usually ship `lirc` `0.10.x`, which may behave differently. If your setup depends on `0.9.4c`, the easiest path is:

- use a Stretch-era Raspberry Pi OS / Raspbian image
- or build `lircd` `0.9.4c` manually on the Raspberry Pi

## Hardware

Do not drive the IR LED directly from a Raspberry Pi GPIO pin. Use a transistor stage.

Typical parts:

- 1 x IR LED
- 1 x NPN transistor such as `2N2222` or `BC547`
- 1 x `1k` resistor for the transistor base
- 1 x `100` to `220 ohm` resistor for the IR LED
- jumper wires

Typical wiring:

1. Connect your chosen Raspberry Pi GPIO pin to the transistor base through the `1k` resistor.
2. Connect the transistor emitter to Raspberry Pi ground.
3. Connect the transistor collector to the IR LED cathode.
4. Connect the IR LED anode to `5V` through the LED resistor.
5. Make sure the Raspberry Pi ground and the IR circuit ground are shared.

This project does not require a specific GPIO number. Use any GPIO pin supported by your `lircd` transmit configuration.

## Files

- [`src/index.js`](src/index.js): app entrypoint
- [`config/lircd/ca540.lircd.conf`](config/lircd/ca540.lircd.conf): example IR commands
- [`config/systemd/retrohifi.service`](config/systemd/retrohifi.service): example `systemd` service
- [`.env.example`](.env.example): config template

## Quick setup

### 1. Install `lircd`

Install `lircd` `0.9.4c` and make sure `irsend` works.

### 2. Configure IR transmit on Raspberry Pi

Wire the IR transmitter to a Raspberry Pi GPIO pin and configure `lircd` to transmit on that pin.

### 3. Install the remote definition

```bash
sudo cp config/lircd/ca540.lircd.conf /etc/lirc/lircd.conf.d/
sudo systemctl restart lircd
```

Test that IR transmit works:

```bash
irsend SEND_ONCE CA540Rv2 AMP_ON
irsend SEND_ONCE CA540Rv2 VOL_UP
irsend SEND_ONCE CA540Rv2 MUTE_ON
```

If you use a different amplifier, replace the example config and set `LIRC_REMOTE_NAME` accordingly.

### 4. Install the app

```bash
git clone <your-repo-url> /opt/lg-tv-lircd-bridge
cd /opt/lg-tv-lircd-bridge
npm install
cp .env.example .env
mkdir -p .data
```

### 5. Edit `.env`

Required values:

- `LG_TV_URL`
- `LIRC_REMOTE_NAME`

Available values:

- `LG_TV_URL`: LG TV secure WebSocket URL, for example `wss://192.168.1.20:3001`
- `LIRC_REMOTE_NAME`: remote name from your LIRC config
- `MAX_EVENTS_PER_SEC`: flood protection threshold, default `15`
- `FLOOD_WINDOW_MS`: flood protection window, default `1000`
- `FLOOD_COOLDOWN_MS`: flood protection cooldown, default `2000`
- `APP_DATA_DIR`: directory for the LG pairing key, default `.data`

Simplest choice:

- leave `APP_DATA_DIR=.data`

That stores the pairing key inside the project folder.

### 6. Start the app

```bash
npm start
```

The first run should show an authorization prompt on the TV.

## Run as a service

The repository includes an example service:

- [`config/systemd/retrohifi.service`](config/systemd/retrohifi.service)

Recommended deployment:

- project directory: `/opt/lg-tv-lircd-bridge`
- service user: `pi`
- app data directory: `.data`

Setup:

```bash
sudo chown -R pi:pi /opt/lg-tv-lircd-bridge
sudo cp config/systemd/retrohifi.service /etc/systemd/system/retrohifi.service
sudo systemctl daemon-reload
sudo systemctl enable retrohifi.service
sudo systemctl start retrohifi.service
```

With the default configuration:

- `WorkingDirectory=/opt/lg-tv-lircd-bridge`
- `ExecStart=/usr/bin/node /opt/lg-tv-lircd-bridge/src/index.js`
- `User=pi`
- `APP_DATA_DIR=.data`

the LG pairing key will be stored in:

- `/opt/lg-tv-lircd-bridge/.data`

The service user must be able to write there.

Useful commands:

```bash
sudo systemctl status retrohifi.service
sudo journalctl -u retrohifi.service -f
sudo systemctl restart retrohifi.service
```

## Troubleshooting

- If the TV keeps asking for authorization, delete the pairing key inside `APP_DATA_DIR` and restart the app.
- If the Raspberry Pi does not transmit IR, verify that `lircd` is using the same GPIO pin you wired.
- If `irsend` does not work manually, fix `lircd` first before debugging the Node app.
- If `irsend` works manually but not from the service, check that the service user can access the `lircd` socket and write to `APP_DATA_DIR`.
- If your setup only works with `lircd` `0.9.4c`, do not expect the same behavior from `0.10.x`.

## License

GPL-3.0-or-later. See [`LICENSE`](LICENSE).
