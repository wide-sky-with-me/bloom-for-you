import * as THREE from 'three';

// Blender packs skin, hair, iris and cheek warmth in the scan's bind pose.
// Keep the unmarked clothes and the separately animated eyelids on their
// original finish. A surface can also be shared by unmarked lining meshes.
export function finishPortrait(root: THREE.Object3D) {
  const paints = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  root.traverse(part => {
    if (!(part instanceof THREE.SkinnedMesh) || !part.geometry.hasAttribute('_surface')) return;
    const base = part.material;
    if (!(base instanceof THREE.MeshStandardMaterial)) return;
    let paint = paints.get(base);
    if (!paint) {
      paint = base.clone();
      paint.onBeforeCompile = shade;
      paints.set(base, paint);
    }
    part.material = paint;
  });
}

const varyings = /* glsl */ `
  varying vec4 vSurface;
  varying vec3 vComb;
  varying vec3 vRest;
`;

const shade: THREE.MeshStandardMaterial['onBeforeCompile'] = shader => {
  shader.vertexShader = 'attribute vec4 _surface;\n' + varyings + shader.vertexShader.replace(
    '#include <normal_vertex>', /* glsl */ `
    #include <normal_vertex>
    vSurface = _surface;
    vRest = position;
    // Sweep away from the parting, then follow the long locks down.
    float part = smoothstep(.705,.84,position.y);
    vec3 sweep = vec3(-.36*part,-1.+.7*part,part*(smoothstep(-.045,.045,position.z)*2.-1.));
    vComb = mat3(modelViewMatrix)*mat3(skinMatrix)*sweep;
  `);
  shader.fragmentShader = varyings + shader.fragmentShader.replace(
    '#include <roughnessmap_fragment>', /* glsl */ `
    #include <roughnessmap_fragment>
    float skin = vSurface.x;
    float hair = vSurface.y;
    float iris = vSurface.z;
    roughnessFactor = mix(roughnessFactor,.62,skin);
    roughnessFactor = mix(roughnessFactor,.52,hair);
    roughnessFactor = mix(roughnessFactor,.32,iris);
    diffuseColor.rgb *= 1. + vec3(.055,-.031,-.018)*vSurface.w*skin;
    // Limit fine variation to close shots. Derivatives are evaluated before
    // branching so distant faces stay steady during a camera move.
    float footprint = max(length(dFdx(vRest)),length(dFdy(vRest)));
    float closeUp = 1.-smoothstep(.00032,.0017,footprint);
    if (skin*closeUp>.01) {
      vec3 cells = floor(vRest*850.);
      float grain = fract(dot(fract(cells*vec3(.103,.117,.139)),vec3(19.3,23.1,17.6)))-.5;
      diffuseColor.rgb *= 1.+grain*.04*skin*closeUp;
    }
    `).replace('#include <normal_fragment_maps>', /* glsl */ `
    vec3 smoothSkin = normal;
    #include <normal_fragment_maps>
    normal = normalize(mix(normal,smoothSkin,.56*skin));
    `).replace('#include <opaque_fragment>', /* glsl */ `
    vec3 eye = normalize(vViewPosition);
    float edge = 1.-max(0.,dot(normal,eye));
    // Soft warm reflected light on the cheeks and the rim of the ears.
    outgoingLight += (totalDiffuse + totalEmissiveRadiance)*vec3(.32,.108,.074)*skin*edge*edge;
    if (hair>.01) {
      vec3 tangent = normalize(vComb-normal*dot(normal,vComb)+.0001*normal);
      #if NUM_DIR_LIGHTS > 0
        vec3 halfWay = normalize(eye+directionalLights[0].direction);
        float along = dot(tangent,halfWay);
        float satin = exp(-58.*(along-.13)*(along-.13));
        float halo = exp(-16.*(along+.29)*(along+.29));
        outgoingLight += hair*(totalDiffuse+totalEmissiveRadiance)*vec3(1.,.87,.73)
          * (.30*satin+.13*halo+.21*edge*edge);
      #endif
    }
    #include <opaque_fragment>
    `);
};
