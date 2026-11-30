# Tony — Sense HAT Sun clock, Moon and Advent candles

Run on a Raspberry Pi with a Sense HAT and Node.js (tested with Node 20.19.2):

```sh
npm ci
node index.js
```

`npm start` runs the same entry point. Press Ctrl+C to stop and clear the display.

For a background process managed by PM2, run:

```sh
npm run serve
```

This starts or restarts the single `tony` instance in `ecosystem.config.js`
and saves the process list for boot restoration. PM2 restarts unexpected
exits after three seconds. The working directory is always this repository,
so sensor settings and caches resolve correctly. PM2 logs include timestamps
and live in `~/.pm2/logs`.

On this Pi, the `pm2-pi` systemd service is enabled to restore the saved app
at power-up. To configure boot startup on another installation, run the
following after `npm ci` and `npm run serve` (adjust user/home/repo paths):

```sh
sudo env PATH=/usr/local/bin:/usr/bin:/bin /home/pi/git/tony/node_modules/.bin/pm2 startup systemd -u pi --hp /home/pi
```

Useful commands from this repository:

```sh
npx pm2 status
npx pm2 logs tony
npx pm2 restart tony
npx pm2 stop tony
```

Run `npx pm2 save` after changes to the process list to persist them across
reboots. Avoid running `npm start` or `node index.js` alongside PM2, since
both processes would write to the same display.

The `pi` user needs read/write access to the Sense HAT framebuffer (`/dev/fb0`
on this Pi, via the `video` group).

The active apps cycle through `sun.js` (60 seconds), `moon.js` (60 seconds),
and `advent.js` (10 seconds), starting with the Sun clock. They share
`base.js` and `app.js`; Sun and Moon share API access and rendering timers
in `celestial.js`.
Each year, the four candles light at 16:30 Stockholm time on the four Sundays
ending on or before December 24. Each candle burns for 28 days.

The temperature and browser experiments remain in the repository,
but are not loaded or included in the active app's dependencies.
Canvas and D3 are not needed.

Sun and Moon use `STOCKHOLM` in `celestial.js`: latitude 59.325311, longitude
18.079048, time zone `Europe/Stockholm`. The display and API offset follow
Swedish winter/summer time, independently of the Pi system time zone.
The entry point also sets the Node process time zone for Advent.
The outer ring shows the 24 hours: white is the current hour, orange marks
sunrise/sunset/solar noon, purple marks solar midnight, yellow is daylight
and blue is night. Inner rings show minutes and seconds. The display dims
between 23:00 and 06:00 Stockholm time.

Solar and lunar data are fetched from [MET Norway Sunrise 3.0](https://api.met.no/weatherapi/sunrise/3.0/documentation),
with request coordinates truncated to four decimal places. Daily data is
cached separately in `.cache/sun.json` and `.cache/moon.json`; the app checks for a new local date or UTC offset
on each clock cycle. If the API is unavailable, the clock keeps ticking and
retries after at least one minute.

The Moon app uses the `/moon` endpoint. Its phase is measured in degrees
(0/360 = new, 90 = first quarter, 180 = full, 270 = last quarter).
The display lights the right side while waxing and the left while waning,
with a faint outline around the shadowed limb. If no current lunar data is
available, that page is skipped until a later cycle can fetch it.

Solar and lunar data: MET Norway, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The data is converted to LED clock markers and a Moon phase image.

Automatic screen rotation uses the Sense HAT accelerometer to find gravity
and the gyroscope to reject fast turns. After a direction settles for 350 ms,
all three apps rotate to 0, 90, 180 or 270 degrees. Near diagonal angles,
while shaking, or when lying flat, the screen keeps its last rotation.
A shared 90-degree counterclockwise correction applies to every app,
including automatic rotations. The corrected initial fallback is 180 degrees.

`auto-rotation.js` polls `require("node-sense-hat").Imu` directly from Node
every 50 ms. The native sensor module uses the project's `RTIMULib.ini`.
The `nodeimu` dependency has a `node-gyp` override so it builds with the
Pi's Node 20 and current build tools. There is no Python runtime helper.
The user needs access to I2C. Sensor read errors retain the current rotation
and retry initialization after 30 seconds.

Orientation mapping follows the [Raspberry Pi Sense HAT guide](https://projects.raspberrypi.org/en/projects/getting-started-with-the-sense-hat).

The Sun clock has an additional 180-degree correction in its clockface layout.
Moon and Advent retain their shared orientation.
