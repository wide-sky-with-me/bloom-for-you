import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Box3, PerspectiveCamera, Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';

test('the village wardrobe keeps eight selectable neighbours, grounded shoes and articulated strides',async t=>{
  const bytes=readFileSync(new URL('../public/models/villagers.glb',import.meta.url));
  assert.ok(bytes.length<600000);
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const hair=scene.getObjectByName('Face').geometry.getAttribute('position');
  for(let i=0;i<hair.count;i++) {
    if(hair.getY(i)>1.311) assert.ok(Math.hypot(hair.getX(i),hair.getZ(i))<.178,'fringe penetrates hat');
  }
  const {VillagerSimulation}=await import('../src/sim/villagers.ts');
  const old=globalThis.document;
  globalThis.document={createElement:()=>({classList:{remove(){},add(){}},style:{}})};
  t.after(()=>{globalThis.document=old;});
  const sim=new VillagerSimulation({getSurfaceHeight:()=>0},{appendChild(){}},undefined,scene);
  assert.equal(sim.villagers.length,8);
  const colors=new Set();
  const outlines=new Set(), heights=new Set();
  for(const v of sim.villagers) {
    const draws=v.group.getObjectsByProperty('isMesh',true);
    assert.ok(draws.length<=11);
    assert.ok(draws.every(obj=>obj.userData.villager===v));
    const coat=v.group.getObjectByName('Coat').geometry.getAttribute('color');
    colors.add(new Vector3().fromBufferAttribute(coat,0).toArray().join(','));
    const bounds=new Box3().setFromObject(v.group,true);
    assert.ok(Math.abs(bounds.min.y)<.002 && bounds.max.y>1.23 && bounds.max.y<1.55);
    const size=new Box3().setFromObject(v.group.getObjectByName('Coat'),true).getSize(new Vector3());
    outlines.add((size.x/size.y).toFixed(2));
    heights.add(v.group.scale.y);
    for(const arm of [v.leftArm,v.rightArm]) {
      assert.ok(Math.abs(arm.position.x*v.group.scale.x)<size.x/2,'sleeve meets shoulder');
    }
  }
  assert.equal(colors.size,8);
  assert.ok(outlines.size>=5 && heights.size>=5,'distinguishable builds without relying on clothing colour');
  const person=sim.villagers[0], camera=new PerspectiveCamera();
  sim.selectedId=person.id;
  assert.match(sim.whisperToVillager(person.id,'去看看面包'),/咖啡馆/);
  let lifts=[0,0];
  for(let i=0;i<150;i++) {
    const previous=person.pos.clone();
    sim.update(1/60,i/60,camera,'sunny',900,700);
    const delta=person.pos.clone().sub(previous);
    assert.ok(delta.x*Math.sin(person.yaw)+delta.z*Math.cos(person.yaw)>=-1e-6);
    person.group.updateMatrixWorld(true);
    const feet=[person.leftLeg,person.rightLeg].map((leg,j)=>{
      const y=new Box3().setFromObject(leg,true).min.y;
      lifts[j]=Math.max(lifts[j],y);
      return y;
    });
    assert.ok(Math.abs(Math.min(...feet))<.007,'plant '+feet);
  }
  assert.ok(lifts.every(y=>y>.05));
  assert.ok(person.pos.x< -2.6);
});
