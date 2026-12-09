"use strict";

const matrix = require("sense-hat-led").sync;
const Base = require("./base.js");
const Advent = require("./advent.js");
const Sun = require("./sun.js");
const Moon = require("./moon.js");
const { AutoRotation, getDisplayRotation } = require("./auto-rotation.js");
const { waitForStartup } = require("./network.js");

process.env.TZ = Sun.STOCKHOLM.timeZone;
const shutdownSignal = new AbortController();
let base;
let autoRotation;
let refreshTimer;
let displayStarted = false;

function shutdown() {
  shutdownSignal.abort();
  clearInterval(refreshTimer);
  base?.stopCycle();
  autoRotation?.stop();
  if (displayStarted) matrix.clear();
  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

async function main() {
  const sun = new Sun();
  const moon = new Moon();
  const apps = [sun, moon];
  await waitForStartup({ apps, signal: shutdownSignal.signal });

  matrix.setRotation(getDisplayRotation(90));
  matrix.clear();
  displayStarted = true;
  autoRotation = new AutoRotation(matrix).start();

  // Check for overdue daily updates independently of the visible app.
  refreshTimer = setInterval(() => {
    for (const app of apps) {
      void app.service().catch(error => console.warn("Background refresh failed:", error.message));
    }
  }, 30000);
  refreshTimer.unref();

  base = new Base();
  base.register(new Advent()).register(moon).register(sun).cycle();
  console.log("Sun clock, Moon and Advent are running on the Sense HAT (60 seconds each).");
}

main().catch(error => {
  console.error("Could not start Tony:", error);
  process.exitCode = 1;
});
