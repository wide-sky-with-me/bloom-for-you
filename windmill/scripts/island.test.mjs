import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DirectionalLight, Object3D, PerspectiveCamera, Raycaster, Vector3 } from 'three';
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
  const map = new WalkMap([...town.structures,...garden.obstacles]);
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
  const map = new WalkMap([...town.structures,...garden.obstacles]);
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

test('meadow tufts avoid paved ground, sand and blankets, recede at altitude and yield to new crops', () => {
  const town = new TownMap(assets,undefined,{structures:[],wheat:[]});
  const beds = () => town.root.getObjectByName('Meadow')?.children ?? [];
  const seed = [ -24.5, 27.5 ];
  function inspect() {
    const planted = [];
    for (const mesh of beds()) {
      assert.ok(mesh.isInstancedMesh && mesh.material.vertexColors && mesh.receiveShadow);
      for (let i=0;i<mesh.count;i++) {
        const {x,y,z} = new Vector3().fromArray(mesh.instanceMatrix.array,16*i+12);
        assert.ok(y > .38 && Math.abs(y-surfaceHeight(x,z))<.16);
        assert.ok(Math.abs(x-19)>2.04 || Math.abs(z-30)>1.32);
        assert.ok(Math.abs(x+1)>8.2 || Math.abs(z-.8)>4.8);
        assert.ok(Math.abs(x+10)>4.5 || Math.abs(z+20.5)>3.2);
        if(Math.hypot(x-seed[0],z-seed[1])<3.9) planted.push(x,z);
      }
    }
    return planted;
  }
  const initial = inspect();
  assert.ok(initial.length>30,'missing ground cover');
  town.update(0,0,3,new Vector3(19,3,30));
  const visible = beds().filter(m=>m.visible);
  assert.ok(visible.length && visible.length < beds().length);
  town.update(0,0,3,new Vector3(0,90,0));
  assert.equal(beds().filter(m=>m.visible).length,0);
  assert.ok(town.applyBuildTool('wheat',...seed).ok);
  assert.equal(inspect().length,0);
  assert.ok(town.applyBuildTool('erase',...seed).ok);
  assert.deepEqual(inspect(),initial);
});

test('the picnic border uses instanced, petalled flowers with clear space for the blanket', () => {
  const border = createGarden(assets).group.getObjectByName('PicnicFlowers');
  assert.ok(border?.isInstancedMesh && border.count>=40);
  assert.equal(border.geometry,assets.models.wisteria.getObjectByName('Anemone').geometry);
  for(let i=0;i<border.count;i++) {
    const {x,z}=new Vector3().fromArray(border.instanceMatrix.array,16*i+12);
    assert.ok(Math.abs(x)>2.14 || Math.abs(z)>1.46);
  }
});

test('small hedges reuse complete sprays at lower density than the full tree', () => {
  const town = new TownMap(assets);
  const hedge = town.root.getObjectByName('Hedges');
  const tree = assets.models.tree_lush.getObjectsByProperty('isMesh',true).find(m=>m.material.alphaTest>0);
  assert.equal(hedge.material,tree.material);
  assert.equal(hedge.geometry.index.count%12,0);
  assert.ok(hedge.geometry.index.count>=500*3 && hedge.geometry.index.count<=tree.geometry.index.count/2);
});

test('reuse shadows only on short, stationary frames and reset after the birthday sky', async () => {
  const {shadowRefresh}=await import('../src/world/shadows.ts');
  const sun=new DirectionalLight(), camera=new PerspectiveCamera();
  const actors=[new Object3D(),new Object3D()];
  const update=shadowRefresh(sun,actors);
  assert.ok(update(0,camera));
  assert.ok(!update(16,camera));
  assert.ok(update(33,camera));
  actors[1].position.x+=.012;
  assert.ok(update(39,camera));
  camera.rotation.y+=.07;
  assert.ok(update(44,camera));
  sun.shadow.camera.zoom=6;
  assert.ok(update(49,camera));
  sun.position.y+=1;
  assert.ok(update(54,camera));
  assert.ok(!update(60,null));
  assert.ok(update(65,camera));
  assert.ok(!update(69,camera));
});

test('the grove shares draws across trees, tracks walking occlusion and releases erased instances', () => {
  const town = new TownMap(assets,undefined,{wheat:[],structures:[
    {kind:'lush',x:-20,z:4,yaw:.12},{kind:'lush',x:-16,z:6,yaw:.24},
  ]});
  const batches=()=>town.root.getObjectsByProperty('isBatchedMesh',true);
  assert.equal(batches().length,2);
  for(const batch of batches()) assert.equal(batch.instanceCount,2);
  const tree=town.structures[0];
  tree.root.visible=false;
  town.update(0,0,3);
  for(const batch of batches()) {
    assert.equal(batch.getVisibleAt(0),false);
    assert.equal(batch.getVisibleAt(1),true);
  }
  tree.root.visible=true;
  town.update(0,0,3);
  const freed=[];
  for(const batch of batches()) {
    assert.ok(batch.getVisibleAt(0));
    batch.geometry.addEventListener('dispose',()=>freed.push(batch));
  }
  assert.ok(town.applyBuildTool('erase',tree.x,tree.z).ok);
  assert.equal(freed.length,2);
  assert.equal(batches().length,2);
  for(const batch of batches()) assert.equal(batch.instanceCount,1);
});
