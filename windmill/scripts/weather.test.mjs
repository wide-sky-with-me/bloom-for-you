import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localForecastURL, readWeather, skyFor } from '../src/world/weather.ts';

const time = 1797412500;
const sample = { time, temperature_2m: 8.2, is_day: 1, precipitation: 0, weather_code: 2,
  cloud_cover: 65, wind_speed_10m: 4, wind_direction_10m: 270, visibility: 15660 };
const weather = overrides => readWeather({current: {...sample, ...overrides}}, time*1000);

test('Open-Meteo receives only tenths of a degree and current weather fields', () => {
  const url = localForecastURL({latitude: 52.5192, longitude: -13.4083, altitude: 12});
  assert.equal(url.origin, 'https://api.open-meteo.com');
  assert.equal(url.searchParams.get('latitude'), '52.5');
  assert.equal(url.searchParams.get('longitude'), '-13.4');
  assert.equal(url.searchParams.has('altitude'), false);
  assert.equal(url.searchParams.get('wind_speed_unit'), 'ms');
  assert.equal(url.searchParams.get('timeformat'), 'unixtime');
  assert.throws(()=>localForecastURL({latitude: 91, longitude: 2}));
  assert.throws(()=>localForecastURL({latitude: 0, longitude: NaN}));
});

test('WMO codes drive weather, while nighttime and wind direction are independent', () => {
  for (const [kind,codes] of Object.entries({clear:[0,1],cloudy:[2,3],mist:[45,48],rain:[51,55,56,63,67,80,82],snow:[71,75,77,85,86],storm:[95,96,99]})) {
    for (const weather_code of codes) assert.equal(weather({weather_code}).kind, kind);
  }
  const dark = weather({is_day:0});
  assert.equal(dark.day, false);
  assert.equal(dark.temperature, 8.2);
  const sky = skyFor(dark.kind, dark);
  assert.ok(sky.windX > 3.9 && Math.abs(sky.windZ)<.001);
  assert.ok(skyFor('rain',weather({weather_code:63,precipitation:2})).rain > skyFor('rain',weather({weather_code:51})).rain);
  assert.ok(skyFor('cloudy',weather({visibility:500})).fog > sky.fog);
  assert.ok(skyFor('storm').overcast > skyFor('cloudy').overcast);
  assert.equal(skyFor('snow').rain, 0);
});

test('missing, stale, malformed and unsupported data do not change the scene', () => {
  for (const invalid of [null, {}, {current:null}]) assert.throws(()=>readWeather(invalid));
  for (const invalid of [{time:time-7200},{time:time+3600},{weather_code:4},{is_day:2},{wind_speed_10m:null},
    {visibility:-1},{cloud_cover:112},{temperature_2m:'22'},{wind_direction_10m:NaN},{precipitation:-1}]) {
    assert.throws(()=>weather(invalid));
  }
});

import { weatherSync } from '../src/world/weatherSync.ts';

test('sync is opt in, does not overlap and ignores a location granted after switching to manual', async()=>{
  const position = Promise.withResolvers();
  let locations=0, requests=0;
  const changes=[];
  const sync=weatherSync(value=>changes.push(value.state), async()=>{locations++;return position.promise}, async()=>{requests++});
  assert.equal(locations,0);
  const started=sync.start();
  await sync.refresh();
  assert.equal(locations,1);
  sync.stop();
  position.resolve(new URL('https://example.org'));
  await started;
  assert.equal(requests,0);
  assert.deepEqual(changes,['loading','manual']);
});

test('switching off aborts a pending request, a later success cannot override a newer reading', async()=>{
  const delayed=Promise.withResolvers();
  const changes=[];
  let signal;
  const sync=weatherSync(value=>changes.push(value.state), async()=>new URL('https://example.org'), async(_,s)=>{
    if (!signal) { signal=s; return delayed.promise; }
    return weather({});
  });
  const first=sync.start();
  await Promise.resolve();
  sync.stop();
  assert.equal(signal.aborted,true);
  await sync.start();
  delayed.resolve(weather({is_day:0}));
  await first;
  await sync.refresh();
  assert.deepEqual(changes,['loading','manual','loading','live']);
  sync.stop();
});

test('a denied location or unavailable service can be retried explicitly',async()=>{
  const changes=[];
  let tries=0;
  const sync=weatherSync(value=>changes.push(value.state),async()=>{
    if(!tries++) throw new Error('no position');
    return new URL('https://example.org');
  },async()=>{throw new Error('offline')});
  await sync.start();
  await sync.refresh();
  await sync.start();
  assert.deepEqual(changes,['loading','error','loading','error']);
});

test('a fresh position is acquired on the next 15-minute update, never after stop',async t=>{
  let now = time*1000;
  t.mock.method(Date,'now',()=>now);
  const observed=[];
  const sync=weatherSync(()=>{},async()=>localForecastURL({latitude:52.5,longitude:13.41+observed.length*.1}),async url=>{
    observed.push(url.searchParams.get('longitude'));
    return weather({});
  });
  await sync.start();
  now+=899999;
  await sync.refresh();
  assert.deepEqual(observed,['13.4']);
  now++;
  await sync.refresh();
  assert.deepEqual(observed,['13.4','13.5']);
  sync.stop();
  now+=900000;
  await sync.refresh();
  assert.deepEqual(observed,['13.4','13.5']);
});
