import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { seatGuests } from '../src/birthday/guests.ts';
import { Box3, Group, Vector3 } from 'three';

const path = new URL('../public/models/birthday.glb', import.meta.url);

test('all party guests have independent eyes, head, paws and planted feet in the exported asset', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  for (const id of ['Snow','Maple','Marmalade','Apricot','Pip','Sunny']) {
    const guest = scene.getObjectByName(id);
    assert.ok(guest,id);
    const get = role => guest.getObjectByName(id+'_'+role);
    for (const part of ['Head','Feet','PawL','PawR','Tail','EarL','EarR']) assert.ok(get(part),id+' '+part);
    const eyes = get('Eyes');
    assert.equal(eyes.parent,get('Head'));
    const bounds = new Box3().setFromObject(eyes,true);
    eyes.morphTargetInfluences[eyes.morphTargetDictionary.Blink] = 1;
    const closed = new Box3().setFromObject(eyes,true);
    assert.ok(closed.getSize(new Vector3()).y < bounds.getSize(new Vector3()).y*.25,id+' blink');
    const feet = new Box3().setFromObject(get('Feet'));
    assert.ok(Math.abs(feet.min.y)<.007,id+' ground');
  }
});

test('the cake stays inside its walk footprint with the wicks at flame height', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  const cake=scene.getObjectByName('Shortcake');
  assert.ok(cake);
  const box=new Box3().setFromObject(cake,true);
  assert.ok(box.max.y>1.64 && box.max.y<1.68,box.max.y);
  assert.ok(Math.abs(box.max.x)<.761 && Math.abs(box.min.x)<.761);
  for (const name of ['Parcels','Bouquet']) assert.ok(scene.getObjectByName(name));
});

test('the tapped guest leads, the others keep their feet down, and reduced motion resets the pose', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  const stage = new Group();
  const guests = seatGuests(stage,scene);
  const snow = stage.getObjectByName('Snow');
  const bear = stage.getObjectByName('Maple');
  const eyes = stage.getObjectByName('Snow_Eyes');
  const update = (time,walk=false,reduced=false) => {
    for (const guest of guests) guest.update(time,.05,false,walk,reduced);
  };
  update(.115);
  assert.equal(eyes.morphTargetInfluences[0],1);
  assert.equal(stage.getObjectByName('Pip_Eyes').morphTargetInfluences[0],0);
  const start = snow.parent.position.clone();
  assert.match(guests[0].greet(),/小绿/);
  for (let i=1;i<=4;i++) update(.115+i*.05);
  assert.ok(snow.position.y>.05);
  assert.equal(bear.position.y,0);
  update(.4,true);
  const firstStep = snow.parent.position.distanceTo(start);
  assert.ok(firstStep>0 && firstStep<.3);
  update(0,true,true);
  assert.equal(snow.position.y,0);
  assert.equal(eyes.morphTargetInfluences[0],0);
  assert.ok(snow.parent.position.distanceTo(start)>1);
  update(0,false,true);
  assert.ok(snow.parent.position.distanceTo(start)<1e-6);
});

test('the hand-held gift fits between the palms and is separate from the floor parcels', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  const gift = scene.getObjectByName('Keepsake');
  assert.ok(gift && gift.parent===scene);
  const box = new Box3().setFromObject(gift,true);
  const size = box.getSize(new Vector3());
  assert.ok(size.x>.15 && size.x<.225 && size.y<.29);
});

test('the six coats catch light at grazing angles without changing the glossy eyes or cake', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  for (const id of ['Snow','Maple','Marmalade','Apricot','Pip','Sunny']) {
    const coat=scene.getObjectByName(id+'_Face').material;
    const eye=scene.getObjectByName(id+'_Eyes').material;
    assert.ok(coat.sheen>0 && coat.sheenRoughness>.45, id+' coat');
    assert.ok(coat.roughness>eye.roughness, id+' cornea');
  }
  scene.getObjectByName('Shortcake').traverse(part=>{
    if (part.isMesh) assert.ok(!part.material.sheen);
  });
});

test('stepping aside alternates hind feet and keeps at least one planted', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  const visitors=seatGuests(new Group(), scene);
  for (const {model,update} of visitors) {
    const feet=['L','R'].map(side=>model.getObjectByName(model.name+'_Foot'+side));
    assert.ok(feet.every(Boolean), model.name+' separate feet');
    let left=false, right=false;
    for (let i=0;i<90;i++) {
      update(i/60,1/60,false,true,false);
      const [a,b]=feet.map(foot=>foot.position.y);
      assert.ok(Math.abs(Math.min(a,b))<1e-6,model.name+' contact');
      left ||= a>.02;
      right ||= b>.02;
    }
    assert.ok(left && right, model.name+' alternation');
    update(0,0,false,false,true);
    for (const foot of feet) assert.ok(foot.position.length()<1e-6);
  }
});

test('unadorned face widths stay proportional to each species and leave the neck visible', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  for (const [id,limit] of [['Snow',.64],['Maple',.68],['Pip',.57],['Sunny',.57]]) {
    const face=scene.getObjectByName(id+'_Face');
    const size=new Box3().setFromObject(face,true).getSize(new Vector3());
    assert.ok(size.x<limit && size.x>.46, id+' width '+size.x);
    assert.ok(size.y<.87,id+' head with hat');
  }
});

test('each face has a combed silhouette carried by the head mesh itself', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  for (const id of ['Snow','Maple','Marmalade','Apricot','Pip','Sunny']) {
    const face=scene.getObjectByName(id+'_Face');
    const {index,attributes} = face.geometry;
    const uses = new Uint16Array(attributes.position.count);
    for (const vertex of index.array) uses[vertex]++;
    const edges=uses.filter(n=>n===1).length;
    assert.ok(edges>1500, id+' short fur or down');
    assert.equal(attributes.color.count,attributes.position.count);
    assert.ok(attributes.normal.array.every(Number.isFinite));
  }
});

test('a daily guest breathes and blinks without moving its anchor or the source', async () => {
  const {animateGuest}=await import('../src/birthday/guests.ts');
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  const source=scene.getObjectByName('Sunny');
  const chick=source.clone(true);
  chick.position.set(.7,.25,1.1);
  chick.rotation.y=1.22;
  chick.scale.setScalar(.54);
  const pose=animateGuest(chick,'Sunny');
  const eye=chick.getObjectByName('Sunny_Eyes');
  let blinked=false;
  for (let n=0;n<300;n++) {
    pose(n/60,false);
    blinked ||= eye.morphTargetInfluences[0]>.91;
  }
  assert.ok(blinked);
  assert.equal(chick.rotation.y,1.22);
  assert.deepEqual(chick.position.toArray(),[.7,.25,1.1]);
  assert.equal(chick.scale.y,.54);
  assert.equal(source.getObjectByName('Sunny_Eyes').morphTargetInfluences[0],0);
  const head=chick.getObjectByName('Sunny_Head');
  pose(5,true);
  const still=head.quaternion.clone();
  pose(10,true);
  assert.ok(head.quaternion.equals(still));
  assert.equal(eye.morphTargetInfluences[0],0);
});

test('the daily Sunny export is an origin-centred copy with no birthday props', async () => {
  const load = url=>new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(url)).buffer,'');
  const {scene} = await load(new URL('./sunny.glb',path));
  assert.deepEqual(scene.children.map(o=>o.name),['Sunny']);
  const sunny=scene.getObjectByName('Sunny');
  assert.equal(sunny.position.length(),0);
  const party=(await load(path)).scene.getObjectByName('Sunny');
  const pieces=root=>{
    const names=[];
    root.traverse(node=>names.push(node.name));
    return names.sort();
  };
  assert.deepEqual(pieces(sunny),pieces(party));
  sunny.traverse(node=>{
    if (node===sunny) return;
    const source=party.getObjectByName(node.name);
    assert.deepEqual(node.matrix.elements,source.matrix.elements);
    if (node.isMesh) {
      assert.deepEqual(node.geometry.attributes.position.array,source.geometry.attributes.position.array);
      assert.deepEqual(node.geometry.attributes.color.array,source.geometry.attributes.color.array);
      assert.deepEqual(node.morphTargetDictionary,source.morphTargetDictionary);
    }
  });
});

test('Marmalade curls only the tail tip and both chicks chirp when greeted', async () => {
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(path)).buffer,'');
  const visitors=seatGuests(new Group(),scene);
  for (const {model,greet,update} of visitors) {
    if (!['Marmalade','Pip','Sunny'].includes(model.name)) continue;
    const tail=model.getObjectByName('Marmalade_Tail');
    const jaw=model.getObjectByName(model.name+'_Bill');
    if (tail) {
      const delta=tail.geometry.morphAttributes.position?.[tail.morphTargetDictionary?.Curl];
      assert.ok(delta,'missing cat curl');
      const base=tail.geometry.attributes.position;
      for (let i=0;i<base.count;i++) {
        if (base.getY(i)<0) assert.equal(delta.getX(i),0);
      }
    } else assert.ok(jaw,model.name+' lower bill');
    greet();
    let peak=0;
    const movement=()=>tail ? tail.morphTargetInfluences[tail.morphTargetDictionary.Curl] : jaw.rotation.x;
    for (let i=0;i<36;i++) {
      update(i/30,1/30,false,false,false);
      peak=Math.max(peak,movement());
    }
    assert.ok(peak>(tail ? .55 : .18),model.name+' reply');
    update(1.2,0,false,false,true);
    assert.equal(movement(),0);
  }
});
