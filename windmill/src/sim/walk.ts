import { Line3, MathUtils, Vector3 } from 'three';
import { cottage, picnicCenter, pierCenter } from '../tour.ts';
import { surfaceHeight } from '../world/terrain.ts';

type Obstacle = { x: number; z: number; radius: number };
const cell = .4, columns = 401, rows = 301;
const count = columns * rows;
const middle = (count - 1) / 2;
const cellAt = (x: number, z: number) => middle + Math.round(x / cell) + Math.round(z / cell) * columns;
const cellX = (i: number) => (i % columns - (columns - 1) / 2) * cell;
const cellZ = (i: number) => (Math.floor(i / columns) - (rows - 1) / 2) * cell;

function yardObstacle(x: number, z: number) {
  const dx = Math.abs(x - cottage[0]), dz = z - cottage[2];
  if (dx <= 4.05 && dz >= -3.05 && dz <= 3.32) return true;
  if (dz >= -4.18 && dz <= 5.8 && Math.abs(dx - 5.75) <= .63) return true;
  if (dx >= 1.32 && dx <= 5.95 && dz > 3.22 && dz <= 5.85) return true;
  return Math.hypot(x - picnicCenter[0] + 1.42, z - picnicCenter[2] - .5) < .69;
}

// Check all four corners once. A cell centred on the pier may extend into water.
function dryLand() {
  const dry = new Uint8Array(count);
  const free = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const x = cellX(i), z = cellZ(i);
    dry[i] = Number(surfaceHeight(x + cell / 2, z + cell / 2) >= .12);
    if (dry[i] && dry[i - 1] && dry[i - columns] && dry[i - columns - 1] && !yardObstacle(x, z)) {
      free[i] = 1;
    }
  }
  return free;
}

let terrain: Uint8Array | undefined;

export class WalkMap {
  private readonly free: Uint8Array;

  constructor(obstacles: readonly Obstacle[]) {
    terrain ??= dryLand();
    this.free = terrain.slice();
    for (const { x, z, radius } of obstacles) {
      const steps = Math.ceil((radius + .28) / cell);
      for (let a = -steps; a <= steps; a++) {
        for (let b = -steps; b <= steps; b++) {
          const i = cellAt(x, z) + a + b * columns;
          if (Math.hypot(cellX(i) - x, cellZ(i) - z) < radius + .28) this.free[i] = 0;
        }
      }
    }
  }

  open(x: number, z: number) {
    return Math.abs(x) < 80 && Math.abs(z) < 60 && this.free[cellAt(x, z)] === 1;
  }

  clear(a: Vector3, b: Vector3) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell * .4)));
    let last = cellAt(a.x, a.z);
    for (let i = 1; i <= steps; i++) {
      const next = cellAt(a.x + dx * i / steps, a.z + dz * i / steps);
      if (!this.free[next]) return false;
      const step = next - last;
      if (Math.abs(step) === columns + 1 || Math.abs(step) === columns - 1) {
        const side = step - Math.sign(step) * columns;
        if (!this.free[last + side] || !this.free[next - side]) return false;
      }
      last = next;
    }
    return true;
  }

  route(from: Vector3, to: Vector3): Vector3[] | null {
    if (!this.open(to.x, to.z) || !this.open(from.x, from.z)) return null;
    if (this.clear(from, to)) return [to.clone()];
    const start = cellAt(from.x, from.z), end = cellAt(to.x, to.z);
    const previous = new Int32Array(count).fill(-1);
    const queue = new Int32Array(count);
    previous[start] = queue[0] = start;
    let tail = 1;
    for (let head = 0; head < tail && previous[end] === -1; head++) {
      const here = queue[head];
      for (const next of [here + 1, here - 1, here + columns, here - columns]) {
        if (this.free[next] && previous[next] === -1) {
          previous[next] = here;
          queue[tail++] = next;
        }
      }
    }
    if (previous[end] === -1) return null;
    // Pull the route taut while keeping both sides of a diagonal walkable.
    const path: Vector3[] = [];
    let anchor = to.clone();
    path.push(anchor);
    for (let i = end; i !== start; i = previous[i]) {
      const j = previous[i];
      const candidate = j === start ? from : new Vector3(cellX(j), 0, cellZ(j));
      if (!this.clear(anchor, candidate)) {
        anchor = new Vector3(cellX(i), 0, cellZ(i));
        path.push(anchor);
      }
    }
    return path.reverse();
  }
}

export type WalkerPose = { x: number; z: number; yaw: number };
export type PairPose = { leader: WalkerPose; partner: WalkerPose; following: boolean };
export type Resident = 0 | 1;
export type CompanionMode = 'follow' | 'wait' | 'free';
export type Invitation = 'hold' | 'hug' | 'sunset';
export type Moment = { kind: Invitation; ready: boolean; side: number };
export const pace = { walk:.86, brisk:1.74, run:2.65 } as const;
const spacing = .64;
const followDistance = 1.13;
const seat = new Vector3(pierCenter[0] - spacing / 2, pierCenter[1], pierCenter[2] + 1.2);

export function angleDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function walker({ x, z, yaw }: WalkerPose) {
  return { position: new Vector3(x, surfaceHeight(x, z), z), yaw, speed: 0 };
}

type Walker = ReturnType<typeof walker>;
const distance = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

function translate(w: Walker, dx: number, dz: number, dt: number) {
  w.position.x += dx;
  w.position.z += dz;
  w.position.y = surfaceHeight(w.position.x, w.position.z);
  w.speed = Math.hypot(dx, dz) / dt;
}

function advance(w: Walker, dx: number, dz: number, dt: number) {
  const turn = angleDelta(w.yaw,Math.atan2(dx,dz));
  const rotation = MathUtils.clamp(turn,-9*dt,9*dt);
  w.yaw += rotation;
  // A new direction is a heading request. Transfer weight to the front
  // foot only after the torso is facing the new path.
  const drive = MathUtils.smoothstep(Math.cos(turn-rotation),.35,.98);
  if (drive) translate(w,dx*drive,dz*drive,dt);
  return drive===1;
}

function step(w: Walker, target: Vector3, stride: number, dt: number) {
  const d = distance(w.position, target);
  if (d < .001) return true;
  const k = Math.min(1, stride / d);
  return advance(w, (target.x - w.position.x) * k, (target.z - w.position.z) * k, dt) && k===1;
}

export class WalkPair {
  readonly map: WalkMap;
  readonly people: readonly [Walker, Walker];
  private selected: Resident = 0;
  private roaming = false;
  private idle = 0;
  private readonly random: () => number;
  following: boolean;
  moment?: Moment;
  private route: Vector3[] = [];
  private catchUp: Vector3[] = [];
  private pivot = 0;

  get changingHands() { return this.pivot !== 0; }
  get active() { return this.selected; }
  get leader() { return this.people[this.selected]; }
  get partner() { return this.people[1 - this.selected]; }
  get mode(): CompanionMode { return this.following ? 'follow' : this.roaming ? 'free' : 'wait'; }

  constructor(map: WalkMap, pose: PairPose, random = Math.random) {
    this.map = map;
    this.random = random;
    this.people = [walker(pose.leader), walker(pose.partner)];
    this.following = pose.following;
  }

  snapshot(): PairPose {
    const pose = (w: Walker) => ({ x: w.position.x, z: w.position.z, yaw: w.yaw });
    // The original save slots always refer to Xiaoran and Xiaolv, respectively.
    return { leader: pose(this.people[0]), partner: pose(this.people[1]), following: this.following };
  }

  control(index: Resident) {
    this.release();
    this.stop();
    this.catchUp = [];
    this.selected = index;
    this.idle = 1;
    this.leader.speed = this.partner.speed = 0;
  }

  setMode(mode: CompanionMode) {
    this.release();
    this.following = mode === 'follow';
    this.roaming = mode === 'free';
    this.catchUp = [];
    this.idle = .6;
  }

  private wander(dt: number) {
    const { partner, leader, map } = this;
    const q = partner.position;
    this.idle -= dt;
    if (!this.catchUp.length && this.idle <= 0) {
      this.idle = 2 + this.random() * 3;
      const start = this.random() * Math.PI * 2;
      const nearest = new Vector3();
      for (let i = 0; i < 12; i++) {
        const a = start + i * Math.PI / 6;
        const goal = q.clone().addScaledVector(new Vector3(Math.sin(a), 0, Math.cos(a)), 1.3 + this.random() * 1.5);
        new Line3(q, goal).closestPointToPoint(leader.position, true, nearest);
        if (distance(nearest, leader.position) >= Math.min(.64, distance(q, leader.position))
          && distance(leader.position, goal) > .9 && map.clear(q, goal)) {
          this.catchUp.push(goal);
          break;
        }
      }
    }
    const target = this.catchUp[0];
    if (!target) return;
    const before = q.clone();
    const arrived = step(partner, target, dt * pace.walk, dt);
    if (distance(q, leader.position) < .62 && distance(q, leader.position) < distance(before, leader.position)) {
      q.copy(before);
      partner.speed = 0;
      this.catchUp = [];
      this.idle = .4;
    } else if (arrived) {
      this.catchUp.shift();
      this.idle = 2 + this.random() * 4;
    }
  }

  get destination() { return this.route.at(-1); }

  go(point: Vector3) {
    this.route = this.map.route(this.leader.position, point) ?? [];
    return this.route.length > 0;
  }

  stop() { this.route = []; }

  invite(kind: Invitation) {
    this.setMode('follow');
    this.stop();
    if (kind === 'sunset' && !this.go(seat)) return false;
    this.moment = { kind, ready: false, side: 1 };
    return true;
  }

  release() {
    if (this.moment?.kind === 'sunset') this.stop();
    this.pivot = 0;
    this.moment = undefined;
  }

  private handStep(dx: number, dz: number, dt: number) {
    const {leader,partner,map,moment} = this;
    if (moment?.kind !== 'hold' || !moment.ready) return false;
    const p = leader.position, q = partner.position;
    const turn = dx || dz ? angleDelta(leader.yaw,Math.atan2(dx,dz)) : 0;
    // Reverse on the same two footprints. Both release their inside hand
    // and take the other hand once their shoulders line up again.
    if (!this.pivot && Math.abs(turn)>Math.PI*.62) this.pivot = Math.sign(turn)*Math.PI;
    if (this.pivot) {
      const rotation = MathUtils.clamp(this.pivot,-7*dt,7*dt);
      leader.yaw += rotation;
      partner.yaw = leader.yaw;
      this.pivot -= rotation;
      if (!this.pivot) moment.side *= -1;
      return true;
    }
    if (!dx && !dz) return true;
    // Turn around the inside walker. Rotating around the leader on both
    // turns makes the companion run backwards on the inside of the curve.
    const rotation = MathUtils.clamp(turn,-3.6*dt,3.6*dt);
    const yaw = leader.yaw+rotation;
    const across = new Vector3(Math.cos(yaw),0,-Math.sin(yaw)).multiplyScalar(moment.side*spacing);
    const next = p.clone();
    if (rotation*moment.side>0) next.copy(q).sub(across);
    const other = next.clone().add(across);
    const remaining = Math.min(Math.hypot(dx,dz)-distance(p,next),dt*pace.run-distance(q,other));
    if (remaining>0 && Math.abs(turn-rotation)<.001) {
      const forward = new Vector3(Math.sin(yaw),0,Math.cos(yaw)).multiplyScalar(remaining);
      next.add(forward);
      other.add(forward);
    }
    const corner = this.route[0];
    const cutsCorner = corner && rotation*moment.side>0 &&
      (distance(p,corner)<spacing && Math.abs(turn)>.02 || !map.clear(next,corner));
    if (cutsCorner || !map.clear(p,next) || !map.clear(q,other) || !map.clear(next,other) ||
        Math.abs(surfaceHeight(next.x,next.z)-surfaceHeight(other.x,other.z))>.19) {
      moment.ready = false;
      return false;
    }
    translate(leader,next.x-p.x,next.z-p.z,dt);
    translate(partner,other.x-q.x,other.z-q.z,dt);
    leader.yaw = partner.yaw = yaw;
    return true;
  }

  private together(dt: number, moving: boolean) {
    const { moment, leader, partner, map } = this;
    if (!moment) return false;
    const p = leader.position, q = partner.position;
    const seated = moment.kind === 'sunset';
    if (seated && this.destination) return false;
    const gap = distance(p,q);
    if (gap > 1.7 || !map.clear(p,q)) {
      moment.ready = false;
      return false;
    }
    const axis = Math.atan2(p.z-q.z, q.x-p.x);
    const joining = moment.kind==='hold';
    if (!moment.ready) moment.side = Math.cos(axis-leader.yaw) < 0 && !seated ? -1 : 1;
    const side = moment.side;
    let yaw = axis + (side < 0 ? Math.PI : 0);
    if (seated) {
      // Circle behind the other person on the deck instead of crossing their seat.
      const around = axis < -Math.PI/2 ? axis + 2*Math.PI : axis;
      yaw = around - MathUtils.clamp(around, -4*dt, 4*dt);
    } else if (joining && moving) yaw = leader.yaw;
    const reach = moment.kind === 'hug' ? Math.min(spacing, gap) : spacing;
    const target = new Vector3(p.x + side * reach * Math.cos(yaw), 0, p.z - side * reach * Math.sin(yaw));
    if (!map.clear(q,target) || !map.clear(p,target) || Math.abs(surfaceHeight(target.x,target.z)-p.y)>=.19) return false;
    const previous = partner.yaw;
    const d = distance(q,target);
    if (joining) {
      // When the path narrows, each person walks to their own spot.
      // Establish the grip only after both can face the same way.
      if (moving && !leader.speed && gap>.8) return false;
      if (d>.001 && !step(partner,target,dt*pace.run,dt)) return true;
      if (moving && d>.001 && Math.cos(partner.yaw-yaw)<.8) return true;
    } else if (moment.kind==='hug' && d>.001) {
      // Face each other before closing the gap. Let the stride solver see
      // the true walking speed instead of sliding sideways during the turn.
      const facing=axis+Math.PI/2;
      leader.yaw+=MathUtils.clamp(angleDelta(leader.yaw,facing),-6*dt,6*dt);
      const turn=angleDelta(previous,facing+Math.PI);
      partner.yaw+=MathUtils.clamp(turn,-6*dt,6*dt);
      if (Math.abs(turn)<.37) {
        const paceIn=.52+.55*MathUtils.smoothstep(d,.04,.34);
        const ratio=Math.min(1,dt*paceIn/d);
        translate(partner,(target.x-q.x)*ratio,(target.z-q.z)*ratio,dt);
      }
      return true;
    } else if (seated && d > .001) {
      // Walk the arc first. Turn to the sea only after reaching the seat.
      const heading = Math.atan2(target.x - q.x, target.z - q.z);
      const turn = angleDelta(partner.yaw, heading);
      if (Math.abs(turn) > .8) partner.yaw += MathUtils.clamp(turn, -9 * dt, 9 * dt);
      else step(partner, target, dt * pace.run, dt);
      leader.yaw += MathUtils.clamp(angleDelta(leader.yaw, 0), -7 * dt, 7 * dt);
      return true;
    }
    const arrived = distance(q, target) < .001;
    const atSeat = !seated || yaw === 0;
    if (seated) yaw = 0;
    if (moment.kind === 'hug') yaw = axis + Math.PI/2;
    const face = moment.kind === 'hug' ? yaw+Math.PI : yaw;
    const rotate = (from: number, to: number) => {
      const delta = angleDelta(from,to);
      return Math.abs(delta) <= dt*7 ? to : from + Math.sign(delta)*dt*7;
    };
    leader.yaw = rotate(leader.yaw, yaw);
    partner.yaw = rotate(previous, face);
    moment.ready = arrived && atSeat && leader.yaw === yaw && partner.yaw === face;
    return true;
  }

  update(dt: number, input: Vector3) {
    if (dt <= 0) return;
    // On slow frames sample both walkers before either can cross the
    // shoulder clearance between a corner and the next waypoint.
    const steps = Math.ceil(dt/.05);
    for (let i=0;i<steps;i++) this.move(dt/steps,input);
  }

  private move(dt: number, input: Vector3) {
    const { leader, partner, map } = this;
    const p = leader.position, q = partner.position;
    const beforeX = p.x, beforeZ = p.z;
    leader.speed = partner.speed = 0;
    let x = 0, z = 0;
    if (input.lengthSq() > 0) {
      this.stop();
      const dx = input.x * dt, dz = input.z * dt;
      const next = p.clone();
      for (const [vx, vz] of [[dx, dz], [dx, 0], [0, dz]]) {
        if ((vx || vz) && map.clear(p, next.set(p.x + vx, 0, p.z + vz))) {
          x = vx;
          z = vz;
          break;
        }
      }
    } else if (this.route.length) {
      const remaining = distance(p,this.route[this.route.length-1]);
      // Ease into walking pace over the last two steps.
      const speed = MathUtils.lerp(pace.walk,pace.brisk,MathUtils.smoothstep(remaining,.1,.85));
      const target = this.route[0];
      const scale = Math.min(1,dt*speed/Math.max(.001,distance(p,target)));
      x = (target.x-p.x)*scale;
      z = (target.z-p.z)*scale;
    }
    const held = this.handStep(x,z,dt);
    if (!held && (x || z)) advance(leader,x,z,dt);
    // Wait for a clear shoulder lane while the other walker is still
    // turning to move aside. Keep the route and the requested heading.
    if (!held && this.following && distance(p,q)<.55 && distance(p,q)<Math.hypot(q.x-beforeX,q.z-beforeZ)) {
      p.set(beforeX,surfaceHeight(beforeX,beforeZ),beforeZ);
      leader.speed = 0;
    }
    if (this.route.length && distance(p,this.route[0])<.001) this.route.shift();
    const gap = distance(p, q);
    const dx = p.x - beforeX, dz = p.z - beforeZ;
    if (held || this.together(dt,!!(x || z))) return;
    if (!this.following) {
      // Allow shoulder-to-shoulder passage through the gate when one person waits.
      if (gap < .54 && gap < Math.hypot(q.x - beforeX, q.z - beforeZ)) {
        p.set(beforeX, surfaceHeight(beforeX, beforeZ), beforeZ);
        leader.speed = 0;
        this.stop();
      }
      if (this.roaming) this.wander(dt);
      return;
    }
    const stride = dt * MathUtils.clamp(pace.brisk + (gap-followDistance)*1.6, pace.walk, pace.run*1.25);
    if (map.clear(q, p)) {
      this.catchUp = [];
      // If the leader doubles back, make space beside the path before the two rigs touch.
      if (gap < 1.42 && (q.x - p.x)*dx + (q.z - p.z)*dz > 0) {
        const side = new Vector3(-dz, 0, dx).normalize();
        const offset = side.x*(q.x - p.x) + side.z*(q.z - p.z);
        if (Math.abs(offset) < .91) {
          if (offset < 0) side.negate();
          for (const sign of [1, -1]) {
            // The far side is only reachable when the segment passes clear of the leader.
            if (sign < 0 && gap*gap - offset*offset < .54**2) continue;
            const target = q.clone().addScaledVector(side, sign*.96 - Math.abs(offset));
            if (!map.clear(q, target)) continue;
            step(partner, target, dt * 3.3, dt);
            return;
          }
        }
      }
      // Use the same distance to start and finish the step. A dead zone
      // wider than one frame's travel would alternate stops and sprints.
      if (gap > followDistance) step(partner, p, Math.min(gap-followDistance,stride), dt);
      else if (gap < .78 && gap <= Math.hypot(q.x-beforeX,q.z-beforeZ)) {
        const away = q.clone().sub(p).setY(0);
        if (gap < .01) away.set(1, 0, 0);
        away.setLength(.92).add(p);
        if (map.clear(q, away)) step(partner, away, stride, dt);
      }
    } else {
      if (!this.catchUp.length || distance(this.catchUp.at(-1)!, p) > 2) {
        this.catchUp = map.route(q, p) ?? [];
      }
      if (this.catchUp.length && step(partner, this.catchUp[0], stride, dt)) this.catchUp.shift();
    }
  }
}
