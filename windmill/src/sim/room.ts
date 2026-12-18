import { MathUtils, Vector3 } from 'three';
import { angleDelta, pace, type CompanionMode, type Resident } from './walk.ts';

const at = (x: number, z: number) => new Vector3(x, 0, z);
// Floor plan in local metres, widened by a shoulder radius.
const furniture = [
  [-3, -.54, -3, -.5], [-.08, 4, -3, -1.13], // bed, kitchen
  [-.81, .81, -.615, .615], // tea table
  [1.82, 4, .42, 3], [2.38, 4, -.57, 3], // records, shoes, camellia
];
export function floorOpen({ x, z }: Vector3) {
  if (x < -2.21 || x > 3.1 || z < -2.03 || z > 2.16) return false;
  return !furniture.some(([l, r, t, b]) => x > l && x < r && z > t && z < b);
}

const marks = [at(-.88, .51), at(.79, .63)];
const facing = [.538, -.582];
const corners = [
  at(-.91, -.47), at(-.48, -.77), at(.95, -.76), at(-.96, .78), at(.97, .78),
  at(-1.6, 1.44), at(0, 1.48), at(1.56, 1.46), at(1.48, -.78), at(2.26, -.74), at(1.65, .26),
];
const outside = at(10, 10);
const visits = [
  { point: at(-1.82, .9), yaw: -1.5 }, { point: at(-1.44, -.21), yaw: Math.PI },
  { point: at(-.34, -1.38), yaw: Math.PI }, { point: at(1.27, -.86), yaw: Math.PI },
  { point: at(1.99, .03), yaw: 1.57 }, { point: at(1.4, 1.38), yaw: 1.75 },
  { point: at(-.64, 1.48), yaw: 0 }, { point: at(.46, 1.72), yaw: 0 },
];
const clearance = .54;

function clear(a: Vector3, b: Vector3, other: Vector3) {
  if (!floorOpen(b)) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  const u = MathUtils.clamp(((other.x - a.x) * dx + (other.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  if (Math.hypot(a.x + dx * u - other.x, a.z + dz * u - other.z) < clearance) return false;
  for (const [l, r, t, end] of furniture) {
    if (!dx && (a.x <= l || a.x >= r) || !dz && (a.z <= t || a.z >= end)) continue;
    const enterX = dx ? ((dx > 0 ? l : r) - a.x) / dx : 0;
    const leaveX = dx ? ((dx > 0 ? r : l) - a.x) / dx : 1;
    const enterZ = dz ? ((dz > 0 ? t : end) - a.z) / dz : 0;
    const leaveZ = dz ? ((dz > 0 ? end : t) - a.z) / dz : 1;
    if (Math.max(enterX, enterZ, 0) < Math.min(leaveX, leaveZ, 1)) return false;
  }
  return true;
}

// Shortest visible path via the furniture corners and the other person's shoulders.
function route(a: Vector3, b: Vector3, other: Vector3) {
  if (!floorOpen(b) || b.distanceTo(other) < clearance) return [];
  if (clear(a, b, other)) return [b];
  const nodes = [a, b, ...corners];
  for (let i = 0; i < 8; i++) {
    const p = other.clone().add(at(Math.sin(i * Math.PI / 4) * .68, Math.cos(i * Math.PI / 4) * .68));
    if (floorOpen(p)) nodes.push(p);
  }
  const cost = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = new Set<number>();
  cost[0] = 0;
  for (; ;) {
    let k = -1;
    for (let j = 0; j < nodes.length; j++) if (!done.has(j) && cost[j] < (k < 0 ? Infinity : cost[k])) k = j;
    if (k < 0) return [];
    if (k === 1) break;
    done.add(k);
    for (let j = 1; j < nodes.length; j++) {
      const next = cost[k] + nodes[k].distanceTo(nodes[j]);
      if (!done.has(j) && next < cost[j] && clear(nodes[k], nodes[j], other)) {
        cost[j] = next;
        prev[j] = k;
      }
    }
  }
  const path: Vector3[] = [];
  for (let k = 1; k !== 0; k = prev[k]) path.unshift(nodes[k]);
  return path;
}

function resident(index: number) {
  return {
    position: index ? at(1.03, .26) : at(-1.11, .13), yaw: facing[index], speed: 0, path: [] as Vector3[],
    look: facing[index], pause: index ? 1.6 : 4.4, blocked: 0, retry: 0
  };
}
type Person = ReturnType<typeof resident>;

function turn(p: Person, yaw: number, dt: number) {
  const angle = angleDelta(p.yaw, yaw);
  p.yaw += MathUtils.clamp(angle, -6 * dt, 6 * dt);
  return Math.abs(angle) < .24;
}

export class RoomPair {
  readonly people = [resident(0), resident(1)];
  active: Resident = 0;
  mode: CompanionMode = 'free';
  serving = false;
  atTable = false;
  private manual = false;
  private queue: { index: number; path: Vector3[] }[] = [];

  private readonly random: () => number;
  constructor(random = Math.random) { this.random = random; }

  private cancel(keepWalk = false) {
    this.serving = this.atTable = false;
    this.queue = [];
    for (const [i, p] of this.people.entries()) {
      if (keepWalk && i === this.active) continue;
      p.path = [];
      p.look = p.yaw;
      p.speed = 0;
      p.pause = 1.4;
      p.retry = p.blocked = 0;
    }
  }

  control(index: Resident) {
    this.active = index;
    this.manual = true;
    this.cancel();
  }

  setMode(mode: CompanionMode) {
    this.mode = mode;
    this.cancel(this.manual && !this.serving);
    this.manual = true;
  }

  go(target: Vector3) {
    const path = route(this.people[this.active].position, target, this.people[1 - this.active].position);
    if (!path.length) return false;
    this.control(this.active);
    this.people[this.active].path = path;
    return true;
  }

  serve() {
    this.cancel();
    // Reserve one clear lane at a time. If both spots are occupied,
    // let one person wait near the door while the other passes.
    for (const wait of [null, ...corners]) for (const i of [0, 1]) {
      const j = 1 - i, a = this.people[i].position, b = this.people[j].position;
      const path = wait && route(b, wait, a);
      if (path && !path.length) continue;
      const first = route(a, marks[i], wait ?? b);
      if (!first.length) continue;
      const last = route(wait ?? b, marks[j], marks[i]);
      if (!last.length) continue;
      if (path) this.queue.push({ index: j, path });
      this.queue.push({ index: i, path: first }, { index: j, path: last });
      this.serving = true;
      return true;
    }
    return false;
  }

  private wander(p: Person, other: Vector3) {
    const start = Math.floor(this.random() * visits.length);
    for (let i = 0; i < visits.length; i++) {
      const { point, yaw } = visits[(i + start) % visits.length];
      if (point.distanceTo(p.position) < .75) continue;
      p.path = route(p.position, point, other);
      if (p.path.length) { p.look = yaw; break; }
    }
    p.pause = 3 + this.random() * 5;
  }

  private makeRoom(input: Vector3) {
    const from = this.people[this.active].position;
    const partner = this.people[1 - this.active];
    if (from.distanceTo(partner.position) > 1.25) return;
    const forward = input.clone().normalize();
    const rel = partner.position.clone().sub(from);
    const along = rel.dot(forward);
    const side = at(-forward.z, forward.x);
    const across = rel.dot(side);
    if (along <= 0 || Math.abs(across) > .6) return;
    // Let a turn finish, even if the player is already waiting at the clearance limit.
    if (partner.path.length && partner.retry > 0) return;
    const mid = from.clone().addScaledVector(forward, along);
    if (across < 0) side.negate();
    for (const offset of [.76, -.76]) {
      const dest = mid.clone().addScaledVector(side, offset);
      if (!clear(partner.position, dest, from)) continue;
      partner.path = [dest];
      partner.retry = 1.45;
      partner.pause = 2;
      return;
    }
  }

  private move(p: Person, target: Vector3, other: Vector3, dt: number, speed: number) {
    const delta = target.clone().sub(p.position);
    const distance = delta.length();
    if (distance < .001) return true;
    if (!turn(p, Math.atan2(delta.x, delta.z), dt)) return false;
    const step = Math.min(distance, dt * speed);
    const next = delta.multiplyScalar(step / distance).add(p.position);
    if (!clear(p.position, next, other)) {
      p.blocked += dt;
      if (p.blocked > .35) {
        p.blocked = 0;
        p.path = p.path.length ? route(p.position, p.path.at(-1)!, other) : [];
      }
      return false;
    }
    p.blocked = 0;
    p.speed = step / dt;
    p.position.copy(next);
    return step === distance;
  }

  update(dt: number, input: Vector3, quiet = false) {
    if (dt <= 0) return;
    const driven = input.lengthSq() > 0;
    if (driven && (this.serving || !this.manual || this.people[this.active].path.length)) this.control(this.active);
    if (this.atTable) return;
    if (driven && this.mode !== 'wait') this.makeRoom(input);
    for (const i of [this.active, 1 - this.active]) {
      const p = this.people[i], other = this.people[1 - i].position;
      p.speed = 0;
      p.retry -= dt;
      if (this.serving) {
        const leg = this.queue[0];
        if (leg?.index === i) {
          if (this.move(p, leg.path[0], other, dt, 1.04)) leg.path.shift();
          if (!leg.path.length) this.queue.shift();
        } else if (p.position.distanceTo(marks[i]) < .001) turn(p, facing[i], dt);
        continue;
      } else if (i === this.active && driven) {
        const target = p.position.clone().addScaledVector(input, dt);
        this.move(p, target, other, dt, Math.min(input.length(), 1.25));
        p.look = p.yaw;
        continue;
      } else if (!p.path.length) {
        p.pause -= dt;
        if (i !== this.active && this.mode === 'follow') {
          const gap = p.position.distanceTo(other);
          if (gap > 1.14 && p.retry <= 0) {
            const goal = other.clone().lerp(p.position, .88 / gap);
            p.path = route(p.position, goal, other);
            if (!p.path.length) {
              const via = route(p.position, other, outside);
              if (via.length > 1) p.path = via.slice(0, 1);
              if (!p.path.length) p.retry = .35;
            }
          }
          p.look = Math.atan2(other.x - p.position.x, other.z - p.position.z);
        } else if (this.mode === 'free' && (!this.manual || i !== this.active) && !quiet && p.pause <= 0) {
          this.wander(p, other);
        }
        if (!p.path.length) turn(p, p.look, dt);
      }
      if (p.path.length && this.move(p, p.path[0], other, dt, pace.walk)) {
        p.path.shift();
        if (i === this.active && this.manual) p.look = p.yaw;
      }
    }
    if (this.serving) this.atTable = this.people.every((p, i) =>
      p.position.distanceTo(marks[i]) < .001 && Math.abs(angleDelta(p.yaw, facing[i])) < .02);
  }
}
