import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Box3, Mesh, Vector3} from 'three';

import {createWisteria} from '../src/world/wisteria.ts';

const bytes = readFileSync(new URL('../public/models/wisteria.glb',import.meta.url));
const {scene} = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');

test('garden prototypes keep the bloom stalk and butterfly wing pivots at their attachment points', async () => {
  function bounds(name) {
    const part = scene.getObjectByName(name);
    assert.ok(part instanceof Mesh, name);
    assert.ok(part.geometry.hasAttribute('color'), name);
    return new Box3().setFromBufferAttribute(part.geometry.attributes.position);
  }
  const flowers = bounds('Raceme');
  assert.ok(flowers.max.y < .01 && flowers.min.y < -.74);
  const wing = bounds('AzureWing');
  assert.ok(wing.min.x >= -.001 && wing.max.x > .07);
  for (const name of ['Creeper','Frond','Anemone','Bluebell','Sedge','Lantern','Wick','Corolla']) {
    const size = bounds(name).getSize(new Vector3());
    assert.ok(size.length() > .02, name);
  }
});

test('both sides of the wisteria walk stay connected to the pier, even with the cake in place', async () => {
  const {WalkMap} = await import('../src/sim/walk.ts');
  const {cake} = await import('../src/birthday/rules.ts');
  const arbour = createWisteria(scene);
  assert.ok(arbour.obstacles.length >= 4);
  const map = new WalkMap([...arbour.obstacles,cake]);
  for (const {x,z} of arbour.obstacles) assert.equal(map.open(x,z),false);
  for (const x of [4.44,5.56]) {
    const route = map.route(new Vector3(x,1,36.35),new Vector3(8,.54,50));
    assert.ok(route?.length);
  }
});

test('the pier has planters beneath both bouquets and a hull that sits across the waterline', async () => {
  const {pierCenter} = await import('../src/tour.ts');
  const {root} = createWisteria(scene);
  const pots=root.getObjectByName('Planter');
  assert.equal(pots?.count,2);
  const b=new Box3().setFromObject(pots,true);
  assert.ok(Math.abs(b.min.y-pierCenter[1])<.015 && b.max.y > pierCenter[1]+.402);
  const hull = new Box3().setFromBufferAttribute(scene.getObjectByName('Cutter').geometry.attributes.position);
  assert.ok(hull.min.y < 0 && hull.max.y > 2);
});

test('feet and the birthday cake rest on the slabs all the way down to the pier', async () => {
  const {surfaceHeight} = await import('../src/world/terrain.ts');
  const {Raycaster} = await import('three');
  const {root}=createWisteria(scene);
  const ray=new Raycaster();
  for (const [x,z] of [[4.44,36.35],[5.56,36.35],[5,38.55],[6.3,39.15],[7.67,40.63]]) {
    ray.set(new Vector3(x,3,z),new Vector3(0,-1,0));
    const top=ray.intersectObject(root.getObjectByName('Paving'))[0].point.y;
    assert.ok(Math.abs(surfaceHeight(x,z)-top)<.013, 'foot on paving '+[x,z]);
  }
});

test('ground flowers are culled by bed and return together as one interactive meadow', () => {
  const {meadow,update} = createWisteria(scene);
  assert.ok(meadow.children.length>=4);
  const counts=()=>meadow.children.map(m=>m.count);
  const full=counts();
  for(const part of meadow.children) {
    assert.ok(part.isInstancedMesh && part.boundingSphere.radius<6);
  }
  update(1,.82,false,new Vector3(55,45,-48));
  assert.ok(counts().every((n,i)=>n<full[i]));
  update(2,.82,false,new Vector3(5,2,42));
  assert.deepEqual(counts(),full);
});

test('birthday lights follow the walkers while distant shots shed flower detail', () => {
  const {root,update} = createWisteria(scene);
  const eye=new Vector3(5,2,42), person=new Vector3(3.6,1,38);
  const petals=root.getObjectByName('Raceme');
  const count=petals.count;
  const wicks=root.getObjectByName('Wick');
  const brightness=()=>wicks.instanceColor.getX(0);
  update(1,.82,true,eye);
  const idle=brightness();
  update(2,.82,true,eye,person);
  assert.ok(brightness()>idle);
  person.z=49;
  update(3,.82,true,eye,person);
  assert.ok(brightness()<=idle);
  update(4,.82,true,new Vector3(42,40,-38));
  assert.ok(petals.count>0 && petals.count<count/2);
  update(5,.82,false,eye);
  assert.equal(petals.count,count);
});

test('starting a walk keeps both faces and torsos clear of the solid vines on narrow screens', async () => {
  const {walkEyeOffset}=await import('../src/tour.ts');
  const {surfaceHeight}=await import('../src/world/terrain.ts');
  const {Raycaster}=await import('three');
  const {root,obstacles}=createWisteria(scene);
  root.updateMatrixWorld();
  const trunks=obstacles.map(o=>o.root);
  const y=surfaceHeight(4.44,36.35);
  for (const aspect of [390/844,1.7]) {
    const eye=walkEyeOffset(aspect,false).add(new Vector3(4.44+.32*1.12,y+.86,36.35));
    for(const x of [4.44,5.56]) for(const dy of [.5,.8,1,1.15]) {
      const toActor = new Vector3(x,y+dy,36.35).sub(eye);
      const ray=new Raycaster(eye,toActor.clone().normalize(),.25,toActor.length());
      assert.equal(ray.intersectObjects(trunks).length,0,'view blocked at '+[aspect,x,dy]);
    }
  }
});
