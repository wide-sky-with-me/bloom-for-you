import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

function loadCottage() {
  const data = readFileSync(new URL('../public/models/cottage.glb', import.meta.url));
  assert.equal(data.toString('ascii', 0, 4), 'glTF');
  assert.equal(data.readUInt32LE(8), data.length);
  return JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
}

test('the textured shell fits the existing porch and covers the interior at the ridge', () => {
  const { meshes, accessors, materials, images } = loadCottage();
  const geometry = meshes.flatMap(m => m.primitives);
  const boxes = geometry.map(p => accessors[p.attributes.POSITION]);
  assert.ok(boxes.every(b => b.min[0] > -4.6 && b.max[0] < 4.6 && b.max[2] < 3.61));
  const roof = geometry.find(p => materials[p.material].name === 'Slate');
  const { min, max } = accessors[roof.attributes.POSITION];
  assert.ok(min[0] < -3.9 && max[0] > 3.9 && max[1] > 4.2);
  assert.ok(min[2] < -2.8 && max[2] > 3.10);
  for (const name of ['Cedar', 'Limewash', 'Slate']) {
    const surface = geometry.find(p => materials[p.material].name === name);
    assert.ok('TEXCOORD_0' in surface.attributes && 'COLOR_0' in surface.attributes);
    assert.ok(materials[surface.material].pbrMetallicRoughness.baseColorTexture);
  }
  assert.ok(images.every(i => Number.isInteger(i.bufferView)));
});

test('porch lights fade independently of window glass and return to their daytime state', async () => {
  const { createCottage } = await import('../src/world/cottage.ts');
  const { Group, Mesh, MeshStandardMaterial } = await import('three');
  const model = new Group();
  for (const {name} of loadCottage().materials) {
    const material = new MeshStandardMaterial({ name });
    const part = new Mesh(undefined, material);
    part.name = name;
    model.add(part);
  }
  const { facade, update } = createCottage(model);
  const brightness = name => {
    const m = facade.getObjectByName(name).material;
    return m.emissive.r * m.emissiveIntensity;
  };
  update(0);
  const daylight = brightness('Starlight');
  update(.5);
  const dusk = brightness('Starlight');
  update(1);
  const night = brightness('Starlight');
  assert.ok(daylight < dusk && dusk < night && night < brightness('Honey'));
  assert.equal(brightness('Slate'), 0);
  update(0);
  assert.equal(brightness('Starlight'), daylight);
});

test('the side rooms have light and the hanging stems stop above the wooden deck', () => {
  const { meshes, accessors } = loadCottage();
  const bounds = name => accessors[meshes.find(m => m.name === name).primitives[0].attributes.POSITION];
  assert.ok(bounds('Starlight').min[0] < -3.72 && bounds('Starlight').max[0] > 3.72);
  assert.ok(bounds('Petals').min[1] > 0);
});
