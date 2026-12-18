import * as THREE from 'three';
import { cottage, type Outing } from '../tour';
import type { AssetBundle } from './assets';
import type { Moment, WalkPair } from '../sim/walk';
import type { RoomPair } from '../sim/room';
import { createDuet } from './duet';
import { surfaceHeight } from './terrain';
import type { BirthdayFrame } from '../birthday/ceremony';
import { cake } from '../birthday/rules';
import { contactShadow, placeOnGround } from '../birthday/guests';

export function createHome(assets: AssetBundle) {
  const { scene: root, animations } = assets.cottage;
  const mixer = new THREE.AnimationMixer(root);
  function node(name: string) {
    const obj = root.getObjectByName(name);
    if (!obj) throw new Error('Missing cottage object ' + name);
    return obj;
  }
  function action(name: string) {
    const clip = THREE.AnimationClip.findByName(animations, name);
    if (!clip) throw new Error('Missing cottage clip ' + name);
    return mixer.clipAction(clip);
  }

  const room = node('小屋');
  const sofa = node('左侧双人木扶手沙发');
  const kitchen = node('Enamel_kitchen');
  const table = node('下午茶');
  const cup = node('actor01__57__手拉坯茶杯');
  const actors = [node('actor01__Placement'), node('actor02__Placement')];
  let indoor: RoomPair | undefined;
  const duet = createDuet(actors, (x,z)=>indoor ? root.position.y : surfaceHeight(x,z));
  const footShadows = actors.map(() => {
    const anchor = new THREE.Group();
    anchor.add(contactShadow(.63,.47));
    root.add(anchor);
    return anchor;
  });
  let pose: Moment | undefined;
  let progress = 0;
  let poseTime = 0;
  const tea = action('Afternoon_Tea_Master');
  const clips = ['xiaoran', 'xiaolv'].map(name => ({
    idle: action(name + '_Idle'),
    wave: action(name + '_Wave'),
    dance: action(name + '_Dance_Sway'),
  }));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const [cx, cy, cz] = cottage;
  root.position.set(cx, cy, cz);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(.85, .52, .048), new THREE.MeshStandardMaterial({ color: '#985631' }));
  const photo = new THREE.TextureLoader().load('./memories/movie.jpg');
  photo.colorSpace = THREE.SRGBColorSpace;
  const print = new THREE.Mesh(new THREE.PlaneGeometry(.773, .431), new THREE.MeshBasicMaterial({ map: photo }));
  print.position.z = .026;
  frame.add(print);
  frame.position.set(-.58, .98, -2.435);
  room.add(frame);
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = obj.receiveShadow = !obj.material.transparent;
    if (/灯罩|lampshade/i.test(obj.name) && obj.material instanceof THREE.MeshStandardMaterial) {
      obj.material.emissive.set('#ffbc64');
      assets.emissiveMaterials.push(obj.material);
    }
  });

  const light = new THREE.PointLight('#ffcc88', 0, 8);
  const lamp = new THREE.PointLight('#ffb968', 0, 4);
  lamp.position.set(-2.88, .94, 1.92);
  root.add(light, lamp);
  let current: Outing | undefined;
  let walking: WalkPair | undefined;
  let gestureTime = 0;
  let gestureKind: 'wave' | 'dance' | 'idle' = 'idle';
  let performing = false;
  function gesture(kind: 'idle' | 'wave' | 'dance') {
    if (!current || current.indoor) return;
    duet.restore();
    mixer.stopAllAction();
    gestureKind = kind;
    for (const set of clips) set[kind].reset().setEffectiveWeight(1).play();
    gestureTime = kind === 'idle' ? 0 : clips[0][kind].getClip().duration * (kind === 'wave' ? 2 : 3);
  }

  function visit(place?: Outing, celebrating = false, residents?: RoomPair) {
    if (residents && residents === indoor) {
      current = place;
      if (place?.id === 'tea' && tea.isRunning()) tea.time = 6.5;
      return;
    }
    duet.reset();
    indoor = residents;
    performing = false;
    pose = undefined;
    progress = poseTime = 0;
    walking = undefined;
    current = place;
    mixer.stopAllAction();
    gestureTime = 0;
    gestureKind = 'idle';
    const inside = !!place?.indoor;
    table.visible = room.visible = inside;
    cup.visible=false;
    for (const [i, actor] of actors.entries()) {
      actor.visible = !!place;
      if (!place || inside) continue;
      const [x, y, z] = place.center;
      const side = i === 0 ? -1 : 1;
      const facing = place.id === 'pier' ? -1 : 1;
      if (celebrating && place.id === 'garden') {
        const px = x + side*.93, pz = z + .79;
        actor.position.set(px-cx,surfaceHeight(px,pz)-cy,pz-cz);
      } else {
        const px = x + side*facing*.61;
        actor.position.set(px-cx,(place.id==='garden' ? surfaceHeight(px,z) : y)-cy,z-cz);
      }
      actor.rotation.set(0, (facing === -1 ? Math.PI : 0) - side * .21 + .13, 0);
    }
    if (!place) return;
    const [x, y, z] = place.center;
    light.position.set(x - cx, y - cy + 2.4, z - cz + (place.id === 'pier' ? -1.5 : 1.5));
    if (inside) {
      for (const clip of clips) clip.idle.reset().play();
    } else gesture('idle');
    mixer.update(0);
  }

  function walk(pair: WalkPair) {
    visit();
    walking = pair;
    for (const [i, actor] of actors.entries()) {
      actor.visible = true;
      clips[i].idle.reset().setEffectiveWeight(1).play();
    }
    update(0, 0);
  }

  function celebrate(frame: BirthdayFrame, dt:number, gift?:THREE.Object3D) {
    const {approach,turn,sky,pier,hug,action,still}=frame;
    const atSea=sky>.68;
    for (const [i,actor] of actors.entries()) {
      const side=i ? 1 : -1;
      actor.visible=sky<.65 || pier>0;
      if (atSea) {
        actor.position.set(8+side*.32-cx,.54-cy,51.16-cz);
        actor.rotation.y=-side*(Math.PI/2+.40*(1-hug));
      } else {
        const x=cake.x+side*(.93-.47*approach)+turn*(i ? .245 : .095);
        const z=cake.z-1.41+.09*approach+turn*(i ? .6 : .38);
        const last=actor.position;
        const speed=dt ? Math.hypot(x-cx-last.x,z-cz-last.z)/dt : 0;
        actor.position.set(x-cx,surfaceHeight(x,z)-cy,z-cz);
        actor.rotation.y=THREE.MathUtils.lerp(-side*.21+.13,-side*.55,approach)+turn*(i ? .06 : .38);
        if (!i) actor.rotation.y+=.36*frame.reveal*(1-turn);
        duet.stride(i,Math.min(speed,.88),dt);
      }
    }
    if (atSea) {
      light.position.set(8-cx,2.45-cy,49.9-cz);
      light.intensity=5;
    }
    duet.birthday(frame,gift);
    duet.live(frame.age,dt,{action,mix:1,still});
  }

  function applyMovement(delta: number, night: number, frame?:BirthdayFrame, gift?:THREE.Object3D) {
    const dt = Math.min(delta, .1);
    lamp.intensity = current?.indoor ? night * 1.68 : 0;
    duet.restore();
    if (performing && !frame) visit(current,true);
    if (indoor?.atTable) {
      if (!cup.visible) {
        duet.reset();
        mixer.stopAllAction();
        tea.reset().play();
        cup.visible = true;
      }
      light.intensity = 5.4 + night * 12;
      mixer.update(dt);
      return;
    }
    if (walking || indoor) {
      if (cup.visible) {
        tea.stop();
        cup.visible = false;
        for (const clip of clips) clip.idle.reset().play();
      }
      const people = indoor?.people ?? walking!.people;
      for (const [i, actor] of actors.entries()) {
        const { position, yaw } = people[i];
        if (indoor) actor.position.copy(position);
        else actor.position.set(position.x - cx, position.y - cy, position.z - cz);
        actor.rotation.set(0, yaw, 0);
      }
      if (indoor) light.position.set(0, 2.4, 1.5);
      else {
        light.position.copy(actors[walking!.active].position);
        light.position.y += 2.6;
      }
      light.intensity = (indoor ? 3.8 : 1) + night * 12;
      mixer.update(dt);
      for (const i of [0, 1]) duet.stride(i, people[i].speed, dt);
      if (!walking) {
        duet.live(mixer.time, dt, { action: people.some(p => p.speed > 0) ? 'walk' : 'idle', mix: 1, still: reduced.matches });
        return;
      }
      const next = walking.changingHands ? undefined : walking.moment;
      // A detour can switch the partner's side while the old grip is
      // releasing. Keep that grip on the original wrist until it fades.
      if (next?.ready && !pose) {
        pose = { ...next };
        poseTime = 0;
      }
      if (pose) {
        poseTime+=dt;
        const entering = next?.ready && next.kind === pose.kind && next.side === pose.side;
        const duration = pose.kind === 'hold' ? .32 : .78;
        const release = walking.changingHands ? .1 : .36;
        progress = THREE.MathUtils.clamp(progress + (entering ? dt / duration : -dt / release), 0, 1);
        if (progress === 0) pose = undefined;
        else duet.pose(walking.active ? {...pose,side:-pose.side} : pose, THREE.MathUtils.smoothstep(progress,0,1), poseTime);
      }
      const action = walking.following ? 'walk' : 'wait';
      duet.live(mixer.time,dt,{action:pose?.kind ?? action,mix:pose ? progress : 1,still:reduced.matches});
      return;
    }
    const fill = current?.id === 'pier' ? 3.8 : current?.indoor ? 5.4 : .65;
    light.intensity = current ? fill + night * 12 : 0;
    if (!current) return;
    if (gestureTime > 0) {
      gestureTime -= delta;
      if (gestureTime <= 0) gesture('idle');
    }
    mixer.update(delta);
    if (frame && current.id==='garden') {
      performing=true;
      celebrate(frame,dt,gift);
      return;
    }
    if (gestureKind !== 'idle') {
      const clip = clips[0][gestureKind];
      duet.gesture(gestureKind,clip.time / clip.getClip().duration);
    }
    if (!current.indoor) duet.live(mixer.time,dt,{action:gestureKind,mix:1,still:reduced.matches});
  }
  function update(delta: number, night: number, frame?: BirthdayFrame, gift?: THREE.Object3D) {
    applyMovement(delta,night,frame,gift);
    for (const [i,anchor] of footShadows.entries()) {
      const actor = actors[i];
      anchor.visible = actor.visible && !indoor?.atTable;
      if (!anchor.visible) continue;
      if (indoor) {
        anchor.position.set(actor.position.x,.008,actor.position.z);
        continue;
      }
      placeOnGround(anchor, actor.position.x+cx, actor.position.z+cz);
      anchor.position.sub(root.position);
    }
  }
  return { root, actors, sofa, table, frame, kitchen, visit, walk, gesture, update };
}
