import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { WalkMap } from '../src/sim/walk.ts';
import { birthdayAt, cake, GestureLatch } from '../src/birthday/rules.ts';

test('birthday follows Shanghai midnight, dawn and dusk every year, independent of device timezone', () => {
  for (const year of [2026, 2028]) {
    for (const [when, expected] of [
      ['20T15:59:59', null], ['20T16:00:00','night'], ['20T21:59:59','night'],
      ['20T22:00:00','day'], ['21T09:59:59','day'], ['21T10:00:00','night'],
      ['21T15:59:59','night'], ['21T16:00:00', null],
    ]) assert.equal(birthdayAt(new Date(year + '-12-' + when + 'Z'), null), expected);
  }
});

test('previews accept only day and night and do not change the calendar', () => {
  const ordinary = new Date('2026-03-21T11:00:00Z');
  for (const preview of ['day','night']) assert.equal(birthdayAt(ordinary, preview), preview);
  for (const preview of ['', 'true', 'today', null]) assert.equal(birthdayAt(ordinary, preview), null);
});

test('gesture latch ignores noise, holds once and resets after release or a change', () => {
  const latch = new GestureLatch();
  assert.equal(latch.read('Victory', .9, 0), null);
  assert.equal(latch.read('Victory', .2, 150), null);
  assert.equal(latch.read('Victory', .9, 300), null);
  assert.equal(latch.read('Victory', .9, 420), null);
  assert.equal(latch.read('Victory', .9, 540), 'heart');
  assert.equal(latch.read('Victory', .95, 780), null);
  assert.equal(latch.read('None', 1, 900), null);
  assert.equal(latch.read('Victory', .95, 1000), null);
  for (const [label, effect, t] of [['Open_Palm','bloom',1200],['Closed_Fist','meteor',1800]]) {
    assert.equal(latch.read(label, .87, t), null);
    assert.equal(latch.read(label, .87, t+120), null);
    assert.equal(latch.read(label, .87, t+240), effect);
  }
  latch.read('None', 0, 2400);
  latch.read('Closed_Fist', .95, 2850);
  latch.read('Closed_Fist', .95, 2970);
  assert.equal(latch.read('Closed_Fist', .95, 3090), 'meteor');
});

test('low frame rates still allow intentional holds without retriggering', () => {
  const latch = new GestureLatch();
  assert.equal(latch.read('Open_Palm', .98, 10), null);
  assert.equal(latch.read('Open_Palm', .98, 710), 'bloom');
  assert.equal(latch.read('Open_Palm', .98, 1410), null);
  assert.equal(latch.read('Closed_Fist', .95, 2310), null);
  assert.equal(latch.read('Closed_Fist', .95, 3210), 'meteor');
});

test('the cake blocks its footprint but leaves both sides of the gate and the pier accessible', () => {
  const map = new WalkMap([cake]);
  assert.equal(map.open(cake.x, cake.z), false);
  for (const x of [4.44, 5.56]) {
    for (const [tx, tz] of [[5,35.7],[4.06,37.2],[8,50],[19,30]]) {
      const path = map.route(new Vector3(x, 0, 36.35), new Vector3(tx, 0, tz));
      assert.ok(path, [x,tx,tz].join(' '));
    }
  }
});

test('the cake performance comes before the sky, and the gaze precedes the last hug', async () => {
  const { birthdayFrame } = await import('../src/birthday/ceremony.ts');
  const stage = (age, finale=-Infinity, still=false)=>birthdayFrame(age,finale,still);
  assert.equal(stage(.92).action,'surprise');
  assert.equal(stage(2.6).action,'gift');
  assert.equal(stage(2.6).reveal,1);
  assert.equal(stage(4.3).action,'wish');
  assert.equal(stage(4.3).prayer,1);
  assert.equal(stage(4.3).lift,0);
  assert.equal(stage(5.7).action,'blow');
  assert.ok(stage(5.7).lift>0);
  assert.equal(stage(9).sky,1);
  assert.equal(stage(10,1).action,'reunion');
  assert.equal(stage(12,3.4).hug,1);
  assert.equal(stage(0,-Infinity,true).sky,1);
  assert.equal(stage(0,.1,true).hug,1);
  assert.equal(stage(30).hug,0);
});
