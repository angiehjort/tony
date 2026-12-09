"use strict";

const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const run = promisify(execFile);
const USER_AGENT = "Tony/1.0 (https://github.com/angiehjort/tony)";

async function isClockSynchronized(signal) {
  const { stdout } = await run("timedatectl", ["show", "--property=NTPSynchronized", "--value"],
    { timeout: 5000, signal });
  return stdout.trim() === "yes";
}

async function checkInternet(signal) {
  const timeout = AbortSignal.timeout(10000);
  const response = await fetch("https://api.met.no/weatherapi/sunrise/3.0/status", {
    headers: { "User-Agent": USER_AGENT },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`MET Norway connectivity check returned HTTP ${response.status}`);
}

async function waitForStartup({ apps, signal, checkClock = isClockSynchronized,
  probeInternet = checkInternet, retryMs = 30000,
  wait = ms => delay(ms, undefined, { signal }), log = console }) {
  while (true) {
    signal?.throwIfAborted();
    try {
      if (!await checkClock(signal)) throw new Error("waiting for NTP clock synchronization");
      // Probe even with a current disk cache: cold starts explicitly require internet.
      await probeInternet(signal);
      await Promise.all(apps.map(app => app.service()));
      if (!apps.every(app => app.hasFreshData())) throw new Error("waiting for current Sun and Moon data");
      signal?.throwIfAborted();
      log.info("Startup ready: internet available, clock synchronized, Sun and Moon data current.");
      return;
    } catch (error) {
      signal?.throwIfAborted();
      log.warn("Display startup paused:", error.message);
      await wait(retryMs);
    }
  }
}

module.exports = { USER_AGENT, isClockSynchronized, checkInternet, waitForStartup };
