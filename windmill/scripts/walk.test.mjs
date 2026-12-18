import test from 'node:test';
import assert from 'node:assert/strict';
import { WalkMap, WalkPair } from '../src/sim/walk.ts';
import { Vector3 } from 'three';
import { surfaceHeight } from '../src/world/terrain.ts';

const start = new Vector3(4.4, 0, 36.35);
test('walking routes go through the garden gate and stay on the pier, dry land or bridges', () => {
  const map = new WalkMap([]);
  assert.equal(map.open(5, 32), false);
  assert.equal(map.open(10, 50), false);
  assert.equal(map.open(8, 49), true);
  assert.equal(map.open(8, 51.78), false, 'a half-submerged cell at the pier tip is not safe');
  assert.equal(map.open(6.55, 47.42), false, 'the corner of the wide deck is still water');
  assert.equal(map.open(1, -9), false);
  assert.equal(map.route(start, new Vector3(8, 0, 60)), null);
  for (const [x,z] of [[8,50],[19,30],[-22,21],[-4,-17]]) {
    const path = map.route(start,new Vector3(x,0,z));
    assert.ok(path?.length, 'unreachable '+x+','+z);
    let p = start;
    for (const next of path) {
      for (let t=0;t<=1;t+=.01) {
        const here=p.clone().lerp(next,t);
        assert.ok(map.open(here.x,here.z));
        if (Math.abs(here.x - 5) < 5.95 && here.z>37.3 && here.z<37.6) assert.ok(here.x>3.2 && here.x<6.8, 'escaped through the fence');
      }
      p=next;
    }
    assert.ok(Math.hypot(x-p.x,z-p.z)<.05);
  }
  assert.equal(surfaceHeight(8, 50), .54);
});

const origin = {
  leader: { x: 4.4, z: 36.35, yaw: 0 }, partner: { x: 5.6, z: 36.35, yaw: 0 }, following: true,
};

test('reversing direction turns the walker before travelling back, also on a short frame', () => {
  for (const dt of [1/120,1/60,1/30,.1]) {
    const pair = new WalkPair(new WalkMap([]),origin);
    const input = new Vector3(0,0,1.05);
    for(let t=0;t<2;t+=dt) pair.update(dt,input);
    const start = pair.leader.position.z;
    input.negate();
    for (let t=0;t<1;t+=dt) {
      const {z,yaw} = pair.snapshot().leader;
      pair.update(dt,input);
      const next = pair.leader;
      assert.ok(Math.cos(next.yaw)*(next.position.z-z)>=-1e-6, 'stepped backwards');
      assert.ok(Math.cos(next.yaw-yaw)>=Math.cos(10*dt), 'snapped around');
    }
    assert.ok(pair.leader.position.z<start-.5);
  }
});

test('a held U-turn changes hands in place, then both walk in the new direction', () => {
  for (const side of [-1,1]) {
    const pair = new WalkPair(new WalkMap([]),{
      leader:{x:5,z:40,yaw:0},partner:{x:5+side*.64,z:40,yaw:0},following:true,
    });
    pair.invite('hold');
    const back = new Vector3(0,0,-1.05);
    for (let i=0;i<60;i++) pair.update(1/60,new Vector3(0,0,1.05));
    const start = pair.snapshot();
    for (let i=0;i<90;i++) {
      const prev = pair.snapshot();
      pair.update(1/60,back);
      for (const id of ['leader','partner']) {
        const {yaw,position:p} = pair[id];
        const dx = p.x-prev[id].x, dz = p.z-prev[id].z;
        assert.ok(dx*Math.sin(yaw)+dz*Math.cos(yaw)>=-1e-6);
        assert.ok(Math.abs(p.x-start[id].x)<.02, 'circled the other person');
        assert.ok(Math.cos(yaw-prev[id].yaw)>Math.cos(10/60));
      }
    }
    assert.equal(pair.moment.side,-side);
    assert.ok(pair.leader.position.z<start.leader.z-.8);
    assert.ok(pair.moment.ready);
  }
});

test('the follower keeps a slow walking pace instead of stopping on alternate frames', () => {
  const pair = new WalkPair(new WalkMap([]),origin);
  const input = new Vector3(0,0,1.05);
  for (let frame=0;frame<210;frame++) {
    pair.update(1/60,input);
    if (frame>150) assert.ok(Math.abs(pair.partner.speed - pair.leader.speed)<.08,
      'partner speed at frame '+frame+' was '+pair.partner.speed);
  }
});

test('releasing hands while walking forward does not make the companion turn away', () => {
  const pair = new WalkPair(new WalkMap([]),origin);
  pair.invite('hold');
  for (let i=0;i<60;i++) pair.update(1/60,new Vector3());
  assert.ok(pair.moment.ready);
  pair.release();
  const forward = new Vector3(0,0,1.05);
  for (let i=0;i<80;i++) {
    pair.update(1/60,forward);
    assert.ok(Math.cos(pair.partner.yaw)>.75,'unexpected turn '+pair.partner.yaw);
  }
  assert.ok(pair.partner.speed>0);
});

test('a waiting companion catches up around new buildings, keyboard input interrupts a path', () => {
  const map = new WalkMap([{ x: 13, z: 34, radius: 2 }]);
  const pair = new WalkPair(map, origin);
  const still = new Vector3();
  pair.following = false;
  assert.ok(pair.go(new Vector3(19,0,30)));
  for (let i = 0; i < 600; i++) pair.update(.02, still);
  assert.equal(pair.destination, undefined);
  assert.equal(pair.partner.position.x, 5.6);
  assert.equal(pair.leader.position.x, 19);
  pair.following = true;
  for (let i = 0; i < 600; i++) {
    pair.update(.02, still);
    const {x,z} = pair.partner.position;
    assert.ok(map.open(x,z) && Math.hypot(x-13,z-34) >= 2);
  }
  const gap = pair.leader.position.distanceTo(pair.partner.position);
  assert.ok(gap > .8 && gap < 1.2);
  assert.ok(pair.go(new Vector3(8,0,50)));
  pair.update(.03, new Vector3(2,0,0));
  assert.equal(pair.destination, undefined);
  assert.ok(pair.leader.position.x > 19);
});

test('the partner steps aside when crossing from the gate to the flower bed', () => {
  const pair = new WalkPair(new WalkMap([]), origin);
  pair.go(new Vector3(5.98,0,36.24));
  for (let i=0; i<150; i++) {
    pair.update(1/60,new Vector3());
    const gap = pair.leader.position.distanceTo(pair.partner.position);
    assert.ok(gap > .65, 'characters overlap at ' + gap);
  }
  assert.equal(pair.destination,undefined);
  assert.ok(Math.abs(pair.leader.position.x-5.98) < .001);
});

test('the leader can slip past a waiting companion at the gate without walking through her', () => {
  const pair = new WalkPair(new WalkMap([]), {
    leader: { x: 4.44, z: 36.35, yaw: .22 }, partner: { x: 5.56, z: 36.35, yaw: -.22 }, following: true,
  });
  pair.go(new Vector3(5.98, 0, 36.24));
  for (let i = 0; i < 60; i++) pair.update(.02, new Vector3());
  pair.following = false;
  const waiting = pair.snapshot().partner;
  const down = new Vector3(1.3, 0, 6.2).setLength(2.45);
  for (let i = 0; i < 50; i++) {
    pair.update(.02, down);
    assert.ok(pair.leader.position.distanceTo(pair.partner.position) > .53);
  }
  assert.ok(pair.leader.position.z > 38);
  assert.deepEqual(pair.snapshot().partner, waiting);
  pair.go(pair.partner.position);
  for (let i = 0; i < 60; i++) pair.update(.02, new Vector3());
  assert.ok(pair.leader.position.distanceTo(pair.partner.position) > .53);
});

test('the couple reunites, takes hands and stays abreast through turns and stops', () => {
  const pair = new WalkPair(new WalkMap([]), {
    leader: {x:5,z:39,yaw:0}, partner: {x:5,z:36,yaw:0}, following:false,
  });
  pair.invite('hold');
  const still = new Vector3();
  for (let i=0; i<180; i++) pair.update(1/60, still);
  assert.equal(pair.following,true);
  assert.equal(pair.moment?.ready, true);
  for (const velocity of [new Vector3(2,0,0), new Vector3(-2,0,0), still]) {
    for (let i=0; i<70; i++) {
      pair.update(1/60, velocity);
      const p = pair.leader.position, q = pair.partner.position;
      assert.ok(Math.abs(Math.hypot(p.x-q.x,p.z-q.z)-.64)<.01);
      assert.equal(pair.leader.yaw,pair.partner.yaw);
      assert.ok(pair.map.open(q.x,q.z));
    }
  }
  pair.release();
  assert.equal(pair.moment, undefined);
});

test('hugging turns both people inward without drifting and sunset seats them on the pier', () => {
  const pair = new WalkPair(new WalkMap([]), origin);
  const still = new Vector3();
  pair.invite('hug');
  for (let i=0; i<50; i++) pair.update(.05,still);
  assert.equal(pair.moment.ready,true);
  assert.ok(Math.abs(pair.partner.position.z-36.35)<.01);
  const facing = new Vector3(Math.sin(pair.leader.yaw),0,Math.cos(pair.leader.yaw));
  assert.ok(facing.dot(pair.partner.position.clone().sub(pair.leader.position)) > .63);
  assert.ok(pair.invite('sunset'));
  for (let i=0; i<500; i++) pair.update(.05,still);
  assert.equal(pair.moment.ready,true);
  for (const person of [pair.leader,pair.partner]) {
    assert.ok(Math.abs(person.position.z-51.2)<.01);
    assert.equal(person.position.y,.54);
    assert.equal(person.yaw,0);
  }
});

test('after passing the narrow gate the second walker catches up before reaching the end of the pier', () => {
  const pair = new WalkPair(new WalkMap([]), origin);
  pair.invite('hold');
  const still = new Vector3();
  for (let i=0; i<60; i++) pair.update(1/60,still);
  assert.ok(pair.go(new Vector3(8,0,50)));
  for (let i=0; i<500 && pair.leader.position.z < 48; i++) pair.update(1/60,still);
  assert.ok(pair.destination);
  assert.equal(pair.moment.ready,true);
  assert.ok(Math.abs(pair.leader.position.x-pair.partner.position.x) > .55);
});

test('a picnic basket beside the partner cannot push her through the leader on a turn', () => {
  const pair = new WalkPair(new WalkMap([]), {
    leader:{x:19,z:30,yaw:.62},partner:{x:18.62,z:30.52,yaw:.62},following:true,
  });
  pair.invite('hold');
  const still = new Vector3();
  for (let i=0; i<60; i++) pair.update(1/60,still);
  pair.go(new Vector3(-23,0,28.4));
  for (let i=0; i<90; i++) {
    pair.update(1/60,still);
    assert.ok(pair.leader.position.distanceTo(pair.partner.position) > .52);
  }
});

test('when arriving on the opposite side, the partner goes behind the leader to sit down', () => {
  const pair = new WalkPair(new WalkMap([]), {
    leader: {x:7.68,z:51.2,yaw:3}, partner: {x:7.04,z:51.2,yaw:3}, following:true,
  });
  pair.invite('sunset');
  for (let i=0; i<120; i++) {
    const from=pair.partner.position.clone();
    pair.update(1/60,new Vector3());
    const {yaw,position}=pair.partner;
    const move=position.clone().sub(from).setY(0);
    if(move.lengthSq()>1e-8) assert.ok(move.normalize().dot(new Vector3(Math.sin(yaw),0,Math.cos(yaw)))>.65);
    assert.ok(pair.leader.position.distanceTo(pair.partner.position) >= .56);
    assert.ok(pair.map.open(pair.partner.position.x,pair.partner.position.z));
  }
  assert.equal(pair.moment.ready,true);
  assert.equal(pair.partner.yaw,0);
});

test('a hug from very close range does not require a backward step',()=>{
  const pair=new WalkPair(new WalkMap([]),{
    leader:{x:5,z:40,yaw:0},partner:{x:5.55,z:40,yaw:0},following:true,
  });
  pair.control(1);
  pair.invite('hug');
  for(let i=0;i<90;i++) {
    const from=pair.partner.position.clone();
    pair.update(1/60,new Vector3());
    const {yaw,position}=pair.partner;
    assert.ok(position.clone().sub(from).dot(new Vector3(Math.sin(yaw),0,Math.cos(yaw)))>=-1e-6);
  }
  assert.ok(pair.moment.ready);
});

test('a hug invitation turns the partner toward the approach before she takes a step', () => {
  const pair=new WalkPair(new WalkMap([]),origin);
  pair.invite('hug');
  for(let frame=0; frame<120 && !pair.moment.ready; frame++) {
    const before=pair.partner.position.clone();
    pair.update(1/60,new Vector3());
    const {position,yaw,speed}=pair.partner;
    const move=position.clone().sub(before).setY(0);
    if(move.lengthSq()>1e-8) {
      const forward=new Vector3(Math.sin(yaw),0,Math.cos(yaw));
      assert.ok(move.normalize().dot(forward)>.65,'sideways slide on frame '+frame);
      assert.ok(speed<=1.11,'ran through the last step');
    }
  }
  assert.ok(pair.moment.ready);
});

test('control changes hands without swapping identities, routes or save slots', () => {
  const pair=new WalkPair(new WalkMap([]),origin,()=>.61);
  const start=pair.snapshot();
  pair.go(new Vector3(8,0,50));
  pair.control(1);
  assert.equal(pair.destination,undefined);
  assert.deepEqual(pair.snapshot(),start);
  pair.setMode('wait');
  for(let f=0;f<60;f++)pair.update(1/60,new Vector3(0,0,.86));
  const end=pair.snapshot();
  assert.deepEqual(end.leader,start.leader);
  assert.ok(end.partner.z>start.partner.z+.7);
  pair.control(0);
  assert.equal(pair.leader.position.z,start.leader.z);
  assert.equal(pair.partner.position.z,end.partner.z);
  pair.setMode('free');
  let moved=0;
  for(let f=0;f<480;f++) {
    const before=pair.partner.position.clone();
    pair.update(1/60,new Vector3());
    moved+=pair.partner.position.distanceTo(before);
    assert.ok(pair.map.open(pair.partner.position.x,pair.partner.position.z));
    assert.ok(pair.partner.position.distanceTo(pair.leader.position)>.53);
  }
  assert.ok(moved>.5);
  assert.deepEqual(pair.snapshot().leader,start.leader);
});
