import * as THREE from 'three';
import { finishPortrait } from './portrait.ts';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ModelKey =
  | 'cottage'
  | 'wisteria'
  | 'villagers'
  | 'cottage_red_base'
  | 'cottage_red_roof'
  | 'cottage_ochre_base'
  | 'cottage_ochre_roof'
  | 'cabin_wood_base'
  | 'cabin_wood_roof'
  | 'bakery_base'
  | 'bakery_roof'
  | 'town_hall'
  | 'lighthouse'
  | 'gazebo'
  | 'windmill_body'
  | 'windmill_sails'
  | 'stone_bridge'
  | 'wood_bridge'
  | 'fountain'
  | 'market_red'
  | 'market_blue'
  | 'market_ochre'
  | 'streetlamp'
  | 'sailboat'
  | 'tree_lush'
  | 'tree_sakura'
  | 'tree_cypress'
  | 'tree_pine';

export interface AssetBundle {
  cottage: GLTF;
  textures: {
    grass: THREE.Texture;
    grassDetail: THREE.Texture;
    grassNormal: THREE.Texture;
    sand: THREE.Texture;
    path: THREE.Texture;
    plaza: THREE.Texture;
  };
  models: Record<ModelKey, THREE.Group>;
  emissiveMaterials: THREE.MeshStandardMaterial[];
}

const coastalPalette: Record<string, string> = {
  M_LeafOlive: '#57963f',
  M_LeafMeadow: '#7ebd47',
  M_LeafSunlit: '#a3ce53',
  M_LeafCypress: '#277954',
  M_LeafPine: '#418958',
  M_SakuraPink: '#f98ba5',
  M_SakuraLight: '#ffc9d4',
  M_LighthouseRed: '#ed4934',
};

// The sails have to clear the 1.82 m balcony even at the bottom of their arc.
export const millAxle = { height: 4.02, front: 2.1 };

function extendMillAxle(body: THREE.Group) {
  const timber = new THREE.MeshStandardMaterial({ color: '#62391f', roughness: .85 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, millAxle.front, 12), timber);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, millAxle.height, millAxle.front / 2);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(1.68, .04, 6, 12), timber);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 2.02;
  body.add(shaft, rail);
}

function configureSmoothTexture(
  tex: THREE.Texture,
  maxAnisotropy: number,
  srgb = true
): THREE.Texture {
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export async function loadAssetBundle(
  renderer: THREE.WebGLRenderer,
  progress: HTMLProgressElement
): Promise<AssetBundle> {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texLoader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();

  const loadTex = (url: string) =>
    new Promise<THREE.Texture>((resolve, reject) => {
      texLoader.load(
        url,
        (t) => {
          progress.value++;
          resolve(configureSmoothTexture(t, maxAniso, false));
        },
        undefined,
        reject
      );
    });

  const modelKeys: ModelKey[] = [
    'cottage',
    'wisteria',
    'villagers',
    'cottage_red_base',
    'cottage_red_roof',
    'cottage_ochre_base',
    'cottage_ochre_roof',
    'cabin_wood_base',
    'cabin_wood_roof',
    'bakery_base',
    'bakery_roof',
    'town_hall',
    'lighthouse',
    'gazebo',
    'windmill_body',
    'windmill_sails',
    'stone_bridge',
    'wood_bridge',
    'fountain',
    'market_red',
    'market_blue',
    'market_ochre',
    'streetlamp',
    'sailboat',
    'tree_lush',
    'tree_sakura',
    'tree_cypress',
    'tree_pine',
  ];

  const textures = [
    'grass_meadow.png', 'sand_beach.png', 'earth_path.png', 'limestone_plaza.png',
    'leafy_grass_diff_1k.jpg', 'leafy_grass_nor_gl_1k.jpg',
  ];
  progress.max = modelKeys.length + textures.length + 1;
  progress.value = 0;
  const surfaces = Promise.all(textures.map(name => loadTex(`./textures/${name}`)));

  const emissiveSet = new Set<THREE.MeshStandardMaterial>();
  const models = {} as Record<ModelKey, THREE.Group>;

  const [[grass, sand, path, plaza, grassDetail, grassNormal], cottage] = await Promise.all([
    surfaces,
    gltfLoader.loadAsync('./models/cottage-home.glb').then(gltf => {
      finishPortrait(gltf.scene);
      gltf.scene.traverse(obj => {
        if (!(obj instanceof THREE.SkinnedMesh)) return;
        const material = obj.material;
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        for (const texture of [material.map,material.normalMap]) {
          if (texture) texture.anisotropy = maxAniso;
        }
      });
      progress.value++;
      return gltf;
    }),
    ...modelKeys.map(async (key) => {
      const gltf = await gltfLoader.loadAsync(`./models/${key}.glb`);
      const root = gltf.scene;
      if (key === 'windmill_body') extendMillAxle(root);

      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = true;
        obj.receiveShadow = true;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          if (coastalPalette[m.name]) m.color.set(coastalPalette[m.name]);

          for (const mapTex of [m.map, m.emissiveMap]) {
            if (mapTex) {
              mapTex.magFilter = THREE.LinearFilter;
              mapTex.minFilter = THREE.LinearMipmapLinearFilter;
              mapTex.generateMipmaps = true;
              mapTex.anisotropy = maxAniso;
              mapTex.needsUpdate = true;
            }
          }

          if (
            m.name.includes('WindowLit') ||
            m.name.includes('LanternGlow') ||
            m.name.includes('Ember')
          ) {
            emissiveSet.add(m);
          }
        }
      });

      models[key] = root;
      progress.value++;
    })
  ]);

  return {
    cottage,
    textures: { grass, grassDetail, grassNormal, sand, path, plaza },
    models,
    emissiveMaterials: Array.from(emissiveSet),
  };
}
