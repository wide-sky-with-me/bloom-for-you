export type Visitor = 'butterflies' | 'sunny' | 'crane' | 'lights';
export type Outdoors = {
  place:'garden'|'walk'|'pier'|'picnic';
  dark:boolean;
  wet:boolean;
  perch:boolean;
};

export function visitors(here:Outdoors) {
  const choices:Visitor[]=[];
  if (!here.dark && !here.wet) {
    choices.push('butterflies');
    if (here.perch) choices.push('sunny');
  }
  if (here.dark || here.wet || here.place==='pier') choices.push('lights');
  choices.push('crane');
  return choices;
}

export interface Encounter {
  kind:Visitor;
  age:number;
  reply:number | null;
  left:number;
}

export function encounterClock(random=Math.random) {
  let active:Encounter | undefined;
  let previous:Visitor | undefined;
  let place:Outdoors['place'] | undefined;
  let delay=0;

  function finish() {
    active=undefined;
    delay=48+random()*46;
  }

  function step(dt:number, here:Outdoors|null) {
    if (place !== here?.place) {
      active=undefined;
      place=here?.place;
      delay=8+random()*7;
    }
    if (!here) return;
    if (active) {
      active.age+=dt;
      active.left-=dt;
      if (active.reply!==null) active.reply+=dt;
      if (active.left<=0 || !visitors(here).includes(active.kind)) finish();
    } else {
      delay-=dt;
      if (delay<=0) {
        const choices=visitors(here).filter(kind=>kind!==previous);
        const kind=choices[Math.floor(random()*choices.length)];
        active={kind,age:0,reply:null,left:22};
        previous=kind;
      }
    }
    return active;
  }

  function respond() {
    if (!active || active.reply!==null || active.left<1) return;
    active.reply=0;
    active.left=7;
    return active.kind;
  }
  return {step,respond,finish};
}
