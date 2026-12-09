'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Moon = require('../moon.js');
const Sun = require('../sun.js');

const now = new Date('2026-11-30T10:15:30Z');
const fixture = {
  body: 'Moon', moonrise: null, moonset: null, high_moon: null, low_moon: null,
  moonphase: 253.36
};
function createMoon(t, phase = 180) {
  const moon = new Moon();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tony-moon-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  moon.cacheFile = path.join(directory, 'moon.json');
  moon.data = Moon.parseData({ ...fixture, moonphase: phase });
  moon.dataKey = Moon.getRequestContext(now).key;
  return moon;
}
const lit = frame => frame.map(pixel => pixel[0] > 80);
const countLit = frame => lit(frame).filter(Boolean).length;
function mirror(frame) {
  return frame.map((_, index) => frame[Math.floor(index / 8) * 8 + 7 - index % 8]);
}

test('Moon shares Stockholm location and DST handling, with its own endpoint', () => {
  assert.equal(Moon.STOCKHOLM, Sun.STOCKHOLM);
  for (const [date, offset] of [
    ['2026-03-29T00:59:00Z', '+01:00'], ['2026-03-29T01:00:00Z', '+02:00'],
    ['2026-10-25T00:59:00Z', '+02:00'], ['2026-10-25T01:00:00Z', '+01:00']
  ]) {
    const { url } = Moon.getRequestContext(new Date(date));
    assert.equal(url.pathname, '/weatherapi/sunrise/3.0/moon');
    assert.equal(url.searchParams.get('offset'), offset);
    assert.equal(url.searchParams.get('lat'), '59.3253');
    assert.equal(url.searchParams.get('lon'), '18.079');
  }
});

test('Moon accepts degree phases and nullable events, and rejects invalid responses', () => {
  assert.equal(Moon.parseData(fixture).moonphase, 253.36);
  assert.equal(Moon.parseData({ ...fixture, moonphase: { value: 90 } }).moonphase, 90);
  for (const phase of [null, undefined, NaN, '180', -1, 361]) {
    assert.throws(() => Moon.parseData({ ...fixture, moonphase: phase }), /Unexpected/);
  }
  assert.throws(() => Moon.parseData({ ...fixture, body: 'Sun' }), /Unexpected/);
  assert.throws(() => Moon.parseData({ ...fixture, moonrise: { time: 'invalid' } }), /Unexpected/);
});

test('new, quarter, and full moons render correctly, waxing right and waning left', t => {
  const moon = createMoon(t);
  const frame = phase => { moon.data.moonphase = phase; return moon.getPixels(now); };
  const full = frame(180);
  const firstQuarter = frame(90);
  const lastQuarter = frame(270);
  assert.equal(countLit(frame(0)), 0);
  assert.equal(countLit(frame(360)), 0);
  assert.ok(countLit(full) >= 48);
  assert.equal(countLit(firstQuarter), countLit(full) / 2);
  assert.equal(countLit(lastQuarter), countLit(full) / 2);
  for (let index = 0; index < 64; index++) {
    if (lit(firstQuarter)[index]) assert.ok(index % 8 >= 4);
    if (lit(lastQuarter)[index]) assert.ok(index % 8 < 4);
  }
  assert.deepEqual(lit(firstQuarter), lit(mirror(lastQuarter)));
  assert.ok(countLit(frame(45)) < countLit(firstQuarter));
  assert.ok(countLit(frame(135)) > countLit(firstQuarter));
  assert.deepEqual(lit(frame(45)), lit(mirror(frame(315))));
  for (let phase = 0; phase <= 360; phase += 5) {
    const pixels = frame(phase);
    assert.equal(pixels.length, 64);
    for (const pixel of pixels) {
      assert.equal(pixel.length, 3);
      assert.ok(pixel.every(value => Number.isInteger(value) && value >= 0 && value <= 255));
      assert.equal(pixel[0], pixel[1]);
      assert.equal(pixel[1], pixel[2]);
    }
    assert.deepEqual(pixels[0], [0, 0, 0]);
  }
});

test('Moon caches independently and fetches current GeoJSON properties once per day', async t => {
  const moon = createMoon(t);
  moon.data = null;
  moon.dataKey = null;
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  let calls = 0;
  global.fetch = async (url, options) => {
    calls++;
    assert.ok(url.pathname.endsWith('/moon'));
    assert.ok(options.headers['User-Agent'].includes('Tony/'));
    return { ok: true, json: async () => ({ properties: fixture }) };
  };
  await Promise.all([moon.service(now), moon.service(now)]);
  await moon.service(now);
  assert.equal(calls, 1);
  assert.equal(moon.hasFreshData(now), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(moon.cacheFile)).data, fixture);
  assert.equal(moon.hasFreshData(new Date('2026-12-01T10:00:00Z')), false);
});

test('Moon skips only when no cached data exists and backs off on failures', async t => {
  const moon = createMoon(t);
  moon.data = null;
  moon.dataKey = null;
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error('offline'); };
  await moon.render();
  await moon.service();
  await moon.render();
  assert.equal(calls, 1);
  assert.equal(countLit(moon.getPixels()), 0);
  assert.ok(moon.retryAfter > performance.now());
});

test('Moon pixels remain visible after RGB565 conversion and default gamma correction', t => {
  const moon = createMoon(t, 253.36);
  const gamma = [0,0,0,0,0,0,1,1,2,2,3,3,4,5,6,7,8,9,10,11,12,14,15,17,18,20,21,23,25,27,29,31];
  const frame = moon.getPixels(now);
  const illuminated = frame.filter(pixel => pixel[0] > 80);
  assert.ok(illuminated.length > 0);
  for (const pixel of illuminated) assert.ok(gamma[pixel[0] >> 3] >= 7);
  moon.data.moonphase = 0;
  assert.ok(moon.getPixels(now).some(pixel => gamma[pixel[0] >> 3] > 0),
    'The new moon outline must remain visible too');
});
