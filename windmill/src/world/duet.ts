import { MathUtils, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { gait, shoeProfile } from './locomotion.ts';
import type { Moment } from '../sim/walk';

const position = (node: Object3D) => node.getWorldPosition(new Vector3());

function resident(actor: Object3D) {
  function bone(name: string) {
    const joint = actor.getObjectByName(actor.name.replace('Placement', 'J_Bip_' + name));
    if (!joint) throw new Error('Missing joint ' + name);
    return joint;
  }
  const body = actor.getObjectByName(actor.name.replace('Placement','5__mesh_0'));
  if (!(body instanceof SkinnedMesh)) throw new Error('Missing resident skin');
  const sides = ['L_', 'R_'].map((side, i) => ({
    shoe: shoeProfile(body,bone(side+'Foot')),
    sign: i ? -1 : 1,
    shoulder: bone(side+'Shoulder'), arm: bone(side+'UpperArm'), elbow: bone(side+'LowerArm'),
    wrist: bone(side+'Hand'), finger: bone(side+'Middle1'),
    thigh: bone(side+'UpperLeg'), knee: bone(side+'LowerLeg'), foot: bone(side+'Foot'),
  }));
  const local = (x: number, y: number, z: number) => new Vector3(x,y,z).applyQuaternion(actor.quaternion);
  const shadows = actor.children.filter(n => n.name.endsWith('接触影'));
  return { actor, sides, local, shadows, hips: bone('C_Hips'), chest: bone('C_Chest'), head: bone('C_Head'),
    phase:0, speed:0, activity:0, heading:undefined as number | undefined, turnRate:0, pivotPhase:0 };
}

// Use the actual segment lengths. A forward knee and a trailing elbow have
// different bend planes even when their endpoints follow the same path.
function bend(root: Object3D, joint: Object3D, end: Object3D, target: Vector3, pole: Vector3) {
  const start = position(root), middle = position(joint);
  const a = middle.distanceTo(start), b = middle.distanceTo(position(end));
  const axis = target.clone().sub(start);
  const d = MathUtils.clamp(axis.length(), Math.abs(a-b)+.001, a+b-.001);
  axis.normalize();
  const along = (d*d + a*a - b*b) / (2*d);
  const height = Math.sqrt(Math.max(0, a*a - along*along));
  const upper = pole.projectOnPlane(axis).setLength(height).addScaledVector(axis,along);
  return [upper, axis.multiplyScalar(d).sub(upper)];
}

export function createDuet(actors: Object3D[], groundAt?: (x:number,z:number)=>number) {
  const rigs = actors.map(resident);
  const originals = new Map<Object3D, Quaternion>();
  const offsets = actors.map(() => new Vector3());
  let weight = 0;
  function rotate(bone: Object3D, rotation: Quaternion) {
    const parent = bone.parent!.getWorldQuaternion(new Quaternion());
    const start = bone.quaternion.clone();
    if (!originals.has(bone)) originals.set(bone,start);
    const goal = parent.clone().invert().multiply(rotation).multiply(parent).multiply(start);
    bone.quaternion.slerp(goal,weight);
  }
  function aim(bone: Object3D, end: Object3D, direction: Vector3) {
    const from = position(end).sub(position(bone)).normalize();
    rotate(bone, new Quaternion().setFromUnitVectors(from, direction.normalize()));
  }

  function shift(i: number, displacement: Vector3) {
    offsets[i].add(displacement);
    actors[i].position.add(displacement);
  }

  function gesture(kind: 'wave' | 'dance', phase: number) {
    weight = MathUtils.smoothstep(Math.min(phase,1-phase),0,.2);
    const beat = phase * Math.PI * 2;
    for (const [i,{local,sides,chest}] of rigs.entries()) {
      if (kind === 'wave') {
        const {sign,arm,elbow,wrist,finger} = sides[i];
        const sway = Math.sin(beat*4 + i*.38);
        aim(arm,elbow,local(sign,-.27,.46));
        aim(elbow,wrist,local(sign*(.48+.34*sway),1,.26));
        aim(wrist,finger,local(sign*(.32+.67*sway),1,.08));
      } else {
        const sway = Math.sin(beat);
        rotate(chest,new Quaternion().setFromAxisAngle(local(0,0,1),.13*sway));
        for (const {sign,arm,elbow,wrist,finger} of sides) {
          const lift = (1 + sign*sway)/2;
          aim(arm,elbow,local(sign*(.6+.45*lift),-.92+.76*lift,.32));
          aim(elbow,wrist,local(sign*.42,-.74+1.26*lift,.72));
          aim(wrist,finger,local(sign*.28,-.67+1.22*lift,.89));
        }
      }
    }
  }

  function stride(i: number, speed: number, dt: number) {
    const rig = rigs[i];
    const yaw = rig.actor.rotation.y;
    const delta = yaw-(rig.heading ?? yaw);
    rig.heading = yaw;
    const rate = dt ? Math.atan2(Math.sin(delta),Math.cos(delta))/dt : 0;
    rig.turnRate = MathUtils.damp(rig.turnRate,MathUtils.clamp(rate,-8,8),26,dt);
    const pivot = MathUtils.smoothstep(Math.abs(rig.turnRate),.8,5);
    if (pivot) rig.pivotPhase = (rig.pivotPhase + dt/.4)%1;
    else rig.pivotPhase = 0;
    // Ramp into a stride over time, even when Shift is already held.
    // Start near single support so the feet do not jump apart on takeoff.
    if (rig.activity===0) rig.phase = i ? .58 : .14;
    const change = MathUtils.clamp(speed/.5,0,1)-rig.activity;
    rig.activity += MathUtils.clamp(change,-dt/.18,dt/.15);
    rig.speed = MathUtils.damp(rig.speed,speed,speed>0 ? 18 : 6,dt);
    if (!rig.activity && !pivot) {
      rig.speed = 0;
      return;
    }
    const { local, actor, hips, chest, head, sides } = rig;
    const blend = MathUtils.smoothstep(rig.activity,0,1)*(1-pivot);
    const movement = blend+pivot;
    weight = movement;
    const step = gait(rig.phase,rig.speed,dt,blend);
    rig.phase = step.phase;
    const root = position(actor);
    const forward = local(0,0,1);
    // Footprints stay on the path while the pelvis moves over the supporting leg.
    const contacts = sides.map(({thigh,knee,foot,shoe},j) => {
      const {travel,height,lift,...angles} = step.foot(j,shoe);
      // Counter-rotate the planted shoe around the pelvis while the other
      // foot lifts and leads the next half-step.
      const phase = (rig.pivotPhase+j*.5)%1;
      const arc = phase<.5 ? .25-phase : .5*MathUtils.smoothstep(phase,.5,1)-.25;
      const swivel = arc*.36*rig.turnRate*pivot;
      const raise = phase<.5 ? 0 : Math.sin(Math.PI*2*phase)**2*pivot;
      const up = local(0,1,0);
      const target = position(foot).sub(root).applyAxisAngle(up,swivel).add(root).add(local(0,0,travel));
      let floor = root.y, slope = 0;
      if (groundAt) {
        // Sample a shoe length along the heading. Limit the tilt at sharp
        // edges such as the top step and the end of the pier.
        const floorAt = (d:number) => groundAt(target.x+d*forward.x,target.z+d*forward.z);
        const heel = floorAt(-.08), ball = floorAt(.12);
        floor += movement*MathUtils.clamp(MathUtils.lerp(heel,ball,.4)-root.y,-.065,.08);
        slope = movement*MathUtils.clamp(Math.atan2(ball-heel,.2),-.28,.28);
      }
      // Preserve the whole sole plane. Aiming the toe alone leaves the
      // ankle free to bank sideways when the knee turns.
      const orientation = new Quaternion().setFromAxisAngle(up,swivel)
        .multiply(new Quaternion().setFromAxisAngle(local(1,0,0),-angles.pitch-slope))
        .multiply(foot.getWorldQuaternion(new Quaternion()));
      target.y = floor + height/Math.cos(slope) + lift*((i ? .034 : .041)+step.run*.025)+raise*.036;
      const reach = position(thigh).distanceTo(position(knee))+position(knee).distanceTo(position(foot));
      return {target, orientation, reach, lift, ...angles};
    });
    const turn = (joint: Object3D, axis:Vector3, angle:number) =>
      rotate(joint,new Quaternion().setFromAxisAngle(axis,angle));
    turn(hips,local(0,1,0),-step.twist-.019*rig.turnRate);
    turn(hips,local(0,0,1),step.tilt);
    turn(chest,local(0,1,0),step.twist-step.chest+.034*rig.turnRate);
    turn(chest,local(0,0,1),-step.tilt*.65);
    turn(chest,local(1,0,0),.038+step.run*.12);
    turn(head,local(0,1,0),step.chest*.75+.024*rig.turnRate);
    turn(head,local(1,0,0),-step.run*.08);
    const sway = local(step.sway*blend+.016*pivot*Math.sin(2*Math.PI*rig.pivotPhase),0,0);
    let dy = (step.height*1.32-.019)*blend-.015*pivot;
    for (const [j,{thigh}] of sides.entries()) {
      const {target,reach,lift} = contacts[j];
      const delta = position(thigh).add(sway).sub(target);
      const down = Math.sqrt(Math.max(0,(reach-.002)**2-delta.x**2-delta.z**2));
      // Don't pull the head down to reach a footprint while the shoe
      // is still airborne. Let the knee extend into the landing.
      const extra = Math.max(0,dy+delta.y-down);
      const clearance = extra*MathUtils.smoothstep(lift,0,.045)*(1-step.run);
      target.y += clearance;
      dy = Math.min(dy,down-delta.y+clearance);
    }
    shift(i,sway.setY(dy));
    for (const [j,{thigh,knee,foot,shoulder,arm,elbow,wrist,sign}] of sides.entries()) {
      const track = contacts[j];
      // Blend the footprint, not each individual joint. Interpolating
      // three rotations independently can swing the sole below ground.
      weight = 1;
      const [upper,lower] = bend(thigh,knee,foot,track.target,local(.035*sign,0,1));
      aim(thigh,knee,upper);
      aim(knee,foot,lower);
      rotate(foot,track.orientation.multiply(foot.getWorldQuaternion(new Quaternion()).invert()));
      weight = blend;
      turn(shoulder,local(0,1,0),-sign*track.arm*.21);
      turn(shoulder,local(0,0,1),sign*Math.abs(track.arm)*.085);
      aim(arm,elbow,local(.36*sign,-Math.cos(track.arm),Math.sin(track.arm)));
      aim(elbow,wrist,local(.15*sign,-Math.cos(track.forearm),Math.sin(track.forearm)));
      turn(wrist,local(1,0,0),.16*track.forearm);
    }
    for (const shadow of rig.shadows) shadow.visible = false;
  }

  function pose(moment: Moment, mix: number, time = 0) {
    weight = mix;
    if (moment.kind === 'hold') {
      const hands = rigs.map((rig,i) => rig.sides[moment.side > 0 ? i : 1-i]);
      const center = position(hands[0].arm).lerp(position(hands[1].arm),.55)
        .add(rigs[0].local(0,-.19,.046+.018*Math.sin(time*3)));
      // Mirror the twist, keeping the same palm in front after a side swap.
      const turn = moment.side;
      const targets = hands.map(({sign},i) => center.clone().add(rigs[i].local(-sign*.024,0,sign*turn*.025)));
      // Raise both hands together on steps instead of pulling the shorter arm apart.
      for (const [i, hand] of hands.entries()) {
        const a = position(hand.arm), b = position(hand.elbow), t = targets[i];
        const reach = a.distanceTo(b) + b.distanceTo(position(hand.wrist)) - .003;
        const drop = Math.sqrt(Math.max(0,reach**2 - (t.x-a.x)**2 - (t.z-a.z)**2));
        center.y = Math.max(center.y, a.y-drop);
      }
      for (const [i, limb] of hands.entries()) {
        const { local } = rigs[i], s = limb.sign;
        const target = targets[i].setY(center.y);
        const [upper, lower] = bend(limb.arm,limb.elbow,limb.wrist,target,local(s*.42,-.6,-1));
        aim(limb.arm,limb.elbow,upper);
        aim(limb.elbow,limb.wrist,lower);
        // Share the twist between the forearm and wrist so the palms meet
        // without pinching the sleeve at a single joint.
        const axis = position(limb.wrist).sub(position(limb.elbow)).normalize();
        rotate(limb.elbow, new Quaternion().setFromAxisAngle(axis,turn*.72));
        const grip = local(s*.42,-1,-s*turn*.08).normalize();
        aim(limb.wrist,limb.finger,grip);
        rotate(limb.wrist, new Quaternion().setFromAxisAngle(grip,turn*.78));
      }
      return;
    }

    for (const [i, rig] of rigs.entries()) {
      const { sides, local, chest, head } = rig;
      const tilt = (joint: Object3D, radians: number) =>
        rotate(joint, new Quaternion().setFromAxisAngle(local(0,0,1),radians));
      if (moment.kind === 'hug') {
        // Lean onto opposite shoulders to clear the hair, with one pair of arms above the other.
        shift(i,local(.054,0,.14).multiplyScalar(mix));
        tilt(chest,-.29);
        tilt(head,-.1);
        for (const {sign, arm, elbow, wrist, finger} of sides) {
          aim(arm,elbow,local(sign > 0 ? .45 : -1,i ? -.58 : .07,1));
          aim(elbow,wrist,local(sign > 0 ? -.18 : -.7,i ? .03 : -.04,1));
          aim(wrist,finger,local(-sign*.54,0,1));
        }
      } else {
        // The hip rests just inside the last board, with knees over the edge.
        const drop = 1 - Math.cos(mix * Math.PI / 2);
        shift(i,local(0, (i ? -.373 : -.38)*drop, (i ? .326 : .394)*MathUtils.smoothstep(mix,0,.68)));
        for (const shadow of rig.shadows) shadow.visible = false;
        tilt(chest, i ? .085 : -.08);
        tilt(head, i ? .12 : -.08);
        for (const {sign, arm, elbow, wrist, finger, thigh, knee, foot} of sides) {
          const swing = .18 * Math.sin(time*1.8 + i*2 + sign*.8);
          aim(thigh,knee,local(sign*.06,.035,1));
          aim(knee,foot,local(0,-1,.14+swing));
          aim(arm,elbow,local(sign*.5,-1,.16));
          aim(elbow,wrist,local(-sign*.65,-1,i ? 1.32 : 1.65));
          aim(wrist,finger,local(-sign*.25,-.16,1));
        }
      }
    }
  }

  // Restore the mixer's last sample before it writes the next one. Static
  // tracks may skip a frame, and must never inherit a procedural rotation.
  function restore() {
    for (const [joint,rotation] of originals) joint.quaternion.copy(rotation);
    originals.clear();
    for (const [i, offset] of offsets.entries()) {
      for (const shadow of rigs[i].shadows) shadow.visible = true;
      actors[i].position.sub(offset);
      offset.set(0,0,0);
    }
  }
  function reset() {
    restore();
    for (const rig of rigs) {
      rig.activity = rig.speed = rig.phase = rig.turnRate = rig.pivotPhase = 0;
      rig.heading = undefined;
    }
  }
  return { pose, restore, stride, gesture, reset };
}
