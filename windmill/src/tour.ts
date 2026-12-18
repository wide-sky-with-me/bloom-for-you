import { CatmullRomCurve3, MathUtils, Vector3, type Vector3Tuple } from 'three';

export interface Pose {
  eye: Vector3;
  aim: Vector3;
}

type Frame = [eye: Vector3Tuple, aim: Vector3Tuple];

// Equal intervals let the eye and the point of interest reach each landmark together.
const secondsPerFrame = 6;
const stops = [
  {
    id: 'panorama', label: '海湾全景',
    frames: [
      [[-40, 14, 46], [-15, 5.5, 28]],
      [[-41, 17, 46], [-14, 4, 22]],
      [[-36, 14, 44], [-19, 4, 23]],
    ],
  },
  {
    id: 'windmill', label: '风车麦田',
    frames: [
      [[-29, 11, 50], [-21, 5.7, 24]],
      [[-12, 10.5, 47], [-23, 5.8, 24]],
      [[-10, 13, 28], [-16, 3, 15]],
    ],
  },
  {
    id: 'plaza', label: '喷泉石桥',
    frames: [
      [[-5, 10, 16], [-1.5, 2, -2]],
      [[5, 8, 9], [-3, 2, -5]],
      [[19, 16, 6], [12, 2, -6]],
    ],
  },
  {
    id: 'sakura', label: '樱花水榭',
    frames: [
      [[36, 12, 11], [45, 2, -3]],
      [[49, 8, 9], [46, 2, -4]],
      [[59, 12, 18], [42, 3, 11]],
    ],
  },
  {
    id: 'harbor', label: '灯塔帆影',
    frames: [
      [[64, 14, 40], [42, 4.8, 20]],
      [[42, 12, 52], [39.5, 5, 22]],
      [[27, 22, 60], [21, 3, 12]],
    ],
  },
] satisfies { id: string; label: string; frames: Frame[] }[];

let frameCount = 0;
export const chapters = stops.map(({ id, label, frames }) => {
  const time = frameCount * secondsPerFrame;
  frameCount += frames.length;
  return { id, label, time };
});
const frames = stops.flatMap(stop => stop.frames);
frames.push([[5, 56, 109], [0, 0, 5]]);
export const duration = (frames.length - 1) * secondsPerFrame;
const eyes = new CatmullRomCurve3(frames.map(([eye]) => new Vector3(...eye)));
const aims = new CatmullRomCurve3(frames.map(([, aim]) => new Vector3(...aim)));

export function chapterAt(time: number) {
  return chapters.reduce((current, chapter) => time >= chapter.time ? chapter : current);
}

export function fieldOfView(aspect: number) {
  return MathUtils.lerp(65, 47, MathUtils.smoothstep(aspect, .5, 1.35));
}

export function overviewDistance(aspect: number) {
  const halfAngle = MathUtils.degToRad(fieldOfView(aspect) / 2);
  return Math.min(310, 79 / (aspect * Math.tan(halfAngle)));
}

export function sampleRoute(time: number, aspect = 1.6): Pose {
  const t = MathUtils.clamp(time / duration, 0, 1);
  const eye = eyes.getPoint(t);
  const aim = aims.getPoint(t);
  // Keep the mill in frame on phones, where the horizontal field of view is much smaller.
  const portrait = 1 - MathUtils.smoothstep(aspect, 0.55, 1.35);
  aim.lerp(new Vector3(-21.5, 5, 23), portrait * (1 - MathUtils.smoothstep(time, 6, 18)));
  const pullback = MathUtils.smoothstep(time, duration - 2 * secondsPerFrame, duration);
  const distance = eye.distanceTo(aim);
  eye.sub(aim).setLength(MathUtils.lerp(distance, Math.max(distance, overviewDistance(aspect)), pullback)).add(aim);
  return { eye, aim };
}

export const viewpoints = [
  { id: 'aerial', label: '全岛俯瞰', eye: [2, 93, 92], aim: [0, 0, 4] },
  { id: 'wisteria', label: '紫藤花廊', eye: [4.92, 2.09, 35.83], aim: [7.26, 1.97, 41.83] },
  { id: 'lagoon', label: '西湾凉亭', eye: [-53, 8, 18], aim: [-45, 1.8, 5] },
  { id: 'hall', label: '北岸市政厅', eye: [-4, 8, -7], aim: [-10, 4, -21] },
  { id: 'market', label: '河畔集市', eye: [6, 6, 4], aim: [10, 2, -4] },
] satisfies { id: string; label: string; eye: Vector3Tuple; aim: Vector3Tuple }[];

export const cottage: Vector3Tuple = [5, 1.66, 32];
export const picnicCenter: Vector3Tuple = [19, 1.4, 30];
export const pierCenter: Vector3Tuple = [8, .54, 50];

// The floor under the couple is the common origin for scenery, blocking and framing.
export const outings = [
  { id: 'home', label: '我们家', center: cottage, indoor: true, offset: [.38, 2.65, 9.66], focus: 1.5, width: 9.25 },
  { id: 'tea', label: '午后三点半', center: cottage, indoor: true, offset: [.28, 1.45, 4.1], focus: .98, width: 3.85 },
  { id: 'garden', label: '小花园', center: [5, 1.17, 36.35], indoor: false, offset: [.66, 1.36, 6.33], focus: 1.23, width: 5.2 },
  { id: 'picnic', label: '樱花野餐', center: picnicCenter, indoor: false, offset: [1.3, 2.55, 4.9], focus: .82, width: 4.7 },
  { id: 'pier', label: '海边栈桥', center: pierCenter, indoor: false, offset: [-.58, 1.61, -5.16], focus: .98, width: 4.4 },
] as const satisfies ReadonlyArray<{
  id: string; label: string; center: Vector3Tuple; indoor: boolean; offset: Vector3Tuple;
  focus: number; width: number;
}>;
export type Outing = typeof outings[number];

export function outingPose(place: Outing, aspect: number, celebrating = false): Pose {
  if (celebrating && place.id === 'garden') {
    const aim = new Vector3(5, 1.92, 38.12);
    const distance = Math.max(6.45, 3.21 / (aspect * Math.tan(MathUtils.degToRad(fieldOfView(aspect)/2))));
    const eye = new Vector3(.03,.154,1).setLength(distance).add(aim);
    return {eye, aim};
  }
  const aim = new Vector3(...place.center);
  const eye = aim.clone().add(new Vector3(...place.offset));
  aim.y += place.focus;
  if (place.indoor) aim.z += .28;
  const halfAngle = MathUtils.degToRad(fieldOfView(aspect) / 2);
  const distance = place.width / (2 * aspect * Math.tan(halfAngle));
  eye.sub(aim).clampLength(distance, 310).add(aim);
  return { eye, aim };
}

export function walkEyeOffset(aspect:number,seaside:boolean) {
  const back=seaside ? -1 : 1;
  const narrow=aspect<.75;
  return new Vector3(1.08*back, narrow && !seaside ? 1.65 : 2.58, (narrow ? 5.6 : 5.16)*back);
}
