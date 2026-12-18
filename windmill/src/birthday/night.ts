import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { WaterUniforms } from '../shaders/hd2dShaders';
import { byId } from '../interface';
import { handCamera, type HandPoint } from './camera';
import { constellationCanvas } from './stars';
import type { Wish } from './rules';
import { arrivalTime, birthdayFrame, type BirthdayFrame } from './ceremony';

const effects = {
  bloom: {name:'星花绽放', rgb:[.32,.86,.52]},
  meteor: {name:'流星划过海湾', rgb:[.39,.68,1.24]},
  heart: {name:'一颗心送给你', rgb:[1,.22,.36]},
};

export function birthdayNight(water: WaterUniforms) {
  const dialog = byId<HTMLDialogElement>('star-night');
  const canvas = byId<HTMLCanvasElement>('constellations');
  const wishes = byId('wishes'), hint = byId('wish-hint');
  const greeting = byId('greeting'), letter = byId('love-letter');
  const read = byId('read-letter'), close = byId('leave-sky');
  const skipGift=byId('skip-gift');
  let performanceFrame: BirthdayFrame | undefined;
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-wish]'));
  const stars = Array.from(byId('wish-stars').children);
  const collected = new Set<Wish>();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const view = new PerspectiveCamera(47,1,.2,2300);
  const ray = new Vector3(), eye = new Vector3(), end = new Vector3(8,1.54,51.54);
  const look = new Vector3();
  const reflection = water.uWish.value;
  let field: ReturnType<typeof constellationCanvas> | undefined;
  let started = 0, finale = Infinity, flash = 0;
  let lastWish: Wish | undefined;
  const clock = () => performance.now()/1000;
  skipGift.onclick=()=>{
    started=clock()-arrivalTime;
    close.focus({preventScroll:true});
  };
  const mapHand = (p: HandPoint) => ({x:.18+p.x*.64, y:.16+p.y*.32});
  const camera = handCamera((kind,p)=>trigger(kind,mapHand(p)), p=>field?.gesture(p && mapHand(p)));

  function complete(delay: number) {
    camera.stop();
    finale=clock()+delay;
    wishes.hidden=true;
    close.focus({preventScroll:true});
    field?.finish(finale);
  }

  function trigger(kind: Wish, point: HandPoint) {
    if (!dialog.open || finale!==Infinity) return;
    const now=clock();
    collected.add(kind);
    stars[collected.size-1].classList.add('lit');
    lastWish=kind;
    flash=now;
    field?.fire(kind,point,now);
    ray.set(point.x*2-1,1-point.y*2,1).unproject(view).sub(view.position);
    reflection.w = ray.x/Math.hypot(ray.x,ray.z);
    for (const button of buttons) button.setAttribute('aria-pressed',String(collected.has(button.dataset.wish as Wish)));
    hint.textContent=effects[kind].name+'　·　已点亮 '+collected.size+' / 3';
    if (collected.size===3) complete(reduced.matches ? .55 : 1.65);
  }
  for (const button of buttons) {
    button.onclick=()=>trigger(button.dataset.wish as Wish,{x:.5,y:.335});
  }
  byId('skip-wishes').onclick=()=>complete(0);
  read.onclick=()=>{
    greeting.hidden=true;
    letter.hidden=false;
    letter.focus({preventScroll:true});
    letter.scrollTop=0;
  };
  byId('fold-letter').onclick=()=>{
    greeting.hidden=false;
    letter.hidden=true;
    read.focus({preventScroll:true});
  };
  function reset() {
    field?.reset();
    camera.stop();
    reflection.set(0,0,0,0);
    collected.clear();
    for (const star of stars) star.classList.remove('lit');
    lastWish=undefined;
    finale=Infinity;
    hint.textContent='做手势或点按，点亮三颗星';
    for (const b of buttons) b.setAttribute('aria-pressed','false');
    greeting.hidden=letter.hidden=true;
    wishes.hidden=false;
  }
  byId('again').onclick=()=>{ reset(); buttons[0].focus({preventScroll:true}); };
  close.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    reset();
    canvas.width=canvas.height=1;
    field=undefined;
  });
  function open(from: PerspectiveCamera) {
    if (dialog.open) return;
    field = constellationCanvas(canvas);
    started=clock();
    skipGift.hidden=reduced.matches;
    dialog.classList.remove('arrived');
    eye.copy(from.position);
    from.getWorldDirection(look);
    dialog.showModal();
  }
  function update(aspect: number) {
    performanceFrame=undefined;
    if (!dialog.open) return null;
    const now=clock();
    performanceFrame=birthdayFrame(now-started,now-finale,reduced.matches);
    const {age,sky:k,pier,portrait}=performanceFrame;
    skipGift.hidden=k>.95;
    const rise=Math.sin(k*Math.PI);
    view.aspect=aspect;
    const narrow=1-MathUtils.smoothstep(aspect,.46,1.16);
    const opening=age<.63;
    const baseFov=MathUtils.lerp(63,47,MathUtils.smoothstep(aspect,.5,1.35));
    view.fov=portrait ? 49+18*narrow : baseFov;
    view.updateProjectionMatrix();
    // Shoot the hands over the cake, then cut to the candle side of the table.
    const push=opening ? 0 : 1;
    const slide=MathUtils.smoothstep(age,.63,3.67);
    const follow=MathUtils.smoothstep(age,3.67,6.24);
    const closeUp=portrait ? new Vector3(5.08-.16*slide,2.33+narrow*.39,38.78-.18*slide+narrow*1.73)
      : new Vector3(6.7+.14*follow+narrow*.86,2.62+.37*narrow,39.86+narrow*.54-.25*follow);
    const focus=portrait ? new Vector3(5,2.04,37.28) : new Vector3(5.37,2.09,37.93+.12*follow);
    view.position.lerpVectors(eye,closeUp,push).lerp(end,k);
    view.position.y+=rise*3.2;
    // Pitch into the sky on the way over the garden, then settle at the pier.
    const half=Math.tan(MathUtils.degToRad(view.fov/2));
    const yaw=.34*half*aspect;
    const direction = new Vector3(yaw,.387*half*Math.hypot(1,yaw),1).normalize();
    const aim=look.clone().lerp(focus.sub(closeUp).normalize(),push).normalize();
    direction.lerp(aim,1-k);
    direction.y+=rise*.58;
    // Pull back from the writing to reveal their silhouettes below it.
    if (pier) {
      const seat=new Vector3(8.21,1.28,48.22);
      direction.lerp(new Vector3(8,1.78,51.16).sub(seat).normalize(),pier);
      view.position.lerp(seat,pier);
      view.position.y+=.93*Math.sin(Math.PI*Math.sqrt(pier));
    }
    view.lookAt(direction.add(view.position));
    view.updateMatrixWorld();
    dialog.style.setProperty('--arrival',String(MathUtils.smoothstep(k,.75,1)));
    dialog.classList.toggle('arrived', k>.95);
    if (k>.75) field?.draw(now);
    if (lastWish) {
      const strength=Math.max(0,1-(now-flash)/3.2);
      const [r,g,b]=effects[lastWish].rgb;
      reflection.set(r*strength,g*strength,b*strength,reflection.w);
    }
    if (now>finale) {
      const strength=MathUtils.smoothstep(now-finale,0,1.9);
      reflection.set(.74*strength,.41*strength,.17*strength,view.getWorldDirection(ray).x);
      if (greeting.hidden && letter.hidden && now-finale>(reduced.matches ? .28 : 2)) {
        greeting.hidden=false;
        read.focus({preventScroll:true});
      }
    }
    return view;
  }
  return {open,update,get frame() { return performanceFrame; },close:()=>{ if (dialog.open) dialog.close(); }};
}
