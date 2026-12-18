import { MathUtils, PerspectiveCamera, Spherical, Vector2, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { chapterAt, chapters, duration, outingPose, outings, overviewDistance, sampleRoute, walkEyeOffset, viewpoints, type Outing, type Pose } from './tour';
import { setIcon } from './icons';
import { pace } from './sim/walk';

const twoDigits = (value: number) => String(Math.floor(value)).padStart(2, '0');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

type Motion =
  | { type: 'route'; playing: boolean }
  | { type: 'free' }
  | { type: 'orbit' }
  | { type: 'follow'; position: Vector3 }
  | { type: 'walk'; focus: Vector3 }
  | { type: 'outing'; place: Outing }
  | { type: 'view'; view: typeof viewpoints[number] };

export function createNavigation(
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  onDestination: (id: string, source: 'user' | 'playback') => void,
  celebrating: () => boolean,
) {
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 2;
  controls.maxDistance = 310;
  controls.minPolarAngle = MathUtils.degToRad(7);
  controls.maxPolarAngle = MathUtils.degToRad(86);
  controls.screenSpacePanning = false;
  controls.autoRotateSpeed = 0.8;
  controls.maxTargetRadius = 82;

  const play = document.querySelector<HTMLButtonElement>('#play')!;
  const orbit = document.querySelector<HTMLButtonElement>('#orbit')!;
  const time = document.querySelector<HTMLInputElement>('#time')!;
  const stamp = document.querySelector<HTMLOutputElement>('#stamp')!;
  const label = document.querySelector<HTMLElement>('#label')!;
  const links = new Map<HTMLButtonElement, string>();
  const keys = new Set<string>();
  const pad = new Vector2();
  let rise = 0;
  let motion: Motion = { type: 'route', playing: false };
  let seconds = 0;
  let glide: { start: Pose; elapsed: number } | null = null;
  let framing: { start: Spherical; end: Spherical; progress: number } | undefined;
  let walkingView: Vector3 | undefined;
  time.max = String(duration);

  function syncTimeline() {
    const chapter = chapterAt(seconds);
    const view = motion.type === 'view' ? motion.view : chapter;
    if (motion.type === 'outing') {
      label.textContent = '';
      for (const button of links.keys()) button.setAttribute('aria-pressed', 'false');
    } else if ((motion.type === 'route' || motion.type === 'view') && label.textContent !== view.label) {
      label.textContent = view.label;
      for (const [button, id] of links) button.setAttribute('aria-pressed', String(view.id === id));
    }
    time.valueAsNumber = seconds;
    time.style.setProperty('--progress', (seconds / duration * 100) + '%');
    const value = twoDigits(seconds / 60) + ':' + twoDigits(seconds % 60);
    if (stamp.value !== value || !time.hasAttribute('aria-valuetext')) {
      stamp.value = value;
      time.setAttribute('aria-valuetext', chapter.label + ' ' + value);
    }
  }

  function change(next: Motion, animate = false) {
    const wasPlaying = motion.type === 'route' && motion.playing;
    if (motion.type === 'walk' || next.type === 'walk') {
      framing = walkingView = undefined;
      const walking = next.type === 'walk';
      controls.enablePan = !walking;
      controls.minDistance = walking ? 2.35 : 2;
      controls.maxDistance = walking ? 26 : 310;
      controls.maxPolarAngle = MathUtils.degToRad(walking ? 83 : 86);
      release();
    }
    motion = next;
    const playing = motion.type === 'route' && motion.playing;
    controls.autoRotate = motion.type === 'orbit';
    orbit.setAttribute('aria-pressed', String(controls.autoRotate));
    if (playing !== wasPlaying) {
      setIcon(play.querySelector('i')!, playing ? 'pause' : 'play');
      play.querySelector('span')!.textContent = playing ? '暂停' : '漫游';
      play.setAttribute('aria-pressed', String(playing));
    }
    glide = null;
    if (animate && !reducedMotion.matches) {
      glide = { start: { eye: camera.position.clone(), aim: controls.target.clone() }, elapsed: 0 };
    }
    syncTimeline();
  }

  function takeOver() {
    framing = undefined;
    if (motion.type !== 'free' && motion.type !== 'walk') change({ type: 'free' });
  }
  controls.addEventListener('start', takeOver);

  function seek(value: number, animate: boolean, playing = false) {
    seconds = MathUtils.clamp(value, 0, duration);
    change({ type: 'route', playing }, animate);
    onDestination(chapterAt(seconds).id, 'user');
  }

  function goTo(id: string, instant = false) {
    const place = outings.find(place => place.id === id);
    if (place) {
      change({ type: 'outing', place }, !instant);
      onDestination(place.id, 'user');
      return;
    }
    const view = viewpoints.find(place => place.id === id);
    if (view) {
      change({ type: 'view', view }, !instant);
      onDestination(view.id, 'user');
      return;
    }
    const chapter = chapters.find(place => place.id === id) ?? chapters[0];
    seek(chapter.time, !instant, motion.type === 'route' && motion.playing);
  }

  function follow(position: Vector3, instant: boolean) {
    label.textContent = '跟随居民';
    change({ type: 'follow', position }, !instant);
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-place]')) {
    button.onclick = () => goTo(button.dataset.place!);
  }
  document.querySelector<HTMLButtonElement>('#explore')!.onclick = () => seek(0, true, true);

  for (const selector of ['#chapters', '#landmarks', '#views']) {
    const parent = document.querySelector(selector)!;
    for (const place of selector === '#views' ? viewpoints : chapters) {
      const button = document.createElement('button');
      button.textContent = place.label;
      button.onclick = () => goTo(place.id);
      parent.append(button);
      links.set(button, place.id);
    }
  }
  play.onclick = () => {
    if (motion.type === 'route' && motion.playing) {
      change({ type: 'route', playing: false });
    } else {
      const restart = seconds >= duration;
      seek(restart ? 0 : seconds, restart || motion.type !== 'route', true);
    }
  };
  time.oninput = () => seek(time.valueAsNumber, false);
  orbit.onclick = () => change({ type: controls.autoRotate ? 'free' : 'orbit' });
  document.querySelector<HTMLButtonElement>('#home')!.onclick = () => seek(0, true);

  const stick = document.querySelector<HTMLElement>('#pad')!;
  const handle = stick.querySelector('span')!;
  const movePad = (event: PointerEvent) => {
    if (!stick.hasPointerCapture(event.pointerId)) return;
    const box = stick.getBoundingClientRect();
    const radius = (box.width - handle.offsetWidth) / 2;
    pad.set(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
    pad.divideScalar(radius).clampLength(0, 1);
    handle.style.transform = `translate(${pad.x * radius}px, ${pad.y * radius}px)`;
  };
  stick.onpointerdown = event => {
    stick.setPointerCapture(event.pointerId);
    movePad(event);
  };
  stick.onpointermove = movePad;
  function releasePad() {
    handle.style.transform = '';
    pad.set(0, 0);
  }
  stick.onlostpointercapture = releasePad;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-height]')) {
    const direction = Number(button.dataset.height);
    button.onpointerdown = event => {
      button.setPointerCapture(event.pointerId);
      rise = direction;
    };
    button.onlostpointercapture = () => { rise = 0; };
    button.onclick = () => {
      takeOver();
      elevate(direction * 1.4);
    };
  }

  function release() {
    keys.clear();
    releasePad();
    rise = 0;
  }
  window.addEventListener('blur', release);
  window.addEventListener('keyup', event => keys.delete(event.code));
  function keydown(event: KeyboardEvent) {
    if (!['KeyA', 'KeyD', 'KeyS', 'KeyW', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft',
      'KeyE', 'KeyQ', 'ShiftLeft', 'ShiftRight'].includes(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  }

  function elevate(dy: number) {
    camera.position.y = MathUtils.clamp(camera.position.y + dy, controls.target.y + 1, controls.maxDistance);
  }

  const direction = new Vector3();
  const shift = new Vector3();
  const pressed = (...codes: string[]) => Number(codes.some(code => keys.has(code)));
  function movement() {
    const x = pad.x + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft');
    const z = pad.y + pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp');
    direction.subVectors(camera.position, controls.target).setY(0).normalize();
    return shift.set(direction.z * x + direction.x * z, 0, direction.z * z - direction.x * x).clampLength(0, 1);
  }
  function beginWalk(focus: Vector3, seaside: boolean) {
    change({ type: 'walk', focus });
    controls.target.copy(focus);
    camera.position.copy(walkEyeOffset(camera.aspect,seaside)).add(focus);
    controls.update();
  }
  function framePair(kind?: 'hug' | 'sunset' | 'hold', yaw = 0) {
    if (motion.type !== 'walk') return;
    const current = camera.position.clone().sub(controls.target);
    if (kind) walkingView ??= current.clone();
    if (!walkingView) return;
    const offset = walkingView.clone();
    const narrow = camera.aspect < .75;
    if (kind === 'sunset') offset.set(1.05,.42,-3.6).multiplyScalar(narrow ? 1.08 : 1);
    if (kind === 'hug') {
      offset.set(-Math.cos(yaw),.22,Math.sin(yaw));
      if (offset.dot(current) < 0) offset.negate().setY(.22);
      offset.multiplyScalar(narrow ? 2.65 : 2.85);
    }
    if (kind === 'hold') offset.setLength(narrow ? 4.8 : 3.85);
    if (!kind) walkingView = undefined;
    controls.minDistance = 1.85;
    controls.maxPolarAngle = MathUtils.degToRad(88);
    const start = new Spherical().setFromVector3(current), end = new Spherical().setFromVector3(offset);
    const angle = end.theta - start.theta;
    end.theta = start.theta + Math.atan2(Math.sin(angle),Math.cos(angle));
    framing = { start, end, progress: reducedMotion.matches ? 1 : 0 };
  }
  function walkInput() {
    return movement().multiplyScalar(pressed('ShiftLeft', 'ShiftRight') ? pace.run : pace.walk);
  }
  function move(dt: number) {
    movement();
    const y = rise + pressed('KeyE') - pressed('KeyQ');
    if (!shift.lengthSq() && !y) return;
    takeOver();
    const speed = pressed('ShiftLeft', 'ShiftRight') ? 24 : Math.min(9, controls.getDistance() * .5);
    shift.multiplyScalar(speed * dt);
    shift.add(controls.target).clampLength(0, controls.maxTargetRadius).sub(controls.target);
    controls.target.add(shift);
    camera.position.add(shift);
    if (y) elevate(y * speed * dt);
  }

  function update(dt: number, indoors = false) {
    if (!indoors && motion.type !== 'walk') move(Math.min(dt, .1));
    let pose: Pose | undefined;
    switch (motion.type) {
      case 'walk':
        shift.subVectors(motion.focus, controls.target);
        camera.position.add(shift);
        controls.target.copy(motion.focus);
        if (framing) {
          const {start,end} = framing;
          framing.progress = Math.min(1,framing.progress + Math.min(dt,.1)/.88);
          const t = MathUtils.smoothstep(framing.progress,0,1);
          camera.position.setFromSphericalCoords(MathUtils.lerp(start.radius,end.radius,t),
            MathUtils.lerp(start.phi,end.phi,t), MathUtils.lerp(start.theta,end.theta,t)).add(motion.focus);
          if (t === 1) {
            framing = undefined;
            if (!walkingView) {
              controls.minDistance = 2.35;
              controls.maxPolarAngle = MathUtils.degToRad(83);
            }
          }
        }
        break;
      case 'route':
        if (motion.playing && !glide) {
          const previous = chapterAt(seconds);
          seconds = Math.min(seconds + dt, duration);
          const current = chapterAt(seconds);
          if (previous !== current) onDestination(current.id, 'playback');
          if (seconds === duration) change({ type: 'route', playing: false });
          syncTimeline();
        }
        pose = sampleRoute(seconds, camera.aspect);
        break;
      case 'view':
        pose = { eye: new Vector3(...motion.view.eye), aim: new Vector3(...motion.view.aim) };
        if (motion.view.id === 'aerial') {
          pose.eye.sub(pose.aim).clampLength(overviewDistance(camera.aspect), controls.maxDistance).add(pose.aim);
        }
        break;
      case 'outing':
        pose = outingPose(motion.place, camera.aspect, celebrating());
        break;
      case 'follow':
        pose = {
          eye: new Vector3(-4, 6, 9).add(motion.position),
          aim: new Vector3(0, .8, 0).add(motion.position),
        };
        break;
    }
    if (pose) {
      if (glide) {
        glide.elapsed += dt;
        const k = MathUtils.smoothstep(glide.elapsed, 0, 1.25);
        const lift = Math.min(14, pose.eye.distanceTo(glide.start.eye) * .32);
        pose.eye.lerp(glide.start.eye, 1 - k);
        pose.eye.y += Math.sin(k * Math.PI) * lift;
        pose.aim.lerp(glide.start.aim, 1 - k);
        if (k === 1) glide = null;
      }
      camera.position.copy(pose.eye);
      controls.target.copy(pose.aim);
    }
    controls.update(dt);
    camera.updateMatrixWorld();
  }
  return { goTo, follow, takeOver, update, keydown, release, beginWalk, walkInput, framePair };
}
