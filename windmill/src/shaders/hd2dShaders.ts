import * as THREE from 'three';
import type { AssetBundle } from '../world/assets.ts';

/**
 * 1. Soft Miniature Lens Post-Process Shader (Smooth Bokeh Tilt-Shift + Soft Pastel Filmic Grade)
 *    Zero pixelation, soft luminous shadows, gentle aerial warmth.
 */
export const SoftLensShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uFocusY: { value: 0.50 },
    uFocusBand: { value: 0.24 },
    uBlurStrength: { value: 0.36 },
    uWarmth: { value: 0.06 },
    uNightTint: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusBand;
    uniform float uBlurStrength;
    uniform float uWarmth;
    uniform float uNightTint;
    varying vec2 vUv;

    void main() {
      float dy = abs(vUv.y - uFocusY);
      float coc = smoothstep(uFocusBand, 0.54, dy) * uBlurStrength;

      vec3 col = texture2D(tDiffuse, vUv).rgb;

      if (coc > 0.002) {
        vec2 radius = (1.0 / uResolution) * (coc * 8.0);
        vec3 acc = col * 1.4;
        float wSum = 1.4;
        for (int i = 1; i <= 16; i++) {
          float fi = float(i);
          float r = sqrt(fi / 16.0);
          float th = fi * 2.39996323;
          vec2 off = vec2(cos(th), sin(th)) * r * radius;
          vec3 s = texture2D(tDiffuse, clamp(vUv + off, 0.001, 0.999)).rgb;
          float luma = dot(s, vec3(0.299, 0.587, 0.114));
          float w = 1.0 + smoothstep(0.72, 1.2, luma) * 0.9;
          acc += s * w;
          wSum += w;
        }
        col = acc / wSum;
      }

      // Gentle shadow softness (keeps shadows velvety without washing out midtones)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 liftedShadow = mix(vec3(0.012, 0.018, 0.028), vec3(0.005, 0.012, 0.025), uNightTint);
      col = col + liftedShadow * (1.0 - smoothstep(0.0, 0.35, luma));

      // Gentle warm/cool atmospheric balance + subtle vibrance
      vec3 highTint = vec3(1.0 + uWarmth * 0.32, 1.0 + uWarmth * 0.10, 1.0 - uWarmth * 0.10);
      vec3 lowTint = mix(vec3(0.96, 0.98, 1.04), vec3(0.86, 0.92, 1.12), uNightTint);
      col *= mix(lowTint, highTint, smoothstep(0.15, 0.85, luma));
      float gray = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(gray), col, 1.12);

      // Very subtle edge framing (no heavy dark vignette)
      vec2 c = (vUv - 0.5) * vec2(1.05, 1.0);
      col *= 1.0 - dot(c, c) * 0.14;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Shared Analytical Island & Curving River Height Function (Mirrored in GLSL & TS!)
 * Ensures water depth, coastal surf foam, and 3D terrain mesh match 1:1 with millimeter precision.
 */
const NOISE = /* glsl */ `
  float hash2(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash2(i + vec2(0.0, 0.0)), hash2(i + vec2(1.0, 0.0)), u.x),
      mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

`;

export const ISLAND_GLSL_HEIGHT = /* glsl */ `
  ${NOISE}
  float riverCenterZ(float x) {
    return -9.5 + 0.0082 * x * x + 1.8 * sin(x * 0.075);
  }

  float sampleIslandHeight(vec2 xz) {
    // Organic coastal silhouette (approx 136m wide x 98m deep)
    vec2 q = vec2(xz.x / 66.0, xz.y / 47.0);
    float ang = atan(q.y, q.x);
    float coastWarp = 0.12 * sin(ang * 3.0 + 0.6)
                    + 0.08 * cos(ang * 5.0 - 0.8)
                    + 0.05 * sin(ang * 7.0 + 1.9)
                    + (vnoise(xz * 0.045) - 0.5) * 0.14;
    float r = length(q) + coastWarp;

    // Base island dome rising gently from seabed (-2.2m) to sunlit meadows (+1.15m)
    float baseH = 1.35 - smoothstep(0.68, 1.12, r) * 3.55;

    // Northern wooded hillside ridge (z < -16)
    float northHill = smoothstep(-13.0, -34.0, xz.y) * smoothstep(1.02, 0.45, r) * 2.35;
    baseH += northHill + (vnoise(xz * 0.07) - 0.5) * 0.32 * smoothstep(1.05, 0.6, r);

    // Two small scenic southwest coastal islets (like video 0:05!)
    float islet1 = 0.95 - smoothstep(2.5, 6.8, length(xz - vec2(-58.0, 26.0))) * 2.6;
    float islet2 = 0.85 - smoothstep(2.0, 5.8, length(xz - vec2(-24.0, 46.0))) * 2.5;
    baseH = max(baseH, max(islet1, islet2));

    // Lighthouse rocky promontory at (+40, +23)
    float prom = 1.05 - smoothstep(4.2, 9.5, length(xz - vec2(40.0, 23.0))) * 2.2;
    baseH = max(baseH, prom);

    // Carve the graceful curving Crescent River seamlessly all the way into both ocean bays!
    float rz = riverCenterZ(xz.x);
    float estuaryWiden = smoothstep(32.0, 56.0, abs(xz.x)) * 5.2;
    float halfW = 3.25 + 0.45 * sin(xz.x * 0.11) + estuaryWiden;
    float dRiver = abs(xz.y - rz);
    float riverCut = (1.0 - smoothstep(halfW - 1.1, halfW + 1.8, dRiver)) * 2.35;
    baseH -= riverCut;

    // Western Gazebo Lagoon at (-44, 6.5)
    float dLagoon = length((xz - vec2(-44.0, 6.5)) * vec2(0.85, 1.15));
    baseH -= (1.0 - smoothstep(5.5, 9.5, dLagoon)) * 2.15;

    // Eastern Sakura Spring Pond at (+46, -2.5)
    float dPond = length((xz - vec2(46.0, -2.5)) * vec2(1.0, 1.15));
    baseH -= (1.0 - smoothstep(3.6, 6.2, dPond)) * 1.75;

    // Flatten Central Fountain Plaza smoothly around (-1, 0)
    float dPlaza = length((xz - vec2(-1.0, 0.5)) * vec2(0.075, 0.12));
    float plazaFlat = 1.0 - smoothstep(0.65, 1.15, dPlaza);
    baseH = mix(baseH, 0.88, plazaFlat * 0.78);

    return baseH;
  }
`;

export interface WaterUniforms {
  uOvercast: { value: number };
  uDrift: { value: THREE.Vector2 };
  uBreeze: { value: number };
  uRain: { value: number };
  uLightning: { value: number };
  uBirthday: { value: number };
  uWish: { value: THREE.Vector4 };
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSkyColor: { value: THREE.Color };
  uShallowColor: { value: THREE.Color };
  uDeepColor: { value: THREE.Color };
  uCloudColor: { value: THREE.Color };
  uSunGlintColor: { value: THREE.Color };
  uNightFactor: { value: number };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
}

// Both shaders use the same horizon and bearings. The night-time directional
// key still lights the village, but must not draw a second disk in the sky.
const COASTAL_LIGHT = /* glsl */ `
  uniform vec3 uSkyColor, uSunDir, uFogColor, uSunGlintColor, uCloudColor;
  uniform float uNightFactor, uTime, uBirthday, uOvercast, uBreeze, uRain, uLightning;
  uniform vec2 uDrift;

  const vec3 moonDir = normalize(vec3(.035, .077, 1.));

  // Hash all four corners together. The terrain hash must stay in sync
  // with walking, but its short period would visibly tile on the open sea.
  float windNoise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    vec2 u = f*f*(3.-2.*f);
    vec4 x = fract((cell.x + vec4(0.,1.,0.,1.)) * .1031);
    vec4 y = fract((cell.y + vec4(0.,0.,1.,1.)) * .2173);
    vec4 k = x * (x+33.51) + y * (y+24.19);
    vec4 h = fract((x+k)*(y+k));
    return mix(mix(h.x,h.y,u.x),mix(h.z,h.w,u.x),u.y);
  }

  float moonlight() { return smoothstep(.33, .81, uNightFactor); }
  float twilight() { return 1. - smoothstep(.34, .48, uSunDir.y); }
  vec3 skyGradient(float height, float night, float dusk) {
    vec3 daylight = mix(uFogColor * 1.28, uSkyColor * vec3(.36,.78,1.06), 1.-exp(-height*9.));
    vec3 ember = mix(vec3(1.36,.48,.19), vec3(.053,.085,.2), 1.-exp(-height*8.));
    ember += vec3(.32,.033,.062) * exp(-abs(height-.12)*10.);
    vec3 violet = mix(vec3(.068,.087,.154),vec3(.188,.068,.163),uBirthday);
    vec3 midnight = mix(violet,vec3(.002,.008,.036),1.-exp(-height*12.));
    return mix(mix(daylight, ember, dusk), midnight, night);
  }
`;

export function coastalSky(uniforms: WaterUniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 ray;
      void main() {
        ray = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      varying vec3 ray;
      ${COASTAL_LIGHT}

      float cloud(vec2 p) {
        float f = 0.;
        float a = .54;
        for (int i = 0; i < 5; i++) {
          f += windNoise(p) * a;
          p = mat2(1.72, 1.14, -1.14, 1.72) * p + vec2(9.6, 7.4);
          a *= .5;
        }
        return f;
      }

      // Jitter within separate angular grids. Keep subpixel stars visible on
      // narrow screens while letting the largest ones twinkle independently.
      vec3 stars(vec2 p, float size, float density) {
        vec2 cell = floor(p);
        float seed = hash2(cell + 7.4);
        vec2 center = .15 + .7 * vec2(hash2(cell), hash2(cell + 27.));
        vec2 offset = fract(p) - center;
        float r2 = dot(offset,offset)/(size*size);
        float bright = smoothstep(1.-density, 1., seed);
        float twinkle = .82 + .18*sin(seed * 77. + uTime*(.6+seed));
        float spark = exp(-r2*2.2) + .082*bright*exp(-r2*.18);
        return mix(vec3(.46,.7,1.),vec3(1.,.83,.54),center.x) * spark * bright * twinkle;
      }

      void main() {
        vec3 d = normalize(ray);
        if (d.y < -.009) {
          gl_FragColor = vec4(uFogColor,1.);
          return;
        }
        float elevation = max(0., d.y);
        float night = moonlight(), dusk = twilight();
        vec3 color = skyGradient(elevation, night, dusk);
        float sun = clamp(dot(d, uSunDir),0.,1.);
        float moon = clamp(dot(d,moonDir),0.,1.);
        float halo = pow(moon,48.);
        vec2 uv = d.xz * 1.15 / (elevation + .14) - uDrift;
        float n = cloud(uv);
        float clouds = smoothstep(.42,.72,n+.31*uOvercast)*smoothstep(.008,.11,elevation);
        vec3 vapor = uCloudColor;
        if (night < 1.) {
          float rim = smoothstep(.34,.73,n + (n-cloud(uv + vec2(.025,.05)))*2.);
          vapor = mix(.64*uCloudColor, 1.67*uSunGlintColor, rim);
          vapor = mix(vapor,mix(vec3(.16,.08,.16),vec3(1.33,.45,.22),rim),dusk);
          color += (1.-night) * uSunGlintColor * (pow(sun,18.)*.33 + pow(sun,90.)*.84);
        }
        if (night > 0.) {
          // The winter band stays fixed on the sky dome as the clouds drift.
          vec2 sphere = d.xy / (1.+abs(d.z)) * 2.;
          float dust = cloud(sphere*8. + 14.);
          float lane = dot(d, normalize(vec3(-.5,1.,-.34))) + (dust-.5)*.16;
          float band = exp(-abs(lane)*8.);
          float gap = smoothstep(.23,.74,dust + .13*(windNoise(sphere*426.)-.5));
          vec3 nebula = mix(vec3(.035,.125,.24),vec3(.31,.115,.216),dust) * band*gap;
          nebula += vec3(.019,.059,.103)*exp(-abs(lane+.08)*9.);
          vec2 sky = vec2(atan(d.x,d.z),asin(clamp(d.y,-1.,1.)));
          vec3 points = stars(sky*26.,.048,.29) * 1.29 + stars(sky*76.,.095,.23)*(.31+.68*band);
          color += night*smoothstep(.012,.17,elevation)*(points+nebula*mix(.42,1.,uBirthday));
          color += night*vec3(.075,.095,.152)*halo;
          vapor = mix(vapor,vec3(.034,.048,.092)+vec3(.18,.16,.22)*halo,night);
        }
        color = mix(color,vapor,clouds*(1.-night*.62));
        color += (1.-night) * uSunGlintColor * 4. * smoothstep(.99932,.99946,sun);
        if (night > 0.) {
          vec3 pearl = vec3(1.,.91,.74);
          color += night * pearl * (.26*pow(moon,330.) + .33*pow(moon,1460.));
          if (moon > .9995) {
            float maria = cloud(d.xy*127. + 9.);
            color = mix(color, pearl*(.62+1.6*maria),night*smoothstep(.99955,.99963,moon));
          }
        }
        if (uOvercast > 0.) {
          vec3 bank = mix(uFogColor*.68,uCloudColor,smoothstep(.19,.82,n));
          bank *= (1.-.41*uRain)*(.82+.22*n);
          bank += uLightning * vec3(.52,.67,1.) * smoothstep(.28,.76,n) * pow(max(0.,dot(d,normalize(vec3(.54,.35,1.)))),6.);
          float veil = uOvercast*mix(.48,1.,smoothstep(.04,.36,n+.2*uOvercast));
          color = mix(color, bank, smoothstep(.0,.95,veil));
        }
        vec2 azimuth = d.xz/max(length(d.xz),.001);
        for (int i=0; i<2; i++) {
          vec2 p = azimuth * (7. + float(i)*5.) + 8.7;
          float ridge = .088 * vnoise(p) + .019 * vnoise(p*3.9) + .004*vnoise(p*19.);
          ridge -= .051 + float(i)*.023;
          vec3 rock = uFogColor * (vec3(.52,.69,.84) - float(i)*.25);
          color = mix(color, rock, 1.-smoothstep(ridge-.002, ridge+.002, d.y));
        }
        color = mix(uFogColor, color, smoothstep(-.009, .009, d.y));
        gl_FragColor = vec4(color, 1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1;
  return sky;
}

/**
 * 2. Smooth Continuous Ocean, Lagoon & Curving River Material
 *    Directional ripples, sky reflections and foam at the moving waterline.
 */
export function createCoastalWaterMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: WaterUniforms;
} {
  const uniforms: WaterUniforms = {
    uOvercast: {value:0},
    uBreeze: {value:3},
    uRain: {value:0},
    uLightning: {value:0},
    uDrift: {value:new THREE.Vector2()},
    uBirthday: {value:0},
    uWish: {value:new THREE.Vector4(0,0,0,0)},
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.65, 0.45).normalize() },
    uSkyColor: { value: new THREE.Color('#c8dcf0') },
    uShallowColor: { value: new THREE.Color('#5dc2c4') },
    uDeepColor: { value: new THREE.Color('#3b6fa1') },
    uCloudColor: { value: new THREE.Color('#e8f1fa') },
    uSunGlintColor: { value: new THREE.Color('#fff5dc') },
    uNightFactor: { value: 0 },
    uFogColor: { value: new THREE.Color('#ccdae8') },
    uFogDensity: { value: 0.0042 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x * 0.35 + uTime * 1.2) * 0.025 + cos(wp.z * 0.42 - uTime * 0.95) * 0.02;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${COASTAL_LIGHT}
      uniform vec3 uShallowColor, uDeepColor;
      uniform vec4 uWish;
      uniform float uFogDensity;
      varying vec3 vWorldPos;

      ${ISLAND_GLSL_HEIGHT}

      void main() {
        vec2 xz = vWorldPos.xz;
        vec3 toEye = cameraPosition - vWorldPos;
        float dist = length(toEye);
        vec3 view = toEye / dist;
        float night = moonlight(), dusk = twilight();

        // Filter short ripples as they approach the horizon. The long wave
        // train distorts both finer ones, avoiding a rigid grid on the shoal.
        float footprint = length(fwidth(xz));
        float resolved = 1. - smoothstep(.18,1.6,footprint);
        float detail = 1. - smoothstep(.025,.25,footprint);
        float swell = windNoise(xz * vec2(.47,1.36) + vec2(.07,.48)*uTime)-.5;
        vec2 run = vec2(xz.x + .26*xz.y, xz.y-.26*xz.x + .12*swell);
        float chop = windNoise(run*vec2(1.48,6.8) + vec2(.32,.94)*uTime)-.5;
        float lace = windNoise(vec2(xz.x*.84+xz.y*.39,xz.y+ .08*xz.x)*vec2(5.3,15.6)
                           + vec2(chop, .88*swell) - vec2(.21,1.3)*uTime)-.5;
        float crest = swell*.73 + chop*(.23+.77*resolved) + lace*detail;
        crest *= (.37+.25*resolved+.38*detail)*(.76+.08*uBreeze);
        vec3 normal = normalize(vec3(.134*(swell-chop*resolved+lace*detail),1.,.227*crest));
        vec3 reflected = reflect(-view,normal);
        float facing = clamp(dot(view,normal),0.,1.);
        float fresnel = pow(1.-facing,3.);

        float coast = length(xz);
        float depth = vWorldPos.y + 2.2;
        if (coast < 76.) {
          float terrain = mix(sampleIslandHeight(xz),-2.2,smoothstep(58.,76.,coast));
          depth = vWorldPos.y-terrain;
          if (depth < -.05) discard;
        }
        float shallows = smoothstep(.0,1.56,depth + .12*swell);
        // Blend the submerged ends of the river into the outer sand bank.
        float bank = length(xz / vec2(66.,47.)) + .13*(windNoise(xz*.062)-.5);
        float offshore = smoothstep(.9,1.38,bank);
        shallows = mix(shallows,.31+.69*offshore, smoothstep(.12,.86,depth)*smoothstep(.7,.99,bank));
        vec3 water = mix(uShallowColor, uDeepColor, shallows);
        water *= mix(.77,.44,night) * (1.+.36*crest) * (1.-.28*uRain);
        vec3 sky = skyGradient(clamp(reflected.y,.0,1.),night,dusk);
        water = mix(water, sky, .035 + (.32+.145*night)*fresnel);

        // A diffuse track beneath the light, broken into streaks by the
        // short waves. Use the same ray for the hand-triggered reflections.
        vec2 bearing = -view.xz / max(length(view.xz), .001);
        vec3 light = normalize(mix(uSunDir,moonDir,night));
        float alignment = max(0.,dot(bearing,normalize(light.xz)));
        float specular = clamp(dot(reflected,light),0.,1.);
        float glimmer = smoothstep(.12,.66,chop*resolved+.73*lace*detail+.31*swell);
        float track = pow(alignment,184.)*(.04+.96*fresnel);
        vec3 tint = mix(uSunGlintColor,vec3(.88,.87,1.),night);
        float streak = pow(specular,800.) * (.32+1.6*glimmer);
        float glow = pow(specular,49.) * .106;
        water += tint * (streak+glow+track*(.055+.74*glimmer))*(1.-uOvercast*.93);
        if (uRain > .01 && dist < 29.) {
          vec2 grid = xz*3.5;
          float seed = fract(dot(floor(grid), vec2(.6349,.3851)));
          float life = fract(uTime*2.1 + seed*27.);
          float ring = length(fract(grid)-.5) - .46*life;
          float ripple = 1.-smoothstep(.013, .05+min(.15,footprint), abs(ring));
          water += uCloudColor * ripple * (1.-life) * uRain * .33 * detail;
        }
        water += uCloudColor * glimmer * (.075+.19*fresnel);
        if (uBirthday*night > 0.) {
          float slope = bearing.x + crest*.065;
          float reflection = exp(-abs(slope-uWish.w)*11.);
          water += night*(uWish.rgb*reflection*(.09+glimmer*(.24+2.72*fresnel))
                      + vec3(.26,.13,.45)*track*glimmer + vec3(.026,.013,.054)*fresnel);
        }

        if (depth < .62) {
          float wave = .066*sin(dot(xz,vec2(.6,.5))-uTime*2.1);
          float wetEdge = depth + wave + .092*crest;
          float foam = 1. - smoothstep(.01,.22,wetEdge);
          float spray = 1. - smoothstep(.0,.086,abs(wetEdge-.35));
          vec3 foamColor = mix(vec3(.86,.96,.99), vec3(.14,.23,.38),night);
          water = mix(water, foamColor, (.82*foam+.33*spray)*(.73+.26*chop+.28*lace));
        }
        float alpha = mix(.72,1.,smoothstep(0.,.45,depth));
        float fog = 1. - exp(-pow(dist*uFogDensity,2.));
        gl_FragColor = vec4(mix(water,uFogColor,fog),alpha);
      }
    `,
  });

  return { material, uniforms };
}

/**
 * 3. Smooth Multi-Layer Terrain Splatting Hook on MeshStandardMaterial
 *    Blends Coastal Sand, Sunlit Meadow Grass, Soft Earth Lanes, and Cream Travertine Plaza
 *    via per-vertex weights (`aSplat`: x=road, y=plaza, z=wheatSoil) + elevation!
 */
export function createTerrainSplatMaterial(textures: AssetBundle['textures'], weather: WaterUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.90,
    metalness: 0.0,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tGrass = { value: textures.grass };
    shader.uniforms.tGrassDetail = { value: textures.grassDetail };
    shader.uniforms.tGrassNormal = { value: textures.grassNormal };
    shader.uniforms.uRain = weather.uRain;
    shader.uniforms.tSand = { value: textures.sand };
    shader.uniforms.tPath = { value: textures.path };
    shader.uniforms.tPlaza = { value: textures.plaza };

    shader.vertexShader =
      /* glsl */ `
      attribute vec3 aSplat;
      varying vec3 vSplat;
      varying vec3 vTerrainWorld;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vSplat = aSplat;
        vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );

    shader.fragmentShader =
      /* glsl */ `
      uniform sampler2D tGrass;
      uniform sampler2D tGrassDetail;
      uniform sampler2D tGrassNormal;
      uniform float uRain;
      uniform sampler2D tSand;
      uniform sampler2D tPath;
      uniform sampler2D tPlaza;
      varying vec3 vSplat;
      varying vec3 vTerrainWorld;
      ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec2 uvMacro = vTerrainWorld.xz * 0.045;
        vec2 uvDetail = vTerrainWorld.xz * 0.24;

        vec3 grassCol = texture2D(tGrass, uvDetail).rgb;
        vec3 grassMacro = texture2D(tGrass, uvMacro).rgb;
        // Let the leaf scan carry fine contrast. A larger, rotated repeat breaks up
        // the tile boundaries and keeps patches of clover visible from the air.
        vec2 meadowUV = vTerrainWorld.xz * vec2(.43, -.43);
        vec3 leaf = texture2D(tGrassDetail, meadowUV).rgb;
        vec3 field = texture2D(tGrassDetail, mat2(.109,.063,-.063,.109)*meadowUV, 3.5).rgb;
        float grain = dot(leaf, vec3(.29,.57,.14));
        float growth = smoothstep(.39,.64,field.g + .35*(grassMacro.g-.59));
        grassCol = mix(grassCol,grassMacro,.53) * mix(vec3(.57,.78,.79),vec3(1.01,1.02,.68),growth);
        grassCol *= clamp(.42 + 1.14*grain,.62,1.32) * (1.-.105*uRain);
        grassCol += .09*(leaf-vec3(grain));
        float hillTint = smoothstep(1.2, 3.2, vTerrainWorld.y);
        grassCol = mix(grassCol, grassCol * vec3(0.84, 0.93, 0.82), hillTint * 0.55);

        vec3 sandCol = texture2D(tSand, uvDetail * 0.9).rgb * 0.96;
        vec3 pathCol = texture2D(tPath, uvDetail * 1.1).rgb * vec3(0.92, 0.88, 0.82);
        vec3 plazaCol = texture2D(tPlaza, vTerrainWorld.xz * 0.30).rgb * 0.95;

        // Elevation-based beach sand transition along shoreline & riverbanks
        float edge = (grain-.52)*.54;
        float sandMask = 1.0 - smoothstep(0.02, 0.52, vTerrainWorld.y+edge);
        float lane = clamp(vSplat.x - edge*4.*vSplat.x*(1.-vSplat.x),0.,1.);
        float meadow = (1.-sandMask)*(1.-lane)*(1.-vSplat.y)*(1.-vSplat.z);
        vec3 ground = mix(grassCol, sandCol, sandMask);

        // Smoothly feathered village earth paths & golden wheat meadow base
        ground = mix(ground, pathCol, lane);
        ground = mix(ground, vec3(0.62, 0.56, 0.34), clamp(vSplat.z, 0.0, 1.0) * 0.72);

        // Smooth cream limestone plaza & civic terrace
        ground = mix(ground, plazaCol, clamp(vSplat.y, 0.0, 1.0));

        // Convert sRGB texture lookups to linear for Three.js PBR lighting
        diffuseColor.rgb *= pow(ground, vec3(2.2));
        `
      ).replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        vec2 slope = texture2D(tGrassNormal, meadowUV).xy*2.-1.;
        normal = normalize(normal + mat3(viewMatrix)*vec3(slope.x,0.,-slope.y)*(.43*meadow));
        `
      );
  };

  mat.customProgramCacheKey = () => 'coastal-terrain-splat-v2';
  return mat;
}

/**
 * 4. Smooth Roof Cutaway Fade (Zero pixel stipple — clean soft architectural cutaway)
 */
export interface DissolvableRoofControl {
  uDissolve: { value: number };
}

export function makeRoofSmoothPeel(srcMat: THREE.Material): {
  material: THREE.MeshStandardMaterial;
  control: DissolvableRoofControl;
} {
  const mat = srcMat.clone() as THREE.MeshStandardMaterial;
  const control: DissolvableRoofControl = { uDissolve: { value: 0.0 } };
  return { material: mat, control };
}
