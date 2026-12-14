// Project new edge samples onto the full-resolution residents in texture space.
// UV islands separate nearby surfaces like fingers, sleeves and individual locks.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Vector3 } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const sources = {
  xiaoran:'9655f989e15e55decff7ed6ca9d98ddc6610e8c8e48f2313f34536a4c84d023a',
  xiaolv:'15f5dfba0b46c5a77a9284b66eb6f8b4f57e8e9a31f77cdf0423965895869373',
};

export async function referenceMeshes(loader, ensemble, name) {
  const path = resolve(ensemble,'../../../assets/residents',name+'-motion-wave.glb');
  const input = readFileSync(path);
  assert.equal(createHash('sha256').update(input).digest('hex'),sources[name],path);
  const {scene} = await loader.setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(input.buffer.slice(input.byteOffset,input.byteOffset+input.length),'');
  return ['mesh_0','mesh_0_1'].map(id=>scene.getObjectByName(id).geometry);
}

function project(edges, reference) {
  const {index,attributes:{uv,position,normal}} = reference;
  const grid = 512, buckets = new Map();
  const cell = t => Math.floor(t*grid);
  for (const edge of edges) {
    const key = cell(edge.u)+cell(edge.v)*grid;
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(edge);
  }
  const point = new Vector3(), n = new Vector3(), tmp = new Vector3();
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
    const x=uv.getX(a), y=uv.getY(a);
    const bx=uv.getX(b)-x, by=uv.getY(b)-y, cx=uv.getX(c)-x, cy=uv.getY(c)-y;
    const det=bx*cy-by*cx;
    if (!det) continue;
    const right=cell(x+Math.max(0,bx,cx)), top=cell(y+Math.max(0,by,cy));
    for(let v=cell(y+Math.min(0,by,cy));v<=top;v++) {
      for(let u=cell(x+Math.min(0,bx,cx));u<=right;u++) {
        const bucket=buckets.get(u+grid*v);
        if (!bucket) continue;
        for (const sample of bucket) {
          const s=((sample.u-x)*cy-(sample.v-y)*cx)/det;
          const t=((sample.v-y)*bx-(sample.u-x)*by)/det;
          if (s<0 || t<0 || s+t>1) continue;
          const interpolate = (target,attr) => target.fromBufferAttribute(attr,a).multiplyScalar(1-s-t)
            .addScaledVector(tmp.fromBufferAttribute(attr,b),s).addScaledVector(tmp.fromBufferAttribute(attr,c),t);
          interpolate(point,position);
          const d=point.distanceTo(sample.rest);
          if (d>=sample.limit) continue;
          interpolate(n,normal).normalize();
          if (n.dot(sample.normal)<.45) continue;
          sample.limit=d;
          sample.offset=point.clone().sub(sample.rest);
          sample.surface=n.clone();
        }
      }
    }
  }
}

function splitEdges(indices, rest, positions, normals, uv, reference) {
  const count=positions.length/3, edges=new Map();
  const key=(a,b)=>Math.min(a,b)*count+Math.max(a,b);
  for(let i=0;i<indices.length;i++) {
    const k=key(indices[i],indices[i%3===2 ? i-2 : i+1]);
    edges.set(k,(edges.get(k)??0)+1);
  }
  const samples=[], midpoints=new Map();
  for (const [k,uses] of edges) {
    // Leave the original boundaries against the face, cuff and UV seams intact.
    if (uses!==2) continue;
    const a=Math.floor(k/count), b=k%count;
    const pa=new Vector3().fromArray(positions,a*3), pb=new Vector3().fromArray(positions,b*3);
    const length=pa.distanceTo(pb);
    const y=(pa.y+pb.y)*.5, z=Math.abs(pa.z+pb.z)*.5;
    const detail=y>.6 || y<.11 || (y>.23 && y<.55 && z>.115);
    if (length<(detail ? .004 : .009)) continue;
    const midpoint=new Vector3().fromBufferAttribute(rest,a).lerp(new Vector3().fromBufferAttribute(rest,b),.5);
    const normal=new Vector3().fromArray(normals,a*3).add(new Vector3().fromArray(normals,b*3)).normalize();
    const u=(uv[a*2]+uv[b*2])*.5, v=(uv[a*2+1]+uv[b*2+1])*.5;
    midpoints.set(k,count+samples.length);
    const lining = u===uv[a*2] && v===uv[a*2+1];
    const span = Math.abs(pa.x-pb.x);
    samples.push({a,b,u,v,normal,rest:midpoint,limit:Math.min(.005,length*.32),lining,span});
  }
  project(samples,reference);
  const triangles=[];
  for (let i=0;i<indices.length;i+=3) {
    let a=indices[i], b=indices[i+1], c=indices[i+2];
    let ab=midpoints.get(key(a,b)), bc=midpoints.get(key(b,c)), ca=midpoints.get(key(c,a));
    if (ab && bc && ca) {
      triangles.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
    } else if (!ab && !bc && !ca) {
      triangles.push(a,b,c);
    } else {
      // Rotate so AB is split and CA is intact, retaining the original winding.
      while (!ab || ca) {
        [a,b,c]=[b,c,a];
        [ab,bc,ca]=[bc,ca,ab];
      }
      triangles.push(a,ab,c);
      if (bc) triangles.push(ab,b,bc, ab,bc,c);
      else triangles.push(ab,b,c);
    }
  }
  return {samples,triangles};
}

// Merge by joint ID before selecting four influences. Rounding the residual
// into the strongest influence keeps each normalized byte quartet at 255.
function skin(joints,weights,a,b,i) {
  const influences=new Map();
  for(const vertex of [a,b]) for(let j=vertex*4;j<vertex*4+4;j++) {
    if(weights[j]) influences.set(joints[j],(influences.get(joints[j])??0)+weights[j]);
  }
  const top=[...influences].sort((a,b)=>b[1]-a[1]).slice(0,4);
  const sum=top.reduce((s,[,w])=>s+w,0);
  joints.fill(0,i,i+4);
  weights.fill(0,i,i+4);
  let residual=255;
  top.forEach(([id,w],j)=>{
    joints[i+j]=id;
    weights[i+j]=Math.round(w*255/sum);
    residual-=weights[i+j];
  });
  weights[i]+=residual;
}

export function surfaceDetail(gltf, chunks, jobs) {
  const data=Buffer.concat(chunks), replacements=new Map();
  const views=gltf.bufferViews.map(v=>data.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength));
  function attribute(index) {
    const a=gltf.accessors[index], bytes=views[a.bufferView];
    const Type={5121:Uint8Array,5123:Uint16Array,5126:Float32Array}[a.componentType];
    const size={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    assert.ok(Type && size && !a.byteOffset && !a.sparse);
    return new Type(bytes.buffer,bytes.byteOffset,a.count*size);
  }
  function replace(index,array,count) {
    const a=gltf.accessors[index];
    assert.ok(!replacements.has(a.bufferView));
    replacements.set(a.bufferView,Buffer.from(array.buffer,array.byteOffset,array.byteLength));
    a.count=count;
  }
  for (const {primitive,rest,reference} of jobs) {
    const {indices,attributes,targets=[]}=primitive;
    const {POSITION,NORMAL,TEXCOORD_0,JOINTS_0,WEIGHTS_0}=attributes;
    const {samples,triangles}=splitEdges(attribute(indices),rest,attribute(POSITION),attribute(NORMAL),
      attribute(TEXCOORD_0),reference);
    const count=rest.count+samples.length;
    const projected=samples.filter(s=>s.surface).length;
    console.log('Projected',projected,'of',samples.length,'new samples,',triangles.length/3,'triangles');
    assert.ok(projected>samples.length*.5);
    const arrays=new Map();
    for(const index of [attributes,...targets].flatMap(obj=>Object.values(obj))) {
      const src=attribute(index), size=src.length/rest.count;
      const out=new src.constructor(count*size);
      out.set(src);
      samples.forEach(({a,b},j)=>{
        for(let k=0;k<size;k++) out[(rest.count+j)*size+k]=(src[a*size+k]+src[b*size+k])*.5;
      });
      arrays.set(index,out);
      replace(index,out,count);
    }
    const pos=arrays.get(POSITION), norms=arrays.get(NORMAL);
    const bounds=gltf.accessors[POSITION];
    samples.forEach(({a,b,normal,surface,offset,lining,span},j)=>{
      const i=rest.count+j;
      skin(arrays.get(JOINTS_0),arrays.get(WEIGHTS_0),a,b,i*4);
      const y=pos[i*3+1], side=Math.abs(pos[i*3+2]);
      const underChin = pos[i*3]>.01 && y>.57 && y<.77 && side<.14;
      const innerSleeve = y>.30 && y<.53 && side>.065 && side<.15;
      if (lining) {
        // Bow the interior of the cap between the front and back rims.
        pos[i*3+2]+=Math.sign(normal.z)*Math.min(.009,span*span*2.7);
      } else if (surface && !underChin && !innerSleeve) {
        // Keep the sculpted silhouette and only restore local relief. Do not
        // transfer tangential UV distortion or the scan's original body shape.
        const h=normal.dot(offset)*.86;
        for(let k=0;k<3;k++) {
          pos[i*3+k]+=h*normal.getComponent(k);
          bounds.min[k]=Math.min(bounds.min[k],pos[i*3+k]);
          bounds.max[k]=Math.max(bounds.max[k],pos[i*3+k]);
        }
        normal.lerp(surface,.64).normalize();
      }
      normal.toArray(norms,i*3);
    });
    const Type=count>65535 ? Uint32Array : Uint16Array;
    replace(indices,new Type(triangles),triangles.length);
    Object.assign(gltf.accessors[indices],{componentType:count>65535 ? 5125 : 5123,min:[0],max:[count-1]});
    for (const a of [gltf.accessors[NORMAL],gltf.accessors[JOINTS_0],gltf.accessors[WEIGHTS_0]]) {
      delete a.min;
      delete a.max;
    }
  }
  let size=0;
  const buffers=[];
  gltf.bufferViews.forEach((view,i)=>{
    const bytes=replacements.get(i)??views[i], pad=Buffer.alloc((-bytes.length)&3);
    view.byteOffset=size;
    view.byteLength=bytes.length;
    buffers.push(bytes,pad);
    size+=bytes.length+pad.length;
  });
  gltf.buffers[0].byteLength=size;
  return buffers;
}
