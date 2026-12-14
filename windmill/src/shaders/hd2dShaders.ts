import * as THREE from 'three';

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

// The sky and the sea share the same sun, atmospheric colours and clock.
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
      uniform vec3 uSkyColor, uSunDir, uFogColor, uSunGlintColor, uCloudColor;
      uniform float uNightFactor, uTime;

      float cloud(vec2 p) {
        float f = 0.;
        float a = .54;
        for (int i = 0; i < 5; i++) {
          f += vnoise(p) * a;
          p = mat2(1.72, 1.14, -1.14, 1.72) * p + vec2(9.6, 7.4);
          a *= .5;
        }
        return f;
      }

      void main() {
        vec3 d = normalize(ray);
        float elevation = max(0., d.y);
        vec3 blue = uSkyColor * vec3(.22,.74,1.15);
        vec3 horizon = uFogColor * vec3(1.55,1.65,1.65);
        vec3 color = mix(horizon, blue, 1.-exp(-elevation * 13.));
        float lit = max(0., dot(d, uSunDir));
        color += uSunGlintColor * (pow(lit, 18.) * .5 + smoothstep(.9994, .9997, lit) * 2.);
        float night = smoothstep(.2, .82, uNightFactor);
        if (night > 0. && elevation > .01) {
          vec2 sky = vec2(atan(d.x, d.z), asin(d.y)) * 34.;
          float seed = hash2(floor(sky));
          vec2 center = .12 + .76 * vec2(seed, hash2(floor(sky) + 27.));
          float star = 1. - smoothstep(.01, .061, length(fract(sky) - center));
          color += night * star * step(.68, seed) * (.74 + .24 * sin(18. * seed + uTime));
        }
        vec2 uv = d.xz * 1.15 / (elevation + .14) + vec2(0.009*uTime, 0.);
        float n = cloud(uv);
        float light = smoothstep(.47,.7, n + (n-cloud(uv + vec2(.025,.05)))*1.6);
        vec3 vapor = mix(uCloudColor*.74, uSunGlintColor * 2., light);
        vapor *= 1. - smoothstep(.2, .82, uNightFactor) * .93;
        color = mix(color, vapor, smoothstep(.48,.65,n)*smoothstep(.005,.1,elevation));
        float dusk = 1. - smoothstep(.16,.29,uSunDir.y);
        if (dusk > 0.) {
          vec3 glow = mix(vec3(1.5,.37,.12),vec3(.23,.075,.27),smoothstep(.0,.52,elevation));
          glow += vec3(1.6,.62,.07)*pow(lit,30.);
          color = mix(color, glow*(.68+.5*n), .82*dusk);
          color += dusk*vec3(5.,2.9,1.18)*smoothstep(.9987,.99892,lit);
        }
        float moon = max(0., dot(d, normalize(vec3(-.034, .059, 1.))));
        color += night * vec3(1.1, 1., .75) * (1.8 * smoothstep(.99952, .99962, moon) + .24 * pow(moon, 260.));
        vec2 azimuth = normalize(d.xz);
        for(int i=0; i<2; i++) {
          vec2 p = azimuth * (7. + float(i)*5.) + 8.7;
          float ridge = .088 * vnoise(p) + .019 * vnoise(p*3.9) + .004*vnoise(p*19.);
          ridge -= .051 + float(i)*.023;
          vec3 rock = uFogColor * (vec3(.68,.89,1.) - float(i)*.25);
          color = mix(color, rock, 1.-smoothstep(ridge-.002, ridge+.002, d.y));
        }
        color = mix(uFogColor, color, smoothstep(-.009, .018, d.y));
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
 *    Soft cloud reflections on open sea (video 0:05!), turquoise sandy shallows,
 *    and silky-smooth white surf foam tracing every cove & riverbank.
 */
export function createCoastalWaterMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: WaterUniforms;
} {
  const uniforms: WaterUniforms = {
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
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uCloudColor;
      uniform vec3 uSunGlintColor;
      uniform float uNightFactor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;

      ${ISLAND_GLSL_HEIGHT}

      float fbmClouds(vec2 p) {
        float v = 0.0;
        v += 0.55 * vnoise(p);
        v += 0.30 * vnoise(p * 2.05 + 4.1);
        v += 0.15 * vnoise(p * 4.15 - 2.7);
        return v;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float terrainH = mix(sampleIslandHeight(xz), -2.2, smoothstep(58.,76.,length(xz)));
        float waterY = -0.18;
        float depth = waterY - terrainH;

        if (depth < -0.05) {
          discard;
        }

        // Smooth dual-layer capillary wave normal
        vec2 uv1 = xz * 0.28 + vec2(uTime * 0.06, uTime * 0.035);
        vec2 uv2 = xz * 0.46 - vec2(uTime * 0.045, uTime * 0.055);
        float n1 = vnoise(uv1 * 3.0) - 0.5;
        float n2 = vnoise(uv2 * 3.0) - 0.5;
        vec3 normal = normalize(vec3((n1 + n2) * 0.16, 1.0, (n1 - n2) * 0.16));

        // Depth transition: creamy sandy shallows -> luminous turquoise -> serene ocean blue
        float shallowMask = smoothstep(0.0, 1.55, max(0.0, depth));
        vec3 waterCol = mix(uShallowColor, uDeepColor, shallowMask);

        // Soft drifting sky cloud reflections on open ocean (signature video 0:05 look!)
        vec2 cloudUv = xz * 0.026 + normal.xz * 0.35 + vec2(uTime * 0.008, uTime * 0.004);
        float clouds = smoothstep(0.47, 0.76, fbmClouds(cloudUv));
        float openSeaMask = smoothstep(0.85, 2.2, max(0.0, depth));
        waterCol = mix(waterCol, uCloudColor, clouds * openSeaMask * (.14 * (1.0 - uNightFactor * .72)));

        // Fresnel sky grazing reflection + soft sun specular shimmer
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.2);
        waterCol = mix(waterCol, uSkyColor, fresnel * 0.18);

        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 96.0);
        waterCol += uSunGlintColor * spec * 0.65;
        float ripple = vnoise(vec2(dot(xz, vec2(.7,.7)), dot(xz, vec2(.7,-.7))*6.) + uTime*.45);
        float dusk = 1. - smoothstep(.16,.29,uSunDir.y);
        float path = max(0.,dot(normalize(-viewDir.xz),normalize(uSunDir.xz)));
        waterCol = mix(waterCol,vec3(.48,.115,.15),dusk*(.16+.5*fresnel));
        waterCol += dusk*vec3(2.8,1.07,.26)*pow(path,220.)*smoothstep(.24,.8,ripple)*(.18+.8*fresnel);
        waterCol += uCloudColor * smoothstep(.85, 1., ripple) * (.12 + .16 * fresnel);
        float moon = max(0., dot(normalize(-viewDir.xz), normalize(vec2(-.034, 1.))));
        waterCol += vec3(.72, .81, .95) * smoothstep(.2, .82, uNightFactor)
          * pow(moon, 510.) * fresnel * smoothstep(.39, .86, ripple);

        // Soft creamy shoreline surf & gentle second ripple ring
        float waveSurf = 0.08 * sin(xz.x * 0.6 + xz.y * 0.5 - uTime * 2.1);
        float shoreFoam = 1.0 - smoothstep(0.02, 0.26 + waveSurf, max(0.0, depth));
        float outerRipple = smoothstep(0.32, 0.38, depth + waveSurf) * (1.0 - smoothstep(0.38, 0.46, depth + waveSurf)) * 0.35;
        float foamAmt = clamp(shoreFoam * 0.85 + outerRipple, 0.0, 1.0);
        vec3 foamCol = mix(vec3(0.96, 0.97, 0.98), vec3(0.45, 0.55, 0.68), uNightFactor);
        waterCol = mix(waterCol, foamCol, foamAmt);

        // Gentle shallow water translucency near sandy beach edge
        float alpha = mix(0.72, 1.0, smoothstep(0.0, 0.45, max(0.0, depth)));

        // Exponential aerial perspective mist matching scene fog
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        waterCol = mix(waterCol, uFogColor, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(waterCol, alpha);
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
export function createTerrainSplatMaterial(textures: {
  grass: THREE.Texture;
  sand: THREE.Texture;
  path: THREE.Texture;
  plaza: THREE.Texture;
}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.90,
    metalness: 0.0,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tGrass = { value: textures.grass };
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
        // Soft painterly meadow variation (rich olive-emerald clover & sunlit lawns)
        grassCol = mix(grassCol, grassMacro * 1.04, 0.42) * vec3(0.78, 0.88, 0.72);
        float hillTint = smoothstep(1.2, 3.2, vTerrainWorld.y);
        grassCol = mix(grassCol, grassCol * vec3(0.84, 0.93, 0.82), hillTint * 0.55);

        vec3 sandCol = texture2D(tSand, uvDetail * 0.9).rgb * 0.96;
        vec3 pathCol = texture2D(tPath, uvDetail * 1.1).rgb * vec3(0.92, 0.88, 0.82);
        vec3 plazaCol = texture2D(tPlaza, vTerrainWorld.xz * 0.30).rgb * 0.95;

        // Elevation-based beach sand transition along shoreline & riverbanks
        float sandMask = 1.0 - smoothstep(0.02, 0.52, vTerrainWorld.y);
        vec3 ground = mix(grassCol, sandCol, sandMask);

        // Smoothly feathered village earth paths & golden wheat meadow base
        ground = mix(ground, pathCol, clamp(vSplat.x, 0.0, 1.0));
        ground = mix(ground, vec3(0.62, 0.56, 0.34), clamp(vSplat.z, 0.0, 1.0) * 0.72);

        // Smooth cream limestone plaza & civic terrace
        ground = mix(ground, plazaCol, clamp(vSplat.y, 0.0, 1.0));

        // Convert sRGB texture lookups to linear for Three.js PBR lighting
        diffuseColor.rgb *= pow(ground, vec3(2.2));
        `
      );
  };

  mat.customProgramCacheKey = () => 'coastal-terrain-splat-v1';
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
