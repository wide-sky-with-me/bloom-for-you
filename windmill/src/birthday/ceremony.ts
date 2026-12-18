import { MathUtils } from 'three';
import type { Acting } from '../world/expression';

export const arrivalTime = 8.8;

// One clock for the two rigs, present, candle flames and camera. A replay
// at the pier resets only the finale, never the gift or the walk to the cake.
export function birthdayFrame(age: number, finale: number, still: boolean) {
  const t = still ? arrivalTime : age;
  const ramp = (a:number,b:number) => MathUtils.smoothstep(t,a,b);
  const sky = ramp(6.18,arrivalTime);
  const pier = still ? Number(finale>=0) : MathUtils.smoothstep(finale,0,1.66);
  const hug = still ? pier : MathUtils.smoothstep(finale,1.82,3.18);
  let action: Acting['action']='surprise';
  if (t>=1.52) action='gift';
  if (t>=3.45) action='wish';
  if (t>=5.12) action='blow';
  if (sky>.68) action='reunion';
  if (hug>.48) action='hug';
  return {
    age:t, action, sky, pier, hug, still, portrait:t>=.63 && t<3.67,
    approach:ramp(.27,1.68), cover:ramp(.22,.9)*(1-ramp(1.72,2.53)),
    reveal:ramp(1.23,2.44), prayer:ramp(2.93,3.93)*(1-ramp(5.05,5.77)),
    turn:ramp(2.94,4.18), blow:ramp(5.04,5.58)*(1-ramp(6.14,6.86)),
    lift:ramp(5.44,6.9),
    finale,
  };
}
export type BirthdayFrame = ReturnType<typeof birthdayFrame>;
