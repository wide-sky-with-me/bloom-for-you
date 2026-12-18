import type { GardenWeather } from './weather.ts';
import * as THREE from 'three';
import { sampleIslandHeight as ground, pathX, slabHeight } from './terrain.ts';
import { pierCenter } from '../tour.ts';

const tau = Math.PI * 2;
type Form = 'Creeper' | 'Frond' | 'Raceme' | 'Bluebell' | 'Anemone' | 'Sedge' | 'Corolla' | 'Wick' | 'Lantern' | 'AzureWing' | 'Thorax' | 'Postbox' | 'Planter' | 'Cutter';
type Placement = { matrix: THREE.Matrix4; tint: THREE.Color };
const up = new THREE.Vector3(0,1,0);

function place(x:number,y:number,z:number,angle:number,size:number,tint='#ffffff',height=size,tilt=0): Placement {
  const q = new THREE.Quaternion().setFromAxisAngle(up,angle);
  if (tilt) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),tilt));
  return {matrix:new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),q,new THREE.Vector3(size,height,size)),
    tint:new THREE.Color(tint)};
}

// Stagger the joints, share the corners between adjoining courses, then inset
// each slab for a narrow bevel. Sample the slope at each corner, not the centre.
function paving(random:()=>number) {
  const positions:number[] = [], colors:number[] = [], indices:number[] = [];
  const shades = ['#c5b49e','#bba99e','#c8b9aa','#d1c2ab','#bdb0ab'];
  const grid = Array.from({length:13},(_,i)=>{
    const z = 36.16 + i*.43;
    const x = pathX(z);
    const w = .99+.22*Math.sin(i*.31);
    return [-w, (i%3-1)*.3,w].map(dx=>[x+dx+(random()-.5)*.17,z+(random()-.5)*.15]);
  });
  const add=(x:number,z:number,lift:number,c:THREE.Color,shade:number)=>{
    positions.push(x,ground(x,z)+lift,z);
    colors.push(c.r*shade,c.g*shade,c.b*shade);
  };
  for (let i=0;i<grid.length-1;i++) for(let s=0;s<2;s++) {
    const corners=[grid[i][s],grid[i+1][s],grid[i+1][s+1],grid[i][s+1]];
    const c = new THREE.Color(shades[Math.floor(random()*shades.length)]);
    const cx=corners.reduce((a,b)=>a+b[0]/4,0), cz=corners.reduce((a,b)=>a+b[1]/4,0);
    const rim=corners.flatMap(([x,z],j)=>[-1,1].map(offset=>{
      const [nx,nz]=corners[(j+offset+4)%4];
      const cut=(.028+.044*random())/Math.hypot(nx-x,nz-z);
      return [x+(nx-x)*cut,z+(nz-z)*cut];
    }));
    const base=positions.length/3;
    const top=slabHeight+.004+random()*.004;
    for(const [inset,h,light] of [[.008,-.068,.35],[.009,top-.016,.68],[.026,top,.94]]) {
      for (const [x,z] of rim) {
        const dx=cx-x,dz=cz-z;
        const f=inset/Math.hypot(dx,dz);
        add(x+dx*f,z+dz*f,h,c,light*(.9+random()*.14));
      }
    }
    const n = rim.length;
    const center = positions.length/3;
    add(cx,cz,top,c,1.03);
    for(let j=0;j<n;j++) {
      const a=base+j, b=base+(j+1)%n;
      for(const k of [0,n])indices.push(a+k,b+k,b+k+n,a+k,b+k+n,a+k+n);
      indices.push(center,a+2*n,b+2*n);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const stone = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86});
  stone.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 gardenStone;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ngardenStone=position;');
    shader.fragmentShader='varying vec3 gardenStone;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvStone=gardenStone.xz;
      float fleck=fract(52.982*fract(dot(floor(uvStone*258.),vec2(.06711,.005837))));
      float vein=sin(dot(uvStone,vec2(29.,46.))+2.*sin(uvStone.x*11.)+sin(uvStone.y*35.));
      diffuseColor.rgb*=.92+.14*fleck+.045*vein;
    `);
  };
  const stones = new THREE.Mesh(geo,stone);
  stones.name='Paving';
  stones.receiveShadow=true;
  return stones;
}

export function createWisteria(model: THREE.Group) {
  const root = new THREE.Group();
  root.name='WisteriaWalk';
  let seed = 1221;
  const random = () => (seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296;
  const sample = (min:number,max:number)=>min+(max-min)*random();
  const breeze = {value:1}, party = {value:0}, time = {value:0}, violet = {value:0}, focus = {value:new THREE.Vector4()};
  const leaf = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.82});
  const blossom = leaf.clone(), lantern = leaf.clone(), foliage = leaf.clone();
  const wing = leaf.clone();
  wing.emissive.set('#2399f6');
  lantern.emissive.set('#ff9a42');
  lantern.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.r;');
  };

  function form(name:Form) {
    const part=model.getObjectByName(name);
    if (!(part instanceof THREE.Mesh)) throw new Error('Missing botanical form '+name);
    return part.geometry as THREE.BufferGeometry;
  }
  const distant: {mesh:THREE.InstancedMesh; count:number; fraction:number}[]=[];
  const thinning:Partial<Record<Form,number>>={Frond:.46,Raceme:.15,Sedge:.04,Anemone:.19,Bluebell:.1,Corolla:0};
  function scatter(points:Placement[]) {
    for(let i=points.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [points[i],points[j]]=[points[j],points[i]];
    }
  }
  function plant(name:Form, points:Placement[], surface=leaf, parent=root) {
    const mesh=new THREE.InstancedMesh(form(name),surface,points.length);
    mesh.name=name;
    mesh.receiveShadow = true;
    mesh.castShadow = ['Creeper','Frond','Anemone','Lantern'].includes(name);
    const fraction=thinning[name];
    if ((points.length>40 || parent!==root) && fraction!==undefined) {
      // Interleave distant instances across all six vines instead of dropping
      // a whole section. Keep the bounds valid when the visitor returns.
      if (parent===root) scatter(points);
      distant.push({mesh,count:points.length,fraction});
    }
    points.forEach(({matrix,tint},i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,tint);
    });
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return mesh;
  }
  // The pier, flower walk and house rarely share the frame. Bound the two
  // sides of each patch separately, keeping one parent for pointer picking.
  function beds(name: Form, points: Placement[]) {
    const group=new THREE.Group();
    const cells=new Map<number,Placement[]>();
    scatter(points);
    for(const point of points) {
      const world=point.matrix.elements;
      const key=2*Math.floor((world[14]-29)/6.5)+(world[12]<5?0:1);
      const cell=cells.get(key);
      if(cell) cell.push(point);
      else cells.set(key,[point]);
    }
    for(const cell of cells.values()) plant(name,cell,foliage,group);
    root.add(group);
    return group;
  }
  for(const mat of [foliage,blossom]) {
    // Pull aside only the stems between a walking couple and their camera.
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{breeze,party:party,arbourTime:time,arbourLight:violet,walkFocus:focus});
      shader.vertexShader = 'uniform float breeze; uniform float party; uniform float arbourTime; uniform vec4 walkFocus;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 anchor=instanceMatrix[3].xyz;
        float phase=arbourTime*1.25+anchor.x*1.85+anchor.z*1.3;
        transformed.x += breeze*(.05*sin(phase)+.023*sin(1.89*phase))*position.y*position.y;
        transformed.z += breeze*.041*sin(phase*.78)*position.y;
        if(party>.5) {
          float room=1.-smoothstep(1.2,2.55,abs(anchor.x-5.));
          if(anchor.y>2.2) transformed.y *= 1.-.68*room;
          else if(anchor.z>37.78 && anchor.z<40.6 && abs(anchor.x-5.)<2.7 && position.y>0.) {
            float aisle=1.-smoothstep(1.,2.7,abs(anchor.x-5.));
            transformed.y*=.23-.11*aisle;
          }
        }
        if(walkFocus.w>0. && anchor.y>2.2) {
          vec3 ray=walkFocus.xyz-cameraPosition;
          float f=clamp(dot(anchor-cameraPosition,ray)/max(dot(ray,ray),.01),0.,1.);
          float d=length(cameraPosition+ray*f-anchor+vec3(0.,.32,0.));
          transformed*=smoothstep(.78,1.45,d);
        }
      `);
      if(mat===blossom) {
        shader.fragmentShader='uniform float arbourLight;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.02,.89,1.16)*arbourLight;
        `);
      }
    };
    mat.customProgramCacheKey=()=>mat===blossom?'wisteria':'foliage';
  }

  const post=new THREE.Mesh(form('Postbox'),leaf);
  post.position.set(3.28,ground(3.28,37.3),37.3);
  post.castShadow=post.receiveShadow=true;
  const grown=Array.from({length:15},(_,i)=>place(i*.18-1.24,0,Math.cos(i*4)*.12,i*2.4,
    1.44+Math.sin(i*2)*.24,i%2?'#ff5b89':'#ffaccd'));
  const blooms=plant('Anemone',grown);
  blooms.position.set(7.85,ground(7.85,36.18),36.18);
  const boats=[-1,1].map(side=>{
    const boat=new THREE.Mesh(form('Cutter'),leaf);
    boat.position.set(10+side*9.1,0,side>0?76:84);
    boat.rotation.y=side>0 ? .3 : Math.PI-.26;
    boat.scale.setScalar(side>0 ? .92 : .76);
    return boat;
  });
  const path=paving(random);
  root.add(path,...boats);
  const foliagePoints:Placement[]=[], clusters:Placement[]=[];
  const obstacles = [
    [1.46,36.94,.04], [8.61,36.95,Math.PI-.08],
    [2.15,39.15,-.14], [9.33,39.24,Math.PI+.09],
    [2.84,41.05,.11], [10.35,41.09,Math.PI-.12],
  ].map(([x,z,yaw],index)=>{
    const y=ground(x,z), size=index<2?1.42:1.32;
    const h=(4.99-y-.2*Math.floor(index/2))/3.22;
    const trunk=new THREE.Mesh(form('Creeper'),leaf);
    trunk.castShadow=trunk.receiveShadow=true;
    trunk.scale.set(size,h,size);
    trunk.position.set(x,y,z);
    trunk.rotation.y=yaw;
    root.add(trunk);
    for(let i=0;i<110;i++){
      const u=sample(-.76,2.51), v=sample(-.93,.93);
      const px=x+size*(u*Math.cos(yaw)+v*Math.sin(yaw));
      const pz=z+size*(v*Math.cos(yaw)-u*Math.sin(yaw));
      const py=y+h*(2.93+.136*u+sample(-.09,.12));
      foliagePoints.push(place(px,py,pz,random()*tau,sample(.6,1.28),'#ffffff',1,sample(-.52,.6)));
      if(i%2) continue;
      const length=sample(.52,1.52)*THREE.MathUtils.lerp(1.19,.75,Math.max(u,0)/2.51);
      clusters.push(place(px,py,pz,random()*tau,sample(.74,1.22),i%6?'#eee6ff':'#ffcadd',length,sample(-.12,.12)));
    }
    return {x,z,radius:.23,root:trunk};
  });
  plant('Frond',foliagePoints,foliage);
  plant('Raceme',clusters,blossom);

  const grass:Placement[]=[],white:Placement[]=[],blue:Placement[]=[],fallen:Placement[]=[];
  function bank(x:number,z:number,height:number) {
    const y=ground(x,z);
    if(y<.07) return;
    const angle=random()*tau;
    grass.push(place(x,y,z,angle,sample(.57,1.06)*height));
    if(random()<.23)blue.push(place(x,y,z,angle,sample(.48,1)*height));
    else if(random()<.42)white.push(place(x,y,z,angle,sample(.66,1.22)*height,
      random()<.45?'#fff8fb':'#ffb6b8'));
  }
  for (const side of [-1,1]) {
    for (let i=0;i<170;i++){
      const z=sample(37.7,41.98), offset=sample(1.13,3.84);
      bank(pathX(z)+offset*side,z,sample(.68,1.31)*Math.min(1,offset*.62));
    }
    for(let i=0;i<100;i++){
      const x=5+side*sample(1.49,5.73);
      bank(x,sample(35.6,37.59),sample(.86,1.36));
    }
    for(let i=0;i<75;i++) {
      bank(5+side*sample(4.31,5.92),sample(29,35.6),sample(1.18,2.15));
    }
    for(let i=0;i<13;i++){
      const x=pierCenter[0]+side*1.9+sample(-.112,.112), z=pierCenter[2]+1.05+sample(-.12,.12);
      const pot=place(x,pierCenter[1]+.402,z,random()*tau,sample(.56,1));
      if (i%2) white.push(pot);
      else blue.push(pot);
      grass.push(pot);
    }
  }
  for(let i=0;i<110;i++) {
    const z=sample(36.55,41.23),x=pathX(z)+sample(-.97,.97);
    for(let j=0;j<4;j++){
      const px=x+sample(-.075,.075),pz=z+sample(-.07,.07);
      fallen.push(place(px,ground(px,pz)+slabHeight+.012,pz,random()*tau,sample(.66,1.47)));
    }
  }
  plant('Planter',[-1,1].map(side=>place(pierCenter[0]+side*1.9,pierCenter[1],pierCenter[2]+1.05,0,1)));
  for(let i=0;i<880;i++) {
    const z=sample(36.3,41.72), sign=i%2?1:-1;
    const x=pathX(z)+sign*sample(1.04,2.53);
    grass.push(place(x,ground(x,z),z,random()*tau,sample(.19,.52)));
  }
  beds('Sedge',grass);
  const meadow=beds('Anemone',white);
  beds('Bluebell',blue);
  plant('Corolla',fallen,blossom);

  const lamps:Placement[] = [];
  for(const z of [37.83,39.86,41.18]) for(const side of [-1,1]) {
    const x=pathX(z)+side*(z===37.83?1.84:1.53);
    if(z>39 && side<0) continue;
    lamps.push(place(x,ground(x,z)-.018,z,.39,1.15));
  }
  plant('Lantern',lamps);
  const wicks=plant('Wick',lamps,lantern);
  const radiance=new THREE.Color();
  const gateLights=lamps.slice(0,2).map(lamp=>{
    const light=new THREE.PointLight('#ffae63',0,3.55,1.8);
    light.position.setFromMatrixPosition(lamp.matrix);
    light.position.y+=.49;
    root.add(light);
    return light;
  });

  // Tiny warm points suspended in the foliage, with a diffuse halo and a
  // separately exposed centre. They dim near the lens and never cover the UI.
  const dustGeo=new THREE.BufferGeometry();
  const dust:number[]=[];
  for(let i=0;i<128;i++){
    const z=sample(36.5,41.9);
    const side=i%2 ? 1 : -1;
    dust.push(pathX(z)+side*sample(.62,3.14),sample(1.18,4.15),z);
  }
  dustGeo.setAttribute('position',new THREE.Float32BufferAttribute(dust,3));
  const intensity={value:0};
  const fireflies=new THREE.Points(dustGeo,new THREE.ShaderMaterial({
    uniforms:{clock:time,luminanceScale:intensity},
    vertexShader:`
      uniform float clock,luminanceScale;
      varying float pulse;
      void main(){
        float seed=position.x*11.1+position.z*16.3;
        vec3 p=position+.21*vec3(sin(seed+clock*.6),sin(seed*2.+clock*.9),cos(clock*.45+seed));
        vec4 v=modelViewMatrix*vec4(p,1.);
        pulse=luminanceScale*smoothstep(.48,1.3,-v.z)*(.08+.92*pow(.5+.5*sin(clock*1.85+seed),3.));
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(87./max(.2,-v.z),2.,31.);
      }
    `,
    fragmentShader:`
      varying float pulse;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float r=dot(uv,uv);
        float falloff=.2*exp(-26.*r)+3.2*exp(-490.*r);
        gl_FragColor=vec4(1.,.72,.33,pulse*falloff);
      }
    `,
    blending:THREE.AdditiveBlending,transparent:true,depthWrite:false
  }));
  root.add(fireflies);
  const butterflies = [0,1,2].map(()=>{
    const body=new THREE.Mesh(form('Thorax'),leaf);
    const left=new THREE.Mesh(form('AzureWing'),wing);
    const right=left.clone();
    left.scale.x=-1;
    body.add(left,right);
    root.add(body);
    return {body,left,right};
  });
  const center = new THREE.Vector3(5,2,38);
  function update(t:number,night:number,celebrating:boolean,eye:THREE.Vector3,walker?:THREE.Vector3,sky?:GardenWeather) {
    const {wind=3,wetness=0,shelter=false}=sky ?? {};
    const far=THREE.MathUtils.smoothstep(eye.distanceTo(center),15,43);
    for(const {mesh,count,fraction} of distant) mesh.count=Math.round(count*(1-far*(1-fraction)));
    intensity.value=night*(celebrating ? 1.48 : .95);
    fireflies.visible=night>.04 && far<1 && !shelter;

    time.value=t;
    breeze.value=Math.min(2.45,.46+wind*.18);
    path.material.roughness=.86-.63*wetness;
    path.material.color.setScalar(1-.37*wetness);
    party.value=Number(celebrating);
    boats.forEach((boat,i)=>{
      boat.position.y=.043*Math.cos(t+i);
      boat.rotation.z=.026*Math.sin(t+i);
    });
    violet.value=.032+night*(celebrating ? .54 : .39);
    wing.emissiveIntensity=night*.17;
    lantern.emissiveIntensity=.11+night*.78;
    if (walker) focus.value.set(walker.x,walker.y+.97,walker.z,1);
    else focus.value.w=0;
    lamps.forEach(({matrix},i)=>{
      const m=matrix.elements;
      const distance=walker ? Math.hypot(walker.x-m[12],walker.z-m[14]) : Infinity;
      const near=1-THREE.MathUtils.smoothstep(distance,.9,3.22);
      const strength=celebrating ? 4.7 : 2.35;
      const power=.56+night*2.55+near*strength*(night+.22);
      wicks.setColorAt(i,radiance.setRGB(power,power*.89,power*.7));
      if(i<gateLights.length) gateLights[i].intensity=night*(1.42+near*.94);
    });
    if (wicks.instanceColor) wicks.instanceColor.needsUpdate=true;
    butterflies.forEach(({body,left,right},i)=>{
      body.visible=!shelter;
      const phase=t*.66+i*2.29;
      const x=celebrating ? 5+(i===1 ? -1 : 1)*(2.05+.48*Math.sin(phase)) :
        5.34+Math.sin(phase)*1.83+.29*Math.sin(3.1*phase);
      const z=37.56+.75*Math.cos(phase)+.43*i;
      body.position.set(x,1.87+.38*i+.34*Math.sin(2.4*phase),z);
      body.rotation.y=Math.atan2(-1.83*Math.cos(phase)-.9*Math.cos(3.1*phase),.75*Math.sin(phase));
      body.rotation.z=.32*Math.sin(phase*2);
      left.rotation.z=.28+.93*Math.sin(31*t+i+1.67*Math.sin(2*phase));
      right.rotation.z=-left.rotation.z;
    });
  }
  return {root,obstacles,meadow,blooms,post,path,update};
}
