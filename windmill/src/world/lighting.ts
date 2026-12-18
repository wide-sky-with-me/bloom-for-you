import * as THREE from 'three';
import { WaterUniforms } from '../shaders/hd2dShaders';

import { skyFor, type Climate, type LocalWeather, type GardenWeather } from './weather';
import { createPrecipitation } from './precipitation';

export type WeatherPreset = 'mist' | 'sunny' | 'sunset' | 'night' | 'snow';

interface PresetConfig {
  skyHex: string;
  fogHex: string;
  fogDensity: number;
  sunHex: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  fillIntensity: number;
  lampIntensity: number;
  emissiveScale: number;
  bloomStrength: number;
  warmth: number;
  nightTint: number;
  shallowWaterHex: string;
  deepWaterHex: string;
  cloudWaterHex: string;
  glintHex: string;
  mistOpacity: number;
  particleMode: 'petals' | 'fireflies' | 'snow';
}

export const PRESET_CONFIGS: Record<WeatherPreset, PresetConfig> = {
  mist: {
    skyHex: '#8fb4d9',
    fogHex: '#b8cfe6',
    fogDensity: 0.0019,
    sunHex: '#fff0d4',
    sunIntensity: 2.35,
    sunPos: [56, 44, 38],
    hemiSkyHex: '#d4e8ff',
    hemiGroundHex: '#6c7d5e',
    hemiIntensity: 1.28,
    fillIntensity: 0.42,
    lampIntensity: 0.6,
    emissiveScale: 0.55,
    bloomStrength: 0.20,
    warmth: 0.08,
    nightTint: 0.0,
    shallowWaterHex: '#4ec4c8',
    deepWaterHex: '#2b588a',
    cloudWaterHex: '#dceaf7',
    glintHex: '#fff6e0',
    mistOpacity: 0.16,
    particleMode: 'petals',
  },
  sunny: {
    skyHex: '#599fdf',
    fogHex: '#b4d4f0',
    fogDensity: 0.0013,
    sunHex: '#fff6e5',
    sunIntensity: 2.65,
    sunPos: [23, 53, 62],
    hemiSkyHex: '#d4ecff',
    hemiGroundHex: '#92a076',
    hemiIntensity: 1.32,
    fillIntensity: 0.40,
    lampIntensity: 0.0,
    emissiveScale: 0.12,
    bloomStrength: 0.16,
    warmth: 0.05,
    nightTint: 0.0,
    shallowWaterHex: '#2ed5c2',
    deepWaterHex: '#0079a2',
    cloudWaterHex: '#e8f3ff',
    glintHex: '#ffffff',
    mistOpacity: 0,
    particleMode: 'petals',
  },
  sunset: {
    skyHex: '#c99688',
    fogHex: '#cfa699',
    fogDensity: 0.0020,
    sunHex: '#ffa866',
    sunIntensity: 2.65,
    sunPos: [-68, 28, 40],
    hemiSkyHex: '#f5c4ad',
    hemiGroundHex: '#5e504c',
    hemiIntensity: 1.15,
    fillIntensity: 0.35,
    lampIntensity: 2.0,
    emissiveScale: 1.45,
    bloomStrength: 0.28,
    warmth: 0.18,
    nightTint: 0.14,
    shallowWaterHex: '#4da6b0',
    deepWaterHex: '#2b4b75',
    cloudWaterHex: '#f2cfc0',
    glintHex: '#ffc98c',
    mistOpacity: 0.14,
    particleMode: 'petals',
  },
  night: {
    skyHex: '#182438',
    fogHex: '#1f2e46',
    fogDensity: 0.0048,
    sunHex: '#8eb2eb',
    sunIntensity: 0.85,
    sunPos: [-45, 52, -32],
    hemiSkyHex: '#4f6d9c',
    hemiGroundHex: '#252d3b',
    hemiIntensity: 0.82,
    fillIntensity: 0.25,
    lampIntensity: 3.8,
    emissiveScale: 2.4,
    bloomStrength: 0.38,
    warmth: 0.02,
    nightTint: 0.82,
    shallowWaterHex: '#286478',
    deepWaterHex: '#163554',
    cloudWaterHex: '#324a6e',
    glintHex: '#cfe2ff',
    mistOpacity: 0.18,
    particleMode: 'fireflies',
  },
  snow: {
    skyHex: '#cbd6e4',
    fogHex: '#cfdbe8',
    fogDensity: 0.0052,
    sunHex: '#eef5ff',
    sunIntensity: 1.75,
    sunPos: [42, 50, 38],
    hemiSkyHex: '#e3ecf7',
    hemiGroundHex: '#8d99a8',
    hemiIntensity: 1.58,
    fillIntensity: 0.55,
    lampIntensity: 2.4,
    emissiveScale: 1.85,
    bloomStrength: 0.28,
    warmth: 0.0,
    nightTint: 0.32,
    shallowWaterHex: '#5ba4b5',
    deepWaterHex: '#3d688f',
    cloudWaterHex: '#e8eff7',
    glintHex: '#ffffff',
    mistOpacity: 0.32,
    particleMode: 'snow',
  },
};

const CYCLE_ORDER: WeatherPreset[] = ['sunny', 'sunset', 'night'];

function makeRadialMistTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(0.45, 'rgba(248, 251, 255, 0.28)');
  grad.addColorStop(1.0, 'rgba(248, 251, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeSoftCircleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.65)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export class AtmosphereDirector implements GardenWeather {
  public currentPreset: WeatherPreset = 'mist';
  public weather: Climate = 'mist';
  private readonly fair = skyFor('clear');
  private conditions = skyFor('mist');
  private readonly precipitation: ReturnType<typeof createPrecipitation>;
  private readonly cloudLight = new THREE.Color();
  public wind = 3;
  public wetness = 0;
  public shelter = false;

  public setWeather(kind: Climate, reading?:LocalWeather) {
    this.weather = kind;
    this.conditions = skyFor(kind, reading);
  }
  public autoCycle = false;
  private cycleTimer = 0;

  public readonly sunLight: THREE.DirectionalLight;
  public watchingSunset = false;
  private sunsetTime = 0;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.FogExp2;

  private lampLights: THREE.PointLight[] = [];
  private emissiveMats: THREE.MeshStandardMaterial[] = [];

  // Drifting Volumetric-Look Ground Mist Sprites (Signature Video 0:03-0:05 Softness!)
  private mistGroup = new THREE.Group();
  private mistSprites: { sprite: THREE.Sprite; baseX: number; baseZ: number; speed: number; scale: number }[] = [];
  private mistMat: THREE.SpriteMaterial;

  // Soft Atmospheric Particles (Sakura petals / Fireflies)
  private particlePoints: THREE.Points;
  private particleGeo: THREE.BufferGeometry;
  private particleMat: THREE.PointsMaterial;
  private readonly particleCount = 520;

  // Fountain Cascading Water Spray
  private fountainPoints: THREE.Points;
  private fountainGeo: THREE.BufferGeometry;
  private fountainCenter = new THREE.Vector3(-1, 1.55, 0.5);

  private curSky = new THREE.Color('#c6d8ea');
  private curFog = new THREE.Color('#cddbe8');
  private curSun = new THREE.Color('#fff1db');
  private curSunPos = new THREE.Vector3(56, 46, 38);
  private curHemiSky = new THREE.Color('#dcebff');
  private curHemiGround = new THREE.Color('#8d9980');
  private curShallow = new THREE.Color('#63c2c6');
  private curDeep = new THREE.Color('#4374a6');
  private curCloud = new THREE.Color('#e6effa');
  private curGlint = new THREE.Color('#fff6e0');

  public curBloom = 0.22;
  public curWarmth = 0.06;
  public curNightTint = 0.0;
  private curLampIntensity = 0.5;
  private curEmissiveScale = 0.45;
  private curMistOpacity = 0.34;

  constructor(private scene: THREE.Scene, emissiveMats: THREE.MeshStandardMaterial[]) {
    this.emissiveMats = emissiveMats;
    this.precipitation = createPrecipitation(scene);
    const init = PRESET_CONFIGS.mist;

    this.fog = new THREE.FogExp2(init.fogHex, init.fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = this.curSky;

    this.hemiLight = new THREE.HemisphereLight(
      init.hemiSkyHex,
      init.hemiGroundHex,
      init.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    // Opposite soft bounce fill so shadows are luminous & pastel, never dark harsh black!
    this.fillLight = new THREE.DirectionalLight('#d4e4f7', init.fillIntensity);
    this.fillLight.position.set(-45, 28, -36);
    this.scene.add(this.fillLight);

    this.sunLight = new THREE.DirectionalLight(init.sunHex, init.sunIntensity);
    this.sunLight.position.set(...init.sunPos);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 210;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.shadow.radius = 2.6; // Soft shadow penumbra!
    this.scene.add(this.sunLight, this.sunLight.target);

    // Drifting Soft Ground Mist Ribbons across the island
    const mistTex = makeRadialMistTexture();
    this.mistMat = new THREE.SpriteMaterial({
      map: mistTex,
      color: '#f4f8fc',
      transparent: true,
      opacity: init.mistOpacity,
      depthWrite: false,
    });
    for (let i = 0; i < 32; i++) {
      const sp = new THREE.Sprite(this.mistMat);
      const bx = ((i * 37) % 116) - 58;
      const bz = ((i * 53) % 76) - 38;
      const sc = 18 + (i % 5) * 5.5;
      sp.position.set(bx, 2.4 + (i % 4) * 0.85, bz);
      sp.scale.set(sc * 1.65, sc * 0.55, 1);
      this.mistGroup.add(sp);
      this.mistSprites.push({
        sprite: sp,
        baseX: bx,
        baseZ: bz,
        speed: 0.55 + (i % 4) * 0.18,
        scale: sc,
      });
    }
    this.scene.add(this.mistGroup);

    // Soft Floating Petals / Snow / Fireflies
    const softCircle = makeSoftCircleTexture();
    const pArr = new Float32Array(this.particleCount * 3);
    for (let i = 0; i < this.particleCount; i++) {
      pArr[i * 3] = (Math.random() - 0.5) * 130;
      pArr[i * 3 + 1] = Math.random() * 18 + 0.6;
      pArr[i * 3 + 2] = (Math.random() - 0.5) * 95;
    }
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    this.particleMat = new THREE.PointsMaterial({
      size: 0.28,
      map: softCircle,
      color: '#ffdce5',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, this.particleMat);
    this.scene.add(this.particlePoints);

    // Fountain Spray
    const fCount = 60;
    const fArr = new Float32Array(fCount * 3);
    this.fountainGeo = new THREE.BufferGeometry();
    this.fountainGeo.setAttribute('position', new THREE.BufferAttribute(fArr, 3));
    const fMat = new THREE.PointsMaterial({
      size: 0.16,
      map: softCircle,
      color: '#e6f9ff',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.fountainPoints = new THREE.Points(this.fountainGeo, fMat);
    this.scene.add(this.fountainPoints);
  }

  public focusShadows(center?: THREE.Vector3Tuple) {
    const { shadow, target } = this.sunLight;
    if (center) target.position.fromArray(center);
    else target.position.set(0, 0, 0);
    shadow.camera.zoom = center ? 6 : 1;
    shadow.normalBias = center ? .008 : .035;
    shadow.bias = center ? -.00008 : -.0004;
    shadow.camera.updateProjectionMatrix();
  }

  public setLampLights(lights: THREE.PointLight[]): void {
    this.lampLights = lights;
    for (const l of this.lampLights) l.intensity = this.curLampIntensity;
  }

  public setFountainRunning(on: boolean) {
    this.fountainPoints.visible = on;
  }

  public setFountainCenter(pos: THREE.Vector3): void {
    this.fountainCenter.copy(pos);
  }

  public setPreset(
    preset: WeatherPreset,
    onPresetChanged?: (p: WeatherPreset) => void,
    snap = false
  ): void {
    this.currentPreset = preset;

    this.cycleTimer = 0;
    if (snap) {
      const cfg = PRESET_CONFIGS[preset];
      this.curSky.set(cfg.skyHex);
      this.curFog.set(cfg.fogHex);
      this.fog.color.copy(this.curFog);
      this.fog.density = cfg.fogDensity;
      this.curSun.set(cfg.sunHex);
      this.sunLight.color.copy(this.curSun);
      this.sunLight.intensity = cfg.sunIntensity;
      this.curSunPos.set(...cfg.sunPos);
      this.sunLight.position.copy(this.curSunPos);
      this.curHemiSky.set(cfg.hemiSkyHex);
      this.curHemiGround.set(cfg.hemiGroundHex);
      this.hemiLight.color.copy(this.curHemiSky);
      this.hemiLight.groundColor.copy(this.curHemiGround);
      this.hemiLight.intensity = cfg.hemiIntensity;
      this.fillLight.intensity = cfg.fillIntensity;
      this.curLampIntensity = cfg.lampIntensity;
      this.curEmissiveScale = cfg.emissiveScale;
      this.curBloom = cfg.bloomStrength;
      this.curWarmth = cfg.warmth;
      this.curNightTint = cfg.nightTint;
      this.curShallow.set(cfg.shallowWaterHex);
      this.curDeep.set(cfg.deepWaterHex);
      this.curCloud.set(cfg.cloudWaterHex);
      this.curGlint.set(cfg.glintHex);
      this.curMistOpacity = cfg.mistOpacity;
      this.mistMat.opacity = cfg.mistOpacity;
      for (const l of this.lampLights) l.intensity = this.curLampIntensity;
      for (const m of this.emissiveMats) m.emissiveIntensity = this.curEmissiveScale;
    }
    onPresetChanged?.(preset);
  }

  public update(
    dt: number,
    elapsed: number,
    waterUniforms: WaterUniforms,
    onAutoPresetChange: (p: WeatherPreset) => void,
    indoor: boolean, wishing: boolean, reduced: boolean
  ): void {
    if (this.autoCycle) {
      this.cycleTimer += dt;
      if (this.cycleTimer > 18.0) {
        this.cycleTimer = 0;
        const idx = (Math.max(0,CYCLE_ORDER.indexOf(this.currentPreset)) + 1) % CYCLE_ORDER.length;
        this.setPreset(CYCLE_ORDER[idx], onAutoPresetChange);
      }
    }

    const cfg = PRESET_CONFIGS[this.currentPreset];
    const clear = wishing || (this.watchingSunset && this.currentPreset==='sunset');
    const sky = clear ? this.fair : this.conditions;
    const precipitation = sky.rain + sky.snow;
    this.shelter = precipitation>0;
    const particles = cfg.particleMode;
    const k = Math.min(1.0, dt * 2.8);
    const cloud = THREE.MathUtils.lerp(waterUniforms.uOvercast.value,sky.overcast,k);
    waterUniforms.uOvercast.value=cloud;
    this.wind=THREE.MathUtils.lerp(this.wind,sky.wind,k);
    this.wetness=THREE.MathUtils.lerp(this.wetness,sky.rain,k);
    waterUniforms.uRain.value=this.wetness;
    const thunder = Math.sin(elapsed*.52)+.31*Math.cos(elapsed*.86);
    waterUniforms.uLightning.value = !reduced && !clear && this.weather==='storm'
      ? .43*THREE.MathUtils.smoothstep(thunder,1.16,1.30) : 0;
    waterUniforms.uBreeze.value=this.wind;
    const drift = waterUniforms.uDrift.value;
    if (!reduced) {
      drift.x += dt*sky.windX*.003;
      drift.y += dt*sky.windZ*.003;
    }
    this.precipitation(dt,this.curNightTint,sky.windX,sky.windZ,indoor ? 0 : sky.rain,indoor ? 0 : sky.snow,reduced);
    this.cloudLight.set(cfg.nightTint>.5 ? '#273047' : '#8399b0');
    this.cloudLight.multiplyScalar(1-this.wetness*.45);
    this.curSky.lerp(new THREE.Color(cfg.skyHex).lerp(this.cloudLight,cloud*.85), k);
    this.curFog.lerp(new THREE.Color(cfg.fogHex).lerp(this.cloudLight,cloud*.91), k);
    this.fog.color.copy(this.curFog);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, Math.max(cfg.fogDensity, sky.fog), k);

    this.curSun.lerp(new THREE.Color(cfg.sunHex), k);
    this.sunLight.color.copy(this.curSun);
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, cfg.sunIntensity*(1-.91*cloud), k);
    const sun = new THREE.Vector3(...cfg.sunPos);
    if (this.watchingSunset && this.currentPreset === 'sunset') {
      this.sunsetTime += dt;
      sun.set(-40, 11 - 6 * THREE.MathUtils.smoothstep(this.sunsetTime, 0, 65), 74);
    } else this.sunsetTime = 0;
    this.curSunPos.lerp(sun, k);
    this.sunLight.position.copy(this.curSunPos).add(this.sunLight.target.position);

    this.curHemiSky.lerp(new THREE.Color(cfg.hemiSkyHex).lerp(this.cloudLight,this.wetness*.38), k);
    this.curHemiGround.lerp(new THREE.Color(cfg.hemiGroundHex).lerp(this.cloudLight,this.wetness*.74), k);
    this.hemiLight.color.copy(this.curHemiSky);
    this.hemiLight.groundColor.copy(this.curHemiGround);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, cfg.hemiIntensity*(1+.1*cloud-.28*this.wetness), k);
    this.fillLight.intensity = THREE.MathUtils.lerp(this.fillLight.intensity, cfg.fillIntensity*(1-.35*this.wetness), k);

    this.curLampIntensity = THREE.MathUtils.lerp(this.curLampIntensity, Math.max(cfg.lampIntensity,cloud*1.24), k);
    this.curEmissiveScale = THREE.MathUtils.lerp(this.curEmissiveScale, Math.max(cfg.emissiveScale,cloud*.97), k);
    this.curBloom = THREE.MathUtils.lerp(this.curBloom, cfg.bloomStrength, k);
    this.curWarmth = THREE.MathUtils.lerp(this.curWarmth, cfg.warmth, k);
    this.curNightTint = THREE.MathUtils.lerp(this.curNightTint, cfg.nightTint, k);
    this.curMistOpacity = THREE.MathUtils.lerp(this.curMistOpacity, Math.max(cfg.mistOpacity,sky.fog*19), k);

    this.mistMat.opacity = this.curMistOpacity;
    this.mistMat.color.copy(this.curFog).lerp(new THREE.Color('#ffffff'), 0.45);
    for (const m of this.mistSprites) {
      const driftX = ((m.baseX + 60 + elapsed * m.speed) % 120) - 60;
      m.sprite.position.x = driftX;
    }

    for (const l of this.lampLights) {
      l.intensity = this.curLampIntensity;
      l.visible = l.intensity > .01;
    }
    for (const m of this.emissiveMats) {
      m.emissiveIntensity = this.curEmissiveScale;
    }

    // Sync Ocean & Curving River Uniforms
    this.curShallow.lerp(new THREE.Color(cfg.shallowWaterHex).lerp(this.cloudLight,.42*cloud), k);
    this.curDeep.lerp(new THREE.Color(cfg.deepWaterHex).lerp(this.cloudLight,.81*this.wetness), k);
    this.curCloud.lerp(new THREE.Color(cfg.cloudWaterHex).lerp(this.cloudLight,this.wetness*.74), k);
    this.curGlint.lerp(new THREE.Color(cfg.glintHex), k);

    waterUniforms.uTime.value = elapsed;
    waterUniforms.uSunDir.value.copy(this.curSunPos).normalize();
    waterUniforms.uSkyColor.value.copy(this.curSky);
    waterUniforms.uShallowColor.value.copy(this.curShallow);
    waterUniforms.uDeepColor.value.copy(this.curDeep);
    waterUniforms.uCloudColor.value.copy(this.curCloud);
    waterUniforms.uSunGlintColor.value.copy(this.curGlint);
    waterUniforms.uNightFactor.value = this.curNightTint;
    waterUniforms.uFogColor.value.copy(this.curFog);
    waterUniforms.uFogDensity.value = this.fog.density;

    // Update Atmospheric Particles
    this.particlePoints.visible = !indoor && !precipitation;
    const pAttr = this.particleGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = pAttr.array as Float32Array;
    if (this.particlePoints.visible) {
      if (particles === 'fireflies') {
        this.particleMat.color.set('#e2ff99');
        this.particleMat.size = 0.30;
        this.particleMat.opacity = 0.78;
        for (let i = 0; i < this.particleCount; i++) {
          arr[i * 3] += Math.sin(elapsed * 1.1 + i * 1.7) * 0.5 * dt;
          arr[i * 3 + 1] = 1.1 + (i % 10) * 0.42 + Math.sin(elapsed * 1.8 + i) * 0.28;
          arr[i * 3 + 2] += Math.cos(elapsed * 1.0 + i * 1.3) * 0.5 * dt;
        }
      } else {
        // Soft floating sakura petals & sunlit pollen
        this.particleMat.color.set('#ffd9e4');
        this.particleMat.size = 0.12;
        this.particleMat.opacity = 0.55;
        for (let i = 0; i < this.particleCount; i++) {
          arr[i * 3] += (0.55 + Math.sin(elapsed + i) * 0.25) * dt;
          arr[i * 3 + 1] -= 0.42 * dt;
          arr[i * 3 + 2] += Math.cos(elapsed * 0.7 + i) * 0.35 * dt;
          if (arr[i * 3 + 1] < 0.3 || arr[i * 3] > 68) {
            arr[i * 3] = (Math.random() - 0.5) * 120;
            arr[i * 3 + 1] = 14.0 + Math.random() * 5.0;
            arr[i * 3 + 2] = (Math.random() - 0.5) * 90;
          }
        }
      }
      pAttr.needsUpdate = true;
    }

    // Fountain Spray
    const fAttr = this.fountainGeo.getAttribute('position') as THREE.BufferAttribute;
    const fArr = fAttr.array as Float32Array;
    const fLen = fArr.length / 3;
    for (let i = 0; i < fLen; i++) {
      const t = ((i / fLen) + elapsed * 0.78) % 1.0;
      const ang = i * 2.39996;
      const r = t * 1.18;
      fArr[i * 3] = this.fountainCenter.x + Math.cos(ang) * r;
      fArr[i * 3 + 1] = this.fountainCenter.y + 0.45 + Math.sin(t * Math.PI) * 0.78 - t * 1.05;
      fArr[i * 3 + 2] = this.fountainCenter.z + Math.sin(ang) * r;
    }
    fAttr.needsUpdate = true;
  }
}
