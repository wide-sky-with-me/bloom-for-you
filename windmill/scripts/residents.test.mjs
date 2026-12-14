import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AnimationMixer, Ray, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDuet } from '../src/world/duet.ts';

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
