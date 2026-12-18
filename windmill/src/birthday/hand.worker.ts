/// <reference types="vite/client" />
import { GestureRecognizer } from '@mediapipe/tasks-vision';
import wasmLoader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';

const absolute = (path: string) => new URL(path, self.location.href).href;
// The vision SDK also schedules a metrics POST. This dedicated worker only
// needs to read the locally hosted model and WebAssembly.
const localFetch = self.fetch.bind(self);
self.fetch = (input, options) => {
  const request = new Request(input, options);
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin)
    return Promise.reject(new TypeError('Hand recognition only reads local assets'));
  return localFetch(request, {redirect:'error'});
};
let recognizer: GestureRecognizer;

self.onmessage = async ({ data }: MessageEvent<string | ImageBitmap>) => {
  try {
    if (typeof data === 'string') {
      recognizer = await GestureRecognizer.createFromOptions({
        wasmLoaderPath: absolute(wasmLoader), wasmBinaryPath: absolute(wasmBinary),
      }, {
        baseOptions: { modelAssetPath: data, delegate: 'CPU' },
        runningMode: 'VIDEO', numHands: 1,
      });
      self.postMessage({ ready: true });
      return;
    }
    const result = recognizer.recognizeForVideo(data, performance.now());
    const top = result.gestures[0]?.[0];
    const palm = result.landmarks[0]?.[9];
    self.postMessage({ label: top?.categoryName ?? '', score: top?.score ?? 0,
      position: palm ? {x: 1-palm.x, y: palm.y} : null });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    if (typeof data !== 'string') data.close();
  }
};
