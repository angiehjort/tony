"use strict";

const { performance } = require("node:perf_hooks");

// This driver maps positive 90 degrees counterclockwise in framebuffer coordinates.
const getDisplayRotation = rotation => (rotation + 90) % 360;

const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

class OrientationFilter {
  constructor(rotation = 90, settleMs = 350) {
    this.rotation = rotation;
    this.settleMs = settleMs;
    this.reset();
  }

  reset() {
    this.candidate = null;
    this.since = 0;
  }

  static getRotation(sample) {
    if (!vector(sample?.accel)) return null;
    if (sample.gyro !== undefined && (!vector(sample.gyro) || Math.hypot(...sample.gyro) > 1.2)) return null;
    const [x, y, z] = sample.accel;
    const gravity = Math.hypot(x, y, z);
    const ax = Math.abs(x), ay = Math.abs(y);
    // Ignore shaking/free fall, flat placement, and ambiguous diagonal angles.
    if (gravity < 0.75 || gravity > 1.25 || Math.hypot(x, y) < 0.55 ||
      Math.max(ax, ay) < Math.abs(z) || Math.abs(ax - ay) < 0.15) return null;
    // Raspberry Pi's documented Sense HAT gravity-to-display mapping.
    return ax > ay ? (x > 0 ? 0 : 180) : (y > 0 ? 90 : 270);
  }

  update(sample, now = performance.now()) {
    const rotation = OrientationFilter.getRotation(sample);
    if (rotation === null || rotation === this.rotation) {
      this.reset();
      return null;
    }
    if (rotation !== this.candidate) {
      this.candidate = rotation;
      this.since = now;
      return null;
    }
    if (now - this.since < this.settleMs) return null;
    this.rotation = rotation;
    this.reset();
    return rotation;
  }
}

class AutoRotation {
  constructor(matrix, options = {}) {
    this.matrix = matrix;
    this.filter = new OrientationFilter(options.initialRotation ?? 90);
    this.createSensor = options.createSensor ?? (() => new (require("node-sense-hat").Imu.IMU)());
    this.log = options.log ?? console;
    this.running = false;
    this.sensor = null;
    this.timer = null;
    this.retryAfter = 0;
    this.lastSample = null;
  }

  start() {
    if (this.running) return this;
    this.running = true;
    this.read();
    this.timer = setInterval(() => this.read(), 50);
    this.timer.unref();
    return this;
  }

  read() {
    if (!this.running || performance.now() < this.retryAfter) return;
    try {
      if (!this.sensor) {
        this.sensor = this.createSensor();
        this.filter.reset();
      }
      // Unlike the async binding, this returns undefined when no fresh data is ready.
      const data = this.sensor.getValueSync();
      if (!data) return;
      const accel = [data.accel?.x, data.accel?.y, data.accel?.z];
      const gyro = data.gyro ? [data.gyro.x, data.gyro.y, data.gyro.z] : undefined;
      if (!vector(accel)) return;
      this.lastSample = performance.now();
      const previous = this.filter.rotation;
      const rotation = this.filter.update({ accel, gyro });
      if (rotation !== null) {
        try {
          // Each app redraws at 20 fps. Avoid reading/redrawing an in-flight Advent frame.
          const displayRotation = getDisplayRotation(rotation);
          this.matrix.setRotation(displayRotation, false);
          this.log.info(`Screen rotation: ${displayRotation} degrees`);
        } catch (error) {
          this.filter.rotation = previous;
          this.log.warn("Could not rotate display:", error.message);
        }
      }
    } catch (error) {
      this.sensor = null;
      this.filter.reset();
      this.retryAfter = performance.now() + 30000;
      this.log.warn("Auto rotation unavailable; keeping the current rotation.", error.message);
    }
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;
    this.sensor = null;
    return this;
  }
}

module.exports = { AutoRotation, OrientationFilter, getDisplayRotation };
