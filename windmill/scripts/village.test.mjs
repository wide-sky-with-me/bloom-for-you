import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Box3, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader().register(() => ({
  name: 'geometry-only',
  loadTexture: () => Promise.resolve(null),
}));

async function model(name) {
  const data = readFileSync(new URL('../public/models/' + name + '.glb', import.meta.url));
  const gltf = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
  gltf.scene.updateMatrixWorld();
  return gltf;
}

test('both ochre dormers face outwards with a visible window and sheltering gable', async () => {
  const { scene } = await model('cottage_ochre_roof');
  for (const side of [-1,1]) {
    const ray = new Raycaster(new Vector3(side*4, 2.79, .11), new Vector3(-side,0,0));
    const hit = ray.intersectObject(scene)[0];
    assert.equal(hit?.object.material.name, 'M_WindowLit');
    assert.ok(Math.abs(hit.point.x)>1.1);
    ray.set(new Vector3(hit.point.x, 5, .11), new Vector3(0,-1,0));
    assert.equal(ray.intersectObject(scene)[0]?.object.material.name, 'M_RoofOchre');
  }
});

test('tree trunks fork beyond their foot, with two-sided cutout leaves in one foliage draw', async () => {
  for (const kind of ['sakura', 'lush', 'cypress', 'pine']) {
    const {scene} = await model('tree_'+kind);
    const materials = [];
    scene.traverse(o=>{ if (o.isMesh) materials.push(o); });
    const bark = materials.find(m=>m.material.name==='M_TreeBark');
    assert.ok(bark?.geometry.attributes.uv,kind+' dedicated bark texture');
    const wood = new Box3().setFromObject(bark);
    assert.ok(wood.max.y>2.38 && wood.max.x>.26,kind+' branches');
    assert.ok(wood.min.y<=.01,kind+' reaches ground');
    const canopy = materials.filter(m=>m!==bark);
    assert.equal(canopy.length,1,kind+' canopy draw budget');
    assert.ok(canopy[0].material.alphaTest>0 && canopy[0].material.side===2);
    assert.ok(canopy[0].geometry.getAttribute('uv'));
    assert.ok(canopy[0].geometry.index.count/3<2500);
    assert.ok(new Box3().setFromObject(scene).max.y<4.3,kind+' height');
  }
});

test('each house keeps its roof removable and closes the gap above the door', async () => {
  for (const [kind, height, depth] of [['cottage_red',1.95,2.6],['cabin_wood',1.92,2.6],
    ['cottage_ochre',2.05,2.7],['bakery',2.18,3]]) {
    const { scene } = await model(kind+'_base');
    const { scene:roof } = await model(kind+'_roof');
    const door = new Raycaster(new Vector3(0, height-.511, depth), new Vector3(0,0,-1));
    assert.ok(door.intersectObject(scene)[0]?.point.z > depth*.5-.095,kind);
    const overBed = new Raycaster(new Vector3(.39,1.52,.22),new Vector3(0,1,0));
    assert.equal(overBed.intersectObject(scene).length,0);
    assert.ok(overBed.intersectObject(roof).length>0);
    const base = new Box3().setFromObject(scene);
    const lid = new Box3().setFromObject(roof);
    assert.ok(lid.min.y < base.max.y && lid.max.y>3.35);
    assert.ok(lid.max.x>base.max.x);
  }
});

test('the gallery stays behind every sweep of the windmill lattice and the beacon stays exposed', async () => {
  const {scene: body}=await model('windmill_body');
  const {scene: sails}=await model('windmill_sails');
  const {scene: lighthouse}=await model('lighthouse');
  const bbox = new Box3().setFromObject(sails);
  assert.ok(bbox.min.z+2.1>new Box3().setFromObject(body).max.z);
  const rib = new Raycaster(new Vector3(.58,.819,2),new Vector3(0,0,-1));
  assert.equal(rib.intersectObject(sails)[0]?.object.material.name,'M_WoodDark');
  const beam = new Raycaster(new Vector3(.128,5.1,4),new Vector3(0,0,-1));
  assert.equal(beam.intersectObject(lighthouse)[0]?.object.material.name,'M_LanternGlow');
});

test('each linen panel stays behind its own wooden lattice and turns with the axle', async () => {
  const {scene} = await model('windmill_sails');
  for (let index=0;index<4;index++) {
    const angle=index*Math.PI/2;
    for(const y of [.55,1.644,2.736]) {
      const point = new Vector3(.301,y,2).applyAxisAngle(new Vector3(0,0,1),angle);
      const hit = new Raycaster(point,new Vector3(0,0,-1)).intersectObject(scene);
      assert.equal(hit[0]?.object.material.name,'M_WoodDark');
      assert.ok(hit.some(h=>h.object.material.name==='M_SailLinen'));
    }
  }
});

test('replanting keeps the ripening stalks varied, grounded and clear of the windmill', async () => {
  const { TownMap } = await import('../src/world/townMap.ts');
  const { Matrix4 } = await import('three');
  const { sampleIslandHeight } = await import('../src/world/terrain.ts');
  const models = {};
  for (const name of ['stone_bridge','wood_bridge','sailboat']) models[name]=(await model(name)).scene;
  const town = new TownMap({models,textures:{},emissiveMaterials:[]}, undefined, {
    structures: [], wheat: [{x:-24.5,z:27.5,radius:5.5}],
  });
  const field=town.root.getObjectByName('RipeningWheat');
  assert.ok(field?.isInstancedMesh && field.count>200);
  assert.ok(field.material.vertexColors && field.instanceColor);
  const pos = field.geometry.getAttribute('position');
  const ears = new Box3();
  for (let j=0;j<pos.count;j++) if (pos.getY(j)>.73) ears.expandByPoint(new Vector3().fromBufferAttribute(pos,j));
  assert.ok(ears.max.x-ears.min.x>.115);
  const matrix = new Matrix4();
  const green = new Set();
  for (let i=0;i<field.count;i++) {
    field.getMatrixAt(i,matrix);
    const {x,y,z}=new Vector3().setFromMatrixPosition(matrix);
    assert.ok(Math.abs(y-sampleIslandHeight(x,z))<.064);
    assert.ok(Math.hypot(x+23,z-24.5)>3.1);
    green.add(field.instanceColor.getY(i));
  }
  assert.ok(green.size>30);
  assert.ok(town.applyBuildTool('erase',-24.5,27.5).ok);
  assert.equal(town.root.getObjectByName('RipeningWheat'),undefined);
  assert.ok(town.applyBuildTool('wheat',-24.5,27.5).ok);
  assert.ok(town.root.getObjectByName('RipeningWheat')?.count>0);
});

test('tree foliage has a lit upper crown, cool sheltered foliage and upward facing shading normals',async()=>{
  for (const kind of ['sakura','lush','cypress','pine']) {
    const {scene}=await model('tree_'+kind);
    const leaves=scene.getObjectsByProperty('isMesh',true).find(mesh=>mesh.material.alphaTest>0);
    const {position,normal,color}=leaves.geometry.attributes;
    assert.ok(color && color.count===position.count,kind+' baked canopy light');
    const mid=leaves.geometry.boundingBox.getCenter(new Vector3()).y;
    let facing=0,top=0,low=0,topCount=0;
    for(let i=0;i<position.count;i++) {
      if (normal.getY(i)>.15) facing++;
      if (position.getY(i)>mid) {top+=color.getX(i);topCount++}
      else low+=color.getX(i);
    }
    assert.ok(facing>position.count*.92,kind+' continuous canopy');
    assert.ok(top/topCount>low/(position.count-topCount)*1.15,kind+' brightness changes by height');
  }
});

test('tree bark follows short curved sections, with a flared root collar and bounded branching cost', async()=>{
  for (const species of ['lush','sakura','pine','cypress']) {
    const {scene}=await model('tree_'+species);
    const bark=scene.getObjectsByProperty('isMesh',true).find(o=>o.material.name==='M_TreeBark');
    const {index,attributes:{position:p}}=bark.geometry;
    const base=[],shaft=[];
    for(let i=0;i<p.count;i++){
      const y=p.getY(i);
      if(y<.1) base.push(p.getX(i));
      if(y>.38 && y<.61) shaft.push(p.getX(i));
    }
    const width=xs=>Math.max(...xs)-Math.min(...xs);
    assert.ok(shaft.length>=8 && width(base)>1.52*width(shaft),species+' root flare');
    let longest=0;
    for(let j=0;j<index.count;j++){
      const a=index.getX(j), b=index.getX(j%3===2?j-2:j+1);
      longest=Math.max(longest,Math.abs(p.getY(a)-p.getY(b)));
    }
    assert.ok(longest<.42,species+' straight section '+longest);
    assert.ok(index.count/3<2300,species+' bark budget');
  }
});
