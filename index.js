"use strict";

const matrix = require("sense-hat-led").sync;
const Base = require("./base.js");
const Advent = require("./advent.js");

// Finish initialization before the first animation frame is written.
matrix.setRotation(90);
matrix.clear();

const base = new Base();
base.register(new Advent()).cycle();

function shutdown() {
  base.stopCycle();
  matrix.clear();
  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
console.log("Advent is running on the Sense HAT. Press Ctrl+C to stop.");
