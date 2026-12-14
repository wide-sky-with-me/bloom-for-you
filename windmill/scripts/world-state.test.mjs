import assert from 'node:assert/strict';
import test from 'node:test';
import { worldStore } from '../src/world/save.ts';

test('island, positions, following, objects and construction survive reload separately from notes', () => {
  const files = new Map([['windmill.cottage.note.movie','untouched']]);
  const storage = {getItem: key=>files.get(key) ?? null, setItem: (key,value)=>files.set(key,value)};
  const saved = worldStore(storage);
  const { state } = saved;
  state.layout = { structures: [{kind:'lamp', x:2,z:18,yaw:1}], wheat:[{x:1,z:20,radius:4.2}] };
  state.walk = {leader:{x:5,z:36,yaw:0},partner:{x:6,z:36,yaw:0},following:false};
  Object.assign(state,{ bloom:true, bouquet:true, lights:false, fruit:false, millStopped:true, fountain:false });
  assert.ok(saved.save());
  assert.deepEqual(worldStore(storage).state, state);
  assert.equal(files.get('windmill.cottage.note.movie'), 'untouched');
  state.layout = null;
  assert.ok(saved.save());
  assert.equal(worldStore(storage).state.layout, null);
  assert.ok(worldStore(storage).state.bloom);
});

test('unreadable, unknown or invalid saves are preserved and storage failures allow play', () => {
  const defaults = worldStore({ getItem: () => null, setItem() {} }).state;
  const damaged = [
    { version: 33 },
    { layout: { structures: [{kind:'unknown', x:5, z:18, yaw:0}], wheat:[] } },
    { layout: { structures: [], wheat:[{x:10, z:18, radius:-1}] } },
    { walk: {leader:{x:5,z:36,yaw:0},partner:{x:88,z:36,yaw:0},following:false} },
    { bouquet: 'no' },
  ];
  for (const raw of ['{','null', ...damaged.map(value => JSON.stringify({...defaults, ...value}))]) {
    let written = false;
    const store = worldStore({getItem:()=>raw,setItem:()=>{ written = true; }});
    assert.equal(store.state.walk, null);
    assert.equal(store.save(), false);
    assert.equal(written, false);
  }
  const denied = worldStore({ getItem:()=>null, setItem:()=>{throw new Error('quota');} });
  assert.equal(denied.save(),false);
});
