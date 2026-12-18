import { Quaternion, Vector3, type Camera, type DirectionalLight, type Object3D } from 'three';

// An idle close-up still animates hair, fingers and leaves. Keep drawing those
// every frame, but reuse the sun's depth pass for up to 20 ms between samples.
export function shadowRefresh(sun: DirectionalLight, actors: Object3D[]) {
  const casters = [sun, sun.target, ...actors];
  const positions = casters.map(() => new Vector3());
  const eye = new Vector3(), facing = new Quaternion();
  let zoom = 0, last = -Infinity;
  return (now: number, camera: Camera | null) => {
    if (!camera) {
      last = -Infinity;
      return false;
    }
    if (now - last < 20 && zoom === sun.shadow.camera.zoom &&
        eye.distanceToSquared(camera.position) < .0001 &&
        Math.abs(facing.dot(camera.quaternion)) > .999999 &&
        casters.every((part,i) => positions[i].distanceToSquared(part.position) < .000001)) {
      return false;
    }
    last = now;
    zoom = sun.shadow.camera.zoom;
    eye.copy(camera.position);
    facing.copy(camera.quaternion);
    casters.forEach((part,i) => positions[i].copy(part.position));
    return true;
  };
}
