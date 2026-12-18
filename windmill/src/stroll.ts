import * as THREE from 'three';
import { byId, notify, updateQuery } from './interface';
import { setIcon } from './icons';
import { WalkMap, WalkPair, type PairPose, type Invitation, type Resident, type CompanionMode } from './sim/walk';
import { cottage, picnicCenter, pierCenter, outings, type Outing } from './tour';
import { surfaceHeight } from './world/terrain';
import { cake } from './birthday/rules';
import type { createNavigation } from './navigation';
import type { createHome } from './world/ourHome';
import type { createGarden } from './world/garden';
import type { TownMap } from './world/townMap';
import type { AtmosphereDirector } from './world/lighting';
import type { worldStore } from './world/save';

interface WalkScene {
  home: ReturnType<typeof createHome>;
  garden: ReturnType<typeof createGarden>;
  nav: ReturnType<typeof createNavigation>;
  town: TownMap;
  atmosphere: AtmosphereDirector;
  camera: THREE.PerspectiveCamera;
  store: ReturnType<typeof worldStore>;
  openBook: () => void;
  sunset: () => void;
  celebrating: () => boolean;
  onControl: (index: Resident, mode: CompanionMode) => void;
}
type Icon = Parameters<typeof setIcon>[1];
type Spot = {
  name: string; icon: Icon; anchor: THREE.Vector3; stand: THREE.Vector3; range: number;
  label: () => string; use: () => void;
};
const ground = (x: number, z: number, height = 0) => new THREE.Vector3(x, surfaceHeight(x, z) + height, z);
const distance = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

export function createStroll({ home, garden, nav, town, atmosphere, camera, store, openBook, sunset, celebrating, onControl }: WalkScene) {
  const { state } = store;
  home.table.add(garden.bouquet);
  const ui = byId('ui'), panel = byId('stroll'), layer = byId('walk-pins');
  const route = byId<HTMLSelectElement>('walk-route');
  const action = byId('interact'), stop = byId('stop-walk'), companion = byId('companion');
  const actionLabel = action.querySelector('span')!;
  const info = byId('walk-info');
  const hold = byId('hold-hands'), release = byId('release-pair');
  let framed: Invitation | undefined;
  const focus = new THREE.Vector3(), projection = new THREE.Vector3();
  const marker = new THREE.Mesh(new THREE.RingGeometry(.22, .29, 36),
    new THREE.MeshBasicMaterial({ color: '#fff0a6', side: THREE.DoubleSide }));
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  garden.group.add(marker);

  let pair: WalkPair | undefined;
  let map: WalkMap | undefined;
  let pins: { spot: Spot; button: HTMLButtonElement }[] = [];
  let closest: Spot | undefined, pending: Spot | undefined;
  let dirty = false, sinceSave = 0;
  let saved = !store.issue;
  const hint = matchMedia('(pointer: coarse)').matches ? '轻点地面或拖动摇杆' : '点地面或用 WASD 行走';
  function status() {
    const text = saved ? hint + (dirty ? '　·　自动保存' : '　·　已保存') : '未能保存，仅本次有效';
    if (info.textContent !== text) info.textContent = text;
  }

  function persist() {
    if (pair) state.walk = pair.snapshot();
    const ok = store.save();
    if (!ok && saved) notify('海岛未保存，请检查浏览器存储空间和权限');
    saved = ok;
    dirty = false;
    sinceSave = 0;
    status();
  }
  function flush() { if (dirty) persist(); }
  window.addEventListener('pagehide', flush);

  function apply(instant = false) {
    garden.apply(state, instant);
    town.millStopped = state.millStopped;
    atmosphere.setFountainRunning(state.fountain && town.structures.some(s => s.kind === 'fountain'));
  }
  apply(true);

  function layoutChanged(reset = false) {
    map = undefined;
    state.layout = reset ? null : town.layout();
    if (reset) {
      state.fountain = true;
      state.millStopped = false;
    }
    apply();
    persist();
  }

  function stops(): Spot[] {
    const [x,,z] = cottage, [px,,pz] = picnicCenter, [bx,,bz] = pierCenter;
    const spots: Spot[] = [
      { name: '家门口', icon: 'house', anchor: ground(x, z+3.1, 2.42), stand: ground(x,z+3.7), range: .65,
        label: () => '进屋喝茶', use: () => nav.goTo('tea') },
      { name: '红信箱', icon: 'mail', anchor: ground(x-1.72,z+5.3,1.85), stand: ground(x-.94,z+5.2), range: .98,
        label: () => '翻开回忆册', use: openBook },
      { name: '小花园', icon: 'bloom', anchor: ground(x+1.74,z+4.1,1.45), stand: ground(x+.98,z+4.24), range: 1.48,
        label: () => state.bloom ? '采一束花' : '给花浇水', use() {
          state.bloom = !state.bloom;
          if (!state.bloom) state.bouquet = true;
          notify(state.bloom ? '花开了，院子里多了一排粉色小花。' : '采好的花已经插在家里的茶桌上。');
        } },
      { name: '樱花野餐', icon: 'fruit', anchor: ground(px,pz+.82,.78), stand: ground(px,pz-.15), range: 1.65,
        label: () => state.fruit ? '分享水果' : '再摆一盘', use() {
          state.fruit = !state.fruit;
          notify(state.fruit ? '从野餐篮里拿出了新鲜水果。' : '最后一颗草莓，留给小绿。');
        } },
      { name: '海边栈桥', icon: 'bulb', anchor: ground(bx-1.92,bz+1.38,2.36), stand: ground(bx-.84,bz+.65), range: 1.86,
        label: () => state.lights ? '熄灭串灯' : '点亮串灯', use() {
          state.lights = !state.lights;
          notify(state.lights ? '栈桥的灯亮起来了。' : '关了灯，看看海上的星星。');
        } },
    ];
    const mill = town.structures.find(s => s.kind === 'windmill');
    if (mill) spots.push({ name: '风车麦田', icon: 'mill', anchor: ground(mill.x,mill.z+2.1,2.4),
      stand: ground(mill.x,mill.z+3.9), range: 1.9,
      label: () => state.millStopped ? '启动风车' : '停下风车', use() {
        state.millStopped = !state.millStopped;
        notify(state.millStopped ? '风车停下了，听听麦浪的声音。' : '风车又转起来了。');
      } });
    const fountain = town.structures.find(s => s.kind === 'fountain');
    if (fountain) spots.push({ name: '喷泉广场', icon: 'fountain', anchor: ground(fountain.x,fountain.z,2.95),
      stand: ground(fountain.x,fountain.z+2.7), range: 1.85,
      label: () => state.fountain ? '关闭喷泉' : '开启喷泉', use() {
        state.fountain = !state.fountain;
        notify(state.fountain ? '广场的喷泉重新涌起来了。' : '水花停了下来。');
      } });
    return spots;
  }

  function cancel() {
    pair?.stop();
    pending = undefined;
    marker.visible = false;
    stop.hidden = true;
  }

  function endMoment() {
    if (!pair?.moment) return;
    pair.release();
    if (framed) nav.framePair();
    framed = undefined;
    atmosphere.watchingSunset = false;
    ui.classList.remove('in-moment');
    hold.setAttribute('aria-pressed','false');
    hold.querySelector('span')!.textContent = '牵手';
    release.hidden = true;
    byId('location').textContent = '一起散步';
    persist();
  }

  function invite(kind: Invitation) {
    if (!pair) return;
    const again = pair.moment?.kind === kind;
    endMoment();
    if (again) return;
    nav.release();
    cancel();
    if (!pair.invite(kind)) return notify('去栈桥的路被挡住了，请先挪开路上的物件。');
    syncCompanion();
    if (kind === 'hold') {
      hold.setAttribute('aria-pressed','true');
      hold.querySelector('span')!.textContent = '松手';
    } else {
      ui.classList.add('in-moment');
      release.hidden = false;
      release.querySelector('span')!.textContent = kind === 'hug' ? '取消拥抱' : '取消去海边';
      release.focus({preventScroll:true});
    }
    byId('location').textContent = kind === 'sunset' ? '去海边看日落' : pair.active ? '等小冉靠近' : '等小绿靠近';
    persist();
  }
  hold.onclick = () => invite('hold');
  byId('embrace').onclick = () => invite('hug');
  byId('watch-sunset').onclick = () => invite('sunset');
  release.onclick = endMoment;

  function use(spot: Spot) {
    cancel();
    spot.use();
    if (!pair) return;
    apply();
    persist();
  }

  function go(point: THREE.Vector3, spot?: Spot, activate = false) {
    if (!pair) return;
    cancel();
    if (spot && activate && distance(pair.leader.position, spot.stand) <= spot.range) return use(spot);
    if (!pair.go(point)) return notify('这里走不到，试试附近的空地。');
    if (activate) pending = spot;
    marker.position.copy(ground(point.x,point.z,.075));
    marker.visible = true;
    stop.querySelector('span')!.textContent = spot ? '正走向' + spot.name : '停下';
    stop.hidden = false;
  }

  function control(index: Resident) {
    if (!pair) return;
    endMoment();
    cancel();
    nav.release();
    pair.control(index);
    syncCompanion();
    persist();
  }
  function setMode(mode: CompanionMode) {
    if (!pair) return;
    endMoment();
    pair.setMode(mode);
    persist();
    syncCompanion();
  }
  function syncCompanion() {
    if (!pair) return;
    const name = pair.active ? '小冉' : '小绿';
    companion.querySelector('span')!.textContent = pair.following ? '让' + name + '等我' : '叫回' + name;
    byId('pair-actions').setAttribute('aria-label', '和' + name + '一起');
    onControl(pair.active, pair.mode);
  }

  companion.onclick = () => setMode(pair?.following ? 'wait' : 'follow');
  action.onclick = () => { if (closest) use(closest); };
  stop.onclick = cancel;
  route.onchange = () => {
    const spot = pins[route.selectedIndex - 1]?.spot;
    if (spot) go(spot.stand, spot);
    route.selectedIndex = 0;
    route.blur();
  };

  function spawn(place?: Outing): PairPose {
    const garden = outings.find(p => p.id === 'garden')!;
    const [x,,z] = place && !place.indoor ? place.center : garden.center;
    const back = place?.id === 'pier';
    const yaw = back ? Math.PI : 0;
    return { leader: { x: x + (back ? .56 : -.56), z, yaw: yaw+.22 },
      partner: { x: x + (back ? -.56 : .56), z, yaw: yaw-.22 }, following: true };
  }

  function enter(place?: Outing, active: Resident = 0, mode?: CompanionMode) {
    map ??= new WalkMap([...town.structures, ...garden.obstacles, ...(celebrating() ? [cake] : [])]);
    const pose = !place && state.walk ? state.walk : spawn(place);
    const reachable = map.route(ground(pose.leader.x, pose.leader.z), ground(pose.partner.x, pose.partner.z));
    pair = new WalkPair(map, reachable ? pose : spawn());
    pair.control(active);
    if (mode) pair.setMode(mode);
    if (!reachable) notify('原来的落脚点被挡住了，已回到小花园。');
    home.walk(pair);
    focus.copy(pair.leader.position);
    focus.y += .86;
    nav.beginWalk(focus, focus.z > pierCenter[2] - 7);
    atmosphere.focusShadows(focus.toArray());
    ui.classList.add('walking','together');
    byId('location').textContent = '一起散步';
    for (const id of ['life', 'deck', 'return', 'letter', 'walk-from-map']) byId(id).hidden = true;
    panel.hidden = layer.hidden = false;
    pins = stops().map(spot => {
      const button = document.createElement('button');
      button.hidden = true;
      button.className = 'glass';
      button.dataset.spot = spot.icon;
      const icon = document.createElement('i');
      setIcon(icon, spot.icon);
      button.append(icon);
      button.onclick = () => go(spot.stand, spot, true);
      layer.append(button);
      route.add(new Option(spot.name, spot.name));
      return { spot, button };
    });
    syncCompanion();
    updateQuery({ cam:'walk', select:null });
    persist();
  }

  function leave(endWalk: boolean) {
    if (!pair) {
      if (endWalk && state.walk) {
        state.walk = null;
        persist();
      }
      return;
    }
    endMoment();
    cancel();
    // A detour to the map or builder pauses the outing. Going home ends it.
    state.walk = endWalk ? null : pair.snapshot();
    pair = undefined;
    closest = undefined;
    persist();
    panel.hidden = layer.hidden = true;
    byId('walk-from-map').hidden = false;
    ui.classList.remove('walking');
    layer.replaceChildren();
    route.options.length = 1;
    pins = [];
    for (const s of town.structures) s.root.visible = true;
    for (const tree of garden.obstacles) tree.root.visible = true;
    garden.shell.visible = true;
  }

  function click(ray: THREE.Raycaster) {
    if (!pair) return;
    if (pair.moment && pair.moment.kind !== 'hold') return endMoment();
    const activate = (icon: Icon) => {
      const spot = pins.find(p => p.spot.icon === icon)?.spot;
      if (spot) go(spot.stand, spot, true);
    };
    const mill = town.structures.find(s => s.kind === 'windmill')?.root;
    const fountain = town.structures.find(s => s.kind === 'fountain')?.root;
    const objects = [...home.actors, garden.yard, garden.meadow, garden.deck, garden.picnic, ...town.bridgeModels, town.terrainMesh];
    for (const model of [garden.shell, garden.plate, mill, fountain]) {
      if (model?.visible) objects.push(model);
    }
    const hit = ray.intersectObjects(objects)[0];
    if (!hit) return notify('点岛上的空地，就能走过去。');
    const { x, y, z } = hit.point;
    // Resolve the nearest visible surface first, even when a person stands in front of the door.
    for (let item: THREE.Object3D | null = hit.object; item; item = item.parent) {
      if (item === home.actors[0] || item === home.actors[1]) return control(item===home.actors[0]?0:1);
      if (item === garden.post) return activate('mail');
      if (item === garden.shell) return activate('house');
      if (item === mill) return activate('mill');
      if (item === fountain) return activate('fountain');
      if ((item === garden.yard || item === garden.meadow) && x > cottage[0] + 1.24 && z > cottage[2] + 3.2 && z < cottage[2] + 5.3) return activate('bloom');
      if (item === garden.plate || (item === garden.picnic && y > picnicCenter[1] + .01 && z > picnicCenter[2] && z < picnicCenter[2] + 1.2)) return activate('fruit');
      if (item === garden.deck && y > pierCenter[1] + .95 && z > pierCenter[2] + 1.2) return activate('bulb');
    }
    go(ground(x, z));
  }

  const zero = new THREE.Vector3();
  function move(dt: number, paused: boolean) {
    if (!pair) return;
    if (paused) {
      pair.leader.speed = pair.partner.speed = 0;
      return;
    }
    const input = ui.hidden ? zero : nav.walkInput();
    if (input.lengthSq()) {
      if (pair.moment?.kind !== 'hold') endMoment();
      cancel();
    }
    pair.update(dt, input);
    const moment = pair.moment;
    if (moment?.ready && !framed) {
      framed = moment.kind;
      nav.framePair(framed,pair.leader.yaw);
      if (framed === 'sunset') {
        sunset();
        atmosphere.watchingSunset = true;
        release.querySelector('span')!.textContent = '起身';
      }
      if (framed === 'hug') release.querySelector('span')!.textContent = '松开拥抱';
      byId('location').textContent = {hold:'牵手散步', hug:'抱抱'+(pair.active?'小冉':'小绿'), sunset:'一起看日落'}[framed];
      persist();
    }
    if (!pair.destination && marker.visible) {
      const ready = pending;
      cancel();
      if (ready && distance(pair.leader.position, ready.stand) <= ready.range) use(ready);
      else if (distance(pair.leader.position, marker.position) > .1) notify('同伴在前面等你，叫回来一起走吧。');
      if (!pair) return;
    }
    const p = pair.leader.position, q = pair.partner.position;
    focus.copy(p);
    if (pair.following) focus.lerp(q, (framed ? .5 : .32) * (1 - THREE.MathUtils.smoothstep(distance(p, q), 1.5, 3)));
    focus.y += framed === 'hold' ? .71 : .86;
    if (framed === 'sunset') focus.z += .36;
    atmosphere.sunLight.target.position.copy(focus);
    sinceSave += dt;
    const moving = pair.leader.speed > 0 || pair.partner.speed > 0;
    if (moving && !dirty) {
      dirty = true;
      status();
    }
    if (dirty && (!moving || sinceSave > 1.5)) persist();
  }

  function draw() {
    if (!pair) return;
    const p = pair.leader.position;
    // Cut away foreground trees and houses when the orbit would hide the player.
    const dx = camera.position.x-p.x, dz = camera.position.z-p.z;
    const occludes = (x:number, z:number, radius:number, height:number) => {
      const t = ((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz);
      return t > 0 && t < 1 && t*(camera.position.y-p.y)+.75 < height
        && Math.hypot(x-p.x-t*dx,z-p.z-t*dz) < radius;
    };
    for (const s of town.structures) {
      s.root.visible = !occludes(s.x,s.z,s.radius+.3, s.windmillSails ? 7 : 4.2);
    }
    for (const tree of garden.trunks) tree.root.visible = !occludes(tree.x, tree.z, 1.75, 5);
    for (const vine of garden.vines) vine.root.visible = !occludes(vine.x,vine.z,.57,4.7);
    garden.shell.visible = !occludes(cottage[0],cottage[2],4,4.3);
    closest = undefined;
    let nearest = Infinity;
    for (const { button, spot } of pins) {
      const d = distance(p, spot.stand);
      if (d < nearest && d <= spot.range) { closest = spot; nearest = d; }
      projection.copy(spot.anchor).project(camera);
      button.hidden = d > 8 || projection.z > 1 || projection.z < -1 || Math.abs(projection.x) > .92 || Math.abs(projection.y) > .81;
      if (button.hidden) continue;
      const x = (projection.x + 1) * .5 * innerWidth, y = (1 - projection.y) * .5 * innerHeight;
      button.style.transform = 'translate3d(' + Math.round(x-22) + 'px,' + Math.round(y-22) + 'px,0)';
      const label = spot.label();
      if (button.title !== label) {
        button.title = label;
        button.setAttribute('aria-label', spot.name + ' · ' + label);
      }
    }
    action.hidden = !closest || !!pair.destination || ui.classList.contains('in-moment');
    if (closest && actionLabel.textContent !== closest.label()) {
      setIcon(action.querySelector('i')!, closest.icon);
      actionLabel.textContent = closest.label();
    }
  }
  function refreshObstacles() {
    if (pair) {
      const {active,mode}=pair;
      leave(false);
      map = undefined;
      enter(undefined,active,mode);
    } else map = undefined;
  }
  return { enter, leave, move, draw, click, control, setMode, invite, layoutChanged, refreshObstacles, flush, cancel() { cancel(); endMoment(); },
    get active() { return !!pair; }, get walker() { return pair?.leader.position; } };
}
