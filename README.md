# Tony — Sense HAT Sun clock and Advent candles

Run on a Raspberry Pi with a Sense HAT and Node.js (tested with Node 20.19.2):

```sh
npm ci
node index.js
```

`npm start` runs the same entry point. Press Ctrl+C to stop and clear the display.
The `pi` user needs read/write access to the Sense HAT framebuffer (`/dev/fb0`
on this Pi, via the `video` group).

The active apps are `sun.js` (60 seconds) and `advent.js` (10 seconds),
supported by `base.js` and `app.js`. They alternate, starting with the Sun clock.
Each year, the four candles light at 16:30 Stockholm time on the four Sundays
ending on or before December 24. Each candle burns for 28 days.

The Moon, temperature and browser experiments remain in the repository,
but are not loaded or included in the active app's dependencies.
Canvas and D3 are not needed.

The Sun clock uses `STOCKHOLM` in `sun.js`: latitude 59.325311, longitude
18.079048, time zone `Europe/Stockholm`. The display and API offset follow
Swedish winter/summer time, independently of the Pi system time zone.
The entry point also sets the Node process time zone for Advent.
The outer ring shows the 24 hours: white is the current hour, orange marks
sunrise/sunset/solar noon, purple marks solar midnight, yellow is daylight
and blue is night. Inner rings show minutes and seconds. The display dims
between 23:00 and 06:00 Stockholm time.

Solar data is fetched from [MET Norway Sunrise 3.0](https://api.met.no/weatherapi/sunrise/3.0/documentation),
with request coordinates truncated to four decimal places. Daily data is
cached in `.cache/sun.json`; the app checks for a new local date or UTC offset
on each clock cycle. If the API is unavailable, the clock keeps ticking and
retries after at least one minute.

Solar data: MET Norway, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The data is converted to LED clock markers.
