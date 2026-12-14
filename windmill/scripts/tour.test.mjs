import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { chapters, chapterAt, duration, fieldOfView, sampleRoute } from '../src/tour.ts';

test('chapters and scrubbing use the same camera timeline', () => {
  assert.deepEqual(chapters.map(chapter => chapter.id), ['panorama', 'windmill', 'plaza', 'sakura', 'harbor']);
  assert.equal(chapters[0].time, 0);
  for (const [i, chapter] of chapters.entries()) {
    assert.equal(chapterAt(chapter.time), chapter);
    if (i) assert.equal(chapterAt(chapter.time - .01), chapters[i - 1]);
  }
  assert.deepEqual(sampleRoute(-1), sampleRoute(0));
  assert.deepEqual(sampleRoute(duration + 1), sampleRoute(duration));
  assert.equal(chapterAt(duration), chapters.at(-1));
});

for (const [width, height] of [[1360, 820], [390, 844]]) {
  test(`camera stays above ground and clears the landmark tops at ${width}×${height}`, () => {
    const aspect = width / height;
    const camera = new PerspectiveCamera(fieldOfView(aspect), aspect, .25, 2300);
    function project(time, x, y, z) {
      const { eye, aim } = sampleRoute(time, aspect);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      return new Vector3(x, y, z).project(camera);
    }
    let previous = sampleRoute(0, aspect);
    for (let frame = 1; frame <= duration * 30; frame++) {
      const pose = sampleRoute(frame / 30, aspect);
      assert.ok(pose.eye.y > 5 && pose.eye.y > pose.aim.y);
      assert.ok(pose.eye.distanceTo(pose.aim) > 5);
      assert.ok(pose.eye.distanceTo(previous.eye) < 1.5);
      assert.ok(pose.aim.distanceTo(previous.aim) < .65);
      previous = pose;
    }
    for (const [id, x, z] of [['windmill', -23, 24.5], ['harbor', 39.5, 22.8]]) {
      const start = chapters.find(chapter => chapter.id === id).time;
      for (const time of [start, start + 6]) {
        const tip = project(time, x, 12.8, z);
        assert.ok(Math.abs(tip.x) < .95 && tip.y < .76 && tip.y > 0, id);
      }
    }
    for (const x of [-63, 65]) {
      const point = project(duration, x, 0, 0);
      assert.ok(Math.abs(point.x) < .95, 'both ends of the island fit the closing shot');
    }
  });
}
