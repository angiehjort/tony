'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { waitForStartup, checkInternet } = require('../network');
const Sun = require('../sun');
const Moon = require('../moon');
const Advent = require('../advent');
const matrix = require('sense-hat-led');

const date = new Date('2026-12-09T12:00:00Z');
const nextDay = new Date('2026-12-10T12:00:00Z');
const sunData = {
  body: 'Sun', sunrise: {time:'2026-12-09T08:30+01:00'}, sunset:{time:'2026-12-09T14:50+01:00'},
  solarnoon: {time:'2026-12-09T11:40+01:00',visible:true}, solarmidnight: null
};
const moonData = { body:'Moon', moonrise:null, moonset:null, high_moon:null, low_moon:null, moonphase:253.36 };
const quiet = { info() {}, warn() {} };
function isolated(t, App, data) {
  const app = new App();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'tony-network-test-'));
  t.after(() => fs.rmSync(directory,{recursive:true,force:true}));
  app.cacheFile = path.join(directory,'cache.json');
  app.data = data;
  app.dataKey = App.getRequestContext(date).key;
  return app;
}

test('cold start waits for synchronized time, internet and both current API datasets', async () => {
  let clockChecks=0, probes=0, rounds=0, fresh=false, completed=false;
  const waits=[];
  const sun = {service:async()=>{},hasFreshData:()=>true};
  const moon = {service:async()=>{fresh=++rounds>=2;},hasFreshData:()=>fresh};
  await waitForStartup({apps:[sun,moon],log:quiet,
    checkClock:async()=>++clockChecks>1,
    probeInternet:async()=>{if(++probes===1) throw new Error('offline');},
    wait:async ms=>{assert.equal(completed,false);waits.push(ms);}
  });
  completed=true;
  assert.equal(clockChecks,4);
  assert.equal(probes,3);
  assert.equal(rounds,2);
  assert.deepEqual(waits,[30000,30000,30000]);
});

test('even a fresh disk cache cannot bypass the cold-start internet requirement', async () => {
  const controller = new AbortController();
  let requested=0;
  const app={service:async()=>{requested++;},hasFreshData:()=>true};
  await assert.rejects(waitForStartup({apps:[app],signal:controller.signal,log:quiet,
    checkClock:async()=>true,
    probeInternet:async()=>{throw new Error('DNS unavailable');},
    wait:async()=>controller.abort()
  }),{name:'AbortError'});
  assert.equal(requested,0);
});

test('connectivity probe rejects HTTP errors and uses HTTPS with identification', async t => {
  const original=global.fetch;
  t.after(()=>{global.fetch=original;});
  let cancelled=0;
  global.fetch=async(url,options)=>{
    assert.equal(url,'https://api.met.no/weatherapi/sunrise/3.0/status');
    assert.ok(options.headers['User-Agent'].includes('Tony/'));
    assert.ok(options.signal);
    return {ok:false,status:503,body:{cancel:async()=>{cancelled++;}}};
  };
  await assert.rejects(checkInternet(),/HTTP 503/);
  assert.equal(cancelled,1);
});

test('offline data survives midnight, then both apps update on recovery without losing old cache on errors', async t => {
  const sun=isolated(t,Sun,sunData), moon=isolated(t,Moon,moonData);
  const original=global.fetch;
  t.after(()=>{global.fetch=original;});
  global.fetch=async()=>{throw new Error('DNS lookup failed');};
  for(const app of [sun,moon]) assert.equal(await app.service(nextDay),false);
  assert.equal(sun.hasFreshData(nextDay),false);
  assert.equal(moon.hasFreshData(nextDay),false);
  assert.deepEqual(sun.getPixels(nextDay)[55],[255,100,0]);
  assert.ok(moon.getPixels(nextDay).some(pixel=>pixel[0]>80));
  assert.equal(moon.data.moonphase,253.36);
  global.fetch=async()=>({ok:true,json:async()=>{throw new SyntaxError('truncated JSON');}});
  for(const app of [sun,moon]) {
    app.retryAfter=0;
    assert.equal(await app.service(nextDay),false);
  }
  assert.equal(moon.data.moonphase,253.36);
  const updatedSun={...sunData,sunrise:{time:'2026-12-10T09:00+01:00'}};
  const updatedMoon={...moonData,moonphase:270};
  global.fetch=async url=>({ok:true,json:async()=>({properties:url.pathname.endsWith('/sun')?updatedSun:updatedMoon})});
  for(const app of [sun,moon]) {
    app.retryAfter=0;
    assert.equal(await app.service(nextDay),true);
    assert.equal(app.hasFreshData(nextDay),true);
    assert.deepEqual(JSON.parse(fs.readFileSync(app.cacheFile)).data,app.data);
    assert.equal(fs.existsSync(app.cacheFile+'.tmp'),false);
  }
  assert.equal(moon.data.moonphase,270);
  assert.equal(sun.data.sunrise.time,'2026-12-10T09:00+01:00');
});

test('request timeouts and Retry-After preserve the data and schedule a retry', async t => {
  const sun=isolated(t,Sun,sunData);
  const original=global.fetch;
  t.after(()=>{global.fetch=original;});
  sun.requestTimeoutMs=10;
  global.fetch=(url,options)=>new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
  });
  // Keep the test alive while AbortSignal's unreferenced timeout fires.
  const keepAlive=setTimeout(()=>{},1000);
  try { assert.equal(await sun.service(nextDay),false); } finally {clearTimeout(keepAlive);}
  assert.equal(sun.data,sunData);
  assert.ok(sun.retryAfter>performance.now());
  sun.retryAfter=0;
  global.fetch=async()=>({ok:false,status:429,headers:{get:()=> '120'}});
  const before=performance.now();
  assert.equal(await sun.service(nextDay),false);
  assert.ok(sun.retryAfter>=before+120000);
});

for(const App of [Sun,Moon,Advent]) {
  test(`${App.name} displays for exactly 60 seconds even if refresh never finishes`, async t => {
    const app = new App();
    app.service=()=>new Promise(()=>{});
    const oldPixels=matrix.setPixels;
    const oldSyncPixels=matrix.sync.setPixels;
    const light=Object.getOwnPropertyDescriptor(matrix.sync,'lowLight');
    matrix.setPixels=matrix.sync.setPixels=()=>{};
    Object.defineProperty(matrix.sync,'lowLight',{configurable:true,writable:true,value:false});
    t.after(()=>{
      matrix.setPixels=oldPixels;
      matrix.sync.setPixels=oldSyncPixels;
      Object.defineProperty(matrix.sync,'lowLight',light);
    });
    if(App===Moon) app.data=moonData;
    assert.equal(app.screentime,60000);
    t.mock.timers.enable({apis:['setTimeout','setInterval']});
    let completed=false;
    const rendering=app.render().then(()=>{completed=true;});
    t.mock.timers.tick(59999);
    await Promise.resolve();
    assert.equal(completed,false);
    t.mock.timers.tick(1);
    await rendering;
    assert.equal(completed,true);
  });
}
