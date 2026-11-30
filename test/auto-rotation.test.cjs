'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AutoRotation, OrientationFilter } = require('../auto-rotation.js');

const sample = (x, y, z = 0, gyro = [0, 0, 0]) => ({ accel: [x, y, z], gyro });

test('gravity maps all four upright orientations to the documented LED rotations', () => {
  for (const [reading, rotation] of [
    [sample(1, 0), 0], [sample(0, 1), 90],
    [sample(-1, 0), 180], [sample(0, -1), 270]
  ]) assert.equal(OrientationFilter.getRotation(reading), rotation);
});

test('rotation requires a stable direction for 350 ms and only applies changes once', () => {
  const filter = new OrientationFilter(90);
  assert.equal(filter.update(sample(1, 0), 0), null);
  assert.equal(filter.update(sample(1, 0), 349), null);
  assert.equal(filter.update(sample(1, 0), 350), 0);
  assert.equal(filter.update(sample(1, 0), 1000), null);
  assert.equal(filter.rotation, 0);
  assert.equal(filter.update(sample(-1, 0), 1100), null);
  assert.equal(filter.update(sample(0, -1), 1300), null);
  assert.equal(filter.update(sample(0, -1), 1649), null);
  assert.equal(filter.update(sample(0, -1), 1650), 270);
});

test('flat placement, diagonals, shaking, fast spins and invalid data retain orientation', () => {
  const filter = new OrientationFilter(180);
  for (const reading of [
    sample(0, 0, 1), sample(0, 0, -1), sample(0.1, 0.1, 0.98),
    sample(0.7, 0.7), sample(0.72, 0.68), sample(0, 0, 0),
    sample(2, 0), sample(0.1, 0), sample(1, 0, 0, [0, 0, 2]),
    null, {}, { accel: [NaN, 0, 1] }, { accel: [1, 0] },
    { accel: [1, 0, 0], gyro: [Infinity, 0, 0] }
  ]) {
    assert.equal(filter.update(reading, 1000), null);
    assert.equal(filter.update(reading, 2000), null);
    assert.equal(filter.rotation, 180);
  }
});

test('ambiguous samples reset the settling delay rather than accumulating time', () => {
  const filter = new OrientationFilter(90);
  assert.equal(filter.update(sample(1, 0), 0), null);
  assert.equal(filter.update(sample(0.71, 0.71), 300), null);
  assert.equal(filter.update(sample(1, 0), 400), null);
  assert.equal(filter.update(sample(1, 0), 749), null);
  assert.equal(filter.update(sample(1, 0), 750), 0);
});

const quiet = { info() {}, warn() {} };
const reading = (x, y, z = 0) => ({ accel: { x, y, z }, gyro: { x: 0, y: 0, z: 0 } });

test('node-sense-hat readings rotate through the LED driver without redraw', t => {
  const rotations = [];
  let constructions = 0;
  let reads = 0;
  const auto = new AutoRotation({ setRotation: (...args) => rotations.push(args) }, {
    createSensor() {
      constructions++;
      return { getValueSync() { reads++; return reading(-1, 0); } };
    }, log: quiet
  });
  t.after(() => auto.stop());
  auto.filter.settleMs = 0;
  auto.start().start();
  auto.read();
  assert.equal(constructions, 1);
  assert.deepEqual(rotations, [[270, false]]);
  auto.read();
  assert.deepEqual(rotations, [[270, false]]);
  auto.stop();
  const before = reads;
  auto.read();
  assert.equal(reads, before);
  assert.equal(auto.timer, null);
  assert.equal(auto.sensor, null);
});

test('missing fresh samples and malformed sensor vectors do not trigger rotation', t => {
  let data;
  const auto = new AutoRotation({ setRotation() { assert.fail('Unexpected rotation'); } }, {
    createSensor: () => ({ getValueSync: () => data }), log: quiet
  });
  t.after(() => auto.stop());
  auto.start();
  assert.equal(auto.lastSample, null);
  data = { accel: { x: NaN, y: 0, z: 0 } };
  auto.read();
  assert.equal(auto.lastSample, null);
  data = reading(0, 0, 1);
  auto.read();
  assert.ok(auto.lastSample !== null);
  assert.equal(auto.filter.rotation, 90);
});

test('sensor initialization failures preserve rotation and back off before retrying', t => {
  let constructions = 0;
  const auto = new AutoRotation({ setRotation() { assert.fail('Unexpected rotation'); } }, {
    createSensor() { constructions++; throw new Error('Sensor unavailable'); }, log: quiet
  });
  t.after(() => auto.stop());
  auto.start();
  auto.read();
  assert.equal(constructions, 1);
  assert.equal(auto.filter.rotation, 90);
  assert.equal(auto.sensor, null);
  auto.retryAfter = 0;
  auto.read();
  assert.equal(constructions, 2);
});

test('sensor read failures discard the sensor and retain the last rotation', t => {
  const auto = new AutoRotation({ setRotation() { assert.fail('Unexpected rotation'); } }, {
    createSensor: () => ({ getValueSync() { throw new Error('I2C read failed'); } }), log: quiet
  });
  t.after(() => auto.stop());
  auto.start();
  assert.equal(auto.sensor, null);
  assert.ok(auto.retryAfter > 0);
  assert.equal(auto.filter.rotation, 90);
});

test('a driver failure preserves the previous orientation for the next attempt', t => {
  const auto = new AutoRotation({ setRotation() { throw new Error('driver failed'); } }, {
    createSensor: () => ({ getValueSync: () => reading(1, 0) }), log: quiet
  });
  t.after(() => auto.stop());
  auto.filter.settleMs = 0;
  auto.start();
  auto.read();
  assert.equal(auto.filter.rotation, 90);
});
