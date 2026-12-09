"use strict";

const Celestial = require("./celestial.js");

// Rotate only the Sun clock by 180 degrees before the shared display rotation.
const CLOCKFACE = `
   O, H9,H10,H11,H12,H13,H14,  O,
  H8,  O,M24,M28,M32,M36,  O,H15,
  H7,M20,  O,  O,  O,  O,M40,H16,
  H6,M16,  O,S15,S30,  O,M44,H17,
  H5,M12,  O, S0,S45,  O,M48,H18,
  H4, M8,  O,  O,  O,  O,M52,H19,
  H3,  O, M4, M0,M60,M56,  O,H20,
   O, H2, H1, H0,H23,H22,H21,  O
`.split(",").map(value => value.trim()).reverse();

class Sun extends Celestial {
  static parseData(data) {
    if (data?.body !== "Sun" || !["sunrise", "sunset", "solarnoon", "solarmidnight"]
      .every(name => Object.hasOwn(data, name) &&
        (data[name]?.time == null || Number.isFinite(Date.parse(data[name].time))))) {
      throw new Error("Unexpected MET Norway sunrise response");
    }
    return data;
  }

  getIcon() {
    return [100, 100, 0];
  }

  getPixels(date = new Date()) {
    const now = Sun.getTime(date);
    const data = this.data; // Reuse the last known sun hours during an outage.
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

}

Sun.BODY = "sun";
module.exports = Sun;
