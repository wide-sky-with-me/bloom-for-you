import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encounterClock, visitors } from '../src/world/encounters.ts';

const yard = {place:'garden', dark:false, wet:false, perch:true};

test('only dry days bring butterflies or a chick, near water and after dark there are lights',()=>{
  assert.deepEqual(visitors(yard),['butterflies','sunny','crane']);
  assert.deepEqual(visitors({...yard,wet:true}),['lights','crane']);
  assert.deepEqual(visitors({...yard,dark:true}),['lights','crane']);
  assert.deepEqual(visitors({...yard,place:'pier',perch:false}),['butterflies','lights','crane']);
  assert.deepEqual(visitors({...yard,place:'walk',perch:false}),['butterflies','crane']);
});

test('only time spent outdoors counts, respond once, then rest before a different encounter',()=>{
  const clock = encounterClock(()=>0);
  assert.equal(clock.step(100,null),undefined);
  assert.equal(clock.step(6,yard),undefined);
  assert.equal(clock.respond(),undefined);
  assert.equal(clock.step(2,yard).kind,'butterflies');
  clock.step(2,yard);
  assert.equal(clock.respond(),'butterflies');
  assert.equal(clock.respond(),undefined);
  assert.equal(clock.step(3,yard).reply,3);
  assert.equal(clock.step(5,yard),undefined);
  assert.equal(clock.step(40,yard),undefined);
  assert.equal(clock.step(12,yard).kind,'sunny');
  assert.equal(clock.step(30,yard),undefined);
});

test('changes of place, shelter and new weather interrupt the visitor and invalidate its button',()=>{
  for (const change of [null,{...yard,place:'walk'},{...yard,wet:true},{...yard,dark:true}]) {
    const clock=encounterClock(()=>.4);
    assert.equal(clock.step(16,yard).kind,'sunny');
    assert.equal(clock.step(1,change),undefined);
    assert.equal(clock.respond(),undefined);
    assert.equal(clock.step(1,yard),undefined);
  }
});
