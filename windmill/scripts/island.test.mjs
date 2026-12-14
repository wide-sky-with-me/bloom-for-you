import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Raycaster, Vector3 } from 'three';
import { cottage, outings, outingPose } from '../src/tour.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TownMap } from '../src/world/townMap.ts';
import { createGarden } from '../src/world/garden.ts';
import { surfaceHeight } from '../src/world/terrain.ts';
import { worldStore } from '../src/world/save.ts';
import { WalkMap, WalkPair } from '../src/sim/walk.ts';

const dir = new URL('../public/models/', import.meta.url);
const assets = {models:{}, textures:{}, emissiveMaterials:[]};
const loader = new GLTFLoader().register(() => ({ name: 'geometry-only', loadTexture: () => Promise.resolve(null) }));
for (const file of readdirSync(dir).filter(f=>f.endsWith('.glb') && f!=='cottage-home.glb')) {
  const data = readFileSync(new URL(file,dir));
  assets.models[file.slice(0,-4)] = (await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')).scene;
}

test('the garden stepping stones follow the ground used for foot contact', () => {
  const garden = createGarden(assets);
  garden.group.updateMatrixWorld(true);
  for (const [x,z] of [[5,36.93],[4.65,36.93],[5.3,36.93],[7,40.76],[8,41.61]]) {
    const ray = new Raycaster(new Vector3(x,2,z),new Vector3(0,-1,0));
    // The final stone is under the first boards of the pier.
    const stone = ray.intersectObjects([garden.yard,garden.deck])[0];
    const rise = stone.point.y - surfaceHeight(x,z);
    if (x===8) assert.ok(Math.abs(rise)<1e-6);
    else assert.ok(rise>0 && rise<.012,'stone height above shoe '+rise);
  }
});

test('the cottage retains an overhead roof indoors and an unobstructed view of both residents', () => {
  const garden = createGarden(assets);
  const origin = new Vector3(...cottage);
  const ray = new Raycaster();
  function blocked(point, end) {
    ray.set(point, end.clone().sub(point).normalize());
    ray.far = point.distanceTo(end);
    return ray.intersectObject(garden.shell).some(hit => {
      for (let o=hit.object; o; o=o.parent) if (!o.visible) return false;
      return true;
    });
  }
  for (const inside of [false,true,false]) {
    garden.setIndoor(inside);
    garden.group.updateMatrixWorld(true);
    for (const x of [-3,0,3]) {
      const point = origin.clone().add(new Vector3(x,1.6,0));
      assert.ok(blocked(point, point.clone().add(new Vector3(0,4,0))), 'open roof at '+x);
    }
    for (const place of outings.filter(o => o.indoor)) {
      for (const aspect of [.46,1.6,2.16]) {
        const {eye} = outingPose(place,aspect);
        for (const x of [-1.1,1.1]) for (const y of [.04,1.5]) {
          const person = origin.clone().add(new Vector3(x,y,.45));
          assert.equal(blocked(eye,person),!inside,place.id+' eye '+eye.toArray());
        }
      }
    }
  }
});

test('town snapshot restores actual placements, erasures, turns and wheat patches', () => {
  const town = new TownMap(assets);
  const initial = town.layout();
  assert.ok(town.applyBuildTool('erase',-23,24.5).ok);
  assert.ok(town.applyBuildTool('cabin_wood',-23,24.5).ok);
  assert.ok(town.applyBuildTool('wheat',-21,26).ok);
  assert.equal(town.applyBuildTool('lamp',5,32).ok,false);
  const layout = town.layout();
  assert.notDeepEqual(layout,initial);
  const restored = new TownMap(assets,undefined,JSON.parse(JSON.stringify(layout)));
  assert.deepEqual(restored.layout(),layout);
  restored.resetDefaultTown();
  assert.deepEqual(restored.layout(),initial);
});

test('garden objects, bouquet and pier lighting reflect saved choices on first render', () => {
  const garden = createGarden(assets);
  const state = worldStore({getItem: () => null, setItem() {}}).state;
  const light = garden.deck.children.find(item => item.isPointLight);
  garden.apply(state, true);
  assert.equal(garden.plate.visible, true);
  assert.equal(garden.bouquet.visible, false);
  assert.ok(light.intensity > 0);
  garden.apply({...state, bouquet:true, fruit:false, lights:false}, true);
  assert.equal(garden.plate.visible, false);
  assert.equal(garden.bouquet.visible, true);
  assert.equal(light.intensity, 0);
});

for(const dt of [.05,.1]) test('holding hands around corners keeps both walkers moving forward at '+dt+' s per frame', () => {
  const town = new TownMap(assets), garden = createGarden(assets);
  const map = new WalkMap([...town.structures,...garden.trunks]);
  const pair = new WalkPair(map,{
    leader:{x:4.39,z:36.35,yaw:.22}, partner:{x:5.61,z:36.35,yaw:-.22}, following:true,
  });
  const still = new Vector3();
  pair.invite('hold');
  for(let i=0;i<60;i++) pair.update(1/60,still);
  for(const [x,z] of [[5.98,36.24],[7.16,50.65],[19,29.85],[-23,28.4],[-1.2,3.3]]) {
    assert.ok(pair.go(new Vector3(x,0,z)));
    for(let i=0;i<1500 && (pair.destination || !pair.moment.ready);i++){
      const before = pair.snapshot();
      pair.update(dt,still);
      assert.ok(pair.leader.position.distanceTo(pair.partner.position)>.52, 'walkers collided');
      for (const id of ['leader','partner']) {
        const {position:p,yaw}=pair[id];
        const travel=(p.x-before[id].x)*Math.sin(yaw)+(p.z-before[id].z)*Math.cos(yaw);
        assert.ok(travel>=-1e-6,id+' travelled backwards '+travel);
      }
    }
    assert.equal(pair.destination,undefined);
    assert.ok(pair.moment.ready);
  }
});

test('both characters walk to the pier, picnic, mill and across the river in the real default layout', () => {
  const town = new TownMap(assets);
  const garden = createGarden(assets);
  const map = new WalkMap([...town.structures,...garden.trunks]);
  const pair = new WalkPair(map,{
    leader:{x:4.39,z:36.35,yaw:0}, partner:{x:5.61,z:36.35,yaw:0}, following:true,
  });
  const still = new Vector3();
  for (const [x,z] of [[5.98,36.24],[7.16,50.65],[19,29.85],[-23,28.4],[-1.2,3.3],[-4,-17],[4.06,37.2]]) {
    assert.ok(pair.go(new Vector3(x,0,z)), 'unreachable '+x+','+z);
    for(let i=0;i<1500;i++){
      pair.update(.05,still);
      for(const {position:p} of [pair.leader,pair.partner]){
        assert.ok(map.open(p.x,p.z),'collision at '+p.x+','+p.z);
        assert.ok(p.y>.04,'underwater at '+p.x+','+p.z);
      }
    }
    assert.equal(pair.destination,undefined);
    assert.ok(pair.leader.position.distanceTo(pair.partner.position)<1.5,'partner stuck at '+x+','+z);
  }
});
