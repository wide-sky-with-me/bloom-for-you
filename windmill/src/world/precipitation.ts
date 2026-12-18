import * as THREE from 'three';

// Tile a volume in world space around the camera so walking through rain
// gives parallax. A line's second vertex follows the same drop in time.
export function createPrecipitation(scene:THREE.Scene) {
  const motion = {value:new THREE.Vector3()};
  const wind = {value:new THREE.Vector2()};
  const light = {value:1};
  function layer(snow:boolean, count:number) {
    const vertices = snow ? 1 : 2;
    const positions = new Float32Array(count*vertices*3);
    const tips = new Float32Array(count*vertices);
    for (let i=0; i<count; i++) {
      const start = [Math.random(), Math.random(), Math.random()];
      for (let j=0;j<vertices;j++) {
        positions.set(start,(i*vertices+j)*3);
        tips[i*vertices+j]=j;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
    geo.setAttribute('tip',new THREE.BufferAttribute(tips,1));
    const material = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      uniforms:{motion,light,wind}, defines:snow ? {FLAKES:1} : {},
      vertexShader: `
        uniform vec3 motion;
        uniform vec2 wind;
        attribute float tip;
        varying float opacity;
        void main() {
          float seed = fract(position.x*711. + position.z*53.);
          vec3 field = position*vec3(19.,16.,19.);
          #ifdef FLAKES
            field += motion*vec3(.55,1.2,.55)*(.65+.5*seed);
            field.xz += .24*sin(vec2(1.7,1.)*motion.y+position.xy*42.);
          #else
            field += motion*vec3(.65,11.,.65)*(.84+.31*seed);
          #endif
          vec3 local = mod(field-cameraPosition+vec3(9.5,8.,9.5),vec3(19.,16.,19.))-vec3(9.5,8.,9.5);
          float d=length(local);
          opacity=smoothstep(.8,3.,d)*(1.-smoothstep(6.,9.5,d));
          #ifdef FLAKES
            opacity*=.57+.37*seed;
            gl_PointSize=clamp((10.+24.*seed)/max(1.,d),1.,8.);
          #else
            local+=tip*vec3(wind.x*.65,-11.,wind.y*.65)*(.008+.011*seed);
            opacity*=(.085+.41*tip)*(.6+.4*seed);
          #endif
          gl_Position=projectionMatrix*viewMatrix*vec4(local+cameraPosition,1.);
        }
      `,
      fragmentShader:`
        varying float opacity;
        uniform float light;
        void main() {
          float alpha=opacity;
          #ifdef FLAKES
            alpha*=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));
          #endif
          gl_FragColor=vec4(vec3(.73,.88,1.)*light,alpha);
        }
      `,
    });
    const object=snow ? new THREE.Points(geo,material) : new THREE.LineSegments(geo,material);
    object.renderOrder=2;
    object.frustumCulled=false;
    object.visible=false;
    scene.add(object);
    return (amount:number)=>{
      object.visible=amount>0;
      if (object.visible) geo.setDrawRange(0,Math.ceil(count*amount)*vertices);
    };
  }
  const rain = layer(false,19500), snow = layer(true,8200);
  return function update(dt:number, night:number, windX:number, windZ:number, drops:number, flakes:number, reduced:boolean) {
    rain(drops*(reduced ? .25 : 1));
    snow(flakes*(reduced ? .4 : 1));
    if (!drops && !flakes) return;
    light.value=1.1-night*.72;
    wind.value.set(windX,windZ);
    const step=dt*(reduced ? .22 : 1);
    motion.value.x += windX*step;
    motion.value.y -= step;
    motion.value.z += windZ*step;
  };
}
