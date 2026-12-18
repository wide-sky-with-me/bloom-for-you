import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { RoomPair, floorOpen } from '../src/sim/room.ts';

const zero = new Vector3();
const near = (x, z) => new Vector3(x, 0, z);
function run(room, n, v = zero) {
  for (let f = 0; f < n; f++) {
    const last = room.people.map(p => p.position.clone());
    room.update(1 / 60, v);
    for (const [i, { position, yaw }] of room.people.entries()) {
      assert.ok(floorOpen(position), 'entered furniture ' + position.toArray());
      const move = position.clone().sub(last[i]);
      assert.ok(move.length() < .03);
      assert.ok(move.dot(near(Math.sin(yaw), Math.cos(yaw))) >= -1e-6, 'walked backwards');
    }
    assert.ok(room.people[0].position.distanceTo(room.people[1].position) > .51);
  }
}

test('independent room control walks around the table and never backs into a tea mark', () => {
  const room = new RoomPair();
  room.setMode('wait');
  const ran = room.people[0].position.clone();
  room.control(1);
  assert.equal(room.go(near(0, 0)), false);
  assert.ok(room.go(near(-1.8, 1.45)));
  run(room, 360);
  assert.ok(room.people[1].position.distanceTo(near(-1.8, 1.45)) < .01);
  assert.deepEqual(room.people[0].position, ran);
  room.control(0);
  run(room, 52, near(0, -.86));
  assert.ok(room.people[0].position.z < ran.z - .2);
  room.serve();
  run(room, 540);
  assert.ok(room.atTable);
  assert.ok(room.people[0].position.distanceTo(near(-.88, .51)) < .001);
  assert.ok(room.people[1].position.distanceTo(near(.79, .63)) < .001);
  run(room, 80, near(0, .86));
  assert.ok(!room.atTable && room.people[0].position.z > 1);
});

test('both return for tea when the other person is occupying their side of the room', () => {
  const r = new RoomPair();
  r.people[0].position.set(1.5255, 0, 1.4989);
  r.people[1].position.set(.50336, 0, 1.77865);
  r.serve();
  run(r, 720);
  assert.ok(r.atTable);
});

test('changing the companion mode does not cancel a floor click for the selected resident', () => {
  const room = new RoomPair();
  const goal = near(-1.5, 1.8);
  assert.ok(room.go(goal));
  run(room, 30);
  room.setMode('wait');
  const partner = room.people[1].position.clone();
  run(room, 180);
  assert.ok(room.people[0].position.distanceTo(goal) < .01);
  assert.deepEqual(room.people[1].position, partner);
});

test('idle residents explore the house until a player takes control', () => {
  const room = new RoomPair(() => .65);
  const start = room.people.map(p => p.position.clone());
  for (let i = 0; i < 300; i++) room.update(1 / 60, zero, true);
  assert.deepEqual(room.people.map(p => p.position), start);
  run(room, 360);
  for (const [i, p] of room.people.entries()) assert.ok(p.position.distanceTo(start[i]) > .5);
  room.control(1);
  const selected = room.people[1].position.clone();
  run(room, 900);
  assert.deepEqual(room.people[1].position, selected);
});

test('either companion follows around the tea table and steps out of the walking lane', () => {
  for (const active of [0, 1]) {
    const room = new RoomPair();
    room.control(active);
    room.setMode('follow');
    const p = room.people[active].position, q = room.people[1 - active].position;
    run(room, 390);
    assert.ok(q.distanceTo(p) < 1.16);
    p.set(-1.36, 0, 1.37);
    q.set(-.5, 0, 1.37);
    run(room, 170, near(.86, 0));
    assert.ok(p.x > .4, 'the companion blocked the way');
    run(room, 150);
    assert.ok(q.distanceTo(p) < 1.16);
  }
});
