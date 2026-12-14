import * as THREE from 'three';
import { cottage, type Outing } from '../tour';
import type { AssetBundle } from './assets';
import type { Moment, WalkPair } from '../sim/walk';
import { createDuet } from './duet';
import { surfaceHeight } from './terrain';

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
  const duet = createDuet(actors, surfaceHeight);
  let pose: Moment | undefined;
  let progress = 0;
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
  function gesture(kind: 'idle' | 'wave' | 'dance') {
    if (!current || current.indoor) return;
    duet.restore();
    mixer.stopAllAction();
    gestureKind = kind;
    for (const set of clips) set[kind].reset().setEffectiveWeight(1).play();
    gestureTime = kind === 'idle' ? 0 : clips[0][kind].getClip().duration * (kind === 'wave' ? 2 : 3);
  }

  function visit(place?: Outing) {
    duet.reset();
    pose = undefined;
    progress = 0;
    walking = undefined;
    current = place;
    mixer.stopAllAction();
    gestureTime = 0;
    gestureKind = 'idle';
    const inside = !!place?.indoor;
    table.visible = room.visible = cup.visible = inside;
    for (const [i, actor] of actors.entries()) {
      actor.visible = !!place;
      if (!place || inside) continue;
      const [x, y, z] = place.center;
      const side = i === 0 ? -1 : 1;
      const facing = place.id === 'pier' ? -1 : 1;
      actor.position.set(x - cx + side * facing * .61, y - cy, z - cz);
      actor.rotation.set(0, (facing === -1 ? Math.PI : 0) - side * .21 + .13, 0);
    }
    if (!place) return;
    const [x, y, z] = place.center;
    light.position.set(x - cx, y - cy + 2.4, z - cz + (place.id === 'pier' ? -1.5 : 1.5));
    if (inside) {
      // The master clip owns both placements. Never layer the individual poses over it.
      tea.reset().play();
      tea.paused = reduced.matches && place.id === 'home';
      if (tea.paused) tea.time = 6;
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

  function update(delta: number, night: number) {
    lamp.intensity = current?.indoor ? night * 1.68 : 0;
    if (walking) {
      duet.restore();
      const dt = Math.min(delta, .1);
      for (const [i, actor] of actors.entries()) {
        const { position, yaw } = i === 0 ? walking.leader : walking.partner;
        actor.position.set(position.x - cx, position.y - cy, position.z - cz);
        actor.rotation.set(0, yaw, 0);
      }
      light.position.copy(actors[0].position);
      light.position.y += 2.6;
      light.intensity = 1 + night * 12;
      mixer.update(dt);
      duet.stride(0,walking.leader.speed,dt);
      duet.stride(1,walking.partner.speed,dt);
      const next = walking.changingHands ? undefined : walking.moment;
      // A detour can switch the partner's side while the old grip is
      // releasing. Keep that grip on the original wrist until it fades.
      if (next?.ready && !pose) pose = { ...next };
      if (pose) {
        const entering = next?.ready && next.kind === pose.kind && next.side === pose.side;
        const duration = pose.kind === 'hold' ? .32 : .78;
        const release = walking.changingHands ? .1 : .36;
        progress = THREE.MathUtils.clamp(progress + (entering ? dt / duration : -dt / release), 0, 1);
        if (progress === 0) pose = undefined;
        else duet.pose(pose, THREE.MathUtils.smoothstep(progress,0,1), mixer.time);
      }
      return;
    }
    const fill = current?.id === 'pier' ? 3.8 : current?.indoor ? 5.4 : .65;
    light.intensity = current ? fill + night * 12 : 0;
    if (!current) return;
    if (gestureTime > 0) {
      duet.restore();
      gestureTime -= delta;
      if (gestureTime <= 0) gesture('idle');
    }
    mixer.update(delta);
    if (gestureKind !== 'idle') {
      const clip = clips[0][gestureKind];
      duet.gesture(gestureKind,clip.time / clip.getClip().duration);
    }
  }
  return { root, actors, sofa, table, frame, kitchen, visit, walk, gesture, update };
}
