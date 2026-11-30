"use strict";

const matrix = require("sense-hat-led").sync;
const Base = require("./base.js");
const Advent = require("./advent.js");
const Sun = require("./sun.js");
const Moon = require("./moon.js");
const { AutoRotation, getDisplayRotation } = require("./auto-rotation.js");

// Apply Stockholm time to Advent as well as the Sun clock, without changing the OS.
process.env.TZ = Sun.STOCKHOLM.timeZone;

// Finish initialization before the first animation frame is written.
matrix.setRotation(getDisplayRotation(90));
matrix.clear();
const autoRotation = new AutoRotation(matrix).start();

const base = new Base();
base.register(new Advent()).register(new Moon()).register(new Sun()).cycle();

function shutdown() {
  base.stopCycle();
  autoRotation.stop();
  matrix.clear();
  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
console.log("Sun clock, Moon and Advent are running on the Sense HAT. Press Ctrl+C to stop.");
