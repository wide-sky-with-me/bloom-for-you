import * as THREE from 'three';
import type { Climate } from '../world/weather';
import type { WeatherPreset } from '../world/lighting';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TownMap } from '../world/townMap';

export type VillagerId =
  | 'linnea'
  | 'bren'
  | 'clara'
  | 'elias'
  | 'mira'
  | 'theo'
  | 'sophie'
  | 'owen';

export interface LogMessage {
  speaker: string;
  text: string;
  time: string;
}

export interface VillagerAgent {
  id: VillagerId;
  name: string;
  role: string;
  accentHex: string;
  pos: THREE.Vector3;
  yaw: number;
  walkPhase: number;
  stride: number;
  head: THREE.Object3D;
  route: string[];
  waitTimer: number;
  currentGoal: string;
  customRumor: string | null;
  speechText: string | null;
  speechTimer: number;
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  bubbleEl: HTMLDivElement;
  logs: LogMessage[];
}

interface GraphNode {
  id: string;
  name: string;
  x: number;
  z: number;
  links: string[];
}

const ISLAND_GRAPH: GraphNode[] = [
  { id: 'fountain', name: '中央喷泉广场', x: -1.2, z: 3.4, links: ['plaza_n', 'bakery', 'market', 'south_cross'] },
  { id: 'plaza_n', name: '河畔石阶', x: -3.8, z: -4.2, links: ['fountain', 'bridge_c', 'prom_w', 'market'] },
  { id: 'bakery', name: '蜜桃面包咖啡馆', x: -8.2, z: 3.2, links: ['fountain', 'prom_w', 'west_lane'] },
  { id: 'market', name: '河岸彩棚集市', x: 10.5, z: -1.8, links: ['fountain', 'plaza_n', 'east_prom'] },
  { id: 'bridge_c', name: '中央白石拱桥', x: -4.0, z: -9.5, links: ['plaza_n', 'civic_s'] },
  { id: 'civic_s', name: '北岸林荫道', x: -4.2, z: -14.8, links: ['bridge_c', 'town_hall', 'north_east'] },
  { id: 'town_hall', name: '海岛市政厅', x: -10.2, z: -17.8, links: ['civic_s'] },
  { id: 'north_east', name: '北岸山坡步道', x: 18.0, z: -14.0, links: ['civic_s', 'bridge_e_n'] },
  { id: 'prom_w', name: '西岸河湾漫步道', x: -22.0, z: 0.8, links: ['plaza_n', 'bakery', 'bridge_w', 'lagoon'] },
  { id: 'bridge_w', name: '西岸木桥', x: -27.0, z: -3.2, links: ['prom_w'] },
  { id: 'lagoon', name: '西湾湖心亭', x: -40.5, z: 5.5, links: ['prom_w', 'west_lane'] },
  { id: 'west_lane', name: '西村花园小径', x: -22.0, z: 12.5, links: ['bakery', 'lagoon', 'windmill', 'south_cross'] },
  { id: 'windmill', name: '南湾风车麦浪', x: -19.5, z: 22.8, links: ['west_lane', 'south_lane'] },
  { id: 'south_cross', name: '南村中心花坛', x: 0.5, z: 10.5, links: ['fountain', 'west_lane', 'south_lane', 'east_lane'] },
  { id: 'south_lane', name: '南岸暖阳街巷', x: -3.5, z: 20.5, links: ['windmill', 'south_cross'] },
  { id: 'east_prom', name: '东岸河口步道', x: 25.5, z: 1.5, links: ['market', 'bridge_e', 'east_lane'] },
  { id: 'bridge_e', name: '东岸樱林木桥', x: 29.0, z: -2.6, links: ['east_prom', 'bridge_e_n', 'sakura'] },
  { id: 'bridge_e_n', name: '樱林北径', x: 29.0, z: -6.8, links: ['bridge_e', 'north_east', 'sakura'] },
  { id: 'sakura', name: '东湾樱花水榭', x: 40.5, z: -5.5, links: ['bridge_e', 'bridge_e_n'] },
  { id: 'east_lane', name: '海港下坡小径', x: 18.5, z: 12.5, links: ['south_cross', 'east_prom', 'lighthouse'] },
  { id: 'lighthouse', name: '红白海岸灯塔', x: 35.5, z: 20.5, links: ['east_lane'] },
];

const PROFILES: {
  id: VillagerId;
  name: string;
  role: string;
  coatHex: string;
  lowerHex: string;
  hairHex: string;
  hatStyle: 'straw' | 'beret' | 'none';
  hatHex: string;
  startNode: string;
  goal: string;
}[] = [
  { id: 'clara', name: '克拉拉', role: '风景画师', coatHex: '#e8dfcf', lowerHex: '#6c879e', hairHex: '#9e5c3b', hatStyle: 'straw', hatHex: '#e6c67e', startNode: 'fountain', goal: '在喷泉广场写生晨雾中的白石拱桥' },
  { id: 'linnea', name: '林奈', role: '风车磨坊主', coatHex: '#c98a5b', lowerHex: '#594a3e', hairHex: '#75462d', hatStyle: 'straw', hatHex: '#dfb96b', startNode: 'windmill', goal: '在南湾查看海风与金麦田长势' },
  { id: 'bren', name: '布伦', role: '咖啡馆烘焙师', coatHex: '#b85d52', lowerHex: '#4a433e', hairHex: '#4f382b', hatStyle: 'beret', hatHex: '#f0ebe1', startNode: 'bakery', goal: '刚端出新鲜出炉的海盐黄油可颂' },
  { id: 'elias', name: '伊莱亚斯', role: '守塔人与灯匠', coatHex: '#4d6b63', lowerHex: '#384247', hairHex: '#8d949c', hatStyle: 'beret', hatHex: '#3d544e', startNode: 'lighthouse', goal: '在红白灯塔栈道远眺进港帆船' },
  { id: 'mira', name: '米拉', role: '花艺与草药师', coatHex: '#739476', lowerHex: '#dfd5c5', hairHex: '#3b2c28', hatStyle: 'none', hatHex: '', startNode: 'sakura', goal: '在东湾樱花水榭收集飘落的花瓣' },
  { id: 'theo', name: '西奥', role: '手风琴乐手', coatHex: '#687394', lowerHex: '#3f3d4a', hairHex: '#523b2d', hatStyle: 'beret', hatHex: '#c98f4b', startNode: 'bridge_c', goal: '在中央白石拱桥上轻奏晨间圆舞曲' },
  { id: 'sophie', name: '苏菲', role: '集市果蔬商', coatHex: '#d49a5a', lowerHex: '#6e5244', hairHex: '#874c35', hatStyle: 'none', hatHex: '', startNode: 'market', goal: '在河岸彩棚集市整理刚摘的蜜桃' },
  { id: 'owen', name: '欧文', role: '小镇书记官', coatHex: '#556578', lowerHex: '#363d45', hairHex: '#453831', hatStyle: 'none', hatHex: '', startNode: 'lagoon', goal: '沿着西湾湖心亭木栈散步思考' },
];

type ConversationWeather = WeatherPreset | Exclude<Climate,'clear'>;
const WEATHER_DIALOGUES: Record<ConversationWeather, [string, string][]> = {
  rain: [
    ['听见了吗？雨落在面包房的篷布上，像一面小鼓。', '等雨小一点，我们再沿着河岸走。'],
    ['石板路上有好多小水圈。', '走慢一点，别把鞋子弄湿了。'],
  ],
  storm: [
    ['海风把码头的缆绳都吹紧了。', '去面包房躲一会儿吧，我请你喝热茶。'],
    ['听，远处有雷声。', '那我们等天晴了再去看灯塔。'],
  ],
  cloudy: [
    ['云影刚刚从麦田移到桥那边了。', '也许下一朵云会飘到我们头顶。'],
    ['今天云层好厚啊。', '这样的光线拍花刚刚好。'],
  ],
  mist: [
    ['今早海湾飘来的薄雾好柔和，连远处的灯塔都像水彩画一样。', '是呀，站在这儿听河水声整个人都静下来了。'],
    ['刚路过面包咖啡馆，黄油可颂的香气顺着晨雾飘出老远！', '哈哈，等忙完手头的事咱们一起去喝杯热拿铁。'],
  ],
  sunny: [
    ['你看海面上的白云倒影，海风吹在脸上太舒服啦！', '今天视野真开阔，连西南角的小礁岛都看得一清二楚。'],
    ['东岸樱花林和南湾金麦浪都在随风摇晃呢。', '这样的好天气，最适合绕着全岛散步一圈了！'],
  ],
  sunset: [
    ['夕阳把白石拱桥和喷泉都染成温柔的蜜桃色了。', '海港那边的帆船正顺着晚霞归航呢，真美呀。'],
    ['傍晚的海风带着咸湿的暖意，街灯也快亮起来了。', '走，去河岸集市挑点水果，顺便看落日！'],
  ],
  night: [
    ['夜里灯塔的光束一圈圈守护着海面，看着真让人安心。', '你看河湾两边亮起的暖灯，倒映在水里像星星一样。'],
    ['静谧的海浪声配着草丛里的萤火虫，今晚月色真温柔。', '晚安啦，愿今晚镇上每个人都有个好梦。'],
  ],
  snow: [
    ['细雪轻轻落在海岛上，连松林和樱花亭都披了一层柔光。', '屋里壁炉烧得暖暖的，快进屋喝杯热可可吧！'],
    ['雪天看海又是另一种宁静的味道呢。', '是啊，脚印踩在石板广场上沙沙响，特别治愈。'],
  ],
};

const proportions: Record<VillagerId, {height:number; shoulders:number; face:number}> = {
  clara:  {height:.94, shoulders:.92, face:1.01},
  linnea: {height:.97, shoulders:.99, face:.98},
  bren:   {height:.92, shoulders:1.07,face:1.04},
  elias:  {height:1.02,shoulders:1.03,face:.99},
  mira:   {height:.91, shoulders:.90, face:1.02},
  theo:   {height:.99, shoulders:.95, face:.96},
  sophie: {height:.95, shoulders:1,   face:1.03},
  owen:   {height:1,   shoulders:.96, face:.97},
};

function dressVillager(model: THREE.Group, profile: (typeof PROFILES)[number]) {
  const group = new THREE.Group();
  const coat = new THREE.Color(profile.coatHex), trousers = new THREE.Color(profile.lowerHex);
  const hair = new THREE.Color(profile.hairHex), hat = new THREE.Color(profile.hatHex || profile.coatHex);
  const source = (name: string) => {
    const mesh = model.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh)) throw new Error('Missing villager part ' + name);
    return mesh;
  };

  // Blender packs garment shade in pure red, green, blue and cyan. The other
  // colours belong to the skin, eyes, stitching and leather. Tint once on spawn.
  function part(name: string, extras: string[] = []) {
    const mesh = source(name).clone();
    if (name === 'Shoe') return mesh;
    mesh.geometry = extras.length
      ? mergeGeometries([name, ...extras].map(key => source(key).geometry))
      : mesh.geometry.clone();
    const colors = mesh.geometry.getAttribute('color');
    for (let i=0; i<colors.count; i++) {
      const r=colors.getX(i), g=colors.getY(i), b=colors.getZ(i);
      if (r && g && b) continue;
      const paint = r ? coat : g ? (b ? hat : trousers) : hair;
      const shade = Math.max(r,g,b);
      colors.setXYZ(i,paint.r*shade,paint.g*shade,paint.b*shade);
    }
    return mesh;
  }
  const costume = ['bren','sophie','mira'].includes(profile.id) ? ['Apron'] : [];
  const headwear: string[] = [];
  if (['clara','linnea','mira','sophie'].includes(profile.id)) headwear.push('Bun');
  if (['owen','elias'].includes(profile.id)) headwear.push('Glasses');
  if (profile.hatStyle !== 'none') headwear.push(profile.hatStyle === 'straw' ? 'Straw' : 'Beret');
  const head = part('Face',headwear);
  const fit = proportions[profile.id];
  head.geometry.translate(0,-1.02,0);
  head.position.y = 1.02;
  head.scale.x = fit.face;
  const jacket = part('Coat',costume);
  jacket.scale.x = fit.shoulders;
  const rightArm = part('Sleeve'), rightLeg = part('Thigh');
  // Move the sleeve pivot with the fitted shoulder. Keep the shoe and
  // knee chain uniform so the stride solver retains the same reach.
  rightArm.position.x *= fit.shoulders;
  rightArm.scale.x *= fit.shoulders;
  const shin = part('Shin'), shoe = part('Shoe');
  shoe.position.sub(shin.position);
  shin.position.sub(rightLeg.position);
  rightLeg.add(shin);
  shin.add(shoe);

  function mirror(right: THREE.Mesh) {
    const left = right.clone();
    left.position.x *= -1;
    left.scale.x *= -1;
    return left;
  }
  const leftArm = mirror(rightArm), leftLeg = mirror(rightLeg);
  group.add(jacket,head,leftArm,rightArm,leftLeg,rightLeg);
  group.scale.setScalar(fit.height);
  return { group, head, leftArm, rightArm, leftLeg, rightLeg };
}

// The sole stays level on the support half-cycle. Solve the two equal leg
// segments around the ankle target, raising the knee on the returning step.
function animateVillager(v: VillagerAgent, distance: number, dt: number, elapsed: number) {
  const reach = .203;
  const length = .56;
  v.stride = THREE.MathUtils.damp(v.stride, distance>0 ? 1 : 0, 11,dt);
  v.walkPhase = (v.walkPhase + distance / (4*reach*v.group.scale.y)) % 1;
  const phase = v.walkPhase * 2;
  const step = phase % 1;
  const travel = reach * v.stride;
  const planted = (1-2*step)*travel;
  const returning = (2*step*step*(3-2*step)-1)*travel;
  const drop = Math.sqrt(length*length-planted*planted) - .004*v.stride;
  const lift = .087*Math.sin(Math.PI*step)**2*v.stride;
  function foot(thigh: THREE.Object3D, stance: boolean) {
    const shin=thigh.children[0], shoe=shin.children[0];
    const y=stance ? drop : drop-lift;
    const z=stance ? planted : returning;
    const bend=Math.acos(Math.min(1,Math.hypot(y,z)/length));
    thigh.rotation.x=-Math.atan2(z,y)-bend;
    shin.rotation.x=2*bend;
    shoe.rotation.x=-thigh.rotation.x-shin.rotation.x;
  }
  foot(v.leftLeg,phase<1);
  foot(v.rightLeg,phase>=1);
  const swing = Math.cos(Math.PI*phase)*v.stride;
  v.leftArm.rotation.x = .29*swing;
  v.rightArm.rotation.x = -.29*swing;
  v.group.position.y += (drop-length)*v.group.scale.y;
  v.head.rotation.y = .086*swing + .11*Math.sin(elapsed*.73 + v.name.length);
  v.head.rotation.x = v.speechTimer>0 ? .055*Math.sin(6*elapsed) : .022*Math.sin(2*elapsed);
}

export class VillagerSimulation {
  public readonly root = new THREE.Group();
  public villagers: VillagerAgent[] = [];
  public selectedId: VillagerId | null = null;

  private selectionRing: THREE.Mesh;
  private socialCooldown = 3.0;
  private doves: { mesh: THREE.Group; baseX: number; baseZ: number; phase: number; airborne: boolean }[] = [];
  private onSelectedUpdated?: (v: VillagerAgent) => void;

  private readonly townMap: TownMap;
  private readonly bubbleContainer: HTMLElement;

  constructor(
    townMap: TownMap,
    bubbleContainer: HTMLElement,
    onSelectedUpdated: ((v: VillagerAgent) => void) | undefined,
    model: THREE.Group,
  ) {
    this.townMap = townMap;
    this.bubbleContainer = bubbleContainer;
    this.onSelectedUpdated = onSelectedUpdated;

    const ringGeo = new THREE.RingGeometry(0.42, 0.56, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.selectionRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#f2cb74',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.selectionRing.visible = false;
    this.root.add(this.selectionRing);

    this.spawnVillagers(model);
    this.spawnBirds();
  }

  private nodeById(id: string): GraphNode {
    return ISLAND_GRAPH.find((n) => n.id === id) ?? ISLAND_GRAPH[0];
  }

  private findGraphRoute(fromId: string, toId: string): string[] {
    if (fromId === toId) return [];
    const queue: string[][] = [[fromId]];
    const visited = new Set<string>([fromId]);
    while (queue.length > 0) {
      const path = queue.shift()!;
      const last = path[path.length - 1];
      if (last === toId) return path.slice(1);
      const node = this.nodeById(last);
      for (const nxt of node.links) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push([...path, nxt]);
        }
      }
    }
    return [toId];
  }

  private nearestNodeId(x: number, z: number): string {
    let best = ISLAND_GRAPH[0].id;
    let bestD = Infinity;
    for (const n of ISLAND_GRAPH) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        best = n.id;
      }
    }
    return best;
  }

  private spawnVillagers(model: THREE.Group): void {
    for (const prof of PROFILES) {
      const start = this.nodeById(prof.startNode);
      const y = this.townMap.getSurfaceHeight(start.x, start.z);
      const pos = new THREE.Vector3(start.x, y, start.z);

      const { group, head, leftArm, rightArm, leftLeg, rightLeg } = dressVillager(model,prof);
      group.position.copy(pos);

      const bubbleEl = document.createElement('div');
      bubbleEl.className = 'speech-bubble is-hidden';
      this.bubbleContainer.appendChild(bubbleEl);

      const agent: VillagerAgent = {
        id: prof.id,
        name: prof.name,
        role: prof.role,
        accentHex: prof.coatHex,
        pos,
        yaw: 0,
        walkPhase: Math.random(),
        stride: 0,
        head,
        route: [],
        waitTimer: 1.5 + Math.random() * 3.5,
        currentGoal: prof.goal,
        customRumor: null,
        speechText: null,
        speechTimer: 0,
        group,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        bubbleEl,
        logs: [{ speaker: prof.name, text: prof.goal, time: '刚刚' }],
      };

      group.traverse((o) => {
        o.userData.villager = agent;
      });
      this.villagers.push(agent);
      this.root.add(group);
    }

    const clara = this.villagers.find((v) => v.id === 'clara');
    if (clara) {
      this.say(clara, '清晨的海雾漫过石桥与河湾，这光线太温柔了！', 6.0);
    }
  }

  private spawnBirds(): void {
    // 10 white plaza doves + 5 wheeling coastal seagulls (matching video 0:03-0:04!)
    const birdMat = new THREE.MeshStandardMaterial({ color: '#f7f5f0', roughness: 0.65 });
    for (let i = 0; i < 15; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), birdMat);
      body.scale.set(0.85, 0.75, 1.35);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.12), birdMat);
      wingL.position.set(-0.12, 0.03, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.12), birdMat);
      wingR.position.set(0.12, 0.03, 0);
      g.add(body, wingL, wingR);

      const airborne = i >= 9;
      const bx = airborne ? 25 + (i - 9) * 5 : -5.5 + (i % 5) * 2.1;
      const bz = airborne ? 10 + (i - 9) * 3 : -1.5 + Math.floor(i / 5) * 2.2;
      g.position.set(bx, airborne ? 12.0 : 0.92, bz);
      this.root.add(g);
      this.doves.push({ mesh: g, baseX: bx, baseZ: bz, phase: i * 1.37, airborne });
    }
  }

  public say(v: VillagerAgent, text: string, duration = 5.0): void {
    v.speechText = text;
    v.speechTimer = duration;
    v.bubbleEl.innerHTML = `<span class="speech-speaker">${v.name}</span>${this.escapeHtml(text)}`;
    v.bubbleEl.classList.remove('is-hidden');

    const now = new Date();
    const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    v.logs.push({ speaker: v.name, text, time: stamp });
    if (v.logs.length > 16) v.logs.shift();
    if (this.selectedId === v.id) this.onSelectedUpdated?.(v);
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (ch) => {
      const m: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return m[ch] ?? ch;
    });
  }

  public whisperToVillager(id: VillagerId, rawInput: string): string {
    const v = this.villagers.find((a) => a.id === id);
    if (!v) return '';
    const text = rawInput.trim();
    if (!text) return '';

    let destId = ISLAND_GRAPH[Math.floor(Math.random() * ISLAND_GRAPH.length)].id;
    let reply = `好的，「${text}」——我这就沿着海岛小径去转告大家！`;

    if (/灯塔|海港|船|海/.test(text)) {
      destId = 'lighthouse';
      reply = '好呀，我这就沿着海港小径去红白灯塔那边看看海！';
    } else if (/樱|东湾|花/.test(text)) {
      destId = 'sakura';
      reply = '太棒了，我正想去东湾樱花水榭看花瓣呢！';
    } else if (/湖|亭|西湾/.test(text)) {
      destId = 'lagoon';
      reply = '收到，这就漫步去西湾湖心亭吹吹微风。';
    } else if (/风车|麦|磨坊/.test(text)) {
      destId = 'windmill';
      reply = '明白，我马上动身前往南湾风车麦浪！';
    } else if (/市政|北岸/.test(text)) {
      destId = 'town_hall';
      reply = '好的，我这就过白石拱桥去北岸市政厅！';
    } else if (/桥|河/.test(text)) {
      destId = 'bridge_c';
      reply = '好主意，去中央白石拱桥上看河湾风景最惬意了！';
    } else if (/咖啡|面包|吃|喝/.test(text)) {
      destId = 'bakery';
      reply = '一说就馋了，这就去蜜桃面包咖啡馆坐坐！';
    } else if (/喷泉|广场/.test(text)) {
      destId = 'fountain';
      reply = '好嘞，我们在中央喷泉广场汇合！';
    }

    const curNode = this.nearestNodeId(v.pos.x, v.pos.z);
    v.route = this.findGraphRoute(curNode, destId);
    const destName = this.nodeById(destId).name;
    v.customRumor = text;
    v.currentGoal = `前往${destName}：「${text}」`;
    v.waitTimer = 0;
    this.say(v, reply, 5.2);
    this.onSelectedUpdated?.(v);
    return reply;
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    weather: ConversationWeather,
    viewportW: number,
    viewportH: number
  ): void {
    this.socialCooldown = Math.max(0, this.socialCooldown - dt);

    for (const v of this.villagers) {
      if (v.speechTimer > 0) {
        v.speechTimer -= dt;
        if (v.speechTimer <= 0) {
          v.speechText = null;
          v.bubbleEl.classList.add('is-hidden');
        }
      }

      let distance = 0;
      if (v.route.length > 0) {
        const targetNode = this.nodeById(v.route[0]);
        const dx = targetNode.x - v.pos.x;
        const dz = targetNode.z - v.pos.z;
        const dist = Math.hypot(dx, dz);
        const speed = 1.06;

        const targetYaw = Math.atan2(dx, dz);
        // Smooth shortest-angle turn
        let diff = targetYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.yaw += diff * Math.min(1, dt * 8.0);

        if (dist <= speed * dt + 0.15) {
          v.route.shift();
          if (v.route.length === 0) {
            v.waitTimer = 3.5 + Math.random() * 5.0;
          }
        } else {
          // Finish turning toward the next street before stepping forward.
          distance = speed * dt * Math.max(0, Math.cos(targetYaw - v.yaw));
          v.pos.x += (dx / dist) * distance;
          v.pos.z += (dz / dist) * distance;
        }
      } else {
        v.waitTimer -= dt;
        if (v.waitTimer <= 0) {
          const curId = this.nearestNodeId(v.pos.x, v.pos.z);
          const pick = ISLAND_GRAPH[Math.floor(Math.random() * ISLAND_GRAPH.length)];
          v.route = this.findGraphRoute(curId, pick.id);
          v.currentGoal = `漫步前往${pick.name}`;
          if (this.selectedId === v.id) this.onSelectedUpdated?.(v);
        }
      }

      v.pos.y = this.townMap.getSurfaceHeight(v.pos.x, v.pos.z);
      v.group.position.copy(v.pos);
      v.group.rotation.y = v.yaw;
      animateVillager(v,distance,dt,elapsed);

      if (v.speechText) {
        const headWorld = v.pos.clone().add(new THREE.Vector3(0, 1.85, 0));
        headWorld.project(camera);
        if (headWorld.z < 1.0) {
          const sx = (headWorld.x * 0.5 + 0.5) * viewportW;
          const sy = (-headWorld.y * 0.5 + 0.5) * viewportH;
          v.bubbleEl.style.left = `${sx.toFixed(1)}px`;
          v.bubbleEl.style.top = `${sy.toFixed(1)}px`;
        }
      }
    }

    // Gentle social greetings when villagers cross paths
    if (this.socialCooldown <= 0) {
      for (let i = 0; i < this.villagers.length; i++) {
        for (let j = i + 1; j < this.villagers.length; j++) {
          const a = this.villagers[i];
          const b = this.villagers[j];
          if (a.speechText || b.speechText) continue;
          if (a.pos.distanceTo(b.pos) < 3.4 && Math.random() < 0.35) {
            a.route = [];
            b.route = [];
            a.waitTimer = 4.6;
            b.waitTimer = 4.8;
            a.yaw = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
            b.yaw = Math.atan2(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

            const pool = WEATHER_DIALOGUES[weather];
            const pair = pool[Math.floor(Math.random() * pool.length)];
            this.say(a, a.customRumor ? `跟你说个新鲜事：「${a.customRumor}」` : pair[0], 4.6);
            setTimeout(() => {
              this.say(b, pair[1], 4.5);
            }, 1300);
            a.customRumor = null;
            this.socialCooldown = 7.0;
            break;
          }
        }
        if (this.socialCooldown > 0) break;
      }
    }

    // Animate Plaza Doves & Harbor Seagulls
    for (const d of this.doves) {
      if (d.airborne) {
        const ang = elapsed * 0.28 + d.phase;
        const rx = 22.0;
        const rz = 15.0;
        const nx = 18.0 + Math.cos(ang) * rx;
        const nz = 8.0 + Math.sin(ang) * rz;
        d.mesh.position.set(nx, 14.5 + Math.sin(elapsed * 1.4 + d.phase) * 1.2, nz);
        d.mesh.rotation.y = -ang;
        const flap = Math.sin(elapsed * 7.5 + d.phase) * 0.45;
        d.mesh.children[1].rotation.z = flap;
        d.mesh.children[2].rotation.z = -flap;
      } else {
        const hop = Math.abs(Math.sin(elapsed * 2.8 + d.phase)) * 0.08;
        const wx = d.baseX + Math.sin(elapsed * 0.45 + d.phase) * 1.4;
        const wz = d.baseZ + Math.cos(elapsed * 0.38 + d.phase) * 1.2;
        const wy = this.townMap.getSurfaceHeight(wx, wz);
        d.mesh.position.set(wx, wy + 0.08 + hop, wz);
        d.mesh.rotation.y = elapsed * 0.4 + d.phase;
      }
    }

    const sel = this.villagers.find((v) => v.id === this.selectedId);
    if (sel) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(sel.pos.x, sel.pos.y + 0.05, sel.pos.z);
    } else {
      this.selectionRing.visible = false;
    }
  }
}
