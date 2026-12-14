// Rebuild only the two residents in the exported cottage. Keep textures and room geometry byte-for-byte.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { Box3, MathUtils, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { referenceMeshes, surfaceDetail } from './surface-detail.mjs';

assert.ok(process.argv[2], 'Usage: node scripts/refine-residents.mjs <original ensemble GLB>');
const input = readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(input).digest('hex'),
  '15275765e540ac1468c6bd43e28428b04a58ed2e9846da5d75ac861e55fcb959',
  'Expected the unmodified 午后三点半 ensemble GLB');
const loader = new GLTFLoader().register(() => ({ name: 'geometry-only', loadTexture: () => Promise.resolve(null) }));
const { parser, scene } = await loader.parseAsync(input.buffer.slice(input.byteOffset, input.byteOffset + input.length), '');
// The loader annotates its parsed nodes. Only emit fields present in the source GLB.
const gltf = JSON.parse(input.toString('utf8', 20, 20 + input.readUInt32LE(12)));
const data = input.subarray(28 + input.readUInt32LE(12));
const chunks = [data];

function append(values, type) {
  const color = values instanceof Uint8Array;
  const bytes = color ? Buffer.from(values) : Buffer.from(new Float32Array(values).buffer);
  const bufferView = gltf.bufferViews.push({ buffer: 0, byteOffset: gltf.buffers[0].byteLength, byteLength: bytes.length }) - 1;
  chunks.push(bytes);
  gltf.buffers[0].byteLength += bytes.length;
  const accessor = { bufferView, type, count: values.length / (type === 'SCALAR' ? 1 : 4), componentType: color ? 5121 : 5126 };
  if (color) {
    accessor.normalized = true;
    gltf.bufferViews[bufferView].target = 34962;
  }
  if (type === 'SCALAR') {
    accessor.min = [Math.fround(Math.min(...values))];
    accessor.max = [Math.fround(Math.max(...values))];
  }
  return gltf.accessors.push(accessor) - 1;
}

// The room stores the cup-holding pose on its nodes. Individual clips only key moving joints.
// Fill the unkeyed joints from the actual bind pose, without touching the two-person performance.
const zero = append([0], 'SCALAR');
function completePose(skeleton, name) {
  skeleton.pose();
  const gestures = gltf.animations.filter(clip => clip.name.startsWith(name + '_'));
  for (const bone of skeleton.bones) {
    if (!/_(Head|Shoulder|UpperArm|LowerArm|Hand)$/.test(bone.name)) continue;
    const node = parser.associations.get(bone).nodes;
    const needsPose = gestures.filter(clip => !clip.channels.some(c => c.target.node === node && c.target.path === 'rotation'));
    if (needsPose.length === 0) continue;
    const output = append(bone.quaternion.normalize().toArray(), 'VEC4');
    for (const clip of needsPose) {
      const sampler = clip.samplers.push({ input: zero, output, interpolation: 'STEP' }) - 1;
      clip.channels.push({ sampler, target: { node, path: 'rotation' } });
    }
  }
}

// Reuse the timing of each resident's first blink at the tea table. Fold the four
// progressive lid shapes in sequence while bringing the painted eyes to centre.
function addBlink(name) {
  const centre = name === 'xiaoran' ? .91 : 1.57;
  const times = [-.12, -.08, -.06, -.04, -.02, .02, .06, .09, .12, .17].map(t => centre + t);
  const input = append(times, 'SCALAR');
  const closure = [0, .25, .5, .75, 1, 1, .75, .5, .25, 0];
  for (const part of ['faceField', 'eyelidReserve']) {
    const node = gltf.nodes.findIndex(n => n.name?.endsWith('__' + name + '_' + part));
    const rest = gltf.meshes[gltf.nodes[node].mesh].weights;
    const values = closure.flatMap(t => part === 'faceField'
      ? [t, rest[1] * .44 * (1 - t), rest[2] * (1 - t), ...rest.slice(3)]
      : rest.map((_, i) => Number(i + 1 === t * 4)));
    const output = append(values, 'SCALAR');
    for (const gesture of ['Idle', 'Wave', 'Dance_Sway']) {
      const clip = gltf.animations.find(c => c.name === name + '_' + gesture);
      const sampler = clip.samplers.push({ input, output, interpolation: 'LINEAR' }) - 1;
      clip.channels.push({ sampler, target: { node, path: 'weights' } });
    }
  }
}

// Both scans face +X. Landmarks are in their one-metre bind spaces, before the room's transforms.
const people = [
  { id: 'actor01', name: 'xiaoran', eye: [.132, .720, .0035], lip: .661, chin: .601, fringe: .744, toe: .09, foot: .064 },
  { id: 'actor02', name: 'xiaolv', eye: [.166, .751, -.00525], lip: .687, chin: .631, fringe: .840, toe: .119, foot: .045 },
];
const smooth = MathUtils.smoothstep;
const bell = x => Math.exp(-x * x);

function sculpt(point, normal, person) {
  const [depth, level, axis] = person.eye;
  const { x, y, z } = point;
  const side = z - axis;
  const u = Math.abs(side);
  if (y < .065) {
    // Round the front of the canvas shoes but leave the soles and ankles planted.
    const toe = smooth(x, person.toe - .072, person.toe - .015) * (1 - smooth(y, .038, .065));
    const offset = u - person.foot;
    point.x -= toe * .006 * (offset / .045) ** 2;
    point.y += .0045 * toe * smooth(y, .01, .034) * bell(offset / .036);
    const cap = new Vector3(x - person.toe + .044, Math.max(0, y - .019) * 1.6, Math.sign(side) * offset).normalize();
    normal.lerp(cap, .57 * toe * smooth(y, .004, .016)).normalize();
    return;
  }
  // Keep the parting and the cowlick. The long locks sit behind the shoulders.
  if (person.name === 'xiaolv') {
    // Give the centre pleat room for a bent knee. Fade to zero before
    // reaching the legs, waistband or side seams of the scan.
    point.x += .012 * smooth(x,.096,.128) * smooth(y,.13,.18)
      * (1-smooth(y,.24,.335)) * bell(u/.069);
    const lock = smooth(u, .09, .15) * (1 - smooth(x, -.063, -.016))
      * smooth(y, .345, .46) * (1 - smooth(y, .63, .81));
    point.z += Math.sign(side) * .008 * Math.sin((y - .38) * 24) * lock;
  }
  if (y < person.chin - .01) return;
  const crown = smooth(y, person.fringe, .91);
  point.y += .008 * crown * (1 - smooth(y, .92, 1));
  point.z += side * crown * (person.name === 'xiaolv' ? .041 : .024);
  if (person.name === 'xiaoran') {
    const bangs = smooth(x, .092, .147) * bell((y - .814) / .05);
    point.x += .006 * bangs;
    point.z -= .005 * bangs;
  }
  const v = y - level;
  const cheek = bell((u - .077) / .045) * bell((v + .042) / .034);
  const eye = bell((u - .064) / .044) * bell(v / .038);
  const lip = bell(u / .047) * bell((y - person.lip) / .018);
  const nose = bell(u / .014) * bell((v + .032) / .012);
  const face = smooth(x, depth - .092, depth - .042) * (1 - smooth(u, .1, .136))
    * smooth(y, person.chin - .01, person.chin + .021) * (1 - smooth(y, person.fringe - .008, person.fringe + .025));

  // Round the scanned cheek planes. Keep a raised nose, a shallow smile and space for the lids.
  const shell = depth + .009 * bell((v + .044) / .031) - 3.25 * u * u - 2.6 * v * v
    + .006 * cheek + .011 * nose - .0016 * lip;
  const strength = face * Math.min(.86, .2 + .68 * lip + .43 * cheek + .17 * eye);
  point.x += (shell - x) * strength;
  point.z += face * ((u - .064) * eye * .125 + .029 * u * cheek) * Math.sign(side);
  point.y += face * (v * eye * .195 + .0016 * cheek);
  if (person.name === 'xiaolv') point.z += face * side * .12 * lip;

  // Feather the triangular creases into the curved face without averaging across hair or UV seams.
  const skin = new Vector3(1, 5.8 * v + .1 - .17 * cheek, 6.9 * side).normalize();
  const mask = Math.min(.97, .42 + .59 * lip + .41 * cheek + .32 * eye) * (1 - .73 * nose);
  normal.lerp(skin, mask * face).normalize();
}

function blush(positions, person) {
  const [depth, level, axis] = person.eye;
  const colors = new Uint8Array(positions.length / 3 * 4).fill(255);
  for (let i = 0; i < positions.length; i += 3) {
    const side = Math.abs(positions[i + 2] - axis);
    const strength = smooth(positions[i], depth - .067, depth - .03)
      * bell((side - .078) / .038) * bell((positions[i + 1] - level + .048) / .022);
    const warmth = strength * (person.name === 'xiaoran' ? 85 : 37);
    colors[i / 3 * 4 + 1] -= Math.round(warmth);
    colors[i / 3 * 4 + 2] -= Math.round(warmth * .72);
  }
  return append(colors, 'VEC4');
}

function vectorAttribute(index, size = 3) {
  const attr = gltf.accessors[index], view = gltf.bufferViews[attr.bufferView];
  assert.ok(attr.type === 'VEC' + size && attr.componentType === 5126 && (view.byteStride ?? size * 4) === size * 4 && !attr.sparse);
  return new Float32Array(data.buffer, data.byteOffset + (view.byteOffset ?? 0) + (attr.byteOffset ?? 0), attr.count * size);
}

// The first upper lid sampled the fringe in columns 5–12. Interpolate the neighbouring skin
// in linear RGB, leaving the baked eyelash transparency and the other three lids alone.
function repairLid(index) {
  const colors = vectorAttribute(index, 4);
  const stride = 12 * 4;
  for (let col = 5; col < 13; col++) {
    for (let i = 0; i < stride; i++) {
      if (i % 4 === 3) continue;
      colors[col * stride + i] = MathUtils.lerp(colors[4 * stride + i], colors[13 * stride + i], (col - 4) / 9);
    }
  }
  delete gltf.accessors[index].min;
  delete gltf.accessors[index].max;
}

function updateBounds(accessor, position) {
  const bounds = new Box3().setFromArray(position);
  accessor.min = bounds.min.toArray();
  accessor.max = bounds.max.toArray();
}

function stitch(index, remap) {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  assert.equal(accessor.componentType, 5123);
  const triangles = new Uint16Array(data.buffer, data.byteOffset + view.byteOffset + (accessor.byteOffset ?? 0), accessor.count);
  let count = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = triangles.subarray(i, i + 3).map(k => remap.get(k) ?? k);
    if (a === b || b === c || a === c) continue;
    triangles.set([a, b, c], count);
    count += 3;
  }
  accessor.count = count;
  accessor.min = [Math.min(...triangles.subarray(0, count))];
  accessor.max = [Math.max(...triangles.subarray(0, count))];
}

function bytes(index) {
  const attr = gltf.accessors[index], view = gltf.bufferViews[attr.bufferView];
  assert.ok(attr.type==='VEC4' && attr.componentType===5121 && (view.byteStride ?? 4)===4);
  return data.subarray(view.byteOffset + (attr.byteOffset ?? 0),view.byteOffset + view.byteLength);
}

function roundLining(primitive, adjacent, cuff, skin) {
  const { POSITION, NORMAL } = primitive.attributes;
  const positions = vectorAttribute(POSITION), normals = vectorAttribute(NORMAL);
  const rim = new Map();
  const v = new Vector3();
  const key = () => [v.x, v.y, v.z].join(',');
  for (let i = 0; i < adjacent.position.count; i++) {
    v.fromBufferAttribute(adjacent.position, i);
    rim.set(key(), i);
  }
  const { min, max } = gltf.accessors[POSITION];
  const spine = new Map(), remap = new Map();
  for (let i = 0; i < positions.length; i += 3) {
    v.fromArray(positions, i);
    const sample = rim.get(key());
    const sign = Math.sign(normals[i + 2]);
    if (sample === undefined) {
      const taper = smooth(v.y, min[1], min[1] + .036) * (1 - smooth(v.y, max[1] - .042, max[1]));
      positions[i + 2] += sign * (.008 * taper - .006);
      // The two sides have unequal sampling and different arm weights. Join the inner
      // edges to the same skinned vertex every 3 mm, just over the longest edge.
      const row = Math.round(v.y / .003);
      if (!spine.has(row)) spine.set(row, i / 3);
      remap.set(i / 3, spine.get(row));
    } else {
      // The two linings share a rest contour but follow different sets
      // of joints. Bind each rim to its own side of the cut.
      for (const key of ['JOINTS_0','WEIGHTS_0']) {
        const src = bytes(skin[key]);
        bytes(primitive.attributes[key]).set(src.subarray(sample*4,sample*4+4),i/3*4);
      }
      v.fromBufferAttribute(adjacent.normal, sample);
      v.z = sign * Math.max(.65, Math.abs(v.z) * 1.35);
      v.normalize().toArray(normals, i);
    }
  }
  stitch(primitive.indices, remap);
  updateBounds(gltf.accessors[POSITION], positions);
  updateBounds(gltf.accessors[NORMAL], normals);
  if (cuff) {
    const lining = structuredClone(gltf.materials[primitive.material]);
    lining.name += '_sleeve_lining';
    lining.pbrMetallicRoughness.baseColorFactor = [.84, .79, .75, 1];
    primitive.material = gltf.materials.push(lining) - 1;
  }
}

// The face mixes single triangles with four-way subdivisions. Keep the intervening
// vertices on their original edge to avoid pinholes against a coarser neighbour.
function alignEdges(positions, indices) {
  const edges = [[0, 4, 1, 2, 3], [0, 14, 5, 9, 12], [4, 14, 8, 11, 13]];
  for (let i = 0; i < indices.length;) {
    const start = indices[i];
    if (indices[i + 1] - start === 2) {
      i += 3;
      continue;
    }
    assert.equal(indices[i + 1] - start, 5);
    for (const [a, b, ...middle] of edges) {
      for (let axis = 0; axis < 3; axis++) {
        const from = positions[(start + a) * 3 + axis], to = positions[(start + b) * 3 + axis];
        middle.forEach((k, j) => { positions[(start + k) * 3 + axis] = MathUtils.lerp(from, to, (j + 1) / 4); });
      }
    }
    i += 48;
  }
}

// The cup-side sleeve is already a separate piece. On the other side the
// scan welded the inside of the arm to the waist. Open that seam below the
// shoulder, closing each side independently with the same triangle budget.
function freeSleeve(primitive, body, side) {
  const { index, attributes: { position, skinIndex, skinWeight } } = body.geometry;
  const bone = body.skeleton.bones.map(b => /Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(b.name));
  const channels = [0,1,2,3];
  const armJoint = (i,k) => bone[skinIndex.getComponent(i,k)];
  const shoulder = .525;
  const at = i => new Vector3().fromBufferAttribute(position,i);
  // Weld only for connectivity, retaining the scan's UV coordinates. Track
  // the connected body below the shoulder to exclude the long hair.
  const samples = new Map(), neighbours = new Map();
  const ids = Array.from({length:position.count},(_,i) => {
    if (position.getY(i) >= shoulder) return;
    const key = at(i).toArray().join(',');
    if (!samples.has(key)) {
      samples.set(key,i);
      neighbours.set(i,new Set());
    }
    return samples.get(key);
  });
  for (let k=0;k<index.count;k++) {
    const a = ids[index.getX(k)], b = ids[index.getX(k%3===2?k-2:k+1)];
    if (a === undefined || b === undefined) continue;
    neighbours.get(a).add(b);
    neighbours.get(b).add(a);
  }
  const torso = new Set([ids.find(i=>i!==undefined && position.getY(i)<.05)]);
  for (const i of torso) for (const j of neighbours.get(i)) torso.add(j);
  const sleeve = new Set([...torso].filter(i => position.getZ(i)*side > .056 &&
    channels.reduce((sum,k)=>sum+(armJoint(i,k)?skinWeight.getComponent(i,k):0),0) > .85));

  const seams = [new Map(),new Map()], cut = [];
  for (let k=0;k<index.count;k+=3) {
    const face = [0,1,2].map(n=>ids[index.getX(n+k)]);
    if (!face.every(i=>torso.has(i)) || !face.some(i=>sleeve.has(i)) || face.every(i=>sleeve.has(i))) continue;
    cut.push(k);
    for (let n=0;n<3;n++) {
      const a = face[n], b = face[(n+1)%3];
      if (sleeve.has(a) === sleeve.has(b)) seams[Number(sleeve.has(a))].set(a,b);
    }
  }
  const patches = [];
  const sew = (a,b,c) => patches.push([a,b,c]);
  const [[a,b],[c,d]] = seams.map(edges => {
    const ends = new Set(edges.values());
    const rim = [[...edges.keys()].find(i=>!ends.has(i))];
    while (edges.has(rim.at(-1)) && rim.length<=edges.size) rim.push(edges.get(rim.at(-1)));
    assert.equal(rim.length,edges.size+1);
    let l=0, r=rim.length-1;
    while (l+1<r) {
      const next = position.getY(rim[l+1]) > position.getY(rim[r-1]) ? l+1 : r-1;
      sew(rim[l],rim[next],rim[r]);
      if (next===l+1) l++; else r--;
    }
    return [rim[0],rim.at(-1)];
  });
  assert.equal(cut.length,patches.length+2);
  sew(a,b,c);
  sew(a,c,d);

  // Remove cross-influences on both sides of the cut and fade back to
  // the original shoulder weights above the armpit.
  const weights = bytes(primitive.attributes.WEIGHTS_0);
  const joints = bytes(primitive.attributes.JOINTS_0);
  const hips = body.skeleton.bones.findIndex(b=>b.name.endsWith('C_Hips'));
  assert.ok(hips >= 0);
  ids.forEach((id,i) => {
    if (!torso.has(id)) return;
    const keep = channels.filter(k=>armJoint(i,k)===sleeve.has(id));
    const start = i*4;
    if (!keep.length || !weights[start+keep[0]]) return;
    let waist = keep.find(k=>joints[start+k]===hips);
    for (const k of channels) {
      if (keep.includes(k)) continue;
      const amount = Math.round(weights[start+k] * (1-smooth(position.getY(i),.43,shoulder)));
      if (!amount) continue;
      let destination = keep[0];
      if (!sleeve.has(id) && position.getY(i)>.32 && amount===weights[start+k]) {
        waist ??= k;
        joints[start+waist] = hips;
        destination = waist;
      }
      weights[start+k] -= amount;
      weights[start+destination] += amount;
    }
  });

  // The two rims lie on unrelated texture islands. Reuse spare vertex
  // slots for the lining so its UVs never cross the hair or shoe atlas.
  const used = new Set(index.array);
  const slots = ids.map((_,i)=>i).filter(i=>!used.has(i));
  const copies = new Map();
  const vectors = [primitive.attributes.POSITION,...primitive.targets.map(t=>t.POSITION)].map(j=>vectorAttribute(j));
  const normals = vectorAttribute(primitive.attributes.NORMAL);
  const uv = vectorAttribute(primitive.attributes.TEXCOORD_0,2);
  // Round the new cut around the side of the rib cage and the inner
  // elbow. A flat patch on the welded scan leaves a fin on each piece.
  const contour = new Set(seams.flatMap(rim=>[...rim.keys(),...rim.values()]));
  const profile = new Map([...contour].map(i=>[i,at(i)]));
  for(let pass=0;pass<3;pass++) {
    const moved=new Map();
    for(const rim of seams) for(const [i,j] of rim) {
      for(const [a,b] of [[i,j],[j,i]]) {
        const offset=profile.get(b).clone().sub(profile.get(a));
        offset.y*=.25;
        if(!moved.has(a)) moved.set(a,profile.get(a).clone());
        moved.get(a).addScaledVector(offset,.28);
      }
    }
    for(const [i,p] of moved) profile.set(i,p);
  }
  ids.forEach((id,i)=>{
    if (!torso.has(id)) return;
    const {x,y,z} = profile.get(id)??at(i);
    const jacket = side>0;
    const arm = sleeve.has(id);
    const along = smooth(y,.32,.51);
    const center = jacket ? -.009 : .029;
    const radius = jacket ? .10 : .089;
    const waist = jacket ? .109-.014*along : .136-.053*along;
    const depth = (x-center)/radius;
    const limit = waist*Math.sqrt(Math.max(.32,1-depth*depth));
    const start=jacket ? .28 : .305;
    const blend = smooth(z*side,.060,.085)*smooth(y,start,start+.084)*(1-smooth(y,.465,.527));
    const edge = contour.has(id);
    if (edge) new Vector3(x,y,z).toArray(vectors[0],3*i);
    if (!arm) {
      const wall=Math.min(z*side,Math.max(z*side-.014,limit));
      vectors[0][3*i+2]=MathUtils.lerp(z,side*wall,blend);
      return;
    }
    // The cut crosses the elbow diagonally. Reconstruct the cross-section
    // from the sleeve axis, including the cloth on both sides of the rim.
    const axis = jacket ? .155-(y-.34)*.27 : .151-(y-.405)*.36;
    const width = jacket ? .046 : .037;
    const strength = smooth(y,jacket ? .315 : .386,jacket ? .338 : .408)*(1-smooth(y,.478,.53));
    const radial = new Vector3(x-center,0,z*side-axis);
    if (edge) radial.z = Math.min(-.008,radial.z);
    const weight = strength*(edge ? 1 : 1-smooth(radial.z,-.004,.025));
    if (!weight) return;
    radial.setLength(width);
    vectors[0][3*i]=MathUtils.lerp(x,center+radial.x,weight);
    vectors[0][3*i+2]=MathUtils.lerp(z,side*(axis+radial.z),weight);
    const outward=new Vector3(radial.x,radial.z*.26,side*radial.z).normalize();
    new Vector3().fromArray(normals,i*3).lerp(outward,weight).normalize().toArray(normals,i*3);
  });
  // Blend the side normals across the former imprint of the sleeve.
  ids.forEach((id,i) => {
    if (!torso.has(id) || sleeve.has(id)) return;
    const {x,y,z} = at(i);
    const blend = smooth(z*side,.068,.097) * smooth(y,.295,.325) * (1-smooth(y,.47,shoulder));
    if (!blend) return;
    const dx = x - (side>0 ? -.006 : .035);
    const n = new Vector3(10.4*dx,.14,side).normalize();
    new Vector3().fromArray(normals,i*3).lerp(n,blend).normalize().toArray(normals,i*3);
  });
  function lining(i,part) {
    const key = i+'/'+part;
    if (copies.has(key)) return copies.get(key);
    const j = slots.pop();
    assert.ok(j!==undefined);
    copies.set(key,j);
    for (const v of vectors) v.copyWithin(j*3,i*3,i*3+3);
    for (const v of [weights,joints]) v.copyWithin(j*4,i*4,i*4+4);
    const fabric = side>0 ? (part ? 4692 : 4685) : (part ? 16097 : 11973);
    uv.copyWithin(j*2,fabric*2,fabric*2+2);
    normals.copyWithin(j*3,i*3,i*3+3);
    return j;
  }
  const acc = gltf.accessors[primitive.indices], view = gltf.bufferViews[acc.bufferView];
  assert.equal(acc.componentType,5123);
  const triangles = new Uint16Array(data.buffer,data.byteOffset+view.byteOffset+(acc.byteOffset??0),acc.count);
  patches.forEach((face,k)=>{
    const part = face.every(i=>sleeve.has(i));
    triangles.set(face.map(i=>lining(i,part)),cut[k]);
  });
}

function refineMesh(primitive, person, faceIndices) {
  const layers = [primitive.attributes, ...primitive.targets].map(layer => ({
    position: vectorAttribute(layer.POSITION),
    normal: layer.NORMAL === undefined ? null : vectorAttribute(layer.NORMAL),
    attributes: layer,
  }));
  const [base, ...deltas] = layers;
  const p = new Vector3(), n = new Vector3(), original = new Vector3(), direction = new Vector3();
  const target = new Vector3(), tn = new Vector3();
  for (let i = 0; i < base.position.length; i += 3) {
    original.fromArray(base.position, i);
    direction.fromArray(base.normal, i);
    sculpt(p.copy(original), n.copy(direction), person);
    p.toArray(base.position, i);
    n.toArray(base.normal, i);
    // Morph attributes are offsets. Transform the endpoint and subtract its new base.
    for (const delta of deltas) {
      target.fromArray(delta.position, i).add(original);
      if (delta.normal) tn.fromArray(delta.normal, i).add(direction);
      else tn.copy(direction);
      sculpt(target, tn, person);
      target.sub(p).toArray(delta.position, i);
      if (delta.normal) tn.sub(n).toArray(delta.normal, i);
    }
  }
  if (faceIndices) alignEdges(base.position, faceIndices);
  if (primitive.attributes.COLOR_0 === undefined) primitive.attributes.COLOR_0 = blush(base.position, person);
  for (const { attributes, position, normal } of layers) {
    updateBounds(gltf.accessors[attributes.POSITION], position);
    if (normal) updateBounds(gltf.accessors[attributes.NORMAL], normal);
  }
}

const surfaces = [];
for (const person of people) {
  const { id, name } = person;
  const body = scene.getObjectByName(id + '__5__mesh_0');
  const sleeve = scene.getObjectByName(id + '__6__mesh_0_1').geometry.attributes;
  const reference = await referenceMeshes(loader,process.argv[2],name);
  for (const [i,mesh] of [body,scene.getObjectByName(id+'__6__mesh_0_1')].entries()) {
    const node = gltf.nodes.find(n=>n.name===mesh.name);
    surfaces.push({primitive:gltf.meshes[node.mesh].primitives[0],rest:mesh.geometry.attributes.position,reference:reference[i]});
  }
  completePose(body.skeleton, name);
  addBlink(name);
  const material = gltf.materials[parser.associations.get(body.material).materials];
  material.normalTexture.scale = .16;
  const surface = material.pbrMetallicRoughness;
  surface.metallicFactor = 0;
  surface.roughnessFactor = .86;
  delete surface.metallicRoughnessTexture;
  material.emissiveTexture = surface.baseColorTexture;
  material.emissiveFactor = [.12, .094, .083];
  for (const node of gltf.nodes) {
    if (!node.name?.startsWith(id + '__') || node.mesh === undefined) continue;
    const primitive = gltf.meshes[node.mesh].primitives[0];
    if (/(__mesh_0|_faceField|_eyelidReserve)$/.test(node.name)) {
      if (node.name === body.name) freeSleeve(primitive, body, name === 'xiaolv' ? -1 : 1);
      const face = node.name.endsWith('_faceField');
      refineMesh(primitive, person, face ? scene.getObjectByName(node.name).geometry.index.array : null);
      if (name === 'xiaoran' && node.name.endsWith('_eyelidReserve')) repairLid(primitive.attributes.COLOR_0);
    } else if (/__mesh_0_[23]$/.test(node.name)) {
      const cuff = node.name.endsWith('_3');
      const panel = surfaces.at(cuff ? -1 : -2);
      roundLining(primitive, cuff ? sleeve : body.geometry.attributes, cuff, panel.primitive.attributes);
    } else if (/_foot_|_pocket_|_hem_piping/.test(node.name)) {
      // The scan already includes the diagonal pockets, hem and tied sneakers.
      delete node.mesh;
      delete node.skin;
    }
  }
}

const buffers = surfaceDetail(gltf,chunks,surfaces);
const json = Buffer.from(JSON.stringify(gltf));
const padding = Buffer.alloc((4 - json.length % 4) % 4, 32);
const header = Buffer.from(input.subarray(0, 20));
const bin = Buffer.from(input.subarray(20 + input.readUInt32LE(12), 28 + input.readUInt32LE(12)));
header.writeUInt32LE(json.length + padding.length, 12);
bin.writeUInt32LE(gltf.buffers[0].byteLength, 0);
header.writeUInt32LE(28 + json.length + padding.length + gltf.buffers[0].byteLength, 8);
writeFileSync(new URL('../public/models/cottage-home.glb', import.meta.url), Buffer.concat([header, json, padding, bin, ...buffers]));
