import * as THREE from 'three';
import { cottage, picnicCenter, pierCenter } from '../tour.ts';
import type { AssetBundle } from './assets.ts';
import { sampleIslandHeight as ground } from './terrain.ts';
import type { IslandState } from './save';

type Point = THREE.Vector3Tuple;
const wood = '#965c39', dark = '#60432f', cream = '#fff0c7', sage = '#44795d', brass = '#ffb13a';
const shapes = {
  box: new THREE.BoxGeometry(),
  round: new THREE.SphereGeometry(.5, 10, 7),
  pole: new THREE.CylinderGeometry(.5, .5, 1, 12),
  pot: new THREE.CylinderGeometry(.5, .37, 1, 14),
  ring: new THREE.TorusGeometry(.43, .07, 7, 32),
  bulb: new THREE.SphereGeometry(.5, 12, 8),
};
const matte = new THREE.MeshStandardMaterial({ roughness: .88 });
const glow = new THREE.MeshStandardMaterial({ emissive: '#ffae46' });

// Group repeated parts by geometry so a whole flower bed costs only two draw calls.
class Scenery {
  private parts = new Map<keyof typeof shapes, { matrix: THREE.Matrix4; tint: string }[]>();
  add(shape: keyof typeof shapes, tint: string, position: Point, size: Point, rotation: Point | THREE.Quaternion = [0, 0, 0]) {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      rotation instanceof THREE.Quaternion ? rotation : new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...size),
    );
    if (!this.parts.has(shape)) this.parts.set(shape, []);
    this.parts.get(shape)!.push({ matrix, tint });
  }
  box(tint: string, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    this.add('box', tint, [x, y, z], [w, h, d], [0, 0, angle]);
  }
  finish(origin: Point) {
    const group = new THREE.Group();
    group.position.set(...origin);
    for (const [shape, parts] of this.parts) {
      const mesh = new THREE.InstancedMesh(shapes[shape], shape === 'bulb' ? glow : matte, parts.length);
      mesh.castShadow = mesh.receiveShadow = shape !== 'bulb';
      parts.forEach(({ matrix, tint }, index) => {
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, new THREE.Color(tint));
      });
      group.add(mesh);
    }
    return group;
  }
}

function flowers(batch: Scenery, x: number, y: number, z: number, size: number, tint: string) {
  const top = y + size;
  batch.box(sage, x, y + size / 2, z, .024, size, .024);
  for (const side of [-1, 1]) {
    batch.add('round', '#74a542', [x + size * side * .18, y + size * .38, z], [.52 * size, .17 * size, .19 * size], [0, 0, side * .64]);
  }
  for (let p = 0; p < 5; p++) {
    const angle = p * 2 * Math.PI / 5;
    const dy = Math.sin(angle) * size * .17;
    batch.add('round', tint, [x + Math.cos(angle) * size * .17, top + dy, z - dy * .47],
      [.29 * size, .22 * size, .15 * size], [-.44, 0, angle]);
  }
  batch.add('round', brass, [x, top + size * .02, z + size * .05], [.24 * size, .24 * size, .18 * size]);
}

const blossoms = ['#ff8775', '#fff6e4', '#ffd647', '#fff6e4', '#ff98aa'];
function tableBouquet() {
  const vase = new Scenery();
  vase.add('round', '#7da78b', [0, .068, 0], [.137, .15, .137]);
  vase.add('pole', '#97c3ad', [0, .135, 0], [.077, .06, .077]);
  vase.add('pole', cream, [0, .16, 0], [.087, .012, .087]);
  for (let i = -1; i <= 1; i++) {
    flowers(vase, i * .029, .133, 0, i ? .14 : .198, i === 1 ? '#ffafc4' : '#ed5475');
  }
  return vase.finish([-.307, .502, -.192]);
}
function flowerPot(batch: Scenery, x: number, y: number, z: number) {
  batch.add('pot', '#c5643f', [x, y + .19, z], [.5, .38, .5]);
  batch.add('pole', '#e98c5e', [x, y + .36, z], [.54, .1, .54]);
  for (let i = -1; i <= 1; i++) flowers(batch, x + i * .16, y + .38, z, i ? .33 : .52, blossoms[i + 1]);
}

function festoon(batch: Scenery, x: number, y: number, z: number, span: number, drop: number, count: number) {
  const step = span / count;
  for (let i = 0; i < count; i++) {
    const left = y - Math.sin(i * Math.PI / count) * drop;
    const right = y - Math.sin((i + 1) * Math.PI / count) * drop;
    const px = x + (i + .5) * step;
    const py = (left + right) / 2;
    batch.box(dark, px, py, z, Math.hypot(step, right - left) + .01, .02, .02, Math.atan2(right - left, step));
    batch.box(dark, px, py - .05, z, .05, .1, .05);
    batch.add('bulb', '#ffe69c', [px, py - .14, z], [.105, .14, .105]);
  }
}

function cottageShell() {
  const wall = new Scenery();
  const roof = new Scenery();
  const room = new Scenery();
  wall.box(wood, 0, -.2, 0, 7.64, .44, 5.55);
  wall.box('#ffe5b7', 0, 1.26, 0, 7.48, 2.55, 5.4);
  wall.box('#d69c6b', 0, .22, 0, 7.54, .42, 5.45);
  for (let i = 0; i < 18; i++) {
    wall.box('#f6d39c', 0, 2.54 + i * .086, 0, 7.48 - i * .416, .088, 5.4);
    room.box('#ffe5bd', 0, 2.54 + i * .086, -2.58, 7.48 - i * .416, .088, .21);
  }
  // The GLB is a cutaway with a stepped left wall. Close its sides and
  // gable behind the existing trim, leaving the camera-facing end open.
  room.box('#ffe5bd',0,2.29,-2.58,7.46,.49,.21);
  room.box(wood,0,2.15,-2.415,7.37,.12,.14);
  room.box(wood,0,3.98,0,.2,.22,6.2);
  room.add('ring',wood,[0,3.05,-2.43],[.98,.98,.55]);
  room.add('bulb','#ffdfa1',[0,3.05,-2.46],[.82,.82,.08]);
  room.box(cream,0,3.05,-2.38,.06,.8,.045);
  room.box(cream,0,3.05,-2.38,.8,.06,.045);
  for (const side of [-1, 1]) {
    const slope = -side * .39;
    wall.box(wood, 3.68 * side, 1.26, 0, .17, 2.54, 5.49);
    roof.box('#315e4d', 2.04 * side, 3.34, 0, 4.53, .18, 6.34, slope);
    for (let i = -8; i <= 8; i++) {
      roof.box(i % 2 ? '#578765' : '#689569', 2.04 * side, 3.46, i * .37, 4.55, .13, .352, slope);
      room.box(i % 2 ? '#f4ca95' : '#f8d6a9',2.04*side,3.21,i*.37,4.49,.10,.364,slope);
    }
    roof.box(cream, 2.04 * side, 3.34, 3.17, 4.53, .19, .13, slope);
    roof.box(wood, 2.04 * side, 3.16, 3.09, 4.51, .16, .15, slope);
    roof.box(wood, 3.55 * side, 1.18, 3.06, .14, 2.41, .14);
    room.box('#ffe8c3',3.66*side,1.3,0,.17,2.6,5.3);
    room.box(wood,3.54*side,2.46,0,.19,.18,6.17);
    room.box(wood,3.54*side,.11,0,.16,.22,5.38);
    for (const z of [-2.37,-.79,.79,2.52]) {
      room.box('#ae7044',1.78*side,3.22,z,3.89,.14,.13,slope);
      room.box(wood,3.56*side,1.23,z,.16,2.46,.15);
    }
    room.box(wood,3.2*side,2.1,2.52,.11,1.08,.14,side*.78);
    room.box('#90502d',1.74*side,2.79,.79,.036,.8,.036);
    room.add('pot',sage,[1.74*side,2.36,.79],[.56,.26,.56]);
    room.add('bulb','#ffdf9c',[1.74*side,2.22,.79],[.32,.27,.32]);
    const x = 2.18 * side;
    for (const z of [-2.76, 2.76]) {
      wall.box(wood, x, 1.39, z, 1.43, 1.38, .12);
      wall.add('bulb', '#95bcb8', [x, 1.39, z * 1.026], [1.25, 1.2, .05]);
      wall.box(cream, x, 1.39, z * 1.04, .065, 1.23, .07);
      wall.box(cream, x, 1.39, z * 1.04, 1.26, .065, .07);
      for (const dx of [-.93, .93]) {
        wall.box(sage, x + dx, 1.39, z, .38, 1.37, .14);
        for (let i = 0; i < 7; i++) wall.box('#79a27a', x + dx, .85 + i * .18, z * 1.03, .32, .06, .04);
      }
    }
    wall.box(wood, x, .66, 2.91, 1.61, .25, .4);
    for (let i = -3; i <= 3; i++) flowers(wall, x + i * .21, .78, 2.99, .33 + .06 * (i % 2), blossoms[i + 3] ?? cream);
    flowerPot(wall, side * 1.12, 0, 3.03);
  }
  roof.box('#9a5a3d', 2.75, 3.7, -1.6, .61, 1.86, .63);
  roof.box('#bd734b', 2.75, 4.62, -1.6, .78, .24, .78);
  wall.box(wood, 0, 1.08, 2.76, 1.54, 2.2, .18);
  for (let i = -3; i <= 3; i++) wall.box(sage, i * .185, 1.02, 2.88, .177, 2.03, .14);
  wall.add('ring', cream, [0, 1.52, 2.98], [.5, .5, .4]);
  wall.add('bulb', '#b2cfb4', [0, 1.52, 2.95], [.4, .4, .05]);
  wall.add('round', brass, [.45, .88, 3.02], [.15, .15, .15]);
  wall.add('ring', wood, [0, 3.08, 2.8], [1, 1, 1]);
  wall.add('bulb', '#ffe9ac', [0, 3.08, 2.77], [.86, .86, .1]);
  wall.box(wood, 0, 3.08, 2.86, .065, .84, .07);
  wall.box(wood, 0, 3.08, 2.86, .84, .065, .07);
  festoon(wall, -3.56, 2.34, 3.26, 7.12, .19, 16);
  const shell = roof.finish(cottage);
  const facade = wall.finish([0,0,0]), lining = room.finish([0,0,0]);
  lining.visible = false;
  shell.add(facade, lining);
  function setIndoor(inside: boolean) {
    facade.visible = !inside;
    lining.visible = inside;
  }
  return { shell, setIndoor };
}

function courtyard() {
  const yard = new Scenery();
  const [cx, cy, cz] = cottage;
  const soil = (x: number, z: number) => ground(cx + x, cz + z) - cy;
  yard.box(wood, 0, -.19, 2.99, 7.54, .33, .66);
  for (let i = 0; i < 3; i++) {
    yard.box(i % 2 ? '#ce8855' : '#da9d64', 0, -.038, 2.78 + i * .22, 7.54, .065, .21);
    yard.box('#b8794a', 0, -.23 - i * .14, 3.47 + .29 * i, 2.3 + i * .21, .17, .33);
  }
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    const x = 3 * t * t;
    const z = 4.93 + t * 4.68;
    // Fit the stone to the hillside before turning its long axis along the curve.
    const dx = (soil(x+.1,z)-soil(x-.1,z))/.2;
    const dz = (soil(x,z+.1)-soil(x,z-.1))/.2;
    const normal = new THREE.Vector3(-dx,1,-dz).normalize();
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
    tilt.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-t*.8));
    yard.add('pole', i % 2 ? '#e4ccaa' : '#f5dfb9', [x, soil(x,z)+.006-.09/normal.y, z], [1.08, .18, .42], tilt);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 25; i++) {
      const x = side * (i < 14 ? 5.75 : 5.75 - (i - 13) * .35);
      const z = i < 14 ? -3.9 + i * .72 : 5.46;
      const y = soil(x, z);
      const post = i % 3 === 0;
      yard.box(cream, x, y + .35, z, .145, post ? 1 : .86, .145);
      yard.add('round', cream, [x, y + (post ? .85 : .78), z], [.19, .17, .19]);
      for (const h of [.27, .62]) {
        if (i < 13) yard.box(cream, x, y + h, z + .36, .09, .095, .77);
        if (i >= 13 && i < 24) yard.box(cream, x - side * .175, y + h, z, .39, .095, .09);
      }
      const bx = x - side * .36;
      const bz = z - (i < 13 ? 0 : .51);
      yard.add('round', i % 2 ? '#5e993d' : '#87b844', [bx, y + .23, bz], [1.08, .74 + .16 * Math.sin(i), .95]);
      flowers(yard, bx, y + .1, bz + .19, .6 + .18 * Math.sin(i * 8), blossoms[i % 5]);
    }
    for (let i = 0; i < 16; i++) {
      const x = side * (1.35 + i * .23);
      const z = 3.74 + Math.sin(i * 5) * .3;
      flowers(yard, x, soil(x, z), z, .42 + .11 * Math.sin(i * 3), blossoms[i % 5]);
    }
    flowerPot(yard, side * 3.43, -.04, 3.06);
  }

  // A red post box by the gate.
  const mailbox = new Scenery();
  mailbox.box(wood, 0, .54, 0, .15, 1.18, .15);
  mailbox.box('#bc4634', 0, 1.08, 0, .6, .44, .46);
  mailbox.box('#983429', 0, 1.33, 0, .68, .09, .55);
  mailbox.box(dark, 0, 1.17, .236, .4, .055, .02);
  mailbox.box(cream, 0, .996, .24, .22, .108, .02);
  mailbox.box(brass, .32, 1.32, .09, .05, .46, .045);
  mailbox.box('#ff8845', .39, 1.49, .09, .19, .13, .052);
  const post = mailbox.finish([-1.72, soil(-1.72, 5.3), 5.3]);
  const garden = yard.finish(cottage);
  const roses = new Scenery();
  for (let i = 0; i < 14; i++) {
    const x = i * .21 - 1.22;
    flowers(roses, x, 0, Math.cos(i * 4) * .12, .78 + .17 * Math.sin(i * 2), i % 2 ? '#f35475' : '#ffabb5');
  }
  const blooms = roses.finish([2.85, soil(2.85, 4.18), 4.18]);
  garden.add(post, blooms);
  return { garden, post, blooms };
}

function picnicSpot(origin: Point) {
  const rug = new Scenery();
  const threads = [cream, '#f09c88', '#cf503c'];
  for (let i = -8; i <= 8; i++) {
    for (let j = -5; j <= 5; j++) {
      rug.box(threads[Math.abs(i % 2) + Math.abs(j % 2)], i * .24, -.03, j * .24, .241, .06, .241);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = -29; i <= 29; i++) rug.box(cream, i * .068, -.028, side * 1.39, .043, .025, .16);
    rug.add('round', side < 0 ? '#6faca5' : '#efac36', [side * 1.61, .11, -.67], [.82, .25, .74]);
    rug.add('pole', cream, [side * .55, .029, .73], [.36, .047, .36]);
    rug.add('pole', side === 1 ? sage : '#d78249', [side * .55, .126, .73], [.2, .16, .2]);
    rug.add('pole', '#623722', [side * .55, .208, .73], [.17, .007, .17]);
    rug.add('ring', cream, [side * .662, .128, .73], [.12, .12, .13]);
  }
  for (let i = 0; i <= 5; i++) {
    rug.box(i % 2 ? '#c98437' : '#e69e48', -1.42, .042 + i * .066, .5, .74 + i * .04, .064, .52 + .022 * i);
  }
  rug.add('ring', '#c8893e', [-1.42, .4, .5], [.87, 1.06, .57]);
  for (let i = 0; i < 3; i++) {
    rug.add('round', '#ffc974', [-1.63 + .14 * i, .53, .44], [.18, .58, .16], [0, 0, .4 - i * .31]);
    rug.add('round', '#ed5539', [-1.24 + i * .085, .43, .63], [.2, .2, .2]);
  }
  rug.add('pole', cream, [0, .024, .82], [.68, .045, .62]);
  const fruit = new Scenery();
  for (let i = 0; i < 7; i++) {
    const x = .19 * Math.cos(i * 2.4), z = .82 + .165 * Math.sin(i * 2.4);
    fruit.add('round', i % 2 ? '#ffae32' : '#cf312b', [x, .14, z], [.185, .19, .19]);
    fruit.add('round', sage, [x + .03, .225, z], [.095, .04, .048], [0, 0, .56]);
  }
  for (let i = 0; i < 52; i++) {
    const x = Math.cos(i * 2.4) * (2.65 + Math.sin(i * 8) * .43);
    const z = Math.sin(i * 2.4) * (2.12 + Math.sin(i * 7) * .41);
    const y = ground(origin[0] + x, origin[2] + z) - origin[1];
    flowers(rug, x, y, z, .23 + .16 * (1 + Math.sin(i * 9)), blossoms[i % 5]);
  }
  return { picnic: rug.finish(origin), plate: fruit.finish(origin) };
}

function boardwalk(origin: Point) {
  const pier = new Scenery();
  for (let i = 0; i < 35; i++) {
    const z = 1.58 - i * .302;
    const width = i < 14 ? 4.86 : 2.72;
    pier.box(['#c08454', '#d29765', '#d89f6c', '#cd915e'][i % 4], 0, -.085, z, width, .17, .292);
    for (const side of [-1, 1]) pier.add('pole', dark, [side * (width / 2 - .14), 0, z], [.037, .006, .037]);
  }
  for (const side of [-1, 1]) {
    for (const z of [1.42, -.53, -2.16, -4, -6, -8]) {
      const x = side * (z > -3 ? 2.26 : 1.24);
      const h = z === 1.42 ? 2.99 : .76;
      pier.add('pole', wood, [x, h / 2 - 1, z], [.22, h + 2, .22]);
      pier.add('pole', '#ffda96', [x, h, z], [.24, .075, .24]);
      for (let i = 0; i < 3; i++) pier.add('pole', cream, [x, .48 + i * .056, z], [.25, .045, .25]);
      if (z !== 1.42 && z !== -4) pier.box('#e6ba80', x, .54, z + .93, .05, .05, 1.89);
    }
    flowerPot(pier, side * 1.9, .005, 1.05);
    pier.box(wood, side * 1.11, -.24, -3.51, .19, .26, 10.4);
  }
  festoon(pier, -2.26, 2.97, 1.42, 4.52, .34, 10);
  pier.box(wood, -2.04, .53, -.56, .58, .1, .09);
  pier.add('ring', '#ee5c41', [-1.92, .62, -.67], [.93, .93, 1.2]);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * .5 + .785;
    pier.box(cream, -1.92 + Math.cos(a) * .4, .62 + Math.sin(a) * .4, -.67, .14, .15, .169, a);
  }
  const deck = pier.finish(origin);
  const bulbs = glow.clone();
  for (const part of deck.children) {
    if (part instanceof THREE.InstancedMesh && part.material === glow) part.material = bulbs;
  }
  const light = new THREE.PointLight('#ffbd64', 0, 5);
  light.position.set(0, 2.4, 1.4);
  deck.add(light);
  return { deck, bulbs, light };
}

function balloon() {
  const rig = new Scenery();
  rig.add('pot', '#a75c37', [0, 0, 0], [1.52, 1, 1.52]);
  rig.add('pole', brass, [0, .52, 0], [1.61, .12, 1.61]);
  for (const side of [-1, 1]) {
    rig.box(dark, side * .84, 1.32, 0, .075, 2, .075, -side * .15);
  }
  rig.add('pole', wood, [0, 2.22, 0], [2.32, .38, 2.32]);
  const group = rig.finish([0, 0, 0]);
  const profile = [[1, 2.27], [1.5, 3.1], [2.66, 4.54], [3.14, 5.8], [3.1, 6.75], [2.63, 7.66], [1.6, 8.44], [0, 8.8]];
  const panels = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 3, 0, Math.PI / 8);
  const shades = [cream, '#e66941', cream, '#ffa342'].map(color => new THREE.MeshStandardMaterial({ color }));
  for (let i = 0; i < 16; i++) {
    const strip = new THREE.Mesh(panels, shades[i % 4]);
    strip.rotation.y = i * Math.PI / 8;
    group.add(strip);
  }
  return group;
}

export function createGarden(assets: AssetBundle) {
  const group = new THREE.Group();
  const { garden, post, blooms } = courtyard();
  const bouquet = tableBouquet();
  const { shell, setIndoor } = cottageShell();
  const airship = balloon();
  airship.scale.setScalar(.81);
  const { picnic, plate } = picnicSpot(picnicCenter);
  const { deck, bulbs, light } = boardwalk(pierCenter);
  group.add(garden, shell, picnic, plate, deck, airship);
  let grown = false;
  function apply(state: IslandState, instant = false) {
    grown = state.bloom;
    bouquet.visible = !!state.bouquet;
    if (instant) blooms.scale.y = grown ? 1 : 0;
    plate.visible = state.fruit;
    bulbs.emissiveIntensity = state.lights ? 2 : 0;
    bulbs.color.set(state.lights ? '#ffffff' : '#715944');
    light.intensity = state.lights ? 7 : 0;
  }
  assets.emissiveMaterials.push(glow);
  const trees: [number, number, number][] = [
    [-.56, 30.4, 1.4], [10.42, 29.95, 1.31], [14.7, 30.4, 1.24], [16.45, 28.4, 1.58],
    [18.98, 26.77, 1.38], [21.52, 27.6, 1.56], [22.38, 30.4, 1.22],
  ];
  const trunks = trees.map(([x, z, size]) => {
    const tree = assets.models.tree_sakura.clone();
    tree.position.set(x, ground(x, z), z);
    tree.scale.setScalar(size);
    tree.rotation.y = x;
    group.add(tree);
    return { x, z, radius: .39, root: tree };
  });

  const boats = [-1, 1].map(side => {
    const boat = assets.models.sailboat.clone();
    boat.position.set(9.36 + side * 4.6, -.2, side > 0 ? 64 : 67);
    boat.rotation.y = -side * 1.48;
    boat.scale.setScalar(.78);
    group.add(boat);
    return boat;
  });
  const petalCount = 95;
  const petals = new THREE.InstancedMesh(shapes.round, new THREE.MeshStandardMaterial({ color: '#ffb6c7' }), petalCount);
  const piece = new THREE.Object3D();
  petals.position.copy(picnic.position);
  petals.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 7);
  group.add(petals);
  function update(t: number, night: number, dt: number) {
    blooms.scale.y = THREE.MathUtils.damp(blooms.scale.y, grown ? 1 : 0, 6, dt);
    blooms.visible = blooms.scale.y > .01;
    airship.position.set(22 + 2 * Math.cos(.07 * t) + 25 * night, 4 + .36 * Math.sin(t * .3) + 12 * night, 118);
    airship.rotation.y = .13 * t;
    boats.forEach((boat, i) => {
      boat.position.y = -.2 + .08 * Math.cos(t + i);
      boat.rotation.z = .06 * Math.sin(t + i);
    });
    for (let i = 0; i < petalCount; i++) {
      const h = 1 - ((i * .618 + t * .14) % 1);
      piece.position.set(3.62 * Math.cos(i * 7) + .52 * Math.sin(t + i), 4.2 * h, 2.55 * Math.sin(i * 23));
      piece.rotation.set(t + i, 0, t * .71 + i);
      piece.scale.set(.095, .016, .06);
      piece.updateMatrix();
      petals.setMatrixAt(i, piece.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
  }
  return { group, shell, setIndoor, yard: garden, post, picnic, plate, deck, trunks, bouquet, apply, update };
}
