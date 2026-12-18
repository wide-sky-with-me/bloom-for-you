import * as THREE from 'three';
import type { WaterUniforms } from '../shaders/hd2dShaders.ts';
import { cottage, picnicCenter } from '../tour.ts';
import { hash2, pathX, sampleIslandHeight } from './terrain.ts';

type Plants = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

// Blender's leaf normals describe the whole crown. The two sides of a folded
// spray should therefore see the same sky, even when viewed from below.
export function leafLighting(material: THREE.MeshStandardMaterial, weather: WaterUniforms, fadeEnd = 0) {
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  material.customProgramCacheKey = () => 'foliage-' + !!fadeEnd + '-' + !!still;
  material.onBeforeCompile = shader => {
    shader.uniforms.uTime = weather.uTime;
    shader.uniforms.uBreeze = weather.uBreeze;
    shader.uniforms.uFadeEnd = {value:fadeEnd};
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal *= faceDirection;');
    shader.vertexShader = 'uniform float uTime, uBreeze, uFadeEnd;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      #if defined(USE_INSTANCING)
        mat4 plant = modelMatrix * instanceMatrix;
      #elif defined(USE_BATCHING)
        mat4 plant = modelMatrix * batchingMatrix;
      #else
        mat4 plant = modelMatrix;
      #endif
      vec3 base = plant[3].xyz;
      ${fadeEnd ? `
        float d = distance(base,cameraPosition);
        transformed *= 1.-smoothstep(uFadeEnd*.59,uFadeEnd,d);
        float flex = transformed.y * max(0.,transformed.y) * .78;
      ` : `
        float flex = (1. - uv.y)*.019;
        base.xz += position.xz;
      `}
      ${still ? '' : `
        float gust = sin(dot(base.xz,vec2(.89,.49))-uTime*1.8);
        float flutter = sin(base.z*3.2+position.y*2.9-uTime*3.1);
        vec2 push = vec2(gust+.27*flutter,.43*gust-.3*flutter)*flex*min(2.,uBreeze*.28);
        transformed.xz += vec2(dot(push,plant[0].xz),dot(push,plant[2].xz));
      `}
    `);
  };
}

// One small fan of arching blades. The central blade of a flowering tuft
// carries a tilted, five-petal head and a golden eye.
function tuft(flower: boolean) {
  const points: number[] = [], colors: number[] = [], normals: number[] = [], indices: number[] = [];
  const tint = new THREE.Color();
  function vertex(x: number, y: number, z: number, color: string, nx = 0, nz = 0) {
    points.push(x,y,z);
    colors.push(...tint.set(color).toArray());
    const k = 1 / Math.hypot(nx,1,nz);
    normals.push(nx*k,k,nz*k);
  }
  for (let i=0; i<7; i++) {
    const a = i*2.4, x = Math.cos(a), z = Math.sin(a);
    const stem = flower && !i;
    const r = stem ? 0 : .022 + i*.012;
    const h = stem ? .246 : .088 + .077*hash2(i+.6,7);
    const w = stem ? .004 : .007 + .005*hash2(4,i);
    const k = points.length/3;
    for (const side of [-1,1]) {
      vertex(x*r+z*w*side,-.022,z*r-x*w*side,'#4f783d');
      vertex(x*r*1.32+z*w*side*.78,h*.62,z*r*1.32-x*w*side*.78,'#82aa50',x*.42,z*.42);
    }
    vertex(x*r*2.12,h,z*r*2.12,i%2 ? '#b4ca64' : '#8cb954',x*.38,z*.38);
    indices.push(k,k+1,k+2,k+2,k+1,k+3,k+1,k+4,k+3);
  }
  if (flower) {
    for (let i=0;i<5;i++) {
      const a = i*2*Math.PI/5, k = points.length/3;
      function petal(t: number, r: number, h: number, color: string) {
        const z = Math.sin(a+t)*r;
        vertex(Math.cos(a+t)*r, .246 + h - z*.58,z,color,0,.54);
      }
      petal(0,0,.011,'#ffa832');
      petal(-.63,.014,0,'#ffdc63');
      petal(.63,.014,0,'#ffdc63');
      petal(-.44,.043,.006,'#fff7ec');
      petal(.44,.043,.006,'#fff7ec');
      petal(0,.054,.012,'#ffffff');
      indices.push(k,k+1,k+2,k+1,k+3,k+2,k+3,k+4,k+2,k+3,k+5,k+4);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return geometry;
}

function reserved(x: number, z: number) {
  return (Math.abs(x-picnicCenter[0])<2.19 && Math.abs(z-picnicCenter[2])<1.47)
    || (Math.abs(x-cottage[0])<4.1 && Math.abs(z-cottage[2])<3.62)
    || (z>35.35 && Math.abs(x-pathX(z))<1.44);
}

export function createMeadow(terrain: THREE.BufferGeometry, weather: WaterUniforms) {
  const group = new THREE.Group();
  group.name = 'Meadow';
  const {position, aSplat} = terrain.attributes;
  const tiles = new Map<string, {flower:boolean; points:number[]}>();
  // Re-use the road, plaza and field masks, so every rebuild (including
  // loading an edited map) grows exactly the same patches on free ground.
  for (let i=0;i<position.count;i++) {
    if (position.getY(i)<.58 || Math.max(aSplat.getX(i),aSplat.getY(i),aSplat.getZ(i))>.12) continue;
    const cx = position.getX(i), cz = position.getZ(i);
    const cover = .5+.24*Math.sin(cx*1.57+cz*.74)+.23*Math.sin(cz*2.4-cx*.32);
    for (let j=0;j<5;j++) {
      if (hash2(i,j+.2)>.13+cover) continue;
      const x = cx+.78*(hash2(i+.34,j)-.5), z = cz+.78*(hash2(j,i+.91)-.5);
      const y = sampleIslandHeight(x,z);
      if (y<.49 || reserved(x,z)) continue;
      const flower = cover>.61 && hash2(x,z)<.19;
      const size = flower ? 24 : 12;
      const key = [Math.floor(x/size), Math.floor(z/size), size].join('/');
      let tile = tiles.get(key);
      if (!tile) {
        tile = {flower, points:[]};
        tiles.set(key,tile);
      }
      const s = .54+.36*cover+.61*hash2(z,x);
      tile.points.push(x,y,z,flower ? s*1.31 : s);
    }
  }

  const batches: {mesh:Plants; range:number}[] = [];
  function layer(flower:boolean, range:number) {
    const material = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.92});
    leafLighting(material,weather,range);
    return {geometry:tuft(flower),material,range};
  }
  const grass = layer(false,23), daisy = layer(true,52);
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), color = new THREE.Color();
  for (const {flower, points} of tiles.values()) {
    const {geometry, material, range} = flower ? daisy : grass;
    const mesh = new THREE.InstancedMesh(geometry,material,points.length/4);
    mesh.name = flower ? 'Daisies' : 'Grass';
    mesh.receiveShadow = true;
    for (let i=0;i<points.length;i+=4) {
      const x=points[i], y=points[i+1], z=points[i+2], s=points[i+3];
      const r=hash2(x+1,z);
      matrix.makeRotationY(r*6.28).scale(scale.set(s,s*(.75+.32*r),s)).setPosition(x,y,z);
      mesh.setMatrixAt(i/4,matrix);
      if (flower) color.set(r<.28 ? '#ffc2ce' : r<.53 ? '#ffe499' : '#fffdf5');
      else color.setRGB(.68+.32*r,.81+.19*r,.8+.2*r);
      mesh.setColorAt(i/4,color);
    }
    mesh.computeBoundingSphere();
    group.add(mesh);
    batches.push({mesh,range});
  }

  return {
    group,
    update(eye: THREE.Vector3) {
      for (const {mesh,range} of batches) mesh.visible = mesh.boundingSphere!.distanceToPoint(eye)<range;
    },
    dispose() {
      group.removeFromParent();
      for (const {mesh} of batches) mesh.dispose();
      for (const bed of [grass,daisy]) {
        bed.geometry.dispose();
        bed.material.dispose();
      }
    },
  };
}
