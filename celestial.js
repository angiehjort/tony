"use strict";

const matrix = require("sense-hat-led").sync;
const fs = require("node:fs");
const path = require("node:path");
const App = require("./app.js");

const STOCKHOLM = Object.freeze({
  latitude: 59.325311,
  longitude: 18.079048,
  timeZone: "Europe/Stockholm"
});
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: STOCKHOLM.timeZone,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  timeZoneName: "longOffset"
});
class Celestial extends App {
  setup() {
    this.screentime = 60000;
    this.data = null;
    this.dataKey = null;
    this.pending = null;
    this.retryAfter = 0;
    this.cacheFile = path.join(__dirname, ".cache", `${this.constructor.BODY}.json`);
    try {
      const cache = JSON.parse(fs.readFileSync(this.cacheFile, "utf8"));
      this.data = this.constructor.parseData(cache.data);
      this.dataKey = cache.key;
    } catch (error) {
      // A missing or invalid cache is replaced after the next successful request.
    }
  }

  static getTime(date = new Date()) {
    const parts = Object.fromEntries(timeFormatter.formatToParts(date)
      .filter(part => part.type !== "literal").map(part => [part.type, part.value]));
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second),
      offset: parts.timeZoneName.replace("GMT", "") || "+00:00"
    };
  }

  static getRequestContext(date = new Date()) {
    const local = this.getTime(date);
    const url = new URL(`https://api.met.no/weatherapi/sunrise/3.0/${this.BODY}`);
    // MET Norway requires at most four decimal places in request coordinates.
    url.search = new URLSearchParams({
      lat: String(Math.trunc(STOCKHOLM.latitude * 10000) / 10000),
      lon: String(Math.trunc(STOCKHOLM.longitude * 10000) / 10000),
      date: local.date, offset: local.offset
    });
    return { key: `${local.date}|${local.offset}`, url };
  }

  async service(now = new Date()) {
    const context = this.constructor.getRequestContext(now);
    if (this.dataKey === context.key || Date.now() < this.retryAfter) return;
    if (this.pending) return this.pending;
    this.pending = (async () => {
      try {
        const response = await fetch(context.url, {
          headers: { "User-Agent": "Tony/1.0 (https://github.com/angiehjort/tony)" },
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error(`MET Norway HTTP ${response.status}`);
        this.data = this.constructor.parseData((await response.json()).properties);
        this.dataKey = context.key;
        try {
          fs.mkdirSync(path.dirname(this.cacheFile), { recursive: true });
          fs.writeFileSync(this.cacheFile, JSON.stringify({ key: this.dataKey, data: this.data }));
        } catch (error) {
          console.warn(`Could not cache ${this.constructor.BODY} data:`, error.message);
        }
        console.log(`${this.constructor.BODY} data for Stockholm ${context.key}:`, JSON.stringify(this.data));
      } catch (error) {
        // Keep the clock running offline, and avoid hammering the service on failure.
        this.retryAfter = Date.now() + 60000;
        console.warn(`Could not update ${this.constructor.BODY} data:`, error.message);
      } finally {
        this.pending = null;
      }
    })();
    return this.pending;
  }

  hasFreshData(date = new Date()) {
    return this.data !== null && this.dataKey === this.constructor.getRequestContext(date).key;
  }

  async render() {
    await this.service();
    if (this.skipWithoutData && !this.hasFreshData()) return;
    const draw = () => {
      const now = new Date();
      const { hour } = this.constructor.getTime(now);
      matrix.lowLight = hour < 6 || hour >= 23;
      matrix.setPixels(this.getPixels(now));
    };
    draw();
    return new Promise((resolve, reject) => {
      const interval = setInterval(() => {
        try { draw(); } catch (error) {
          clearInterval(interval);
          clearTimeout(timeout);
          reject(error);
        }
      }, 50);
      const timeout = setTimeout(() => { clearInterval(interval); resolve(); }, this.screentime);
    });
  }
}

Celestial.STOCKHOLM = STOCKHOLM;
module.exports = Celestial;
