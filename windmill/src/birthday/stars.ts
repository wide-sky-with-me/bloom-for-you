import type { HandPoint } from './camera';
import type { Wish } from './rules';

const tau = Math.PI*2;
const clamp = (n: number) => Math.min(1, Math.max(0,n));
const smooth = (n: number) => clamp(n)**2 * (3-2*clamp(n));
const swatches = ['#fff0bc','#9bfff0','#b9d8ff','#ffaecc'];
const font = '"STKaiti","KaiTi","Noto Serif CJK SC","Songti SC",serif';

function sparkle(color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 80;
  const g = canvas.getContext('2d')!;
  const halo = g.createRadialGradient(40,40,0,40,40,40);
  for (const [stop,alpha] of [[0,'ff'],[.13,'9c'],[.38,'32'],[1,'00']] as const)
    halo.addColorStop(stop,color+alpha);
  g.fillStyle = halo;
  g.fillRect(0,0,80,80);
  g.fillStyle = '#fffef6';
  g.beginPath();
  g.moveTo(40,8);
  for (const [x,y] of [[59,40],[40,72],[21,40],[40,8]]) g.quadraticCurveTo(40,40,x,y);
  g.fill();
  g.beginPath();
  g.arc(40,40,4.7,0,tau);
  g.fill();
  return canvas;
}

// Use actual glyph contours so the characters themselves are made of individual lights.
function starWriting(text: string) {
  const paper = document.createElement('canvas');
  paper.width = 108*(text.length-.5)+12;
  paper.height = 144;
  const ctx = paper.getContext('2d')!;
  ctx.textAlign='left';
  ctx.textBaseline='middle';
  ctx.font = 'bold 108px '+font;
  let start = 6;
  for (const char of text) {
    ctx.fillText(char,start,76);
    start += char==='，' ? 54 : 108;
  }
  const ink = ctx.getImageData(0,0,paper.width,paper.height);
  const stars = [];
  for (let y=0;y<ink.height;y+=3) for (let x=0;x<ink.width;x+=3) {
    if (ink.data[(y*ink.width+x)*4+3] > 80) stars.push({
      x: (x+Math.random()-.5)/ink.width-.5, y:(y+Math.random()-.5-72)/ink.width,
      startX: Math.random(), startY: Math.random()*.65, delay:Math.random()*.6, size:.72+Math.random()*.6,
    });
  }
  return stars;
}

type Effect = HandPoint & {kind:Wish; start:number};
export function constellationCanvas(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!;
  const stars = swatches.map(sparkle);
  const lights = Array.from({length: 1650}, (_,i)=>({
    x:Math.random(),y:Math.random()*.69, size:Math.random()**7*2.6+.52,
    phase:Math.random()*tau, tint:i%4,
  }));
  const text = starWriting('小绿，生日快乐');
  let width = 0, height = 0, density = 1;
  let effects: Effect[] = [];
  let hand: HandPoint | null = null;
  let ending: number | undefined;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function star(x:number,y:number,size:number,tint:number) {
    g.drawImage(stars[tint],x-size*.5,y-size*.5,size,size);
  }
  function trail(x:number, y:number, length:number, tint:number) {
    const startX = x+length, startY = y-length*.52;
    const color = g.createLinearGradient(x,y,startX,startY);
    color.addColorStop(0,'#fffdeb');
    color.addColorStop(.12,swatches[tint]);
    color.addColorStop(1,swatches[tint]+'00');
    g.strokeStyle=color;
    g.lineWidth=1.55;
    g.beginPath();
    g.moveTo(x,y);
    g.lineTo(startX,startY);
    g.stroke();
    star(x,y,33,tint);
  }
  function show(effect: Effect, age: number, unit:number) {
    const x = width*effect.x, y = height*effect.y;
    const t = reduced.matches ? .88 : age;
    const opacity = smooth((3-age)*.94);
    if (effect.kind==='heart') {
      const amount = clamp(t*1.23);
      const scale = unit*.0108*(1+.039*Math.sin(t*6));
      let prev;
      for (let i=0; i<=72*amount; i++) {
        const a = i/72*tau;
        const px = x + scale*16*Math.sin(a)**3;
        const py = y - scale*(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a));
        g.globalAlpha = opacity;
        if (prev) {
          g.strokeStyle='#ffb5cd';
          g.lineWidth=1.4;
          g.beginPath();
          g.moveTo(prev.x,prev.y);
          g.lineTo(px,py);
          g.stroke();
        }
        star(px,py,i%4 ? 13 : 43,3);
        prev={x:px,y:py};
      }
    } else if (effect.kind==='meteor') {
      for (let i=0; i<18; i++) {
        const progress = (t-1.31*(i*.618%1))*.83;
        if (progress<0 || progress>1) continue;
        const px = x+(i*.764%1-.5)*width*.8+unit*(.47-progress);
        const py = y+(i*.27%1-.5)*unit*.49+unit*(progress-.47)*.52;
        g.globalAlpha = opacity*Math.sin(progress*Math.PI);
        if (py < height*.665) trail(px,py,unit*(.11+.07*(i%3)),i%3);
      }
    } else {
      for (let i=0; i<180; i++) {
        const a = i*2.4;
        const r = (.08+.16*(i*.612%1))*(1-Math.exp(-3.3*t))*unit*(1+.15*Math.sin(7*a));
        g.globalAlpha = opacity*(.64+.35*Math.cos(i+t*6));
        star(x+r*Math.cos(a),y+r*Math.sin(a)+unit*(.018*t*t-.019*t),i%7===0 ? 26 : 11,i%3);
      }
      g.globalAlpha = opacity;
      star(x,y,68,0);
    }
  }
  function draw(now: number) {
    const dpr = Math.min(2,devicePixelRatio);
    if (width !== innerWidth || height !== innerHeight || dpr !== density) {
      width=innerWidth;
      height=innerHeight;
      density=dpr;
      canvas.width=width*dpr;
      canvas.height=height*dpr;
      g.setTransform(dpr,0,0,dpr,0,0);
    }
    g.clearRect(0,0,width,height);
    const unit = Math.min(width,height);
    const t = reduced.matches ? 0 : now;
    g.globalCompositeOperation='lighter';
    const count = Math.min(lights.length,Math.ceil(width*height/540));
    for (let i=0;i<count;i++) {
      const p = lights[i];
      const x = p.x*width, y=p.y*height;
      g.globalAlpha=(.63+.32*Math.sin(t*1.67+p.phase))*smooth((.69-p.y)*12);
      if (p.size > 2.4) star(x,y,p.size*4.8,p.tint);
      else {
        g.fillStyle=swatches[p.tint];
        g.fillRect(x,y,p.size,p.size);
      }
    }
    if (!reduced.matches && t%8 < 1.5) {
      const f = t%8/1.5;
      g.globalAlpha = Math.sin(f*Math.PI)*.7;
      trail(width*.78-f*unit*.49,height*.1+unit*.255*f,unit*.164,2);
    }
    if (hand) {
      g.globalAlpha=.97;
      star(width*hand.x,height*hand.y,58,1);
    }
    effects = effects.filter(e => now-e.start < 3);
    for (const e of effects) show(e,now-e.start,unit);
    if (ending === undefined) return;
    const age = now-ending;
    const w=Math.min(width*.89,height*1.18,1060);
    for (const [i,p] of text.entries()) {
      const k = reduced.matches ? 1 : smooth((age-p.delay)*.78);
      const x = p.startX*width*(1-k) + (width*.5+w*p.x)*k;
      const y = p.startY*height*(1-k) + (height*.286+w*p.y)*k;
      g.globalAlpha = (.76+.22*Math.cos(i+t*3))*smooth(age*3);
      if (i%23===0) star(x,y,((i%3)*9+14)*Math.min(1,w/685),i%3);
      const s=Math.max(1.32,w/239)*p.size;
      star(x,y,s*2.7,i%5 ? 0 : 2);
      g.fillStyle='#ffe8b9';
      g.fillRect(x-s*.24,y-s*.24,s*.48,s*.48);
    }
  }
  return {
    draw,
    gesture(point: HandPoint | null) {hand=point;},
    fire(kind:Wish, point:HandPoint, now:number) {
      effects.push({kind, ...point, start:now});
      if (effects.length>5) effects.shift();
    },
    finish(now:number) {ending=now;},
    reset() {ending=undefined; effects=[]; hand=null; g.clearRect(0,0,width,height);},
  };
}
