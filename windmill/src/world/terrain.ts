import { cottage, picnicCenter, pierCenter } from '../tour.ts';

// ---------------------------------------------------------------------------
// Exact TypeScript Mirror of Analytical Island & Curving River Heightfield
// ---------------------------------------------------------------------------
function fract(v: number): number {
  return v - Math.floor(v);
}

export function hash2(px: number, py: number): number {
  let x = fract(px * 127.1);
  let y = fract(py * 311.7);
  const d = x * (x + 34.23) + y * (y + 34.23);
  x += d;
  y += d;
  return fract(x * y);
}

function vnoise(px: number, py: number): number {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uy = fy * fy * (3.0 - 2.0 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3.0 - 2.0 * t);
}

export function riverCenterZ(x: number): number {
  return -9.5 + 0.0082 * x * x + 1.8 * Math.sin(x * 0.075);
}

export function riverSlopeDzDx(x: number): number {
  return 0.0164 * x + 1.8 * 0.075 * Math.cos(x * 0.075);
}

export function sampleIslandHeight(x: number, z: number): number {
  const qx = x / 66.0;
  const qy = z / 47.0;
  const ang = Math.atan2(qy, qx);
  const coastWarp =
    0.12 * Math.sin(ang * 3.0 + 0.6) +
    0.08 * Math.cos(ang * 5.0 - 0.8) +
    0.05 * Math.sin(ang * 7.0 + 1.9) +
    (vnoise(x * 0.045, z * 0.045) - 0.5) * 0.14;
  const r = Math.hypot(qx, qy) + coastWarp;

  let baseH = 1.35 - smoothstep(0.68, 1.12, r) * 3.55;

  const northHill = smoothstep(-13.0, -34.0, z) * smoothstep(1.02, 0.45, r) * 2.35;
  baseH += northHill + (vnoise(x * 0.07, z * 0.07) - 0.5) * 0.32 * smoothstep(1.05, 0.6, r);

  const islet1 = 0.95 - smoothstep(2.5, 6.8, Math.hypot(x - -58.0, z - 26.0)) * 2.6;
  const islet2 = 0.85 - smoothstep(2.0, 5.8, Math.hypot(x - -24.0, z - 46.0)) * 2.5;
  baseH = Math.max(baseH, Math.max(islet1, islet2));

  const prom = 1.05 - smoothstep(4.2, 9.5, Math.hypot(x - 40.0, z - 23.0)) * 2.2;
  baseH = Math.max(baseH, prom);

  const rz = riverCenterZ(x);
  const estuaryWiden = smoothstep(32.0, 56.0, Math.abs(x)) * 5.2;
  const halfW = 3.25 + 0.45 * Math.sin(x * 0.11) + estuaryWiden;
  const dRiver = Math.abs(z - rz);
  const riverCut = (1.0 - smoothstep(halfW - 1.1, halfW + 1.8, dRiver)) * 2.35;
  baseH -= riverCut;

  const dLagoon = Math.hypot((x - -44.0) * 0.85, (z - 6.5) * 1.15);
  baseH -= (1.0 - smoothstep(5.5, 9.5, dLagoon)) * 2.15;

  const dPond = Math.hypot((x - 46.0) * 1.0, (z - -2.5) * 1.15);
  baseH -= (1.0 - smoothstep(3.6, 6.2, dPond)) * 1.75;

  const dPlaza = Math.hypot((x - -1.0) * 0.075, (z - 0.5) * 0.12);
  const plazaFlat = 1.0 - smoothstep(0.65, 1.15, dPlaza);
  baseH = baseH + (0.88 - baseH) * (plazaFlat * 0.78);

  return baseH;
}

export const bridges = [-4, -27, 29].map(x => ({
  x, z: riverCenterZ(x), yaw: -Math.atan(riverSlopeDzDx(x)), base: .72, stone: x === -4,
}));

export const slabHeight = .033;

export function pathX(z:number) {
  return cottage[0] + (pierCenter[0]-cottage[0])*smoothstep(37.45,41.7,z);
}

// Mirror the board widths and the crown of the exported stone and wooden bridge decks.
export function surfaceHeight(x: number, z: number) {
  const ground = sampleIslandHeight(x, z);
  const along = z - pierCenter[2];
  if (along >= -8.84 && along <= 1.73 && Math.abs(x - pierCenter[0]) < (along < -2.5 ? 1.07 : 1.96)) {
    return Math.max(ground, pierCenter[1]);
  }
  if (Math.abs(x - picnicCenter[0]) <= 2.04 && Math.abs(z - picnicCenter[2]) <= 1.32) {
    return Math.max(ground, picnicCenter[1]);
  }
  const steps = z - cottage[2];
  if (Math.abs(x - cottage[0]) < 1.18 && steps >= 3.3 && steps < 4.22) {
    return Math.max(ground, cottage[1] - .145 - Math.floor((steps - 3.3) / .3) * .14);
  }
  // Ease over the bevels while keeping both feet on the central stones.
  if (z >= 36.15 && z < 41.32) {
    const edge = smoothstep(1.24,.94,Math.abs(x-pathX(z)));
    return ground + slabHeight*edge*smoothstep(36.15,36.29,z);
  }
  for (const b of bridges) {
    const dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
    const lateral = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
    const length = Math.abs(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw));
    const half = b.stone ? 3.4 : 3.1;
    if (Math.abs(lateral) > (b.stone ? .98 : .66) || length > half + .38) continue;
    const arch = Math.max(0, 1 - (length / half) ** 2);
    return Math.max(ground, b.base + (b.stone ? .19 + .58 * arch : .14 + .28 * arch));
  }
  return ground;
}
