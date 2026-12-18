import { byId } from '../interface';
import { GestureLatch, type Wish } from './rules';

export type HandPoint = {x: number; y: number};
type Recognition = {ready: true} | {failed: true} | {
  position: HandPoint | null; label: string; score: number;
};

export function handCamera(onWish: (wish: Wish, point: HandPoint) => void,
                           onHand: (point: HandPoint | null) => void) {
  const trigger = byId('use-camera');
  const status = byId('camera-state');
  const mirror = byId<HTMLVideoElement>('mirror');
  const privacy = status.textContent;
  let session: AbortController | undefined;

  function stop(message = privacy) {
    session?.abort();
    session = undefined;
    mirror.srcObject = null;
    mirror.hidden = true;
    onHand(null);
    trigger.setAttribute('aria-pressed','false');
    trigger.querySelector('span')!.textContent = '开启手势';
    status.textContent = message;
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext)
      return stop('摄像头需要 HTTPS 或 localhost，仍可点按许愿');
    session = new AbortController();
    const {signal} = session;
    trigger.querySelector('span')!.textContent = '取消开启';
    trigger.setAttribute('aria-pressed','true');
    status.textContent = '请允许使用摄像头';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode:'user', width:{ideal:480}, height:{ideal:360}}, audio:false,
      });
    } catch (error) {
      if (!signal.aborted) stop(error instanceof DOMException && error.name === 'NotAllowedError'
        ? '未获摄像头权限，仍可点按许愿' : '摄像头不可用，仍可点按许愿');
      return;
    }
    const release = () => stream.getTracks().forEach(track => track.stop());
    if (signal.aborted) return release();
    signal.addEventListener('abort', release, {once:true});
    stream.getVideoTracks()[0].addEventListener('ended', () => stop('摄像头已断开，可点按许愿'), {signal});
    function failed() {
      if (!signal.aborted) stop('手势识别暂不可用，可重试或点按许愿');
    }
    try {
      mirror.srcObject = stream;
      await mirror.play();
      if (signal.aborted) return;
      mirror.hidden = false;
      trigger.querySelector('span')!.textContent = '关闭摄像头';
      status.textContent = '正在加载手势模型…';
      const worker = new Worker(new URL('./hand.worker.ts', import.meta.url), {type:'module'});
      const latch = new GestureLatch();
      let timer = window.setTimeout(failed, 60000);
      signal.addEventListener('abort', () => {
        worker.terminate();
        clearTimeout(timer);
      }, {once:true});
      // Request the next frame only when the worker has released the previous bitmap.
      async function sample() {
        if (signal.aborted) return;
        try {
          const bitmap = await createImageBitmap(mirror);
          if (signal.aborted) return bitmap.close();
          worker.postMessage(bitmap, [bitmap]);
          timer = window.setTimeout(failed, 8000);
        } catch { failed(); }
      }
      worker.onerror = failed;
      worker.onmessage = ({data}: MessageEvent<Recognition>) => {
        if (signal.aborted) return;
        if ('failed' in data) return failed();
        clearTimeout(timer);
        if ('ready' in data) status.textContent = '举起一只手，稍作停留';
        else {
          onHand(data.position);
          const wish = latch.read(data.label, data.score, performance.now());
          if (wish && data.position) onWish(wish, data.position);
        }
        if (!signal.aborted) timer = window.setTimeout(sample, 65);
      };
      worker.postMessage(new URL('./gestures/gesture_recognizer.task', document.baseURI).href);
    } catch { failed(); }
  }
  trigger.onclick = () => session ? stop() : void start();
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session) stop('已暂停摄像头，重新开启后可继续');
  });
  return {stop};
}
