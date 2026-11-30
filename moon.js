"use strict";

const Celestial = require("./celestial.js");

class Moon extends Celestial {
  setup() {
    super.setup();
    this.skipWithoutData = true;
  }

  static parseData(data) {
    // Current responses use a number; older 3.0 examples used { value: degrees }.
    const phase = typeof data?.moonphase === "number" ? data.moonphase : data?.moonphase?.value;
    if (data?.body !== "Moon" || !Number.isFinite(phase) || phase < 0 || phase > 360 ||
      !["moonrise", "moonset", "high_moon", "low_moon"].every(name =>
        Object.hasOwn(data, name) &&
        (data[name]?.time == null || Number.isFinite(Date.parse(data[name].time))))) {
      throw new Error("Unexpected MET Norway moon response");
    }
    return { ...data, moonphase: phase };
  }

  getIcon() {
    return [100, 100, 100];
  }

  getPixels(date = new Date()) {
    if (!this.hasFreshData(date)) return Array.from({ length: 64 }, () => [0, 0, 0]);
    const phase = this.data.moonphase * Math.PI / 180;
    // Project a sphere lit from the right when waxing and the left when waning.
    return Array.from({ length: 64 }, (_, index) => {
      const x = (index % 8 - 3.5) / 4;
      const y = (Math.floor(index / 8) - 3.5) / 4;
      const radiusSquared = x*x + y*y;
      if (radiusSquared > 1) return [0, 0, 0];
      const z = Math.sqrt(1 - radiusSquared);
      const illuminated = x * Math.sin(phase) - z * Math.cos(phase) > 1e-10;
      // Values below 48 disappear under the Sense HAT default gamma curve.
      const brightness = illuminated ? 128 + Math.round((Math.random() - 0.5) * 8)
        : radiusSquared > 0.65 ? 64 : 0;
      return [brightness, brightness, brightness];
    });
  }
}

Moon.BODY = "moon";
module.exports = Moon;
