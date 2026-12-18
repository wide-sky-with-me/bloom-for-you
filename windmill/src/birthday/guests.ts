import { DataTexture, Group, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Vector3 } from 'three';
import { surfaceHeight } from '../world/terrain.ts';
import { cake } from './rules.ts';

// Offsets from the cake in the garden. Keep the two closest chicks below the first tier.
const seats = [
  ['Snow', -1.32, .04, .88], ['Maple', 1.34, .05, .94],
  ['Marmalade', -2.14, -.28, .80], ['Apricot', 2.17, -.29, .79],
  ['Pip', -.87, .75, .58], ['Sunny', .87, .75, .59],
] as const;

const greetings = {
  Snow: '小白兔蹦了两下。小绿，最大那颗草莓留给你！',
  Maple: '小熊拍拍手。小绿，今天你来戴王冠！',
  Marmalade: '橘猫摇摇尾巴。小绿，拆礼物时记得把纸箱留给我呀。',
  Apricot: '垂耳兔鞠了个躬。小绿，花园里第一朵花送给你。',
  Pip: '小芽扑扑翅膀。小绿，我偷偷学了一首生日歌！',
  Sunny: '小花歪歪头。小绿，闭上眼睛，先许个愿吧。',
};

// The sun casts a long shadow. Keep a much smaller soft contact patch at night too.
const patch = new PlaneGeometry(1,1).rotateX(-Math.PI/2);
let falloff: DataTexture | undefined;
export function contactShadow(width:number, depth:number) {
  if (!falloff) {
    const pixels = new Uint8Array(32*32*4).fill(255);
    for (let i=0;i<32*32;i++) {
      const x = (i%32-15.5)/16, y = (Math.floor(i/32)-15.5)/16;
      pixels[i*4+3] = 255*Math.max(0,1-x*x-y*y)**2;
    }
    falloff = new DataTexture(pixels,32,32);
    falloff.magFilter = LinearFilter;
    falloff.needsUpdate = true;
  }
  const shadow = new Mesh(patch,new MeshBasicMaterial({
    color: '#311d23', map: falloff, transparent: true, opacity: .4, depthWrite: false,
  }));
  shadow.scale.set(width,1,depth);
  shadow.position.y = .013;
  return shadow;
}

const up = new Vector3(0,1,0);
export function placeOnGround(anchor:Group, x:number, z:number) {
  const slopeX = surfaceHeight(x+.1,z)-surfaceHeight(x-.1,z);
  const slopeZ = surfaceHeight(x,z+.1)-surfaceHeight(x,z-.1);
  anchor.quaternion.setFromUnitVectors(up,new Vector3(-slopeX,.2,-slopeZ).normalize());
  anchor.position.set(x,surfaceHeight(x,z)+.005,z);
}

export function part(root: Object3D, name: string) {
  const node = root.getObjectByName(name);
  if (!node) throw Error('Missing birthday model part '+name);
  return node;
}

type GuestId = typeof seats[number][0];

function guestPose(model: Object3D, id: GuestId, side:number, index:number) {
  const joint = (role:string) => part(model,id+'_'+role);
  const head=joint('Head'), torso=joint('Torso'), tail=joint('Tail');
  const eyes = joint('Eyes');
  if (!(eyes instanceof Mesh) || !eyes.morphTargetInfluences || eyes.morphTargetDictionary?.Blink == null)
    throw Error('Missing Blink on '+id);
  const weights=eyes.morphTargetInfluences;
  const blink=eyes.morphTargetDictionary.Blink;
  const paws=[joint('PawL'),joint('PawR')];
  const ears=[joint('EarL'),joint('EarR')];
  const chick = id==='Pip' || id==='Sunny';
  const cat = id==='Marmalade';
  const bill = chick ? joint('Bill') : null;
  const curl = tail instanceof Mesh ? tail.morphTargetDictionary?.Curl : undefined;
  const tailWeights = tail instanceof Mesh ? tail.morphTargetInfluences : undefined;
  if (cat && (curl==null || !tailWeights)) throw Error('Missing Curl on '+id);
  const phase = index*1.91;
  const interval = 3.7+.33*(index%3);

  return (time:number,reduced:boolean,excitement=0,progress=1,step=0) => {
    const t = reduced ? 0 : time;
    const beat = t*(chick ? 10 : 7.4)+phase;
    const sway = Math.sin(beat);
    const idle = t*(chick ? 3.1 : 2.12)+phase;
    const response = progress<1 ? Math.sin(Math.PI*progress) : 0;
    const doubleBeat = progress<1 ? Math.sin(2*Math.PI*progress)**2 : 0;
    const cycle=(t+phase)%interval;
    weights[blink]=reduced ? 0 : 1-MathUtils.smoothstep(Math.abs(cycle-.115),.017,.114);
    const breath = Math.sin(idle);
    const glance = .5+.5*Math.sin(.78*t+phase);
    const look = MathUtils.smoothstep(glance,.18,.83);
    torso.rotation.set(.023*Math.cos(idle),.045*breath,.086*sway*excitement+.074*step);
    torso.scale.y=1+.023*breath-.054*excitement*Math.max(0,-sway)-.036*step*step;
    head.rotation.set(-.106+.04*Math.sin(idle*.74)+.117*excitement*Math.cos(beat),
      -side*(.36*look-.06),.053*Math.sin(idle*.58)+.089*excitement*sway);
    if (bill) {
      const peck = Math.max(0,Math.sin(idle*.88))**18;
      head.rotation.x+=.19*peck;
      const song = response*.38 + excitement*.15 + peck*.13;
      bill.rotation.x = reduced ? 0 : song*Math.max(0,Math.sin(23*t+phase));
    }
    if (progress<1) {
      head.rotation.y = MathUtils.lerp(head.rotation.y,-model.rotation.y,response);
      if (id==='Apricot') torso.rotation.x+=.38*response;
      if (id==='Sunny') head.rotation.z+=.43*response;
    }
    tail.rotation.set(.09*Math.sin(idle), (cat ? .55 : .22)*Math.sin(idle*1.39),cat ? .16*Math.sin(idle*.81) : 0);
    if (tailWeights && curl!=null) {
      tail.rotation.y+=.58*response*Math.sin(progress*6*Math.PI);
      const curlPhase=.5+.5*Math.sin(idle*1.39-.57);
      tailWeights[curl]=reduced ? 0 : .43*curlPhase+.55*response;
    }
    for (let k=0;k<2;k++) {
      const sign=k ? 1 : -1;
      const wave=Math.sin(beat+sign*(id==='Maple' ? .08 : .66));
      const lift=excitement*(.5+.5*wave);
      paws[k].rotation.set(-.07*Math.sin(idle+sign)-lift*(chick ? .3 : 1.21)+sign*.17*step,
        -sign*(id==='Maple' ? .83*lift : .13),
        sign*(chick ? .18+.94*lift+.068*Math.sin(idle*2) : .08+.4*lift));
      if (id==='Maple' && progress<1) {
        paws[k].rotation.x-=.52*response;
        paws[k].rotation.y-=sign*doubleBeat*.76;
      }
      if (id==='Pip') paws[k].rotation.z+=sign*response*(.75+.5*Math.sin(8*Math.PI*progress));
      if (cat && !k) paws[k].rotation.x-=1.54*response;
      const twitch=Math.sin(idle*4+sign)*Math.max(0,Math.sin(t*1.43+phase+sign))**10;
      ears[k].rotation.set(.055*Math.sin(idle+sign)+.155*twitch,0,
        sign*((id==='Snow' || id==='Apricot' ? .125 : .065)*twitch+.135*lift-.091*step));
    }
    const jump=(chick || id==='Snow') ? .135*excitement*Math.max(0,sway)**2 : 0;
    return Math.max(jump,id==='Snow' ? .16*doubleBeat : 0);
  };
}

export function animateGuest(model:Object3D,id:GuestId) {
  return guestPose(model,id,1,seats.findIndex(([name])=>name===id));
}

export function seatGuests(stage: Group, assets: Group) {
  return seats.map(([id, x, z, size],i) => {
    const model = part(assets,id);
    const side = Math.sign(x);
    const pose = guestPose(model,id,side,i);
    const chick = id==='Pip' || id==='Sunny';
    const yaw = -side * (chick ? .46 : .31);
    const anchor = new Group();
    model.position.set(0,0,0);
    model.scale.setScalar(size);
    model.rotation.y=yaw;
    const shadow = contactShadow(.96*size,.83*size);
    shadow.position.z = .05*size;
    anchor.add(model,shadow);
    stage.add(anchor);
    const feet=[part(model,id+'_FootL'),part(model,id+'_FootR')];
    const strides=chick ? 7 : 5;
    const dx=side*1.25, dz=.17;
    let aside=0, excitement=0;
    let greeting = Infinity;
    function greet() {
      greeting = 0;
      return greetings[id];
    }
    function place(amount:number) {
      placeOnGround(anchor,cake.x+x+dx*amount,cake.z+z+dz*amount);
      // The leading foot takes the first half of a stride. Cancel the
      // anchor's travel in local space under whichever foot supports it.
      const cycle=(amount*strides)%1;
      for (let k=0;k<2;k++) {
        const swing=MathUtils.clamp(cycle*2-Number((k ? 1 : -1)!==side),0,1);
        const shift=(MathUtils.smoothstep(swing,0,1)-cycle)/(strides*size);
        const lift=.075*Math.sin(swing*Math.PI);
        feet[k].position.set((dx*Math.cos(yaw)-dz*Math.sin(yaw))*shift,lift,
          (dx*Math.sin(yaw)+dz*Math.cos(yaw))*shift);
      }
      return Math.sin(cycle*2*Math.PI);
    }
    place(0);
    function update(t:number,dt:number,cheer:boolean,walking:boolean,reduced:boolean) {
      const goal=Number(walking);
      let step=0;
      if (aside!==goal) {
        const strideSpeed=chick ? .79 : .9;
        aside=reduced ? goal : aside+Math.sign(goal-aside)*Math.min(Math.abs(goal-aside),dt*strideSpeed);
        step=place(MathUtils.smoothstep(aside,0,1));
      }
      greeting = reduced ? Infinity : greeting+dt;
      excitement=reduced ? 0 : MathUtils.damp(excitement,Number(cheer),cheer ? 7 : 3.4,dt);
      const jump=pose(t,reduced,excitement,Math.min(1,greeting/1.2),step);
      model.position.y=size*jump;
      shadow.material.opacity=.43-1.35*jump;
    }
    return {model,update,greet};
  });
}
