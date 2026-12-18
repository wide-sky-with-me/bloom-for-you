import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, Box3, Ray, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDuet } from '../src/world/duet.ts';
import { expression } from '../src/world/expression.ts';

const file = readFileSync(new URL('../public/models/cottage-home.glb', import.meta.url));
// Exercise the real rig and tracks without a browser image decoder.
const loader = new GLTFLoader().register(() => ({ name: 'geometry-only', loadTexture: () => Promise.resolve(null) }));
const { scene, animations } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
const mixer = new AnimationMixer(scene);
const action = name => mixer.clipAction(animations.find(clip => clip.name === name));
const residents = [
  ['actor01', 'xiaoran'],
  ['actor02', 'xiaolv'],
];
const worldPosition = name => scene.getObjectByName(name).getWorldPosition(new Vector3());
const faces = residents.map(([id, name]) =>
  scene.getObjectByName(id + '__' + (name === 'xiaoran' ? '27' : '25') + '__' + name + '_faceField'));
test.afterEach(() => mixer.stopAllAction());

test('empty hands relax below both elbows after the tea scene', () => {
  action('Afternoon_Tea_Master').play();
  mixer.update(4);
  mixer.stopAllAction();
  for (const [, name] of residents) action(name + '_Idle').play();
  mixer.update(.4);
  for (const [id, name] of residents) {
    const y = bone => worldPosition(id + '__J_Bip_' + bone).y;
    for (const side of ['L', 'R']) {
      const drop = y(side + '_LowerArm') - y(side + '_Hand');
      assert.ok(drop > .08, name + ' ' + side + ' wrist drop ' + drop.toFixed(3));
    }
  }
});

test('both residents can wave and the cup stays with the hand when returning to tea', () => {
  const left = () => worldPosition('actor01__J_Bip_L_Hand');
  const right = () => worldPosition('actor02__J_Bip_R_Hand');
  for (const [, name] of residents) action(name + '_Wave').play();
  mixer.update(0);
  const start = [left(), right()];
  mixer.update(1);
  assert.ok(left().y - start[0].y > .2 && right().y - start[1].y > .2);
  mixer.stopAllAction();
  action('Afternoon_Tea_Master').play();
  mixer.update(0);
  const cup = () => worldPosition('actor01__57__手拉坯茶杯');
  const rest = cup(), grip = rest.distanceTo(left());
  mixer.update(8);
  assert.ok(cup().y - rest.y > .15);
  assert.ok(Math.abs(cup().distanceTo(left()) - grip) < .001);
});

test('hair, hand and shoe contours retain close-up detail after export', () => {
  for (const [id] of residents) {
    const {index,attributes:{position:p}} = scene.getObjectByName(id+'__5__mesh_0').geometry;
    for(const region of [v=>v.y>.8,v=>v.y<.38&&v.y>.24&&Math.abs(v.z)>.135,v=>v.y<.065]){
      const lengths = [];
      const a=new Vector3(), b=new Vector3();
      for(let i=0;i<index.count;i++){
        a.fromBufferAttribute(p,index.getX(i));
        b.fromBufferAttribute(p,index.getX(i%3===2?i-2:i+1));
        if(region(a)&&region(b)) lengths.push(a.distanceTo(b));
      }
      lengths.sort((a,b)=>a-b);
      assert.ok(lengths.length && lengths[Math.floor(.9*lengths.length)]<.012,
        id+' coarse edge '+lengths[Math.floor(.9*lengths.length)]);
    }
  }
});

test('the skin and hair atlas uses a diffuse finish and retains eyelid shapes', () => {
  for (const [i, [id]] of residents.entries()) {
    const skin = scene.getObjectByName(id + '__5__mesh_0').material;
    assert.equal(skin.metalness, 0);
    assert.ok(skin.roughness >= .75);
    const face = faces[i];
    assert.equal(face.morphTargetDictionary.face_blink, 0);
    assert.equal(face.geometry.attributes.position.count, face.geometry.morphAttributes.position[0].count);
  }
});

test('the crown is narrower than the shoulders and the eyes remain aligned with their lids', () => {
  for (const [i,[id]] of residents.entries()) {
    const actor = scene.getObjectByName(id+'__Placement');
    const body = actor.getObjectByName(id+'__5__mesh_0');
    const p = body.geometry.attributes.position;
    let low = Infinity, high = -Infinity, top = 0;
    for (let j=0;j<p.count;j++) {
      if (p.getY(j)<.7) continue;
      low=Math.min(low,p.getZ(j));
      high=Math.max(high,p.getZ(j));
      top=Math.max(top,p.getY(j));
    }
    const span = high-low;
    assert.ok(span<.25 && span>.17 && top/span>3.6, id+' crown width '+span+' for height '+top);
    const lids = actor.getObjectsByProperty('isMesh',true).find(m=>m.name.endsWith('_eyelidReserve'));
    // Compare layers in the same bind pose, without summing extreme offsets
    // of the four mutually exclusive blink stages.
    const bounds = mesh=>new Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
    const face = bounds(faces[i]), eyes = bounds(lids);
    assert.ok(face.containsBox(eyes),id+' lids detached from face');
    assert.ok(eyes.max.z-eyes.min.z < span*.6);
    assert.ok(eyes.max.y-eyes.min.y < .048);
  }
});

test('the lower locks fall behind the sleeves without ballooning under the ears', () => {
  const p = scene.getObjectByName('actor02__5__mesh_0').geometry.attributes.position;
  const hair = [];
  for (let j=0;j<p.count;j++) {
    if (p.getY(j)>.5 && p.getY(j)<.62 && p.getX(j)<.01) hair.push(Math.abs(p.getZ(j)));
  }
  assert.ok(hair.length>1000);
  assert.ok(Math.max(...hair)<.152, 'loose hair edge '+Math.max(...hair));
  const nape = Array(7).fill(0);
  for (let j=0;j<p.count;j++) {
    const row=Math.floor((p.getY(j)-.645)/.005);
    if (row>=0 && row<nape.length && p.getX(j)<.041) {
      nape[row]=Math.max(nape[row],Math.abs(p.getZ(j)));
    }
  }
  assert.ok(Math.max(...nape)-Math.min(...nape)<.006, 'kink at the nape '+nape);
});

test('fine portrait patch edges meet adjacent coarse triangles even while smiling', () => {
  const point = new Vector3(), mid = new Vector3(), end = new Vector3();
  for (const face of faces) {
    const {index, attributes, morphAttributes} = face.geometry;
    for (const layer of [attributes.position, morphAttributes.position[face.morphTargetDictionary.face_smile]]) {
      let splits=0;
      for(let j=0;j<index.count;) {
        const start=index.getX(j);
        if (index.getX(j+1)===start+2) { j+=3; continue; }
        point.fromBufferAttribute(layer,start);
        mid.fromBufferAttribute(layer,start+2);
        end.fromBufferAttribute(layer,start+4);
        assert.ok(point.lerp(end,.5).distanceTo(mid)<1e-6, 'split cheek edge at '+start);
        j+=48;
        splits++;
      }
      assert.ok(splits>1000);
    }
  }
});

test('the tea loop keeps both people and their shoes by the table through the repeat', () => {
  action('Afternoon_Tea_Master').reset().play();
  mixer.setTime(6);
  const marks = residents.map(([id]) => {
    const root = id+'__Placement';
    const feet = ['L','R'].map(side=>id+'__J_Bip_'+side+'_Foot');
    return { root, feet, spot:worldPosition(root), shoes:feet.map(worldPosition) };
  });
  for(let frame=360;frame<=60*22;frame++) {
    mixer.setTime(frame/60);
    for(const {root,feet,spot,shoes} of marks) {
      assert.ok(worldPosition(root).distanceTo(spot)<.001,root+' leaves the table at '+frame/60);
      for(const [i,foot] of feet.entries()) {
        assert.ok(worldPosition(foot).distanceTo(shoes[i])<.012,foot+' slides at '+frame/60);
      }
    }
  }
});

test('the idle clips blink independently without changing the duration or overriding the tea animation', () => {
  for (const [, name] of residents) action(name + '_Idle').reset().play();
  const blink = () => faces.map(face => face.morphTargetInfluences[face.morphTargetDictionary.face_blink]);
  mixer.update(.91);
  assert.deepEqual(blink(), [1, 0]);
  mixer.update(.66);
  assert.deepEqual(blink(), [0, 1]);
  mixer.update(1.63);
  assert.deepEqual(blink(), [0, 0]);
  for (const [, name] of residents) assert.ok(Math.abs(action(name + '_Idle').getClip().duration - 3.2) < 1e-5);
  mixer.stopAllAction();
  const tea = action('Afternoon_Tea_Master').reset().play();
  assert.equal(tea.getClip().duration, 16);
  mixer.update(.91);
  assert.deepEqual(blink(), [1, 0]);
});

test('the cheek and lip correctives change light direction on the moving facial surface', () => {
  for(const face of faces) {
    const normals=face.geometry.attributes.normal;
    for(const name of ['face_cheek','face_purse']) {
      const change=face.geometry.morphAttributes.normal[face.morphTargetDictionary[name]];
      let responsive=0;
      for(let j=0;j<change.count;j++) {
        const delta=new Vector3().fromBufferAttribute(change,j);
        if(delta.length()>.024) responsive++;
        assert.ok(Math.abs(delta.add(new Vector3().fromBufferAttribute(normals,j)).length()-1)<.001);
      }
      assert.ok(responsive>80,face.name+' missing '+name+' shading');
    }
  }
});

test('the moving lids cover a round iris instead of flattening it during a blink', () => {
  for (const face of faces) {
    const {position, _surface} = face.geometry.attributes;
    const blink = face.geometry.morphAttributes.position[face.morphTargetDictionary.face_blink];
    const open=[], half=[];
    for(let j=0;j<position.count;j++) {
      if(_surface.getZ(j)<.82) continue;
      open.push(position.getY(j));
      half.push(position.getY(j)+.5*blink.getY(j));
    }
    const span=values=>Math.max(...values)-Math.min(...values);
    assert.ok(open.length>500 && span(half)>.9*span(open),face.name+' iris collapsed');
  }
});

test('a closed smile covers the iris through a turn in either direction', () => {
  function pose(mesh,weights) {
    const {attributes:{position}, morphAttributes}=mesh.geometry;
    const layers=Object.entries(weights).map(([key,w])=>[morphAttributes.position[mesh.morphTargetDictionary[key]],w]);
    const delta=new Vector3();
    return Array.from({length:position.count},(_,j)=>{
      const p=new Vector3().fromBufferAttribute(position,j);
      for(const [layer,w] of layers) p.addScaledVector(delta.fromBufferAttribute(layer,j),w);
      return p;
    });
  }
  for(const [i,[id]] of residents.entries()) {
    const lids=scene.getObjectByName(id+'__Placement').getObjectsByProperty('isMesh',true)
      .find(m=>m.name.endsWith('_eyelidReserve'));
    const folded=pose(lids,{lid_fold_100:1});
    const {index,attributes:{color}}=lids.geometry;
    const iris=faces[i].geometry.attributes._surface;
    const samples=pose(faces[i],{face_blink:1,face_cheek:.9,face_smile:1,face_tender:-.1,face_brow:.08})
      .filter((_,j)=>j%5===0 && iris.getZ(j)>.88);
    const ray=new Ray(), hit=new Vector3();
    for(const angle of [-.6,0,.6]) {
      ray.direction.set(Math.cos(angle),0,Math.sin(angle));
      const covered=samples.filter(p=>{
        ray.origin.copy(p);
        for(let j=0;j<index.count;j+=3) {
          const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);
          if(ray.intersectTriangle(folded[a],folded[b],folded[c],false,hit)
              && color.getW(a)+color.getW(b)+color.getW(c)>3*.95) return true;
        }
        return false;
      });
      assert.ok(covered.length>samples.length*.96,id+' eye exposed at '+angle);
    }
  }
});

test('fine lash tips follow the upper lids in all four folds within the original draw', () => {
  for(const [id] of residents) {
    const actor=scene.getObjectByName(id+'__Placement');
    const lids=actor.getObjectsByProperty('isMesh',true).find(m=>m.name.endsWith('_eyelidReserve'));
    const {index,attributes:{position:p},morphAttributes}=lids.geometry;
    const skin=4*43*12;
    assert.ok(p.count>skin && p.count<=skin+240);
    assert.ok(index.array instanceof Uint16Array && index.array.some(i=>i>=skin));
    for(const fold of morphAttributes.position) {
      assert.equal(fold.count,p.count);
      let moving=0;
      for(let j=skin;j<p.count;j++) if(fold.getY(j)<-.002) moving++;
      assert.ok(moving>(p.count-skin)*.7);
    }
  }
});

test('closed eyelids contain no dark hair samples and sleeve linings curve around the arm', () => {
  for (const [id] of residents) {
    const actor = scene.getObjectByName(id + '__Placement');
    const lids = actor.getObjectByName(id === 'actor01' ? 'actor01__28__xiaoran_eyelidReserve' : 'actor02__26__xiaolv_eyelidReserve');
    const color = lids.geometry.attributes.color;
    for (let i = 0; i < color.count; i++) {
      assert.ok(color.getX(i) > .19, 'foreign dark sample on lid at vertex ' + i);
    }
    for (const suffix of ['7__mesh_0_2', '8__mesh_0_3']) {
      const { normal } = actor.getObjectByName(id + '__' + suffix).geometry.attributes;
      assert.ok(normal.array.some((n, i) => i % 3 === 0 && Math.abs(n) > .45), 'flat inner sleeve');
    }
  }
});

test('sleeve and body panels share their seam during an arm swing', t => {
  const {actors,duet}=stagePair(t);
  for(const [,name] of residents) action(name+'_Idle').reset().play();
  mixer.update(.3);
  for(const [i,actor] of actors.entries()){
    duet.stride(i,1.05,.18);
    actor.updateMatrixWorld(true);
    const mesh=n=>actor.getObjectByName(residents[i][0]+'__'+n+'__mesh_0'+(n===5?'':'_'+(n-5)));
    const key=(obj,j)=>new Vector3().fromBufferAttribute(obj.geometry.attributes.position,j).toArray().join(',');
    const point=(obj,j)=>obj.localToWorld(obj.getVertexPosition(j,new Vector3()));
    for(const n of [7,8]){
      const panel=mesh(n), cloth=mesh(n-2);
      const rim=new Map(Array.from({length:cloth.geometry.attributes.position.count},(_,j)=>[key(cloth,j),j]));
      let matches=0;
      for (const j of new Set(panel.geometry.index.array)) {
        const k=rim.get(key(panel,j));
        if(k===undefined) continue;
        assert.ok(point(cloth,k).distanceTo(point(panel,j))<.0001,'open seam on '+panel.name);
        matches++;
      }
      assert.ok(matches>500);
    }
  }
});

test('each underarm is sealed except along the original seam with the clothing', () => {
  for (const [id] of residents) {
    const key = (position, i) => new Vector3().fromBufferAttribute(position, i).toArray().join(',');
    const sleeve = scene.getObjectByName(id + '__6__mesh_0_1').geometry.attributes.position;
    const rim = new Set(Array.from({ length: sleeve.count }, (_, i) => key(sleeve, i)));
    for (const suffix of ['7__mesh_0_2', '8__mesh_0_3']) {
      const { index, attributes } = scene.getObjectByName(id + '__' + suffix).geometry;
      const edges = new Map();
      for (let i = 0; i < index.count; i++) {
        const a = index.getX(i), b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
        assert.notEqual(a, b);
        const edge = Math.min(a, b) + '/' + Math.max(a, b);
        if (edges.has(edge)) edges.delete(edge);
        else edges.set(edge, [a, b]);
      }
      for (const edge of edges.values()) {
        assert.ok(edge.every(i => rim.has(key(attributes.position, i))), id + ' open edge in ' + suffix);
      }
    }
  }
});

function stagePair(t, groundAt) {
  const actors = residents.map(([id]) => scene.getObjectByName(id + '__Placement'));
  const starts = actors.map(a => ({ position:a.position.clone(), rotation:a.rotation.clone() }));
  const duet = createDuet(actors, groundAt);
  t.after(() => {
    duet.restore();
    actors.forEach((actor,i) => {
      actor.position.copy(starts[i].position);
      actor.rotation.copy(starts[i].rotation);
    });
  });
  return { actors, duet };
}

test('waving lifts the forearm above the elbow and swaying alternates the lead arm', t => {
  const { actors, duet } = stagePair(t);
  for (const actor of actors) actor.rotation.set(0,0,0);
  for (const kind of ['wave','dance']) {
    mixer.stopAllAction();
    const actions = residents.map(([,name]) => action(name+(kind==='wave'?'_Wave':'_Dance_Sway')).reset().play());
    for (const phase of [.25,.75]) {
      mixer.setTime(phase*actions[0].getClip().duration);
      duet.gesture(kind,phase);
      residents.forEach(([id],i) => {
        const joint = (side,name) => worldPosition(id+'__J_Bip_'+side+'_'+name);
        if (kind==='wave') {
          const side = i ? 'R' : 'L';
          assert.ok(joint(side,'Hand').y > joint(side,'LowerArm').y + .06);
          assert.ok(joint(side,'Middle1').y > joint(side,'Hand').y);
        } else {
          const difference = joint('L','Hand').y - joint('R','Hand').y;
          assert.ok((phase < .5 ? 1 : -1)*difference > .1);
        }
      });
      duet.restore();
    }
  }
});

for (const grade of [0,-.16,.16]) test('soles roll heel to toe with continuous support on grade '+grade, t => {
  const floor = (x,z)=>grade*z;
  const { actors, duet } = stagePair(t,floor);
  for (const [, name] of residents) action(name + '_Idle').reset().play();
  actors.forEach(actor => {
    actor.position.set(0,0,0);
    actor.rotation.set(0,0,0);
  });
  mixer.update(0);
  const walkers = residents.map(([id],i) => {
    const mesh = actors[i].getObjectByName(id+'__5__mesh_0');
    const p = mesh.geometry.attributes.position;
    const shoes = ['L','R'].map(side => {
      const sole = [];
      for (let j=0;j<p.count;j++) {
        if (p.getY(j)<.035 && (p.getZ(j)<(i ? -.005 : .003))===(side==='L')) sole.push(j);
      }
      const pitch = () => {
        const joint = n => worldPosition(id+'__J_Bip_'+side+'_'+n);
        const toe = joint('ToeBase').sub(joint('Foot'));
        return Math.atan2(toe.y,toe.z);
      };
      return { sole, pitch, rest:pitch(), roll:[] };
    });
    return {mesh,shoes};
  });
  const point = new Vector3();
  for (let frame=0; frame<118; frame++) {
    duet.restore();
    mixer.update(1/60);
    walkers.forEach(({mesh, shoes},i) => {
      duet.stride(i,frame<96 ? 1.05 : 0,1/60);
      actors[i].updateMatrixWorld(true);
      const heights = shoes.map(({sole,pitch,rest,roll}) => {
        let bottom=Infinity;
        for (const j of sole) {
          mesh.localToWorld(mesh.getVertexPosition(j,point));
          bottom=Math.min(bottom,point.y-floor(point.x,point.z));
        }
        if (bottom<.012) roll.push(pitch()-rest);
        return bottom;
      });
      const ground = Math.min(...heights);
      const onSlope = grade && frame>=12 && frame<96;
      if (!grade || onSlope) assert.ok(ground>-.006 && ground<.012, 'sole height '+ground+' at '+frame+' actor '+i);
    });
  }
  for (const {shoes} of walkers) for (const {roll} of shoes) {
    assert.ok(Math.max(...roll)-Math.atan(grade)>.12,'heel never strikes first');
    assert.ok(Math.min(...roll)-Math.atan(grade)<-.22,'heel never rises on push-off');
  }
});

for (const speed of [.86,1.05]) test('the heel slows before contact and both residents transfer weight at '+speed, t => {
  const {actors,duet} = stagePair(t);
  for (const [,name] of residents) action(name+'_Idle').reset().play();
  const dt=1/120;
  for (const [i,actor] of actors.entries()) {
    actor.rotation.set(0,0,0);
    const mesh = actor.getObjectByName(residents[i][0]+'__5__mesh_0');
    const p=mesh.geometry.attributes.position;
    const soles=[[],[]];
    for (let j=0;j<p.count;j++) if(p.getY(j)<.035) soles[Number(p.getZ(j)>0)].push(j);
    const point=new Vector3(), last=new Float32Array(p.count);
    const head=residents[i][0]+'__J_Bip_C_Head';
    let previous;
    let both=0, skid=0;
    for(let f=0;f<155;f++) {
      duet.restore();
      mixer.update(dt);
      actor.position.set(0,0,speed*f*dt);
      duet.stride(i,speed,dt);
      actor.updateMatrixWorld(true);
      const height=worldPosition(head).y;
      if(f>30) assert.ok(Math.abs(height-previous)/dt<.6,'head jerk on landing');
      previous=height;
      const heights=soles.map(vertices=>{
        let y=Infinity, speed=0;
        for (const j of vertices) {
          mesh.localToWorld(mesh.getVertexPosition(j,point));
          if(point.y<y) { y=point.y; speed=(point.z-last[j])/dt; }
          last[j]=point.z;
        }
        if(f>30 && y<.004) skid=Math.max(skid,Math.abs(speed));
        return y;
      });
      if (f>30 && Math.max(...heights)<.005) both++;
    }
    assert.ok(skid<.7,'ground speed at contact '+skid);
    assert.ok(both>=10,'no weight transfer between steps');
  }
});

test('both feet step through a standing turn, with one foot supporting the body', t => {
  const {actors,duet} = stagePair(t);
  for (const [,name] of residents) action(name+'_Idle').reset().play();
  mixer.update(0);
  actors.forEach((actor,i)=>{
    const feet = ['L','R'].map(side=>residents[i][0]+'__J_Bip_'+side+'_Foot');
    const body=actor.getObjectByName(residents[i][0]+'__5__mesh_0');
    const positions=body.geometry.attributes.position;
    const soles=[];
    for(let j=0;j<positions.count;j++) if(positions.getY(j)<.035) soles.push(j);
    const shoe=new Vector3();
    actor.position.set(0,0,0);
    actor.rotation.set(0,0,0);
    const rest = feet.map(name=>worldPosition(name).y);
    const lifts = [0,0];
    for (let f=0; f<=30; f++) {
      duet.restore();
      actor.rotation.y = f*Math.PI/30;
      duet.stride(i,0,1/60);
      actor.updateMatrixWorld(true);
      for(const j of soles) {
        body.localToWorld(body.getVertexPosition(j,shoe));
        assert.ok(shoe.y>-.002,'shoe tipped below floor by '+(-shoe.y));
      }
      const heights=feet.map((name,j)=>worldPosition(name).y-rest[j]);
      assert.ok(Math.min(...heights)<.012, 'no support');
      heights.forEach((y,j)=>lifts[j]=Math.max(y,lifts[j]));
    }
    for (const lift of lifts) assert.ok(lift>.022,'foot dragged through the turn');
  });
});

test('starting a run from rest does not snap either ankle to a full stride', t => {
  const { actors, duet } = stagePair(t);
  for (const [, name] of residents) action(name + '_Idle').reset().play();
  mixer.update(0);
  actors.forEach((actor,i) => {
    const feet = ['L','R'].map(side=>residents[i][0]+'__J_Bip_'+side+'_Foot');
    const rest = feet.map(worldPosition);
    duet.stride(i,2.65,1/60);
    feet.forEach((name,j)=>assert.ok(worldPosition(name).distanceTo(rest[j])<.025,name));
  });
});

test('a stride alternates planted feet, lifts each shoe, and bends both knees forward', t => {
  const { actors, duet } = stagePair(t);
  for (const [, name] of residents) action(name + '_Idle').reset().play();
  for (const actor of actors) { actor.position.set(0,0,0); actor.rotation.set(0,0,0); }
  const samples = residents.map(() => []);
  for (let frame=0;frame<96;frame++) {
    duet.restore();
    mixer.update(1/60);
    residents.forEach(([id],i) => {
      duet.stride(i,1.85,1/60);
      if (frame < 20) return;
      const legs = ['L','R'].map(side => {
        const joint = name => worldPosition(id+'__J_Bip_'+side+'_'+name);
        const hip=joint('UpperLeg'), knee=joint('LowerLeg'), foot=joint('Foot');
        const bend=knee.clone().sub(hip.clone().lerp(foot,.5)).z;
        return { bend, height:foot.y, z:foot.z+1.85*frame/60 };
      });
      samples[i].push(legs);
    });
  }
  for (const frames of samples) for (const leg of [0,1]) {
    const values=frames.map(frame=>frame[leg]);
    assert.ok(Math.max(...values.map(v=>v.bend)) > .09);
    assert.ok(Math.min(...values.map(v=>v.bend)) >= 0);
    assert.ok(Math.max(...values.map(v=>v.height)) - Math.min(...values.map(v=>v.height)) > .065);
    assert.ok(values.some((v,i)=>i>=6 && Math.abs(values[i-6].z-v.z)<.01 && v.height<.12));
  }
});

test('each raised sleeve separates from the waist without stretching a strip of the jacket or dress', t => {
  const { actors, duet } = stagePair(t);
  for (const [,name] of residents) action(name+'_Dance_Sway').play();
  for (const phase of [.25,.75]) {
    duet.restore();
    mixer.setTime(2.4*phase);
    duet.gesture('dance',phase);
    for (const [i, actor] of actors.entries()) {
      actor.updateMatrixWorld(true);
      const body = actor.getObjectByName(residents[i][0]+'__5__mesh_0');
      const { index, attributes: {position} } = body.geometry;
      const points = [], rest = [];
      for (let j=0;j<position.count;j++) {
        if (position.getY(j) > .51 || position.getY(j) < .29) continue;
        rest[j] = new Vector3().fromBufferAttribute(position,j);
        points[j] = body.getVertexPosition(j,new Vector3());
      }
      for (let k=0;k<index.count;k++) {
        const a = index.getX(k), b = index.getX(k%3===2?k-2:k+1);
        if (!points[a] || !points[b]) continue;
        // The lining spans the sleeve's width even at rest. Measure how
        // much the arm movement stretches it in the one-metre bind space.
        const stretch = points[a].distanceTo(points[b]) - rest[a].distanceTo(rest[b]);
        assert.ok(stretch < .04,'stretched underarm '+i+' at '+k);
      }
    }
  }
});

test('body vertices have normalized weights and use each joint only once', () => {
  for (const [id] of residents) {
    const {skinIndex,skinWeight} = scene.getObjectByName(id+'__5__mesh_0').geometry.attributes;
    for (let i=0;i<skinIndex.count;i++) {
      const active = [0,1,2,3].filter(k=>skinWeight.getComponent(i,k)>0);
      const total = active.reduce((sum,k)=>sum+skinWeight.getComponent(i,k),0);
      assert.ok(Math.abs(total-1) < 1e-5);
      assert.equal(new Set(active.map(k=>skinIndex.getComponent(i,k))).size,active.length);
    }
  }
});

test('moving the fingers cannot pull the hem of the dress', () => {
  const body = scene.getObjectByName('actor02__5__mesh_0');
  const {position,skinIndex,skinWeight} = body.geometry.attributes;
  for (let i=0;i<position.count;i++) {
    if (position.getY(i) > .31) continue;
    for (let j=0;j<4;j++) {
      const weight = skinWeight.getComponent(i,j);
      if (weight) assert.doesNotMatch(body.skeleton.bones[skinIndex.getComponent(i,j)].name,
        /Arm|Hand|Thumb|Index|Middle|Ring|Little/);
    }
  }
});

test('the knees stay behind the front of the dress at walking and running speeds', t => {
  const { actors, duet } = stagePair(t);
  action('xiaolv_Idle').reset().play();
  actors[1].position.set(0,0,0);
  actors[1].rotation.set(0,0,0);
  const dress = scene.getObjectByName('actor02__5__mesh_0');
  const { attributes: { position }, index } = dress.geometry;
  // In the original scan +X faces forward. Sample the knee surfaces and
  // raycast the deformed front panel at the same horizontal and vertical position.
  const knees = [], panel = [], vertices = new Map();
  for (let i=0;i<position.count;i++) {
    const { x,y,z } = new Vector3().fromBufferAttribute(position,i);
    if (y>.19 && y<.23 && x>.05 && x<.085 && Math.abs(z)<.08) knees.push(i);
    if (y>.14 && y<.33 && x>.095 && Math.abs(z)<.12) vertices.set(i,new Vector3());
  }
  for (let i=0;i<index.count;i+=3) {
    const face = [0,1,2].map(j=>vertices.get(index.getX(i+j)));
    if (face.every(Boolean)) panel.push(face);
  }
  assert.ok(knees.length && panel.length);
  const ray = new Ray(), hit = new Vector3(), kneePoint = new Vector3();
  for (const speed of [1.85,3.65]) {
    let covered = 0;
    for (let frame=0;frame<44;frame++) {
      duet.restore();
      mixer.update(1/60);
      duet.stride(1,speed,1/60);
      actors[1].updateMatrixWorld(true);
      for (const [i,p] of vertices) dress.localToWorld(dress.getVertexPosition(i,p));
      for (const knee of knees) {
        dress.localToWorld(dress.getVertexPosition(knee,kneePoint));
        ray.origin.copy(kneePoint).setZ(1);
        ray.direction.set(0,0,-1);
        // The lower edge swings above the shin. Only compare depths where
        // the projected leg and fabric actually overlap.
        let front = -Infinity;
        for (const [a,b,c] of panel) {
          if (ray.intersectTriangle(a,b,c,false,hit)) front = Math.max(front,hit.z);
        }
        if (front === -Infinity) continue;
        covered++;
        assert.ok(front >= kneePoint.z, 'exposed knee '+knee+' at '+speed+' frame '+frame);
      }
    }
    assert.ok(covered > knees.length * 22);
  }
});

test('the moving pair can hold either hand and restore the same idle pose', t => {
  const { actors, duet } = stagePair(t);
  for (const [, name] of residents) action(name + '_Idle').reset().play();
  for (const side of [-1,1]) {
    const names = ['actor01__J_Bip_'+(side===1?'L':'R'), 'actor02__J_Bip_'+(side===1?'R':'L')];
    actors.forEach((actor,i)=>{
      actor.position.set(i*side*.64,i*.05,0);
      actor.rotation.set(0,0,0);
    });
    for (let frame=0;frame<70;frame++) {
      mixer.update(1/60);
      const before = names.map(n=>worldPosition(n+'_Hand'));
      const speed = frame<35 ? 1.85 : 3.65;
      duet.stride(0,speed,1/60);
      duet.stride(1,speed,1/60);
      duet.pose({kind:'hold',side,ready:true},1,frame/60);
      const palms = names.map(n=>worldPosition(n+'_Hand').lerp(worldPosition(n+'_Middle1'),.72));
      assert.ok(palms[0].distanceTo(palms[1]) < .055);
      assert.ok(palms[0].z > palms[1].z, 'the leading palm flips when swapping sides');
      assert.ok(worldPosition(names[0]+'_Thumb3').z > palms[1].z-.012, 'thumb through the other hand');
      duet.restore();
      names.forEach((n,i)=>assert.ok(before[i].distanceTo(worldPosition(n+'_Hand')) < 1e-6));
    }
  }
});

test('hands meet at palm height through the walk cycle and poses release without changing the rig', t => {
  const { actors, duet } = stagePair(t);
  const palm = (actor, side) => worldPosition(actor+'__J_Bip_'+side+'_Hand')
    .lerp(worldPosition(actor+'__J_Bip_'+side+'_Middle1'), .72);
  for (const [, name] of residents) action(name + '_Walk_In_Place').play();
  for (let i=0; i<25; i++) {
    duet.restore();
    mixer.update(.05);
    actors.forEach((a,j) => {
      a.position.set(j*.64,j*.05,0);
      a.rotation.set(0,0,0);
    });
    const wrist = () => worldPosition('actor01__J_Bip_L_Hand');
    const before = wrist();
    duet.pose({kind:'hold', side:1, ready:true},1);
    const gap = palm('actor01','L').distanceTo(palm('actor02','R'));
    assert.ok(gap < .055, 'gap ' + gap);
    for (const [id,side,other] of [['actor01','L',palm('actor02','R')],['actor02','R',palm('actor01','L')]]) {
      const joint = name => worldPosition(id+'__J_Bip_'+side+'_'+name);
      const axis = joint('Middle1').sub(joint('Hand')).normalize();
      const curl = joint('Middle3').sub(joint('Middle1')).projectOnPlane(axis);
      assert.ok(curl.dot(other.sub(palm(id,side))) > 0, 'fingers curl away from the other palm');
    }
    duet.restore();
    assert.ok(before.distanceTo(wrist()) < 1e-6);
  }
});

test('the two arms wrap around opposite shoulders and both pairs of feet hang outside the pier', t => {
  const { actors, duet } = stagePair(t);
  for (const [, name] of residents) action(name + '_Idle').reset().play();
  mixer.update(.1);
  actors.forEach((actor,i) => {
    actor.position.set(i*.64,0,0);
    actor.rotation.set(0, i ? -Math.PI/2 : Math.PI/2, 0);
  });
  duet.pose({kind:'hug', side:1, ready:true},1);
  for (const side of ['L','R']) {
    const first = worldPosition('actor01__J_Bip_'+side+'_Hand');
    const second = worldPosition('actor02__J_Bip_'+side+'_Hand');
    assert.ok(first.x > .32 && second.x < .32);
    assert.ok(first.z * second.z < 0);
    assert.ok(Math.abs(first.z) > .12 && Math.abs(second.z) > .12, 'wrist inside the other torso');
  }
  duet.restore();
  for (const actor of actors) actor.rotation.set(0,0,0);
  duet.pose({kind:'sunset', side:1, ready:true},1);
  for (const [id] of residents) {
    for (const side of ['L','R']) {
      const joint = name => worldPosition(id+'__J_Bip_'+side+'_'+name);
      const hip = joint('UpperLeg'), knee = joint('LowerLeg'), foot = joint('Foot');
      assert.ok(hip.y > .08 && hip.y < .14);
      assert.ok(Math.abs(hip.y-knee.y) < .02);
      assert.ok(knee.z > .53 && foot.z > .53 && foot.y < 0);
      const hand = joint('Hand');
      assert.ok(hand.y > knee.y+.07 && hand.z > hip.z+.07, 'hand inside the lap');
    }
  }
});

test('both sleeves have weighted shoulder and forearm helpers and facial keys survive the tea mix', () => {
  action('Afternoon_Tea_Master').reset().play();
  mixer.update(5.35);
  for (const [i,[id]] of residents.entries()) {
    const parts = ['5__mesh_0', '6__mesh_0_1'].map(name=>scene.getObjectByName(id+'__'+name));
    for (const side of ['L','R']) for (const role of ['Deltoid','ForearmRoll']) {
      const joint = id+'__J_Bip_'+side+'_'+role;
      assert.ok(scene.getObjectByName(joint),joint);
      assert.ok(parts.some(mesh=>{
        const bone = mesh.skeleton.bones.findIndex(b=>b.name===joint);
        const {skinIndex,skinWeight} = mesh.geometry.attributes;
        return skinIndex.array.some((j,k)=>j===bone && skinWeight.array[k]>0);
      }),joint+' needs a skin weight');
    }
    for (const mesh of [parts[0],faces[i]]) {
      for (const key of ['face_brow','face_tender','face_purse','face_cheek']) {
        const slot = mesh.morphTargetDictionary[key];
        assert.equal(mesh.morphTargetInfluences[slot],0,key+' should leave tea unchanged');
        assert.ok(mesh.geometry.morphAttributes.position[slot].array.some(v=>Math.abs(v)>.0001));
      }
    }
  }
  assert.ok(faces[0].morphTargetInfluences[3]>.94);
});

test('outdoor blinks have individual spacing, steady rest and continuous eyelid coverage', t => {
  const events=[];
  for(const [i,[id,name]] of residents.entries()) {
    const actor=scene.getObjectByName(id+'__Placement');
    const face=expression(actor,!!i);
    t.after(()=>face.reset());
    const lids=actor.getObjectsByProperty('isMesh',true).find(m=>m.name.endsWith('_eyelidReserve'));
    const starts=[];
    const amount=()=>faces[i].morphTargetInfluences[faces[i].morphTargetDictionary.face_blink];
    action(name+'_Idle').reset().play();
    let closed=false;
    for(let frame=0;frame<60*18;frame++) {
      face.restore();
      mixer.setTime(frame/60);
      face.live(frame/60,1/60,{action:'idle',mix:1},.87,.94,0,0);
      const coverage=lids.morphTargetInfluences.reduce((s,x,k)=>s+x*(k+1)/4,0);
      assert.ok(Math.abs(coverage-amount())<1e-6);
      if(!closed && amount()>.9) starts.push(frame);
      closed=amount()>.9;
    }
    assert.ok(starts.length>=4 && starts.length<10);
    const gaps=starts.slice(1).map((f,k)=>f-starts[k]);
    assert.ok(Math.max(...gaps)-Math.min(...gaps)>30,id+' repeats the idle loop');
    events.push(starts);
    face.restore();
    mixer.setTime(starts[0]/60);
    face.live(starts[0]/60,1/60,{action:'idle',mix:1,still:true},.87,.94,0,0);
    assert.equal(amount(),0);
    face.reset();
    mixer.stopAllAction();
  }
  assert.ok(events[0].every(a=>events[1].every(b=>Math.abs(a-b)>7)));
});

test('holding hands leaves room for a smile and a blink keeps the same gaze', t => {
  for(const [i,[id]] of residents.entries()) {
    const face=expression(scene.getObjectByName(id+'__Placement'),!!i);
    t.after(()=>face.reset());
    const value=k=>faces[i].morphTargetInfluences[faces[i].morphTargetDictionary[k]];
    const smiles=[];
    let lastLook, halfBlink=0, drift=0;
    for(let frame=0;frame<60*6;frame++) {
      face.restore();
      face.live(frame/60,1/60,{action:'hold',mix:1},i?-1:1,.82,0,0);
      const look=value('face_look_horizontal');
      const closure=value('face_blink');
      if(frame>30) {
        smiles.push(value('face_smile'));
        if(closure>.1 && closure<.9) {
          halfBlink++;
          drift=Math.max(drift,Math.abs(look-lastLook));
        }
      }
      lastLook=look;
    }
    assert.ok(halfBlink>2 && drift<.075,id+' gaze jumps during a blink by '+drift);
    assert.ok(Math.max(...smiles)<.8 && Math.min(...smiles)<.5
      && Math.max(...smiles)-Math.min(...smiles)>.15,id+' fixed grin');
  }
});

test('a nearby glance develops into a smile and cheek lift without moving a still portrait', t => {
  for(const [i,[id]] of residents.entries()) {
    const actor=scene.getObjectByName(id+'__Placement');
    const face=expression(actor,!!i);
    t.after(()=>face.reset());
    const value=k=>faces[i].morphTargetInfluences[faces[i].morphTargetDictionary[k]];
    function response(distance,still) {
      face.reset();
      const smiles=[], lifts=[];
      for(let frame=0;frame<360;frame++) {
        face.restore();
        face.live(frame/60,1/60,{action:'idle',mix:1,still},i?-1:1,distance,0,0);
        smiles.push(value('face_smile'));
        lifts.push(value('face_cheek'));
      }
      const range=v=>Math.max(...v)-Math.min(...v);
      return [range(smiles),range(lifts)];
    }
    const [smile,cheek]=response(.89,false);
    assert.ok(smile>.1 && cheek>.1 && smile<.33 && cheek<.4,id+' smile '+smile+' cheek '+cheek);
    assert.deepEqual(response(.89,true),[0,0]);
    assert.ok(response(5,false)[0]<.05);
    face.reset();
  }
});

test('a hug closes both sets of eyelids and releases all corrective shapes', t => {
  const {actors,duet}=stagePair(t);
  for (const [, name] of residents) action(name+'_Idle').reset().play();
  mixer.update(.35);
  actors.forEach((actor,i)=>{
    actor.position.set(i*.64,0,0);
    actor.rotation.set(0,i ? -Math.PI/2 : Math.PI/2,0);
  });
  const before=faces.map(mesh=>mesh.morphTargetInfluences.slice());
  const hug={kind:'hug',ready:true,side:1};
  for (let frame=1;frame<=90;frame++) {
    duet.restore();
    duet.pose(hug,1,frame/60);
    duet.live(frame/60,1/60,{action:'hug',mix:1});
  }
  for (const [i,face] of faces.entries()) {
    const v=key=>face.morphTargetInfluences[face.morphTargetDictionary[key]];
    assert.ok(v('face_blink')>.97 && v('face_smile')>.7 && v('face_cheek')>.2);
    const lids=actors[i].getObjectsByProperty('isMesh',true).find(m=>m.name.endsWith('_eyelidReserve'));
    assert.ok(lids.morphTargetInfluences[3]>.9);
  }
  duet.restore();
  faces.forEach((face,i)=>assert.deepEqual(face.morphTargetInfluences,before[i]));
});

test('the gift stays on the carrying palm and the wish brings the palms together', async t=>{
  const {birthdayFrame}=await import('../src/birthday/ceremony.ts');
  const {Object3D}=await import('three');
  const {actors,duet}=stagePair(t);
  const box=new Object3D();
  for (const [,name] of residents) action(name+'_Idle').reset().play();
  actors.forEach((actor,i)=>{
    actor.position.set((i-.5)*.92,0,0);
    actor.rotation.set(0,i ? -.55 : .91,0);
  });
  function joint(i,part) { return worldPosition(residents[i][0]+'__J_Bip_'+part); }
  const green=faces[1];
  const value=k=>green.morphTargetInfluences[green.morphTargetDictionary[k]];
  for(let j=0;j<=120;j++) {
    const frame=birthdayFrame(j/20,-Infinity,false);
    duet.restore();
    mixer.update(.05);
    duet.birthday(frame,box);
    duet.live(frame.age,.05,{action:frame.action,mix:1});
    if (j===20) {
      assert.ok(value('face_brow')>.8);
      for (const side of ['L','R']) {
        const mouth=actors[1].localToWorld(new Vector3(0,.96,.23));
        assert.ok(joint(1,side+'_Middle3').distanceTo(mouth)<.115,'hand misses mouth');
      }
    }
    if (j>18) {
      const hand=joint(0,'R_Hand').lerp(joint(0,'R_Middle1'),.82);
      assert.ok(box.position.distanceTo(hand)<.115 && box.position.y>hand.y+.09);
    }
    if (j===90) {
      const gap=joint(1,'L_Middle1').distanceTo(joint(1,'R_Middle1'));
      assert.ok(gap<.056,'praying palms separated by '+gap);
      assert.ok(value('face_blink')>.96);
    }
    if (j===115) assert.ok(value('face_purse')>.93 && value('face_cheek')>.9);
  }
});

test('glances follow the companion and finger, sleeve, hair and toe motion release cleanly', t=>{
  const {actors,duet}=stagePair(t);
  for (const [,name] of residents) action(name+'_Idle').reset().play();
  mixer.update(0);
  actors[0].position.set(0,0,0);
  actors[1].position.set(.64,0,0);
  for (const actor of actors) actor.rotation.set(0,0,0);
  const joint=key=>actors[0].getObjectByName('actor01__J_Bip_L_'+key);
  const forearm=joint('ForearmRoll');
  const finger=joint('Index2');
  const toe=joint('ToeBase');
  const original=[forearm,finger,toe].map(b=>b.quaternion.clone());
  const green=actors[1].getObjectByName('actor02__5__mesh_0');
  const strand=green.morphTargetDictionary.hair_follow;
  const hem=green.morphTargetDictionary.hem_swing;
  const max=[0,0,0,0,0];
  for(let frame=0;frame<65;frame++) {
    duet.restore();
    mixer.update(1/60);
    for(const i of [0,1]) duet.stride(i,.86,1/60);
    duet.pose({side:1,kind:'hold',ready:true},1,frame/60);
    duet.live(frame/60,1/60,{action:'hold',mix:1});
    const angles=[forearm,finger,toe].map((b,j)=>b.quaternion.angleTo(original[j]));
    const values=[...angles,green.morphTargetInfluences[strand],green.morphTargetInfluences[hem]];
    values.forEach((v,i)=>max[i]=Math.max(Math.abs(v),max[i]));
  }
  assert.ok(max.every(v=>v>.07),'inactive channels '+max);
  assert.ok(faces[1].morphTargetInfluences[faces[1].morphTargetDictionary.face_look_horizontal]<-.35);
  duet.reset();
  [forearm,finger,toe].forEach((b,i)=>assert.ok(b.quaternion.equals(original[i])));
  assert.equal(green.morphTargetInfluences[strand],0);
  assert.equal(green.morphTargetInfluences[hem],0);
});

test('the portrait reads across the shoulders without a deep, narrow crown in side view',()=>{
  for (const [id] of residents) {
    const p=scene.getObjectByName(id+'__5__mesh_0').geometry.attributes.position;
    const hair=new Box3(), shoulder=new Box3(), point=new Vector3();
    for (let i=0;i<p.count;i++) {
      point.fromBufferAttribute(p,i);
      if (point.y>.7) hair.expandByPoint(point);
      if (point.y>.50 && point.y<.56) shoulder.expandByPoint(point);
    }
    const head=hair.getSize(new Vector3());
    const across=shoulder.getSize(new Vector3()).z;
    assert.ok(head.z/hair.max.y>=.264 && head.z/hair.max.y<.277,id+' silhouette '+head.z/hair.max.y);
    assert.ok(head.x/head.z<1.04,id+' crown depth '+head.x/head.z);
    assert.ok(head.z/across>.83 && head.z/across<1.06,id+' shoulders '+across);
  }
});

test('the upper arm lining picks up the varying fabric tones along both cut edges',()=>{
  for (const [id] of residents) {
    const {uv,color} = scene.getObjectByName(id+'__5__mesh_0').geometry.attributes;
    const swatches=new Map();
    for(let i=0;i<uv.count;i++) {
      const key=uv.getX(i)+','+uv.getY(i);
      if(!swatches.has(key)) swatches.set(key,[]);
      swatches.get(key).push(i);
    }
    const panels=[...swatches.values()].filter(indices=>indices.length>40);
    assert.equal(panels.length,2,id);
    for(const panel of panels) {
      const samples = new Set(panel.map(i=>color.getX(i)));
      assert.ok(samples.size>12,id+' flat fabric across a whole panel');
    }
  }
});

test('the jacket and flared skirt leave a longer visible leg line', () => {
  for (const [id,front,min,max] of [['actor01',.067,.306,.329],['actor02',.136,.173,.198]]) {
    const p=scene.getObjectByName(id+'__5__mesh_0').geometry.attributes.position;
    let hem=Infinity;
    for (let j=0;j<p.count;j++) {
      if(p.getY(j)>.12 && Math.abs(p.getZ(j))<.052 && p.getX(j)>front) hem=Math.min(hem,p.getY(j));
    }
    assert.ok(hem>=min && hem<=max,id+' hem '+hem);
  }
});

test('complexion, eyes and hair have separate paint masks that stay off the clothing', () => {
  for (const [i,[id]] of residents.entries()) {
    const body=scene.getObjectByName(id+'__5__mesh_0');
    for (const part of [body,faces[i]]) {
      const {position:p,_surface:mask}=part.geometry.attributes;
      assert.ok(mask?.normalized && mask.itemSize===4 && mask.count===p.count,part.name);
      let skin=0,hair=0,eye=0;
      for(let j=0;j<p.count;j++){
        const y=p.getY(j);
        if(y<.12) assert.equal(mask.getX(j)+mask.getY(j)+mask.getZ(j),0);
        if(y>.63 && mask.getX(j)>.6) skin++;
        if(y>.70 && mask.getY(j)>.6) hair++;
        if(y>.63 && mask.getZ(j)>.6) eye++;
      }
      if(part===body) assert.ok(hair>4000,'crown '+hair);
      else assert.ok(skin>1000 && eye>60,'cheek and eye '+skin+' '+eye);
    }
  }
});

test('fine locks share the head skin and follow the moving fringe without another draw or 32-bit indices',()=>{
  for(const [id] of residents){
    const body=scene.getObjectByName(id+'__5__mesh_0');
    const {index,attributes:{_surface:mask,position:p},morphAttributes}=body.geometry;
    assert.ok(index.array instanceof Uint16Array);
    const moving=Object.entries(body.morphTargetDictionary).filter(([key])=>key.startsWith('hair_'));
    let strands=0, mobile=0;
    for(let j=0;j<p.count;j++){
      if(mask.getY(j)<.95 || mask.getW(j)<.9) continue;
      strands++;
      assert.ok(p.getY(j)>.32);
      if(moving.some(([,k])=>Math.abs(morphAttributes.position[k].getZ(j))>.0001)) mobile++;
    }
    assert.ok(strands>850 && strands<3100,id+' strand vertices '+strands);
    assert.ok(mobile>40,id+' moving strand vertices '+mobile);
  }
});
