import { MathUtils, Object3D, SkinnedMesh } from 'three';

const { clamp, damp, smoothstep } = MathUtils;
export type Acting = {
  action: 'idle' | 'walk' | 'wave' | 'dance' | 'wait' | 'hold' | 'hug' | 'sunset' |
          'surprise' | 'gift' | 'wish' | 'blow' | 'reunion';
  mix: number;
  still?: boolean;
};

// Smile, brow height, inner brow tilt, cheek lift, lip purse and lid closure.
const moods = {
  calm: [.12, 0, 0, .02, 0, 0],
  happy: [.68, .22, -.04, .4, 0, 0],
  bashful: [.58, -.06, .19, .35, 0, 0],
  delighted: [.78, .06, -.06, .56, 0, 1],
  hopeful: [.19, -.12, .85, .12, .51, 0],
  coaxing: [.67, .28, .54, .44, .24, 0],
  surprised: [.08, 1, .28, .04, .64, 0],
  wishing: [.68, .1, .34, .44, 0, 1],
  blowing: [0, -.24, .18, 1, 1, 0],
};

// Use the continuous performance clock outdoors. The shorter gesture clips
// loop independently and would otherwise restart the blink on every wave.
const blinks = [
  [.91, 4.84, 7.55, 12.39, 12.72, 16.16, 20.6, 23.54],
  [1.57, 4.12, 8.61, 8.95, 11.8, 15.47, 19.44, 22.29],
];
function lidMotion(time: number, green: boolean) {
  const phase = time % 25.6;
  for (const center of blinks[Number(green)]) {
    const d = phase - center;
    if (d < -.108) break;
    if (d < .166) return smoothstep(d,-.108,-.013)*(1-smoothstep(d,.024,.166));
  }
  return 0;
}

function shapes(mesh: SkinnedMesh) {
  const slots = mesh.morphTargetDictionary!, values = mesh.morphTargetInfluences!;
  const saved = values.slice();
  const set = (name: string, value: number) => { values[slots[name]] = value; };
  return {
    set,
    capture() { for (let i=0;i<values.length;i++) saved[i]=values[i]; },
    restore() { for (let i=0;i<values.length;i++) values[i]=saved[i]; },
  };
}

export function expression(actor: Object3D, green: boolean) {
  const meshes = actor.getObjectsByProperty('isSkinnedMesh', true);
  function layer(suffix: string) {
    const mesh = meshes.find(o=>o.name.endsWith(suffix));
    if (!(mesh instanceof SkinnedMesh) || !mesh.morphTargetDictionary) throw Error('Missing expression layer '+suffix);
    return shapes(mesh);
  }
  const body = layer('__5__mesh_0'), face = layer('_faceField'), lids = layer('_eyelidReserve');
  const layers = [body,face,lids];
  const fringe = green ? 'hair_middle_' : 'hair_fringe_';
  let active = false;
  let eyes = 0, gazeHeight = 0, neck = 0, hair = 0, hem = 0, bashful = 0, nodAngle = 0;
  const rest = [...moods.calm];
  if (green) rest[0]=.18;
  const current = rest.slice();
  function restore() {
    if (!active) return;
    for (const layer of layers) layer.restore();
    active=false;
  }
  function reset() {
    restore();
    eyes=gazeHeight=neck=hair=hem=bashful=nodAngle=0;
    current.splice(0,current.length,...rest);
  }
  function live(t: number, dt: number, cue: Acting, bearing: number, distance: number,
                step: number, turning: number) {
    for (const layer of layers) layer.capture();
    active=true;
    const { action, mix, still }=cue;
    const phase=t+(green ? .47 : 0);
    // The partners share a glance. One finds the other's eyes a moment
    // later. The varying spacing keeps it independent of the walk cycle.
    const shared=t*1.14+.42*Math.sin(t*.79);
    const glance=shared+(green ? -.18 : .09);
    const pulse=still ? 0 : smoothstep(Math.sin(glance),.15,.88);
    const near=1-smoothstep(distance,.85,2.45);
    const visible=1-smoothstep(Math.abs(bearing),1.84,2.69);
    const response=near*visible*pulse;
    let attention = near*visible*(green ? .09+.52*pulse : .05+.48*pulse);
    let down=0, nod=0, tilt=0;
    let mood=rest;
    switch(action) {
      case 'walk':
        attention*=.68;
        down=.16;
        break;
      case 'idle':
        tilt=(green ? .057 : -.031)*response;
        nod=.024*response;
        break;
      case 'wait':
        mood=green ? moods.hopeful : rest;
        attention=green ? visible : 0;
        tilt=green ? .125 : 0;
        break;
      case 'hold':
        attention=.1+.56*response;
        mood=green ? moods.bashful : moods.happy;
        if (green) down=.27*response*smoothstep(-Math.cos(glance),-.31,.54);
        tilt=(green ? .072 : -.038)*response;
        break;
      case 'hug':
        mood=moods.delighted;
        attention=0;
        break;
      case 'sunset':
        attention=.32*pulse;
        mood=green ? moods.bashful : moods.happy;
        down=-.26;
        break;
      case 'wave':
      case 'dance':
        mood=moods.happy;
        attention=.42*pulse;
        break;
      case 'surprise':
        mood=green ? moods.surprised : moods.happy;
        attention=green ? 0 : 1;
        down=green ? .38 : 0;
        nod=green ? -.11 : .02;
        break;
      case 'gift':
        mood=green ? moods.coaxing : moods.bashful;
        attention=1;
        down=green ? .54 : .16;
        nod=green ? .14 : .072;
        tilt=green ? .14 : -.078;
        break;
      case 'wish':
      case 'blow':
        mood=moods.happy;
        if (green) mood=action==='blow' ? moods.blowing : moods.wishing;
        attention=green ? 0 : 1;
        nod=green ? .15 : .04;
        down=green ? .34 : 0;
        break;
      case 'reunion':
        mood=green ? moods.bashful : moods.happy;
        attention=1;
        break;
    }
    const ease=(a:number,b:number,rate:number)=>still ? b : damp(a,b,rate,dt);
    const look=clamp(bearing,-1,1)*attention*mix;
    // Eyes lead the neck. Hair and fabric trail the step, then settle after a stop.
    eyes=ease(eyes,look,17);
    gazeHeight=ease(gazeHeight,down*mix,14);
    neck=ease(neck,look,5.6);
    bashful=ease(bashful,tilt*mix,6);
    nodAngle=ease(nodAngle,nod*mix,6);
    const breeze=still ? 0 : .14*Math.sin(phase*2.14)+.063*Math.cos(phase*3.65);
    const dance=action==='dance' && !still ? .38*Math.sin(t*2.62) : 0;
    hair=ease(hair,clamp(breeze-.14*turning-.45*step+dance+(neck-eyes)*.7,-1,1),7);
    hem=ease(hem,clamp(breeze+.10*turning+step+1.4*dance,-1,1),10);
    const happy=action==='dance' || action==='wave';
    const subtle=action==='idle' || action==='walk';
    const lift=response*mix*(action==='walk' ? .65 : 1);
    const strength=action==='hold' ? mix*(.24+.76*response) : mix;
    const softSmile=subtle || action==='hold';
    for (let i=0;i<current.length;i++) {
      let value=MathUtils.lerp(rest[i],mood[i],strength);
      if (subtle) {
        if (i===0) value+=lift*(green ? .19 : .22);
        if (i===1) value+=lift*.09;
        if (i===2) value+=lift*.06;
        if (i===3) value+=lift*.18;
      }
      if (i===0 && happy) value-=.17*(1-pulse);
      // The mouth leads the cheeks by a few frames as a smile settles.
      let rate=i===5 ? 16 : 9;
      if (softSmile && i===0) rate=5.8;
      if (softSmile && i===3) rate=4.2;
      current[i]=ease(current[i],value,rate);
    }
    const [smile,brow,tender,cheek,purse,closure]=current;
    for (const layer of [body,face]) {
      layer.set('face_smile',smile);
      layer.set('face_brow',brow+.16*breeze);
      layer.set('face_tender',tender);
      layer.set('face_purse',purse);
      layer.set('face_cheek',cheek);
      layer.set(fringe+'turn',hair);
      layer.set(fringe+'depth',.37*hair+breeze);
    }
    body.set('hem_swing',hem);
    if (green) {
      body.set('hair_follow',hair);
      for (const end of ['hair_leftEnd_','hair_rightEnd_']) {
        body.set(end+'turn',.85*hair);
        body.set(end+'depth',hair*.52+hem*.26);
      }
    }
    const blink=Math.max(still ? 0 : lidMotion(t,green),closure);
    face.set('face_blink',blink);
    // Keep tracking the same point behind the lids, including mid-blink.
    face.set('face_look_horizontal',clamp(eyes*.94+.04*breeze,-1,1));
    face.set('face_look_down',gazeHeight);
    // The reserve patch holds four consecutive folds, not four additive lids.
    for (let i=1;i<=4;i++) lids.set('lid_fold_'+i*25,Math.max(0,1-Math.abs(blink*4-i)));
    return { yaw:neck*.44, nod:nodAngle, tilt:bashful, cloth:hem };
  }
  return {live,restore,reset};
}
