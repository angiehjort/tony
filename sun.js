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
const CLOCKFACE = `
   O, H9,H10,H11,H12,H13,H14,  O,
  H8,  O,M24,M28,M32,M36,  O,H15,
  H7,M20,  O,  O,  O,  O,M40,H16,
  H6,M16,  O,S15,S30,  O,M44,H17,
  H5,M12,  O, S0,S45,  O,M48,H18,
  H4, M8,  O,  O,  O,  O,M52,H19,
  H3,  O, M4, M0,M60,M56,  O,H20,
   O, H2, H1, H0,H23,H22,H21,  O
`.split(",").map(value => value.trim());

class Sun extends App {
  setup() {
    this.screentime = 60000;
    this.data = null;
    this.dataKey = null;
    this.pending = null;
    this.retryAfter = 0;
    this.cacheFile = path.join(__dirname, ".cache", "sun.json");
    try {
      const cache = JSON.parse(fs.readFileSync(this.cacheFile, "utf8"));
      this.data = Sun.parseData(cache.data);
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
    const local = Sun.getTime(date);
    const url = new URL("https://api.met.no/weatherapi/sunrise/3.0/sun");
    // MET Norway requires at most four decimal places in request coordinates.
    url.search = new URLSearchParams({
      lat: String(Math.trunc(STOCKHOLM.latitude * 10000) / 10000),
      lon: String(Math.trunc(STOCKHOLM.longitude * 10000) / 10000),
      date: local.date, offset: local.offset
    });
    return { key: `${local.date}|${local.offset}`, url };
  }

  static parseData(data) {
    if (data?.body !== "Sun" || !["sunrise", "sunset", "solarnoon", "solarmidnight"]
      .every(name => Object.hasOwn(data, name) &&
        (data[name]?.time == null || Number.isFinite(Date.parse(data[name].time))))) {
      throw new Error("Unexpected MET Norway sunrise response");
    }
    return data;
  }

  async service(now = new Date()) {
    const context = Sun.getRequestContext(now);
    if (this.dataKey === context.key || Date.now() < this.retryAfter) return;
    if (this.pending) return this.pending;
    this.pending = (async () => {
      try {
        const response = await fetch(context.url, {
          headers: { "User-Agent": "Tony/1.0 (https://github.com/angiehjort/tony)" },
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error(`MET Norway HTTP ${response.status}`);
        this.data = Sun.parseData((await response.json()).properties);
        this.dataKey = context.key;
        try {
          fs.mkdirSync(path.dirname(this.cacheFile), { recursive: true });
          fs.writeFileSync(this.cacheFile, JSON.stringify({ key: this.dataKey, data: this.data }));
        } catch (error) {
          console.warn("Could not cache sun data:", error.message);
        }
        console.log(`Sun data for Stockholm ${context.key}:`, JSON.stringify(this.data));
      } catch (error) {
        // Keep the clock running offline, and avoid hammering the service on failure.
        this.retryAfter = Date.now() + 60000;
        console.warn("Could not update sun data:", error.message);
      } finally {
        this.pending = null;
      }
    })();
    return this.pending;
  }

  getIcon() {
    return [100, 100, 0];
  }

  getPixels(date = new Date()) {
    const now = Sun.getTime(date);
    const data = this.dataKey === `${now.date}|${now.offset}` ? this.data : null;
    const eventTime = name => {
      const value = data?.[name]?.time;
      return value ? Sun.getTime(new Date(value)) : null;
    };
    const sunrise = eventTime("sunrise");
    const sunset = eventTime("sunset");
    const noon = eventTime("solarnoon");
    const midnight = eventTime("solarmidnight");
    const minutes = time => time.hour * 60 + time.minute;
    const isDay = hour => {
      if (!sunrise || !sunset) return data?.solarnoon?.visible === true;
      const rise = minutes(sunrise), set = minutes(sunset), value = hour * 60;
      return rise <= set ? value >= rise && value < set : value >= rise || value < set;
    };

    return CLOCKFACE.map(pixel => {
      const random = Math.round((Math.random() - 0.5) * 40);
      const value = Number(pixel.slice(1));
      if (pixel === "O") return [0, 0, 0];
      if (pixel.startsWith("H")) {
        if (value === now.hour) return [255, 255, 255];
        if ([sunrise, sunset, noon].some(event => event?.hour === value)) return [255, 100, 0];
        if (midnight?.hour === value) return [100, 0, 255];
        const brightness = value < now.hour ? 150 + random : 50;
        return isDay(value) ? [brightness, brightness, 0] : [0, 0, brightness];
      }
      const elapsed = pixel.startsWith("M") ? value < now.minute : value < now.second;
      return elapsed ? [224 + random, 224 + random, 0] : [50, 50, 0];
    });
  }

  async render() {
    await this.service();
    const draw = () => {
      const now = new Date();
      const { hour } = Sun.getTime(now);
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

Sun.STOCKHOLM = STOCKHOLM;
module.exports = Sun;
