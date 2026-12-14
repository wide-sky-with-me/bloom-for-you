import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { fieldOfView, outings, outingPose } from '../src/tour.ts';

test('the cottage embeds both residents, their gestures and the original tea scene', () => {
  const bytes = readFileSync(new URL('../public/models/cottage-home.glb', import.meta.url));
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  assert.ok(gltf.images.every(image => !image.uri));
  for (const name of ['actor01__Placement', 'actor02__Placement', '小屋', '下午茶', 'actor01__57__手拉坯茶杯',
    '左侧双人木扶手沙发', 'Enamel kitchen']) {
    assert.ok(gltf.nodes.some(node => node.name === name), name);
  }
  const clips = new Set(gltf.animations.map(clip => clip.name));
  assert.ok(clips.has('Afternoon_Tea_Master'));
  for (const person of ['xiaoran', 'xiaolv']) {
    for (const gesture of ['Idle', 'Wave', 'Dance_Sway']) assert.ok(clips.has(person + '_' + gesture));
  }
});

for (const aspect of [1360 / 820, 390 / 844, 844 / 390]) {
  test('both residents fit the camera at aspect ' + aspect.toFixed(2), () => {
    const camera = new PerspectiveCamera(fieldOfView(aspect), aspect, .25, 2300);
    for (const place of outings) {
      const { eye, aim } = outingPose(place, aspect);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      const [x, y, z] = place.center;
      for (const side of [-1, 1]) {
        for (const height of [0, 1.55]) {
          const p = new Vector3(x + side * (place.indoor ? 1.42 : 1.05), y + height, z).project(camera);
          assert.ok(Math.abs(p.x) < .95 && Math.abs(p.y) < .74 && p.z < 1, place.id);
        }
      }
    }
  });
}
