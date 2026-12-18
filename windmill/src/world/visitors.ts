import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { animateGuest, contactShadow, part, placeOnGround } from '../birthday/guests.ts';
import { encounterClock, type Outdoors, type Visitor } from './encounters.ts';
import { pathX } from './terrain.ts';

const {smoothstep,lerp} = THREE.MathUtils;
const tau = 2*Math.PI;

function blueButterflies(model:THREE.Group) {
  const wing = part(model,'AzureWing'), thorax = part(model,'Thorax');
  if (!(wing instanceof THREE.Mesh && thorax instanceof THREE.Mesh)) throw Error('Missing butterfly forms');
  const root = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,emissive:'#125179'});
  const flock = Array.from({length:9},(_,i)=>{
    const body = new THREE.Mesh(thorax.geometry,coat);
    const left = new THREE.Mesh(wing.geometry,coat);
    const right = left.clone();
    left.scale.x=-1;
    body.scale.setScalar(.86+i*.045);
    body.add(left,right);
    root.add(body);
    return {body,left,right};
  });
  function update(t:number,answer:number) {
    const lift=smoothstep(answer,3,7);
    const gather=smoothstep(answer,0,2);
    flock.forEach(({body,left,right},i)=>{
      const angle=i*tau/flock.length+t*.85;
      const radius=lerp(1.16+.31*Math.cos(angle*2.2),.93,gather)+lift*1.2;
      body.position.set(radius*Math.sin(angle), .96+.4*Math.sin(2*angle+i)+.12*Math.cos(t*4+i)+gather*.85+lift*1.5,
        .24+radius*.75*Math.cos(angle));
      body.rotation.set(.04,.5*Math.PI+angle,.28*Math.sin(2*angle));
      left.rotation.z=.31+.96*Math.sin(t*30+i+Math.sin(2*angle));
      right.rotation.z=-left.rotation.z;
    });
  }
  return {root,update};
}

// Mirrored triangles meet at the keel, with a separate hinge for each folded wing.
function paperCrane() {
  const root=new THREE.Group();
  function fold(color:string, vertices:number[],indices:number[]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
      color, flatShading:true, side:THREE.DoubleSide, emissive:color, emissiveIntensity:.35,
    }));
  }
  const wings=[-1,1].map(s=>{
    const body=fold('#ffe2b4',[
      0,-.075,0, s*.065,0,0, 0,.1,0, 0,.155,-.29, 0,.03,.14, 0,.215,.21, s*.024,.16,.14,
    ],[0,1,3,1,2,3,0,4,1,1,4,2,1,6,4,6,4,5]);
    const beak=fold('#ed8848',[0,.215,.21, s*.024,.16,.14, 0,.137,.294],[0,1,2]);
    const paper=fold(s<0 ? '#c7f5ed':'#fff2cf',[
      s*.047,0,.075, s*.045,0,-.087, s*.39,.122,-.145, s*.162,.084,-.024, s*.2,.018,.024,
    ],[0,1,3,1,2,3,3,2,4,3,4,0]);
    root.add(body,beak,paper);
    return paper;
  });
  function update(t:number,answer:number) {
    const rise = smoothstep(answer,0,6);
    root.position.set(.12*Math.sin(t*1.8)+rise*1.8*Math.sin(answer*1.4),
      1.02+.081*Math.cos(t*2.2)+rise*2.45, .52+.14*Math.cos(t)+rise*.6*Math.cos(answer));
    root.rotation.set(.14*Math.cos(t*2),.74+.55*Math.sin(t)+rise*4,-.15*Math.sin(t*2.1));
    wings[0].rotation.z=-.22-.36*Math.sin(t*3+answer*1.9);
    wings[1].rotation.z=-wings[0].rotation.z;
  }
  return {root,update};
}

function firelight() {
  const count=80;
  const geo=new THREE.BufferGeometry();
  const positions=new THREE.Float32BufferAttribute(new Float32Array(count*3),3);
  const colors=new THREE.Float32BufferAttribute(new Float32Array(count*3),3);
  geo.setAttribute('position',positions);
  geo.setAttribute('radiance',colors);
  const material=new THREE.ShaderMaterial({
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false,
    uniforms:{strength:{value:1}},
    vertexShader:`
      attribute vec3 radiance;
      uniform float strength;
      varying vec3 tint;
      void main(){
        tint=radiance*strength;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(220./max(1.,-p.z),6.,72.);
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        vec2 d=gl_PointCoord-.5;
        float r=length(d);
        float star=exp(-abs(d.x*d.y)*720.)*max(0.,1.-4.5*r);
        gl_FragColor=vec4(tint,1.4*star+.26*exp(-r*r*24.)+1.7*exp(-r*r*650.));
      }
    `,
  });
  const root=new THREE.Points(geo,material);
  // The sea writes depth in the transparent pass. Draw glints after it so
  // a nearer glint stays visible on both sides of the horizon.
  root.renderOrder=3;
  root.frustumCulled=false;
  function update(kind:Visitor,t:number,answer:number,fade:number,source:THREE.Vector3) {
    const heart=kind==='lights';
    const n=heart ? count : 42;
    geo.setDrawRange(0,n);
    material.uniforms.strength.value=fade*(heart ? 1 : .74);
    const gather=smoothstep(answer,.05,2.1)*(1-smoothstep(answer,4.9,7));
    for(let i=0;i<n;i++) {
      const a=i*tau/n;
      const p=t*(.42+.096*(i%5))+i*2.4;
      const pulse=.6+.34*Math.cos(t*2.7+i*11);
      const height=1.34+.66*Math.sin(p*1.4+i*.91);
      if (heart) {
        const targetY=(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))*.038;
        positions.setXYZ(i,lerp(1.58*Math.cos(p),.66*Math.sin(a)**3,gather),
          lerp(height+smoothstep(answer,4.8,7)*1.7,1.64+targetY,gather),.29+Math.sin(p)*(.91-.83*gather));
        colors.setXYZ(i,1.85*pulse,(i%4 ? .96 : .46)*pulse,.33*pulse);
      } else {
        const distance=(i*.618+t*.46)%1;
        positions.setXYZ(i,source.x+distance*Math.cos(p)*.62,source.y+.19-distance*.89,source.z+.4*distance*Math.sin(p));
        colors.setXYZ(i,pulse,pulse*1.23,pulse*.66);
      }
    }
    positions.needsUpdate=colors.needsUpdate=true;
  }
  return {root,update};
}

async function littleGuest() {
  const {scene}=await new GLTFLoader().loadAsync('./models/sunny.glb');
  const chick=part(scene,'Sunny');
  const pose=animateGuest(chick,'Sunny');
  chick.traverse(obj=>{
    if (obj instanceof THREE.Mesh) obj.castShadow=obj.receiveShadow=true;
  });
  chick.scale.setScalar(.61);
  const root=new THREE.Group();
  const shadow=contactShadow(.58,.48);
  root.add(chick,shadow);
  function update(t:number,answer:number,reduced:boolean,spot:THREE.Vector3) {
    const step=smoothstep(answer,0,2);
    const z=spot.z+.89-.38*step;
    placeOnGround(root,pathX(z),z);
    const hop=reduced ? 0 : Math.sin(step*tau)**2*.18;
    chick.position.set(0,hop,0);
    chick.rotation.y=.35*Math.sin(t*.75)+.48*step;
    shadow.material.opacity=.4-hop;
    pose(t,reduced,reduced ? 0 : Math.sin(step*Math.PI),step || 1);
  }
  return {root,update};
}

const actions={
  sunny:['和小花打招呼','小花蹦了两下，把头上那朵小雏菊晃给你看。'],
  butterflies:['跟着蓝蝶转一圈','小绿说，今天的风也在陪我们跳舞。'],
  crane:['放飞小冉的纸鹤','小绿，今天也想和你慢慢走回家。'],
  lights:['把星光送给小绿','小冉把一路捡到的星星，悄悄拼成了一颗心。'],
};

export function createVisitors(scene:THREE.Scene, model:THREE.Group, actors:THREE.Object3D[],
  button:HTMLElement, say:(message:string)=>void, dance:()=>void) {
  const clock=encounterClock();
  const butterflies=blueButterflies(model), crane=paperCrane(), sparks=firelight();
  const airborne=new THREE.Group();
  airborne.add(butterflies.root,crane.root,sparks.root);
  airborne.visible=false;
  scene.add(airborne);
  const center=new THREE.Vector3(), partner=center.clone(), spot=center.clone();
  const glint=new THREE.Vector3(0,1.02,.25);
  let sunny:Awaited<ReturnType<typeof littleGuest>> | undefined;
  let loading=false, failed=false;
  let shown:Visitor | undefined;
  const label=button.querySelector('span')!;

  async function meetSunny() {
    loading=true;
    try {
      sunny=await littleGuest();
      sunny.root.visible=false;
      scene.add(sunny.root);
    } catch (error) {
      failed=true;
      console.warn('Optional garden visitor unavailable',error);
    } finally {
      loading=false;
    }
  }

  button.onclick=()=>{
    const kind=clock.respond();
    if (!kind) return;
    button.hidden=true;
    if (kind==='butterflies') dance();
    say(actions[kind][1]);
  };
  function click(ray:THREE.Raycaster) {
    if (!shown || button.hidden) return false;
    const target=shown==='sunny' ? sunny?.root : shown==='crane' ? crane.root : shown==='butterflies' ? butterflies.root : undefined;
    if (!target || !ray.intersectObject(target).length) return false;
    button.click();
    return true;
  }

  function update(dt:number,place:Outdoors['place']|null,eye:THREE.Vector3,dark:boolean,wet:boolean,reduced:boolean) {
    if (place) {
      actors[0].getWorldPosition(center);
      actors[1].getWorldPosition(partner);
      if (center.distanceTo(partner)<2.3) center.lerp(partner,.5);
    }
    // Only let the chick hop along the open, paved section of the garden path.
    const perch=!failed && center.z>=36.15 && center.z<38.6 && Math.abs(center.x-pathX(center.z))<.95;
    const event=clock.step(loading ? 0 : dt,place ? {place,dark,wet,perch} : null);
    if (event?.kind==='sunny' && !sunny && !loading) void meetSunny();
    if (!event || (event.kind==='sunny' && !sunny)) {
      if (shown) {
        button.hidden=true;
        airborne.visible=false;
        if (sunny) sunny.root.visible=false;
        shown=undefined;
      }
      return;
    }
    const {kind,age,reply,left}=event;
    if (shown!==kind) {
      shown=kind;
      spot.copy(center);
      airborne.position.copy(center);
      airborne.visible=kind!=='sunny';
      if (sunny) sunny.root.visible=kind==='sunny';
      butterflies.root.visible=kind==='butterflies';
      crane.root.visible=kind==='crane';
      label.textContent=actions[kind][0];
      button.hidden=false;
    }
    if (left<1) button.hidden=true;
    const t=reduced ? 0 : age;
    const answer=reduced && reply!==null ? 2.5 : reply ?? 0;
    const fade=reduced ? 1 : smoothstep(Math.min(age,left),0,.85);
    if (sunny && kind==='sunny') {
      if (spot.distanceTo(center)>1.7) clock.finish();
      sunny.update(t,answer,reduced,spot);
      sunny.root.scale.setScalar(fade);
      return;
    }
    airborne.position.lerp(center,1-Math.exp(-dt*6));
    airborne.rotation.y=Math.atan2(eye.x-center.x,eye.z-center.z);
    if (kind==='butterflies') butterflies.update(t,answer);
    if (kind==='crane') crane.update(t,answer);
    crane.root.scale.setScalar(fade);
    butterflies.root.scale.setScalar(fade);
    sparks.root.visible=kind!=='butterflies' || reply!==null;
    if (sparks.root.visible) sparks.update(kind,t,answer,fade,kind==='crane' ? crane.root.position : glint);
  }
  return {update,click};
}
