import { MathUtils, SkinnedMesh, Vector3, type Object3D } from 'three';
import { pace } from '../sim/walk.ts';
import cycle from './walkCycle.json' with { type: 'json' };

const contact = .59;

function sample(curve: number[], phase: number) {
  const frame = (phase % 1) * curve.length;
  const i = Math.floor(frame);
  return MathUtils.lerp(curve[i], curve[(i+1) % curve.length], frame-i);
}

// The scan faces +X, in metres before the room's scale. Cache the bottom
// of each weighted shoe for different pitches, including the rounded heel.
export function shoeProfile(body: SkinnedMesh, ankle: Object3D) {
  const { bones, boneInverses } = body.skeleton;
  const index = bones.findIndex(b=>b===ankle);
  const origin = new Vector3().setFromMatrixPosition(boneInverses[index].clone().invert());
  const scale = ankle.getWorldScale(new Vector3()).y;
  const { position } = body.geometry.attributes;
  const sole: Vector3[] = [];
  for (let i=0;i<position.count;i++) {
    if (position.getY(i)>.045 || position.getZ(i)*origin.z<=0) continue;
    sole.push(new Vector3().fromBufferAttribute(position,i).sub(origin).multiplyScalar(scale));
  }
  const increment = .02, zero = 40;
  const height = Array.from({length:2*zero+1},(_,i)=>{
    const pitch=(i-zero)*increment;
    const sin=Math.sin(pitch), cos=Math.cos(pitch);
    let low=0;
    for (const p of sole) low=Math.min(low,p.x*sin+p.y*cos);
    return -low;
  });
  // Integrate the rolling radius. Keeping the ankle fixed while the
  // shoe rotates would drag the heel and toe across the path.
  const offset = height.map(()=>0);
  for (const side of [-1,1]) {
    for (let j=zero+side;j>=0 && j<height.length;j+=side) {
      offset[j]=offset[j-side]-side*increment*(height[j]+height[j-side])*.5;
    }
  }
  return (pitch: number) => {
    const frame = zero + MathUtils.clamp(pitch/increment,-zero,zero);
    const i = Math.min(Math.floor(frame),height.length-2);
    return {
      height: MathUtils.lerp(height[i],height[i+1],frame-i),
      offset: MathUtils.lerp(offset[i],offset[i+1],frame-i),
    };
  };
}

export function gait(phase: number, speed: number, dt: number, blend: number) {
  // Keep a comfortable cadence at walking speed. The short legs can
  // cover about 66 cm in two steps before they need a quicker turnover.
  const jogStart = 1.05;
  const run = MathUtils.smoothstep(speed,jogStart,pace.run);
  const period = Math.min(.94-.16*MathUtils.smoothstep(speed,0,pace.walk),
    .63*jogStart/Math.min(speed,jogStart)) - .205*run;
  const stride = speed*period;
  const stance = Math.min(contact,(.341+.054*run)/stride);
  const half = stance*stride*.5;
  const next = (phase+dt/period)%1;
  // Compress the support interval for a jog but retain the source's
  // weight transfer and arm timing. Opposite legs stay half a cycle apart.
  const foot = (side: number, shoe: ReturnType<typeof shoeProfile>) => {
    const t = (next+side*.5)%1;
    const swing = Math.max(0,(t-stance)/(1-stance));
    const u = t<stance ? t*contact/stance : contact+swing*(1-contact);
    const rollScale = (.50+.1*run)*blend;
    const pitch = sample(cycle.pitch,u)*rollScale;
    const roll = shoe(pitch);
    let travel = half-stride*t+roll.offset;
    if (swing>0) {
      const start = sample(cycle.forward,contact);
      const progress = (sample(cycle.forward,u)-start)/(cycle.forward[0]-start);
      // Approach each contact at ground speed. The source curve is in
      // pelvis space and still has forward velocity at heel strike.
      const walk = travel+stride*MathUtils.smootherstep(swing,.10,1);
      const jog = MathUtils.lerp(-half+shoe(sample(cycle.pitch,contact)*rollScale).offset,
        half+shoe(cycle.pitch[0]*rollScale).offset,progress);
      travel = MathUtils.lerp(walk,jog,MathUtils.smoothstep(speed,jogStart,pace.brisk));
    }
    return {
      pitch, travel:travel*blend, height:roll.height+.002,
      lift: Math.sin(Math.PI*swing)**2*blend,
      arm:sample(cycle.arm,t)*(1+.52*run),
      forearm:sample(cycle.forearm,t)+run*.56,
    };
  };
  return {
    phase:next, foot, run,
    sway:sample(cycle.sway,next)*2,
    height:sample(cycle.height,next+.065*(1-run))*1.8,
    twist:sample(cycle.twist,next),
    tilt:sample(cycle.tilt,next),
    chest:sample(cycle.chest,next),
  };
}
