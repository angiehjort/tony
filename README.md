# Tony — Sense HAT Advent candles

Run on a Raspberry Pi with a Sense HAT and Node.js (tested with Node 20.19.2):

```sh
npm ci
node index.js
```

`npm start` runs the same entry point. Press Ctrl+C to stop and clear the display.
The `pi` user needs read/write access to the Sense HAT framebuffer (`/dev/fb0`
on this Pi, via the `video` group).

The active app is `advent.js`, supported by `base.js` and `app.js`.
Each year, the four candles light at 16:30 local time on the four Sundays
ending on or before December 24. Each candle burns for 28 days.

The Sun, Moon, temperature and browser experiments remain in the repository,
but are not loaded or included in the active app's dependencies.
Canvas and D3 are not needed for Advent.
