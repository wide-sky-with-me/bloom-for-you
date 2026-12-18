import type { Layout, PropKind } from './save';
import * as THREE from 'three';
import { bridges, hash2, sampleIslandHeight, smoothstep, surfaceHeight } from './terrain.ts';
import {
  coastalSky,
  createCoastalWaterMaterial,
  createTerrainSplatMaterial,
  type DissolvableRoofControl,
  makeRoofSmoothPeel,
  type WaterUniforms,
} from '../shaders/hd2dShaders.ts';
import { type AssetBundle, millAxle } from './assets.ts';
import { cottage, picnicCenter, pierCenter } from '../tour.ts';
import { createMeadow, leafLighting } from './meadow.ts';

function inHomeGarden(x: number, z: number, radius = 0) {
  return (Math.abs(x - cottage[0]) < 5.95 + radius && z > cottage[2] - 3 - radius && z < cottage[2] + 5.75 + radius)
    || (Math.abs(x - picnicCenter[0]) < 3.6 + radius && Math.abs(z - picnicCenter[2]) < 2.35 + radius)
    || (Math.abs(x - pierCenter[0]) < 1.65 + radius && z >= pierCenter[2] - 9 - radius);
}

export type BuildTool =
  | 'cottage_red'
  | 'cottage_ochre'
  | 'cabin_wood'
  | 'bakery'
  | 'windmill'
  | 'gazebo'
  | 'lighthouse'
  | 'wheat'
  | 'lamp'
  | 'sakura'
  | 'lush'
  | 'cypress'
  | 'erase';

export interface PlacedStructure {
  id: number;
  kind: PropKind;
  x: number;
  z: number;
  radius: number;
  root: THREE.Group;
  roofMesh?: THREE.Group;
  roofControls: DissolvableRoofControl[];
  currentDissolve: number;
  interiorLight?: THREE.PointLight;
  windmillSails?: THREE.Object3D;
  sailSpeed?: number;
}

export interface WaypointPOI {
  id: string;
  name: string;
  x: number;
  z: number;
  neighbors: string[];
}

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const c1 = vx * wx + vz * wz;
  if (c1 <= 0) return Math.hypot(px - ax, pz - az);
  const c2 = vx * vx + vz * vz;
  if (c2 <= c1) return Math.hypot(px - bx, pz - bz);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

// Road polylines connecting the entire island organically
const ROAD_SEGMENTS: [number, number, number, number][] = [
  // Riverside promenades
  [-36, 3.0, -10, -2.5],
  [-10, -2.5, 14, -4.5],
  [14, -4.5, 32, 0.5],
  // Central Bridge north to Town Hall & Northern Ridge
  [-4, -5.0, -4, -14.0],
  [-4, -14.0, -10, -18.5],
  [-28, -12.0, -4, -14.0],
  [-4, -14.0, 24, -13.5],
  [24, -13.5, 38, -8.5],
  // Western Bridge & Lagoon loop
  [-27, 0.5, -27, -6.5],
  [-27, 0.5, -39, 5.5],
  // Southern Village Residential & Windmill Lanes
  [-36, 13.0, -14, 10.5],
  [-14, 10.5, 0, 6.5],
  [0, 6.5, 16, 11.5],
  [16, 11.5, 38, 20.5], // Out to Lighthouse!
  [-26, 23.0, -6, 20.5],
  [-6, 20.5, 14, 21.5],
  [-14, 10.5, -18, 22.0],
  [0, 6.5, -4, 21.0],
  [16, 11.5, 14, 22.5],
  // Eastern Bridge across to Sakura Garden
  [29, 1.5, 29, -4.5],
  [29, -4.5, 43, -4.5],
];

// One indexed stalk is shared across all patches. The curved leaf tips and the
// alternating grains break up the silhouette even in a low, side-on view.
function wheatStalk() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  function vertex(x: number, y: number, z: number, shade: string) {
    positions.push(x + .22*y*y, y, z);
    new THREE.Color(shade).toArray(colors, colors.length);
    return positions.length/3-1;
  }
  const stem = '#c2b050', ripe = '#f7c662', husk = '#ffe095';
  for (const [x,z] of [[1,0],[0,1]]) {
    let previous = -1;
    for (const [y,r] of [[0,.018],[.36,.014],[.674,.011],[.863,.005]]) {
      const shade = y < .3 ? '#7d8336' : stem;
      const i = vertex(-r*x,y,-r*z,shade);
      vertex(r*x,y,r*z,shade);
      if (previous>=0) indices.push(previous,previous+1,i, i,previous+1,i+1);
      previous=i;
    }
  }
  for (let k=0;k<4;k++) {
    const a=2.4*k, x=Math.cos(a), z=Math.sin(a), y=.13+k*.116;
    const i=vertex(0,y,0,'#879542');
    vertex(x*.076-z*.031,y+.186,z*.076+x*.031,'#bdaf43');
    vertex(x*.076+z*.031,y+.186,z*.076-x*.031,'#92923d');
    vertex(x*.205,y+.285,z*.205,'#dacf61');
    vertex(x*.322,y+.251,z*.322,'#e2c455');
    indices.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4);
  }
  for (let k=0;k<10;k++) {
    const a=k*2.91, x=Math.cos(a), z=Math.sin(a), y=.65+k*.019;
    const i=vertex(0,y,0,'#cc872d');
    vertex(x*.026-z*.018,y+.029,z*.026+x*.018,ripe);
    vertex(x*.026+z*.018,y+.029,z*.026-x*.018,husk);
    vertex(x*.039,y+.062,z*.039,ripe);
    vertex(x*.071,y+.141,z*.071,husk);
    indices.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class TownMap {
  public readonly root = new THREE.Group();
  public readonly waterUniforms: WaterUniforms;
  public terrainMesh!: THREE.Mesh;

  public structures: PlacedStructure[] = [];
  private wheatPatches: { x: number; z: number; radius: number }[] = [];
  private nextId = 1;
  public millStopped = false;

  private structuresGroup = new THREE.Group();
  private wheatGroup = new THREE.Group();
  private shrubs?: THREE.InstancedMesh;
  private hedgeCrown?: THREE.BufferGeometry;
  private grove: {mesh: THREE.BatchedMesh; roots: THREE.Group[]}[] = [];
  private meadow?: ReturnType<typeof createMeadow>;
  private boats: { group: THREE.Group; baseX: number; baseZ: number; phase: number; yaw: number }[] = [];

  public readonly hoverCursor: THREE.Mesh;
  public hoveredStructure: PlacedStructure | null = null;
  public xrayAllRoofs = false;

  public readonly bridgeModels: THREE.Object3D[] = [];
  private onLightsChanged?: (lights: THREE.PointLight[]) => void;

  private readonly assets: AssetBundle;
  constructor(assets: AssetBundle, onLightsChanged?: (lights: THREE.PointLight[]) => void, layout?: Layout | null) {
    this.assets = assets;
    this.onLightsChanged = onLightsChanged;

    const { material: waterMat, uniforms } = createCoastalWaterMaterial();
    this.waterUniforms = uniforms;
    this.root.add(coastalSky(uniforms));

    this.buildOceanAndBridges(waterMat);
    this.root.add(this.wheatGroup);
    this.root.add(this.structuresGroup);
    for (const [key, tree] of Object.entries(assets.models)) {
      if (!key.startsWith('tree_')) continue;
      tree.traverse(part => {
        if (part instanceof THREE.Mesh && part.material.alphaTest>0) leafLighting(part.material, uniforms);
      });
    }

    const curGeo = new THREE.RingGeometry(1.1, 1.35, 32);
    curGeo.rotateX(-Math.PI * 0.5);
    this.hoverCursor = new THREE.Mesh(
      curGeo,
      new THREE.MeshBasicMaterial({
        color: '#f5d487',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      })
    );
    this.hoverCursor.visible = false;
    this.hoverCursor.renderOrder = 20;
    this.root.add(this.hoverCursor);

    if (layout) {
      this.wheatPatches = layout.wheat.slice();
      for (const s of layout.structures) this.placeProp(s.kind, s.x, s.z, s.yaw);
      this.finishLayout();
    } else this.resetDefaultTown();
  }

  private buildOceanAndBridges(waterMat: THREE.ShaderMaterial): void {
    // Stretch only the offshore rings out to the fog, preserving the shoreline wave spacing.
    const waterGeo = new THREE.PlaneGeometry(680, 680, 180, 180);
    const grid = waterGeo.getAttribute('position');
    const offshore = (v: number) => v + Math.sign(v) * 1520 * THREE.MathUtils.smoothstep(Math.abs(v), 120, 340);
    for (let i = 0; i < grid.count; i++) grid.setXY(i, offshore(grid.getX(i)), offshore(grid.getY(i)));
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = -0.18;
    this.root.add(waterMesh);

    // 3 Iconic Bridges across the Curving Crescent River
    for (const bridge of bridges) {
      const model = this.assets.models[bridge.stone ? 'stone_bridge' : 'wood_bridge'].clone(true);
      model.position.set(bridge.x, bridge.base, bridge.z);
      model.rotation.y = bridge.yaw;
      this.bridgeModels.push(model);
      this.root.add(model);
    }

    // Harbor Sailboats gently moored & cruising out in deep water bays
    const boatSpots: [number, number, number][] = [
      [51.5, 16.5, 0.45],
      [56.5, 25.5, -0.65],
      [-45.0, 7.2, 1.15],
      [45, 36, -.1],
      [62, 32, .68],
    ];
    for (let i = 0; i < boatSpots.length; i++) {
      const [bx, bz, yaw] = boatSpots[i];
      const b = this.assets.models.sailboat.clone(true);
      b.position.set(bx, -0.22, bz);
      b.rotation.y = yaw;
      if (i === 2) b.scale.setScalar(0.72); // Smaller skiff on Western Lagoon
      this.root.add(b);
      this.boats.push({ group: b, baseX: bx, baseZ: bz, phase: i * 2.1, yaw });
    }
  }

  private rebuildIslandMesh(): void {
    if (this.terrainMesh) {
      this.root.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      if (this.terrainMesh.material instanceof THREE.Material) this.terrainMesh.material.dispose();
    }

    const W = 176;
    const D = 140;
    const segX = 220;
    const segZ = 176;
    const geo = new THREE.PlaneGeometry(W, D, segX, segZ);
    geo.rotateX(-Math.PI * 0.5);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const count = pos.count;
    const splat = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleIslandHeight(x, z);
      pos.setY(i, y);

      // 1. Road splat weight (smoothly feathered 2.4m wide village paths)
      let roadW = 0.0;
      if (y > 0.15) {
        let minDist = 999.0;
        for (const [ax, az, bx, bz] of ROAD_SEGMENTS) {
          const d = distToSegment(x, z, ax, az, bx, bz);
          if (d < minDist) minDist = d;
        }
        roadW = 1.0 - smoothstep(1.05, 2.25, minDist);
      }

      // 2. Cream Limestone Plaza weight (Central Fountain Square + Town Hall Terrace)
      const dxP = Math.max(0, Math.abs(x - -1.0) - 8.2);
      const dzP = Math.max(0, Math.abs(z - 0.8) - 4.8);
      const plazaCentral = 1.0 - smoothstep(0.0, 2.2, Math.hypot(dxP, dzP));

      const dxT = Math.max(0, Math.abs(x - -10.0) - 4.5);
      const dzT = Math.max(0, Math.abs(z - -20.5) - 3.2);
      const plazaCivic = 1.0 - smoothstep(0.0, 1.8, Math.hypot(dxT, dzT));
      const plazaW = y > 0.25 ? Math.max(plazaCentral, plazaCivic) : 0.0;

      // 3. Wheat soil weight
      let wheatW = 0.0;
      for (const wp of this.wheatPatches) {
        const dw = Math.hypot(x - wp.x, z - wp.z);
        wheatW = Math.max(wheatW, 1.0 - smoothstep(wp.radius * 0.7, wp.radius + 0.8, dw));
      }

      splat[i * 3] = roadW;
      splat[i * 3 + 1] = plazaW;
      splat[i * 3 + 2] = wheatW;
    }

    geo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 3));
    geo.computeVertexNormals();

    const mat = createTerrainSplatMaterial(this.assets.textures, this.waterUniforms);
    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = false;
    this.meadow?.dispose();
    this.meadow = createMeadow(geo, this.waterUniforms);
    this.root.add(this.terrainMesh, this.meadow.group);
  }

  public getSurfaceHeight(x: number, z: number): number {
    return surfaceHeight(x, z);
  }

  public resetDefaultTown(): void {
    for (const s of [...this.structures]) {
      this.structuresGroup.remove(s.root);
    }
    this.structures = [];
    this.nextId = 1;
    this.wheatPatches = [
      { x: -24.5, z: 27.5, radius: 5.5 },
      { x: -15.5, z: 29.0, radius: 5.0 },
      { x: -31.0, z: 22.5, radius: 4.4 },
    ];

    // 1. Central Riverside Limestone Square & Market Row (matching video 0:03-0:04!)
    this.placeProp('fountain', -1.2, 0.6, 0);
    this.placeProp('bakery', -11.5, 2.2, 0.24);
    this.placeProp('market_red', 8.2, -3.4, -0.18);
    this.placeProp('market_blue', 10.8, -3.9, -0.18);
    this.placeProp('market_ochre', 13.4, -4.3, -0.18);

    // 2. Northern Wooded Ridge & Civic Quarter (across the river)
    this.placeProp('town_hall', -10.5, -21.5, 0.08);
    this.placeProp('cottage_ochre', -22.5, -16.5, 0.22);
    this.placeProp('cottage_red', 1.5, -20.5, -0.05);
    this.placeProp('cabin_wood', 11.5, -19.5, -0.16);
    this.placeProp('cottage_ochre', 21.0, -18.0, -0.24);
    this.placeProp('cottage_red', 30.5, -15.0, -0.35);
    this.placeProp('cabin_wood', 35.5, -9.5, -0.45);

    // 3. Southern & Western Cozy Village Neighborhood (varied roofs & natural angles!)
    const houses: [PropKind, number, number, number][] = [
      ['cabin_wood', -39.5, 13.5, 0.35],
      ['cottage_ochre', -31.0, 11.0, 0.25],
      ['cottage_red', -33.5, 20.5, 0.18],
      ['cottage_red', -21.5, 16.5, 0.12],
      ['cottage_ochre', -9.5, 13.5, -0.10],
      ['cottage_red', -11.5, 23.5, 0.08],
      ['cottage_red', 7.5, 5.2, -0.22],
      ['cabin_wood', 19.5, 1.5, -0.32],
      ['cottage_ochre', 13.5, 9.8, -0.18],
      ['cabin_wood', 22.5, 8.2, -0.28],
      ['cottage_red', 16.5, 18.2, -0.12],
      ['cabin_wood', 24.8, 15.8, -0.35],
      ['cottage_ochre', 4.5, 19.5, 0.06],
    ];
    for (const [kind, hx, hz, rot] of houses) {
      this.placeProp(kind, hx, hz, rot);
    }

    // 4. Coastal Windmill overlooking South-West Golden Wheat Meadows
    this.placeProp('windmill', -23.0, 24.5, -0.18);

    // 5. Iconic Coastal Landmarks (Lagoon Gazebo, Harbor Lighthouse & Sakura Sanctuary!)
    this.placeProp('gazebo', -45.5, 5.2, 0.4);
    this.placeProp('lighthouse', 39.5, 22.8, -0.45);
    this.placeProp('gazebo', 49.5, -3.5, -0.5);
    this.placeProp('cabin_wood', 52.5, 6.8, -0.65);

    // 6. Slender Park & Riverside Lanterns
    const lamps: [number, number][] = [
      [-5.5, -3.8], [-2.5, -3.8], [-5.2, 4.2], [3.8, 3.8],
      [6.5, -2.5], [15.5, -3.2], [-15.5, -1.5], [-25.5, 1.2],
      [-10.5, -16.5], [-3.5, -14.5], [14.0, -14.2],
      [-28.0, 14.5], [-16.0, 11.2], [-3.0, 11.5],
      [11.0, 12.2], [20.5, 12.8], [32.5, 18.2],
      [27.5, 1.8], [33.5, -4.2], [-20.0, 22.5],
    ];
    for (const [lx, lz] of lamps) {
      this.placeProp('lamp', lx, lz, 0);
    }

    // 7. Soft Lush Groves: Sakura Sanctuary (East), Northern Pine Woods & Village Shade Trees!
    const sakuraSpots: [number, number][] = [
      [41.5, -7.5], [44.8, -8.8], [48.5, -7.2], [42.0, -0.5],
      [45.5, 2.2], [50.2, 0.8], [38.5, -3.5], [47.2, -10.5],
    ];
    for (const [sx, sz] of sakuraSpots) {
      this.placeProp('sakura', sx, sz, (sx * 1.7) % 6.28);
    }

    const cypressSpots: [number, number][] = [
      [36.5, -6.5], [38.0, -8.5], [39.8, -10.0], [52.0, -6.5], [53.2, -1.8],
      [-14.8, -21.5], [-6.2, -21.5], [36.8, 21.5],
    ];
    for (const [cx, cz] of cypressSpots) {
      this.placeProp('cypress', cx, cz, 0);
    }

    // Scatter soft broadleaf & northern pine groves naturally around meadows & hills
    const treeRing: [PropKind, number, number][] = [
      // Northern woodland backdrop
      ['pine', -38, -16], ['lush', -34, -19], ['pine', -29, -22], ['lush', -25, -24],
      ['pine', -18, -26], ['lush', -12, -28], ['pine', -5, -27], ['lush', 2, -28],
      ['pine', 8, -27], ['lush', 14, -29], ['pine', 19, -31], ['lush', 24, -28],
      ['pine', 29, -25], ['lush', 34, -21], ['pine', 6, -34], ['lush', 15, -36],
      // Western cape & lagoon trees
      ['lush', -51, 0], ['pine', -48, -6], ['lush', -43, -11], ['lush', -50, 11],
      ['lush', -44, 18], ['pine', -38, 25], ['lush', -57, 26],
      // Village garden & riverside shade trees
      ['lush', -20, 4], ['lush', -16, 6], ['lush', -6, 8], ['lush', 2, 11],
      ['lush', 8, 15], ['lush', 26, 5], ['lush', 31, 12], ['lush', 29, 21],
      ['lush', -8, 29], ['lush', 2, 28], ['lush', 12, 27], ['lush', 22, 24],
      ['lush', -24, 46], ['lush', 46, 11], ['pine', 54, 3],
      ['cypress', -26, 18], ['lush', -28, 15], ['cypress', -27, 16],
      ['cypress', -14, 23], ['lush', -13, 26], ['sakura', -9, 26],
      ['lush', -4, 25], ['cypress', -3, 24], ['lush', 6, 25],
      ['cypress', 9, 24], ['lush', 15, 26], ['sakura', 18, 24],
      ['lush', 26, 24], ['pine', 27, 23], ['pine', 34, 18],
      ['cypress', 3, 16], ['lush', -14, 14], ['sakura', -7, 11],
      ['cypress', -8, 5], ['lush', 17, 5], ['cypress', 14, 3],
      ['lush', 3, -4], ['sakura', 1, -4], ['lush', 22, -1],
      ['pine', 6, -18], ['lush', 25, -16], ['pine', 26, -18],
      ['lush', -17, -20], ['cypress', -19, -20], ['pine', -23, -24],
    ];
    for (const [tk, tx, tz] of treeRing) {
      this.placeProp(tk, tx, tz, ((tx * 3 + tz * 7) % 628) / 100);
    }

    this.finishLayout();
  }

  public layout(): Layout {
    return {
      structures: this.structures.map(({ kind, x, z, root }) => ({ kind, x, z, yaw: root.rotation.y })),
      wheat: this.wheatPatches.slice(),
    };
  }

  private finishLayout() {
    this.rebuildIslandMesh();
    this.buildGardenShrubs();
    this.rebuildWheatFields();
    this.recomputeWindmillSpeeds();
    this.emitLampLights();
  }

  private buildGardenShrubs(): void {
    this.batchGrove();
    if (this.shrubs) {
      this.root.remove(this.shrubs);
      this.shrubs.dispose();
      this.shrubs = undefined;
    }
    const houseStructs = this.structures.filter(
      (s) =>
        s.kind.startsWith('cottage') ||
        s.kind === 'cabin_wood' ||
        s.kind === 'bakery' ||
        s.kind === 'town_hall'
    );
    if (!houseStructs.length) return;
    const crown = this.assets.models.tree_lush.getObjectsByProperty('isMesh',true)
      .find(o => o instanceof THREE.Mesh && o.material.alphaTest>0);
    if (!(crown instanceof THREE.Mesh)) throw new Error('Missing leafy crown');
    if (!this.hedgeCrown) {
      // Each folded leaf spray is four triangles. Keep whole sprays, spread
      // across the crown, and reuse the smaller index buffer on layout edits.
      const index = crown.geometry.getIndex();
      const spray = 12;
      const leaves: number[] = [];
      for (let i=0; i<index.count; i+=3*spray) {
        for (let j=0; j<spray; j++) leaves.push(index.getX(i+j));
      }
      this.hedgeCrown = crown.geometry.clone().setIndex(leaves);
    }
    const inst = new THREE.InstancedMesh(this.hedgeCrown, crown.material, houseStructs.length * 4);
    inst.name = 'Hedges';
    inst.castShadow = true;
    inst.receiveShadow = true;

    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    let idx = 0;

    const tint = new THREE.Color();
    for (const hs of houseStructs) {
      for (let k = 0; k < 4; k++) {
        const ang = hs.root.rotation.y + k * 1.57 + 0.55;
        const dist = hs.radius + 0.55 + (k % 2) * 0.45;
        const bx = hs.x + Math.cos(ang) * dist;
        const bz = hs.z + Math.sin(ang) * dist;
        const by = sampleIslandHeight(bx, bz);
        if (by < 0.25) continue;
        pos.set(bx, by - .39, bz);
        const s = 0.72 + ((k * 19 + Math.round(hash2(hs.x, hs.z) * 10)) % 5) * 0.12;
        scl.set(s*.41, .33*s, .37*s);
        const facing = hash2(bx,bz)*Math.PI;
        quat.set(0, Math.sin(facing), 0, Math.cos(facing));
        inst.setColorAt(idx, tint.set(k%2 ? '#94cda7' : '#accd86'));
        m4.compose(pos, quat, scl);
        inst.setMatrixAt(idx++, m4);
      }
    }
    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    this.shrubs = inst;
    this.root.add(inst);
  }

  // A root still owns placement, collision and visibility. Each batch shares
  // one prototype and culls its copies separately in the camera and sun passes.
  private batchGrove() {
    for (const {mesh} of this.grove) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.grove = [];
    const parts = new Map<THREE.BufferGeometry, {
      part: THREE.Mesh; material: THREE.Material; roots: THREE.Group[]; poses: THREE.Matrix4[];
    }>();
    for (const {kind,root} of this.structures) {
      if (!['sakura','lush','pine','cypress','lamp'].includes(kind)) continue;
      root.updateMatrixWorld(true);
      root.traverse(part => {
        if (!(part instanceof THREE.Mesh) || Array.isArray(part.material)) return;
        let copies = parts.get(part.geometry);
        if (!copies) {
          copies = {part,material:part.material,roots:[],poses:[]};
          parts.set(part.geometry,copies);
        }
        part.visible = false;
        copies.roots.push(root);
        copies.poses.push(part.matrixWorld);
      });
    }
    for (const [geometry,{part,material,roots,poses}] of parts) {
      const mesh = new THREE.BatchedMesh(roots.length,geometry.attributes.position.count,
        geometry.index?.count ?? 0,material);
      mesh.name = part.name;
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = part.receiveShadow;
      mesh.sortObjects = false;
      const prototype = mesh.addGeometry(geometry);
      for (const pose of poses) mesh.setMatrixAt(mesh.addInstance(prototype),pose);
      this.grove.push({mesh,roots});
      this.root.add(mesh);
    }
  }

  private rebuildWheatFields(): void {
    for (const child of this.wheatGroup.children) {
      if (child instanceof THREE.InstancedMesh) {
        child.geometry.dispose();
        child.material.dispose();
        child.customDepthMaterial?.dispose();
        child.dispose();
      }
    }
    this.wheatGroup.clear();
    const stalksPerPatch = 1060;
    const totalStalks = this.wheatPatches.length * stalksPerPatch;
    if (totalStalks === 0) return;

    const stalkMat = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide, vertexColors: true, roughness: .84,
    });
    const inst = new THREE.InstancedMesh(wheatStalk(), stalkMat, totalStalks);
    inst.name = 'RipeningWheat';
    if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      // Use the same gust for the stalk and its shadow. The instance's root
      // stays fixed while the tip deflects quadratically with height.
      const depth = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide});
      inst.customDepthMaterial = depth;
      stalkMat.onBeforeCompile = depth.onBeforeCompile = shader => {
        shader.uniforms.uWheatTime = this.waterUniforms.uTime;
        shader.uniforms.uWheatBreeze = this.waterUniforms.uBreeze;
        shader.vertexShader = 'uniform float uWheatTime,uWheatBreeze;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', `#include <begin_vertex>
          vec2 root = instanceMatrix[3].xz;
          float sweep = sin(root.x*.86 + root.y*.43 - uWheatTime*1.83);
          float ripple = sin(root.y*2.7 - uWheatTime*2.48);
          float flex = position.y*position.y * min(.19, uWheatBreeze*.027);
          vec2 push = vec2(.6+sweep, .25*ripple) * flex;
          transformed.xz += vec2(dot(push,instanceMatrix[0].xz),dot(push,instanceMatrix[2].xz));`);
      };
    }
    inst.castShadow = true;
    inst.receiveShadow = true;

    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const eul = new THREE.Euler();
    const spring = new THREE.Color('#b8dc83');
    const harvest = new THREE.Color('#fff5d5');
    const tint = new THREE.Color();

    let idx = 0;
    for (let p = 0; p < this.wheatPatches.length; p++) {
      const patch = this.wheatPatches[p];
      for (let i = 0; i < stalksPerPatch; i++) {
        const u1 = hash2(i * 1.37 + p * 17.1, p * 9.3 + 1.7);
        const u2 = hash2(i * 3.91 + p * 5.7, i * 0.73 + 4.2);
        const r = Math.sqrt(u1) * patch.radius;
        const a = u2 * Math.PI * 2.0;
        const wx = patch.x + Math.cos(a) * r;
        const wz = patch.z + Math.sin(a) * r;
        const wy = sampleIslandHeight(wx, wz);
        if (wy < 0.25 || inHomeGarden(wx, wz)) continue;
        // Leave clear space around Windmill tower base (-23, 24.5)
        if (Math.hypot(wx - -23.0, wz - 24.5) < 3.1) continue;

        pos.set(wx, wy - 0.04, wz);
        const variation=hash2(wz*2.48,wx*.843);
        eul.set(.21*(variation-.5), hash2(wx,wz)*Math.PI*2, .19*(u2-.5)-.06);
        quat.setFromEuler(eul);
        const s = .68 + .37*variation + .09*Math.sin(wx*1.25+wz*.51);
        scl.set(.81+u2*.42,s,.81+u2*.42);
        m4.compose(pos, quat, scl);
        const maturity = .58 + .23*Math.sin(wx*.85+wz*.53) + .36*(variation-.5);
        inst.setColorAt(idx,tint.lerpColors(spring,harvest,maturity));
        inst.setMatrixAt(idx++, m4);
      }
    }
    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    this.wheatGroup.add(inst);
  }

  public applyBuildTool(tool: BuildTool, wx: number, wz: number): { ok: boolean; msg: string } {
    const radius = tool === 'erase' || tool === 'wheat' ? 0 : this.getPropRadius(tool);
    if (inHomeGarden(wx, wz, radius)) return { ok: false, msg: '这里留给小家、野餐垫和栈桥，请选旁边的草地' };
    const h = sampleIslandHeight(wx, wz);
    if (h < 0.18) {
      return { ok: false, msg: '请选择海岛陆地或河岸平缓草地进行营造' };
    }

    if (tool === 'erase') {
      let nearest: PlacedStructure | null = null;
      let bestD = 3.2;
      for (const s of this.structures) {
        const d = Math.hypot(s.x - wx, s.z - wz);
        if (d < bestD) {
          bestD = d;
          nearest = s;
        }
      }
      if (nearest) {
        this.structuresGroup.remove(nearest.root);
        this.structures = this.structures.filter((s) => s.id !== nearest!.id);
        this.buildGardenShrubs();
        this.recomputeWindmillSpeeds();
        this.emitLampLights();
        return { ok: true, msg: '已移除该处景观或建筑' };
      }
      const beforeWheat = this.wheatPatches.length;
      this.wheatPatches = this.wheatPatches.filter((p) => Math.hypot(p.x - wx, p.z - wz) > p.radius);
      if (this.wheatPatches.length !== beforeWheat) {
        this.rebuildIslandMesh();
        this.rebuildWheatFields();
        this.recomputeWindmillSpeeds();
        return { ok: true, msg: '已清理该片麦田' };
      }
      return { ok: false, msg: '附近没有可移除的建筑或树木' };
    }

    if (tool === 'wheat') {
      this.wheatPatches.push({ x: wx, z: wz, radius: 4.2 });
      this.rebuildIslandMesh();
      this.rebuildWheatFields();
      this.recomputeWindmillSpeeds();
      return { ok: true, msg: '已播撒一片柔和随风摇曳的金麦田' };
    }

    const yaw = Math.atan2(-wx, -wz) * 0.25;
    const placed = this.placeProp(tool, wx, wz, yaw, true);
    if (!placed) {
      return { ok: false, msg: '此处与现有建筑距离过近，请稍微移开一点' };
    }
    this.buildGardenShrubs();
    this.recomputeWindmillSpeeds();
    this.emitLampLights();
    return { ok: true, msg: '已在海岛上添置新景观' };
  }

  private getPropRadius(kind: PropKind): number {
    if (kind === 'windmill') return 3;
    if (kind === 'lighthouse') return 2.4;
    if (kind === 'town_hall') return 3.2;
    if (kind === 'bakery') return 2.2;
    if (
      kind === 'cottage_red' ||
      kind === 'cottage_ochre' ||
      kind === 'cabin_wood' ||
      kind === 'gazebo' ||
      kind === 'fountain'
    ) {
      return 1.85;
    }
    if (kind.startsWith('market')) return 1.1;
    if (kind === 'lamp') return 0.45;
    return 0.95;
  }

  public placeProp(
    kind: PropKind,
    wx: number,
    wz: number,
    rotationY: number,
    checkOverlap = false
  ): PlacedStructure | null {
    const h = sampleIslandHeight(wx, wz);
    if (h < -0.1 && kind !== 'gazebo') return null;

    const rad = this.getPropRadius(kind);
    if (checkOverlap) {
      for (const s of this.structures) {
        if (s.kind === 'lamp' || kind === 'lamp') continue;
        if (Math.hypot(s.x - wx, s.z - wz) < (s.radius + rad) * 0.78) {
          return null;
        }
      }
    }

    const group = new THREE.Group();
    group.position.set(wx, Math.max(-0.12, h - 0.04), wz);
    group.rotation.y = rotationY;

    const roofControls: DissolvableRoofControl[] = [];
    let roofMesh: THREE.Group | undefined;
    let interiorLight: THREE.PointLight | undefined;
    let windmillSails: THREE.Object3D | undefined;

    const houseMap: Partial<
      Record<
        PropKind,
        {
          base: keyof AssetBundle['models'];
          roof: keyof AssetBundle['models'];
        }
      >
    > = {
      cottage_red: { base: 'cottage_red_base', roof: 'cottage_red_roof' },
      cottage_ochre: { base: 'cottage_ochre_base', roof: 'cottage_ochre_roof' },
      cabin_wood: { base: 'cabin_wood_base', roof: 'cabin_wood_roof' },
      bakery: { base: 'bakery_base', roof: 'bakery_roof' },
    };

    if (houseMap[kind]) {
      const hm = houseMap[kind]!;
      const baseM = this.assets.models[hm.base].clone(true);
      const roofM = this.assets.models[hm.roof].clone(true);
      roofM.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        const nextMats = arr.map((m) => {
          const { material, control } = makeRoofSmoothPeel(m);
          roofControls.push(control);
          return material;
        });
        o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
      });
      group.add(baseM);
      group.add(roofM);
      roofMesh = roofM;
      interiorLight = new THREE.PointLight('#ffb469', 0.0, 5.5, 1.5);
      interiorLight.position.set(0, 1.25, 0);
      group.add(interiorLight);
    } else if (kind === 'town_hall') {
      group.add(this.assets.models.town_hall.clone(true));
    } else if (kind === 'lighthouse') {
      group.scale.setScalar(1.85);
      const lh = this.assets.models.lighthouse.clone(true);
      group.add(lh);
      const beacon = new THREE.PointLight('#ffd28a', 2.4, 18.0, 1.4);
      beacon.position.set(0, 5.1, 0);
      group.add(beacon);
      interiorLight = beacon;
    } else if (kind === 'gazebo') {
      group.add(this.assets.models.gazebo.clone(true));
    } else if (kind === 'windmill') {
      group.scale.setScalar(1.65);
      const body = this.assets.models.windmill_body.clone(true);
      const sails = this.assets.models.windmill_sails.clone(true);
      sails.position.set(0, millAxle.height, millAxle.front);
      sails.rotation.z = -0.58;
      group.add(body);
      group.add(sails);
      windmillSails = sails;
    } else if (kind === 'fountain') {
      group.add(this.assets.models.fountain.clone(true));
    } else if (kind === 'market_red' || kind === 'market_blue' || kind === 'market_ochre') {
      group.add(this.assets.models[kind].clone(true));
    } else if (kind === 'lamp') {
      group.add(this.assets.models.streetlamp.clone(true));
      // Add actual PointLights selectively to central lamps to keep WebGL shader uniform count ultra-fast!
      if (this.structures.filter((s) => s.kind === 'lamp' && s.interiorLight).length < 10) {
        const pt = new THREE.PointLight('#ffbe73', 1.2, 11.0, 1.5);
        pt.position.set(0, 2.65, 0);
        group.add(pt);
        interiorLight = pt;
      }
    } else {
      const treeKeyMap: Record<string, keyof AssetBundle['models']> = {
        sakura: 'tree_sakura',
        lush: 'tree_lush',
        cypress: 'tree_cypress',
        pine: 'tree_pine',
      };
      const tModel = this.assets.models[treeKeyMap[kind] ?? 'tree_lush'].clone(true);
      const sc = 0.85 + hash2(wx, wz) * 0.64;
      const spread = .89 + hash2(wz-2, wx)*.23;
      tModel.scale.set(sc*spread, sc, sc*(2-spread));
      group.add(tModel);
    }

    const st: PlacedStructure = {
      id: this.nextId++,
      kind,
      x: wx,
      z: wz,
      radius: rad,
      root: group,
      roofMesh,
      roofControls,
      currentDissolve: 0,
      interiorLight,
      windmillSails,
      sailSpeed: 0.65,
    };

    group.traverse((o) => {
      o.userData.structure = st;
    });

    this.structures.push(st);
    this.structuresGroup.add(group);
    return st;
  }

  public getFountainWorldPos(): THREE.Vector3 {
    const f = this.structures.find((s) => s.kind === 'fountain');
    if (f) {
      return new THREE.Vector3(f.x, f.root.position.y + 1.55, f.z);
    }
    return new THREE.Vector3(-1.2, 2.4, 0.6);
  }

  private recomputeWindmillSpeeds(): void {
    for (const s of this.structures) {
      if (s.kind !== 'windmill') continue;
      let near = 0;
      for (const wp of this.wheatPatches) {
        if (Math.hypot(s.x - wp.x, s.z - wp.z) < 16.0) near++;
      }
      s.sailSpeed = 0.45 + near * 0.16;
    }
  }

  private emitLampLights(): void {
    const lights: THREE.PointLight[] = [];
    for (const s of this.structures) {
      if ((s.kind === 'lamp' || s.kind === 'lighthouse') && s.interiorLight) {
        lights.push(s.interiorLight);
      }
    }
    this.onLightsChanged?.(lights);
  }

  public update(dt: number, elapsed: number, wind = 3, eye?: THREE.Vector3): void {
    if (eye) this.meadow?.update(eye);
    for (const {mesh,roots} of this.grove) {
      for (let i=0;i<roots.length;i++) mesh.setVisibleAt(i,roots[i].visible);
    }
    for (const s of this.structures) {
      if (!this.millStopped && s.windmillSails && s.sailSpeed) {
        s.windmillSails.rotation.z -= dt * s.sailSpeed * 0.47 * Math.min(2.5, wind / 3);
      }

      if (s.roofMesh) {
        const peel = this.xrayAllRoofs || this.hoveredStructure?.id === s.id;
        const target = peel ? 1.0 : 0.0;
        s.currentDissolve = THREE.MathUtils.lerp(s.currentDissolve, target, Math.min(1, dt * 7.5));
        // Smooth vertical lift + opacity fade for clean architectural cutaway!
        s.roofMesh.visible = s.currentDissolve < 0.98;
        s.roofMesh.position.y = s.currentDissolve * 0.65;
        s.roofMesh.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = s.currentDissolve < 0.45;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              m.transparent = s.currentDissolve > 0.02;
              m.opacity = 1.0 - s.currentDissolve;
            }
          }
        });
        if (s.interiorLight) {
          s.interiorLight.intensity = s.currentDissolve * 2.8;
          s.interiorLight.visible = s.currentDissolve > .02;
        }
      }
    }

    // Gentle harbor sailboat sway
    for (const b of this.boats) {
      b.group.position.y = -0.22 + Math.sin(elapsed * 1.3 + b.phase) * 0.04;
      b.group.rotation.z = Math.sin(elapsed * 1.1 + b.phase) * 0.045;
      b.group.rotation.x = Math.cos(elapsed * 0.9 + b.phase) * 0.03;
    }
  }
}
