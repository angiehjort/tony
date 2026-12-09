'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Sun = require('../sun.js');

const winter = new Date('2026-11-30T10:15:30Z');
const fixture = {
  body: 'Sun',
  sunrise: { time: '2026-11-30T08:15+01:00' },
  sunset: { time: '2026-11-30T14:57+01:00' },
  solarnoon: { time: '2026-11-30T11:36+01:00', visible: true },
  solarmidnight: { time: '2026-11-29T23:36+01:00', visible: false }
};
function createSun(t) {
  const sun = new Sun();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tony-sun-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  sun.cacheFile = path.join(directory, 'sun.json');
  sun.data = null;
  sun.dataKey = null;
  return sun;
}

test('Stockholm date and offset ignore the host time zone', () => {
  assert.deepEqual(Sun.STOCKHOLM, {
    latitude: 59.325311, longitude: 18.079048, timeZone: 'Europe/Stockholm'
  });
  assert.equal(Sun.getTime(winter).hour, 11);
  assert.equal(Sun.getTime(winter).offset, '+01:00');
  assert.equal(Sun.getTime(new Date('2026-06-30T10:15:30Z')).hour, 12);
  assert.equal(Sun.getTime(new Date('2026-06-30T10:15:30Z')).offset, '+02:00');
  assert.equal(Sun.getTime(new Date('2026-11-29T23:30:00Z')).date, '2026-11-30');
});

test('Stockholm switches at the precise spring and autumn DST boundaries', () => {
  for (const [iso, hour, minute, offset] of [
    ['2026-03-29T00:59:00Z', 1, 59, '+01:00'],
    ['2026-03-29T01:00:00Z', 3, 0, '+02:00'],
    ['2026-10-25T00:59:00Z', 2, 59, '+02:00'],
    ['2026-10-25T01:00:00Z', 2, 0, '+01:00']
  ]) {
    const actual = Sun.getTime(new Date(iso));
    assert.deepEqual([actual.hour, actual.minute, actual.offset], [hour, minute, offset]);
  }
});

test('Sunrise 3.0 request uses Stockholm date, encoded offset, and four decimal coordinates', () => {
  const { key, url } = Sun.getRequestContext(winter);
  assert.equal(url.pathname, '/weatherapi/sunrise/3.0/sun');
  assert.equal(url.searchParams.get('lat'), '59.3253');
  assert.equal(url.searchParams.get('lon'), '18.079');
  assert.equal(url.searchParams.get('date'), '2026-11-30');
  assert.equal(url.searchParams.get('offset'), '+01:00');
  assert.ok(url.href.includes('offset=%2B01%3A00'));
  assert.equal(key, '2026-11-30|+01:00');
});

test('frames update the current hour and retain cached solar events across midnight', t => {
  const sun = createSun(t);
  sun.data = fixture;
  sun.dataKey = Sun.getRequestContext(winter).key;
  const morning = sun.getPixels(new Date('2026-11-30T09:15:30Z'));
  const afternoon = sun.getPixels(new Date('2026-11-30T15:15:30Z'));
  for (const frame of [morning, afternoon]) {
    assert.equal(frame.length, 64);
    for (const pixel of frame) {
      assert.equal(pixel.length, 3);
      assert.ok(pixel.every(value => Number.isInteger(value) && value >= 0 && value <= 255));
    }
  }
  assert.deepEqual(morning[61], [255, 255, 255]); // H10
  assert.deepEqual(afternoon[40], [255, 255, 255]); // H16
  assert.deepEqual(morning[48], [0, 0, 50]); // H15 is after sunset
  assert.deepEqual(morning[59], [50, 50, 0]); // H12 is daylight
  assert.deepEqual(morning[55], [255, 100, 0]); // H8 marks sunrise
  const nextDay = sun.getPixels(new Date('2026-12-01T09:15:30Z'));
  assert.deepEqual(nextDay[55], [255, 100, 0]); // Last known sunrise survives an outage
});

test('service caches daily data, refreshes next day, and backs off after failure', async t => {
  const sun = createSun(t);
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  let calls = 0;
  global.fetch = async (url, options) => {
    calls++;
    assert.ok(options.headers['User-Agent'].includes('github.com/angiehjort/tony'));
    return { ok: true, json: async () => ({ properties: fixture }) };
  };
  await Promise.all([sun.service(winter), sun.service(winter)]);
  await sun.service(winter);
  assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(sun.cacheFile)).data, fixture);
  await sun.service(new Date('2026-12-01T10:15:30Z'));
  assert.equal(calls, 2);
  global.fetch = async () => { calls++; return { ok: false, status: 503 }; };
  const tomorrow = new Date('2026-12-02T10:15:30Z');
  await sun.service(tomorrow);
  await sun.service(tomorrow);
  assert.equal(calls, 3);
  assert.ok(sun.retryAfter > performance.now());
  assert.equal(sun.getPixels(tomorrow).length, 64);
});

test('null solar events are accepted; malformed API data is rejected', t => {
  assert.throws(() => Sun.parseData({}), /Unexpected/);
  assert.throws(() => Sun.parseData({ ...fixture, sunrise: { time: 'broken' } }), /Unexpected/);
  const sun = createSun(t);
  sun.data = Sun.parseData({ ...fixture, sunrise: null, sunset: null, solarmidnight: null });
  sun.dataKey = Sun.getRequestContext(winter).key;
  assert.equal(sun.getPixels(winter).length, 64);
});
