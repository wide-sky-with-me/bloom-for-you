import type { PairPose } from '../sim/walk';

const propKinds = [
  'cottage_red', 'cottage_ochre', 'cabin_wood', 'bakery', 'town_hall', 'windmill', 'gazebo', 'lighthouse',
  'fountain', 'market_red', 'market_blue', 'market_ochre', 'lamp', 'sakura', 'lush', 'cypress', 'pine',
] as const;
export type PropKind = typeof propKinds[number];
type Location = { x: number; z: number };
export type Layout = {
  structures: (Location & { kind: PropKind; yaw: number })[];
  wheat: (Location & { radius: number })[];
};

export type IslandState = {
  version: 1;
  layout: Layout | null;
  walk: PairPose | null;
  bloom: boolean;
  bouquet?: boolean;
  fruit: boolean;
  lights: boolean;
  millStopped: boolean;
  fountain: boolean;
};

const key = 'windmill.island.world';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const coordinate = (v: unknown, bound: number) => typeof v === 'number' && Math.abs(v) <= bound;
const point = (v: unknown) => record(v) && coordinate(v.x, 80) && coordinate(v.z, 60);
const pose = (v: unknown) => record(v) && point(v) && Number.isFinite(v.yaw);
const kinds = new Set<string>(propKinds);

function valid(value: unknown): value is IslandState {
  if (!record(value) || value.version !== 1) return false;
  if (value.bouquet !== undefined && typeof value.bouquet !== 'boolean') return false;
  const { layout, walk } = value;
  if (walk !== null && (!record(walk) || typeof walk.following !== 'boolean' || !pose(walk.leader) || !pose(walk.partner))) return false;
  if (layout !== null) {
    if (!record(layout) || !Array.isArray(layout.structures) || !Array.isArray(layout.wheat)) return false;
    if (!layout.structures.every(s => pose(s) && kinds.has(s.kind))) return false;
    if (!layout.wheat.every(p => point(p) && coordinate(p.radius, 6) && p.radius > 0)) return false;
  }
  return ['bloom', 'fruit', 'lights', 'millStopped', 'fountain'].every(k => typeof value[k] === 'boolean');
}

export function worldStore(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let state: IslandState = { version: 1, layout: null, walk: null, bloom: false, fruit: true, lights: true, millStopped: false, fountain: true };
  let issue: string | undefined;
  try {
    storage ??= window.localStorage;
    const raw = storage.getItem(key);
    if (raw !== null) {
      const loaded: unknown = JSON.parse(raw);
      if (valid(loaded)) state = loaded;
      else issue = '存档格式不兼容，原存档已保留，本次仅临时游玩';
    }
  } catch (error) {
    console.warn('Cannot read island save', error instanceof Error ? error.name : 'Storage error');
    issue = '无法读取海岛存档，本次仅临时游玩';
  }

  function save() {
    if (issue || !storage) return false;
    try {
      storage.setItem(key, JSON.stringify(state));
      return true;
    } catch (error) {
      console.warn('Cannot save island', error instanceof Error ? error.name : 'Storage error');
      return false;
    }
  }
  return { state, issue, save };
}
