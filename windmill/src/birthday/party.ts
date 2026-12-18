import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { contactShadow, part, placeOnGround, seatGuests } from './guests';
import { Scenery } from '../world/garden.ts';
import { surfaceHeight as ground } from '../world/terrain.ts';
import { cake } from './rules.ts';
import type { BirthdayFrame } from './ceremony';

const cream = '#fff4d8', peach = '#ff927e', rose = '#e34562', mint = '#68cbab', gold = '#ffc252';
const colors = [rose, gold, mint, '#b990ee', peach, '#85d9ed'];

function shortcake(root: THREE.Object3D) {
  const fire = new Scenery();
  for (let i=-1; i<=1; i++) {
    const y = 1.51-Math.abs(i)*.045;
    fire.add('bulb',gold,[i*.138,y+.165,0],[.065,.134,.066]);
    fire.add('cone',gold,[i*.138,y+.224,0],[.059,.103,.058]);
  }
  root.position.set(cake.x,ground(cake.x,cake.z),cake.z);
  const flames = fire.finish([0,0,0]);
  root.add(flames);
  const glow = new THREE.PointLight('#ff9839', 1, 3.9, 1.6);
  glow.position.set(0,1.89,.23);
  root.add(glow);
  return {root, flames, glow};
}

function bunting() {
  const b = new Scenery();
  const height = (x: number) => 3.49 + x*x*.069;
  for (const s of [-1,1]) {
    b.add('pole','#995331',[3.1*s,2.36,36.32],[.071,3.73,.071]);
    b.add('round',gold,[3.1*s,4.23,36.32],[.164,.176,.164]);
    for (let j=0; j<5; j++) {
      const x = s*(1.35+j*.382);
      b.add('cone',colors[(j+(s+1)*2)%6],[x,height(x)-.157,36.32],[.38,.405,.051],[0,0,Math.PI+x*.118]);
    }
  }
  for (let j=-15; j<=15; j++) {
    const x = j*.2;
    b.box('#804130',x,height(x),36.32,.231,.026,.026,x*.13);
    b.add('bulb',cream,[x,height(x)+.048,36.32],[.076,.076,.076]);
  }
  const group = b.finish([cake.x,-.14,0]);
  const card = document.createElement('canvas');
  card.width = 1024;
  card.height = 224;
  const ctx = card.getContext('2d')!;
  ctx.fillStyle = '#174935';
  ctx.strokeStyle = '#ffdda4';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.roundRect(10,10,1004,204,99);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.setLineDash([13,10]);
  ctx.strokeStyle = '#eeb274';
  ctx.beginPath();
  ctx.roundRect(31,31,962,162,84);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3cd';
  ctx.font = 'bold 113px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  [...'小绿的生日会'].forEach((c,i) => ctx.fillText(c,512+(i-2.5)*121,116));
  ctx.fillStyle = '#ff9a99';
  ctx.font = '76px sans-serif';
  for (const x of [108,916]) ctx.fillText('♥',x,116);
  const map = new THREE.CanvasTexture(card);
  map.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.45,.54),
    new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  plaque.position.set(0,3.451,36.37);
  group.add(plaque);
  return group;
}

export async function createParty() {
  const {scene:assets} = await new GLTFLoader().loadAsync('./models/birthday.glb');
  assets.traverse(obj => {
    if (obj instanceof THREE.Mesh) obj.castShadow = obj.receiveShadow = true;
  });
  const group = new THREE.Group();
  const { root, flames, glow } = shortcake(part(assets,'Shortcake'));
  const base = new THREE.Group();
  base.add(contactShadow(1.84,1.84));
  placeOnGround(base,cake.x,cake.z);
  group.add(root,base,bunting());
  const fill = new THREE.PointLight('#ffdab7',0,5.6,1.6);
  fill.position.set(cake.x,2.96,cake.z+2.06);
  group.add(fill);
  const guests = seatGuests(group,assets);
  const models = guests.map(g=>g.model);
  const parcels = part(assets,'Parcels');
  const keepsake = part(assets,'Keepsake');
  keepsake.visible=false;
  group.add(keepsake);
  const bouquet = part(assets,'Bouquet');
  const bunches: THREE.Object3D[] = [];
  for (const [x,z] of [[2.27,37.79],[7.73,37.79],[.07,37.79],[9.93,37.79],
    [17,28.42],[21,30.94],[6.15,48.87],[9.85,48.87],[-6,3],[5,3],[-20,25],[44,1]]) {
    const bunch = bouquet.clone();
    bunch.position.set(x,ground(x,z),z);
    bunch.rotation.y = x;
    bunches.push(bunch);
    group.add(bunch);
    const gift = parcels.clone();
    gift.position.copy(bunch.position);
    gift.rotation.y = .37*Math.sin(x);
    group.add(gift);
  }
  const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(.044,.096,.008),
    new THREE.MeshBasicMaterial(), 145);
  bits.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i=0; i<bits.count; i++) bits.setColorAt(i,new THREE.Color(colors[i%6]));
  group.add(bits);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let cheer = 0;
  function greet(ray: THREE.Raycaster) {
    const hit = ray.intersectObjects(models)[0];
    if (!hit) return;
    const guest = guests.find(g=>g.model.getObjectById(hit.object.id));
    if (!guest) return;
    // Give this guest the first beat before everyone joins the dance.
    cheer = 3.7;
    return guest.greet();
  }
  function update(time: number, dt: number, night: number, walking: boolean, frame?:BirthdayFrame) {
    const t = reduced.matches ? 0 : time;
    cheer = Math.max(0,cheer-dt);
    // Lift the candle flames into the sky before the camera turns to the pier.
    const lift = frame?.lift ?? 0;
    // The reverse angle looks out from behind the cake. Keep its contact
    // patch and the back of the icing out of that lens on narrow screens.
    root.visible = base.visible = !frame?.portrait;
    keepsake.visible=!!frame && frame.sky<.6;
    flames.visible = lift<1;
    flames.position.y = lift*3;
    flames.position.z = lift*.83;
    flames.rotation.x = (frame?.blow ?? 0)*.11;
    glow.intensity = (.42+1.72*night)*(1+.083*Math.sin(t*16))*(1-lift);
    fill.intensity = night*5.8;
    flames.scale.y = 1+.009*Math.cos(t*15);
    for (const guest of guests) guest.update(t,dt,cheer>0 && cheer<=3,walking || !!frame,reduced.matches);
    bunches.forEach((b,i) => { b.rotation.z = Math.sin(t*1.32+i)*.055; });
    bits.visible = !reduced.matches && !frame;
    for (let i=0; i<bits.count && bits.visible; i++) {
      const x = (i*1.618%1-.5)*7.8;
      const y = (i*3.71-t*(.48+.08*(i%6)))%4.4;
      dummy.position.set(5+x+.19*Math.cos(t*1.9+i),.85+(y+4.4)%4.4,36.2+i*2.32%3.72);
      dummy.rotation.set(t*3+i,i+t,Math.cos(t+i));
      dummy.scale.setScalar(cheer ? .94 : .56);
      dummy.updateMatrix();
      bits.setMatrixAt(i,dummy.matrix);
    }
    bits.instanceMatrix.needsUpdate = true;
  }
  return { group, cake:root, keepsake, greet, update, cheer:()=>{ cheer=3; } };
}
