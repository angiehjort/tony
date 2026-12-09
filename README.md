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
and `advent.js` (60 seconds), starting with the Sun clock. They share
`base.js` and `app.js`; Sun and Moon share API access and rendering timers
in `celestial.js`.
Each year, the four candles light at 16:30 Stockholm time on the four Sundays
ending on or before December 24. Each candle burns for 28 days.

The temperature and browser experiments remain in the repository,
but are not loaded or included in the active app's dependencies.
Canvas and D3 are not needed.

Sun and Moon use `STOCKHOLM` in `celestial.js`: latitude 59.325311, longitude
18.079048, time zone `Europe/Stockholm`. The display and API offset follow
Swedish winter/summer time. The Pi system time zone is also configured as
`Europe/Stockholm`, and the entry point sets that Node process time zone
for Advent. The Sun clock shows local Stockholm time.
The outer ring shows the 24 hours: white is the current hour, orange marks
sunrise/sunset/solar noon, purple marks solar midnight, yellow is daylight
and blue is night. Inner rings show minutes and seconds. The display dims
between 23:00 and 06:00 Stockholm time.

Solar and lunar data are fetched from [MET Norway Sunrise 3.0](https://api.met.no/weatherapi/sunrise/3.0/documentation),
with request coordinates truncated to four decimal places. Daily data is
cached separately in `.cache/sun.json` and `.cache/moon.json`. A background
check every 30 seconds refreshes overdue daily data; failed requests retry
after at least one minute and respect longer HTTP `Retry-After` delays.
Requests time out after 10 seconds. Rendering never waits for a refresh,
so API latency cannot extend a view. Valid cache files are replaced atomically.

Once running, loss of internet does not stop or blank any view, even across
midnight. Sun reuses its last known sunrise/sunset hours, Moon keeps its last
known phase, and the clock keeps ticking. Fresh data replaces the old values
automatically when a retry succeeds. Current daily data is reused without
repeated identical API requests.

The Moon app uses the `/moon` endpoint. Its phase is measured in degrees
(0/360 = new, 90 = first quarter, 180 = full, 270 = last quarter).
The display lights the right side while waxing and the left while waning,
with a faint outline around the shadowed limb. Cached lunar data remains
visible during network outages.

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

On a cold start or process restart, the display cycle waits until the system
clock has synchronized via NTP, MET Norway is reachable over HTTPS, and
current Sun and Moon data is available. This requirement also applies when
there is a disk cache. Failed checks retry every 30 seconds; the process
waits rather than crashing. Once the cycle starts, it continues offline.
PM2 can show the waiting process as online; logs distinguish startup waiting
from the running display cycle.

The boot service drop-in is versioned in `deploy/pm2-pi-network.conf`.
It orders PM2 after network initialization and starts the time-sync service;
the application additionally checks actual internet access and clock sync.
To apply this setup on this Pi:

```sh
sudo timedatectl set-timezone Europe/Stockholm
sudo timedatectl set-ntp true
sudo systemctl enable --now systemd-timesyncd.service
sudo systemctl enable NetworkManager-wait-online.service
sudo install -D -m 644 deploy/pm2-pi-network.conf /etc/systemd/system/pm2-pi.service.d/network.conf
sudo systemctl daemon-reload
npm run serve
```
