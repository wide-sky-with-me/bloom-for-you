import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

import { SoftLensShader } from './shaders/hd2dShaders';
import { VillagerAgent, VillagerSimulation } from './sim/villagers';
import { loadAssetBundle } from './world/assets';
import { AtmosphereDirector } from './world/lighting';
import { shadowRefresh } from './world/shadows';
import { BuildTool, TownMap } from './world/townMap';

import { createNavigation } from './navigation';
import { createStroll } from './stroll';
import { RoomPair } from './sim/room';
import type { CompanionMode, Resident } from './sim/walk';
import { worldStore } from './world/save';
import { chapters, cottage, fieldOfView, outings, type Outing } from './tour';
import { createHome } from './world/ourHome';
import { createVisitors } from './world/visitors';
import { createGarden } from './world/garden';
import { birthdayAt } from './birthday/rules';
import { createParty } from './birthday/party';
import { birthdayNight } from './birthday/night';
import { setIcon } from './icons';
import { byId, lightingControls, noteControls, notify, screenControls, updateQuery } from './interface';

async function bootstrap() {
  const canvas = byId<HTMLCanvasElement>('scene-canvas');
  const loader = byId('loader');
  const ui = byId('ui');
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(47, innerWidth / innerHeight, .25, 2300);

  byId('phase').textContent = '正在准备小屋和下午茶…';
  const assets = await loadAssetBundle(renderer, loader.querySelector('progress')!);
  byId('phase').textContent = '正在绘制海岸和村庄…';
  const atmosphere = new AtmosphereDirector(scene, assets.emissiveMaterials);
  const store = worldStore();
  const townMap = new TownMap(assets, lights => atmosphere.setLampLights(lights), store.state.layout);
  scene.add(townMap.root);
  const home = createHome(assets);
  const refreshShadows = shadowRefresh(atmosphere.sunLight, home.actors);
  const garden = createGarden(assets);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  scene.add(home.root, garden.group);
  atmosphere.setFountainCenter(townMap.getFountainWorldPos());
  const bubbleLayer = byId('bubble-layer');
  const sim = new VillagerSimulation(townMap, bubbleLayer, renderPerson, assets.models.villagers);
  scene.add(sim.root);

  const composer = new EffectComposer(renderer);
  const worldPass = new RenderPass(scene, camera);
  composer.addPass(worldPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .22, .65, .82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(fxaa);
  const lens = new ShaderPass(SoftLensShader);
  composer.addPass(lens);
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = fieldOfView(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    renderer.getDrawingBufferSize(lens.uniforms.uResolution.value);
    fxaa.uniforms.resolution.value.set(1 / canvas.width, 1 / canvas.height);
  }
  resize();
  window.addEventListener('resize', resize);

  const lighting = lightingControls(atmosphere, params);
  const preview = params.get('birthday');
  let birthday = birthdayAt(new Date(), preview);
  const celebrating = () => !!birthday;
  const night = birthdayNight(townMap.waterUniforms);
  let party: Awaited<ReturnType<typeof createParty>> | undefined;
  let loadingParty = false;
  async function decorate() {
    townMap.waterUniforms.uBirthday.value = birthday ? 1 : 0;
    if (party) party.group.visible = !!birthday;
    if (!birthday || party || loadingParty) return;
    loadingParty = true;
    try {
      party = await createParty();
      party.group.visible = !!birthday;
      scene.add(party.group);
    } catch (error) {
      console.warn('Birthday models unavailable',error);
      notify('生日摆件加载失败，仍可许愿看星空。刷新可重试。');
    } finally {
      loadingParty = false;
    }
  }
  if (birthday) byId('phase').textContent = '正在给小绿布置生日会…';
  await decorate();
  if (birthday) lighting.birthday(birthday, true);
  const xray = byId<HTMLInputElement>('btn-xray-roof');
  xray.checked = townMap.xrayAllRoofs = params.get('xray') === '1';
  if (xray.checked) for (const item of townMap.structures) item.currentDissolve = 1;
  xray.onchange = () => {
    townMap.xrayAllRoofs = xray.checked;
    updateQuery({ xray: xray.checked ? '1' : null });
  };
  const dof = byId<HTMLInputElement>('dof-slider');
  const setFocus = () => { lens.uniforms.uBlurStrength.value = dof.valueAsNumber / 100; };
  setFocus();
  dof.oninput = setFocus;
  const bubbles = byId<HTMLInputElement>('bubbles');
  bubbles.onchange = () => { bubbleLayer.hidden = !bubbles.checked; };

  const buildPanel = byId('build-panel');
  let outing: Outing | undefined | null = null;
  const card = byId('villager-card');
  const panels = [byId('places'), byId('options'), card];
  const nav = createNavigation(camera, canvas, (id, source) => {
    if (source === 'user') {
      setPanel(null);
      visit(outings.find(place => place.id === id));
      changeBuild(false);
    }
    updateQuery({ cam: id, select: null });
  }, celebrating);
  const visitors = createVisitors(scene,assets.models.wisteria,home.actors,byId('encounter'),notify,()=>{
    if (outing) home.gesture('dance');
  });
  const moment = byId('moment');
  const duo = byId('duo');
  const modeSelect = byId<HTMLSelectElement>('partner-mode');
  const actors = [byId('play-ran'), byId('play-lv')];
  let indoor: RoomPair | undefined;
  let controlled: Resident = 0;
  let outingMode: CompanionMode | undefined;
  function showControl(index: Resident, mode: CompanionMode) {
    controlled = index;
    duo.hidden = false;
    actors.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === index)));
    byId('partner-name').textContent = index ? '小冉' : '小绿';
    modeSelect.value = mode;
  }
  function selectActor(index: Resident) {
    nav.release();
    if (indoor) {
      if (outing?.id === 'tea') nav.goTo('home');
      indoor.control(index);
      showControl(index, indoor.mode);
    } else stroll.control(index);
  }
  actors[0].onclick = () => selectActor(0);
  actors[1].onclick = () => selectActor(1);
  modeSelect.onchange = () => {
    const mode = modeSelect.value;
    if (mode !== 'free' && mode !== 'follow' && mode !== 'wait') return;
    modeSelect.blur();
    if (indoor) {
      if (outing?.id === 'tea') nav.goTo('home');
      indoor.setMode(mode);
    } else stroll.setMode(mode);
  };
  const wish = byId('make-wish');
  function partyControls() {
    const here = !!birthday && outing?.id === 'garden';
    byId('party').hidden = !birthday || here;
    wish.hidden = !here;
    if (here) byId('location').textContent = '小绿的生日会';
  }
  wish.onclick = () => {
    if (!birthday) return;
    closePanel();
    nav.release();
    party?.cheer();
    home.gesture('idle');
    lighting.birthday('night');
    night.open(camera);
  };
  function visit(place?: Outing) {
    if (place === undefined && outing === undefined && !stroll.active) return;
    stroll.leave(!!place && !(birthday && outing === null));
    const inside = !!place?.indoor;
    if (inside !== !!outing?.indoor) {
      garden.setIndoor(inside);
      // Nearby canopies can extend through the rear window and side walls.
      const trees = townMap.structures.filter(s => ['sakura','lush','cypress','pine'].includes(s.kind));
      for (const tree of [...trees, ...garden.trunks]) {
        if (Math.abs(tree.x-cottage[0])<6 && Math.abs(tree.z-cottage[2])<5) tree.root.visible = !inside;
      }
    }
    outing = place;
    ui.classList.toggle('indoors', inside);
    duo.hidden = !inside;
    if (inside) {
      if (!indoor || place?.id === 'tea') nav.release();
      indoor ??= new RoomPair();
      indoor.active = controlled;
      if (place?.id === 'tea') {
        if (!indoor.atTable && !indoor.serve()) notify('茶桌旁有点挤，换个位置再试试');
      } else if (indoor.serving) indoor.control(controlled);
      showControl(controlled, indoor.mode);
    } else indoor = undefined;
    home.visit(place, !!birthday, indoor);
    atmosphere.focusShadows(place?.center);
    byId('life').hidden = !place;
    byId('pier-sunset').hidden = place?.id !== 'pier';
    byId('return').hidden = !!place;
    byId('letter').hidden = !place;
    byId('location').textContent = place?.label ?? '环岛漫游';
    partyControls();
    ui.classList.toggle('together', !!place);
    bubbleLayer.classList.toggle('together', !!place);
    for (const btn of document.querySelectorAll<HTMLButtonElement>('#outings [data-place]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.place === (place?.indoor ? 'home' : place?.id)));
    }
    const dance = place?.id === 'picnic' || (!!birthday && place?.id === 'garden');
    setIcon(moment.querySelector('i')!, place?.indoor ? 'tea' : dance ? 'music' : 'wave');
    moment.querySelector('span')!.textContent = place?.indoor
      ? (place.id === 'tea' ? '再喝一杯' : '一起喝茶') : dance ? '跳支舞' : '挥挥手';
  }
  moment.onclick = () => {
    if (!outing) return;
    if (birthday && outing.id === 'garden') {
      party?.cheer();
      home.gesture('dance');
      return notify('小绿，生日快乐！大家都来陪你跳舞啦。');
    }
    const id = outing.id;
    if (indoor && id === 'home') {
      nav.release();
      if (!indoor.serve()) return notify('茶桌旁有点挤，换个位置再试试');
    } else if (outing.indoor) nav.goTo('tea');
    else home.gesture(outing.id === 'picnic' ? 'dance' : 'wave');
    notify({
      home: '小冉　第一口给小绿。',
      tea: '小绿　小冉子，蛋糕也分你一半。',
      garden: '小绿　小冉子，花都开啦！',
      picnic: '小冉　老大，教我跳这一段吧。',
      pier: '小绿　看，那边有帆船！',
    }[id]);
  };
  const openBook = noteControls(() => { nav.release(); closePanel(); });
  const stroll = createStroll({
    home, garden, nav, town: townMap, atmosphere, camera, store, openBook, sunset: lighting.sunset,
    celebrating: () => !!party?.group.visible,
    onControl(index, mode) { outingMode = mode; showControl(index, mode); }
  });
  function startWalk() {
    const from = outing;
    setPanel(null);
    visit();
    changeBuild(false);
    stroll.enter(from ?? undefined, controlled, outingMode);
  }
  byId('walk').onclick = byId('walk-from-map').onclick = () => startWalk();
  byId('pier-sunset').onclick = () => {
    startWalk();
    stroll.invite('sunset');
  };
  function setPanel(panel: HTMLElement | null) {
    for (const item of panels) {
      item.hidden = item !== panel;
      document.querySelector(`[aria-controls="${item.id}"]`)?.setAttribute('aria-expanded', String(!item.hidden));
    }
    if (panel !== card && sim.selectedId) {
      sim.selectedId = null;
      updateQuery({ select: null });
    }
    if (panel) nav.release();
  }
  function closePanel(focus = false) {
    const current = panels.find(item => !item.hidden);
    if (!current) return false;
    if (current === card) nav.takeOver();
    setPanel(null);
    if (focus) {
      const id = current === byId('options') ? 'settings' : 'places-toggle';
      byId(id).focus({ preventScroll: true });
    }
    return true;
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[aria-controls]')) {
    const panel = byId(button.getAttribute('aria-controls')!);
    button.onclick = () => {
      if (panel.hidden) {
        closePanel();
        setPanel(panel);
        panel.querySelector('button')?.focus({ preventScroll: true });
      } else closePanel(true);
    };
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
    button.onclick = () => closePanel(true);
  }
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Element && !event.target.closest('.panel, [aria-controls]')) closePanel();
  });
  screenControls(canvas, () => composer.render(0), () => {
    nav.release();
    closePanel();
    if (ui.hidden) {
      ui.hidden = false;
      bubbleLayer.hidden = !bubbles.checked;
      byId('restore').hidden = true;
      byId('hide').focus({ preventScroll: true });
    } else {
      changeBuild(false);
      ui.hidden = bubbleLayer.hidden = true;
      byId('restore').hidden = false;
    }
  });

  const tools: Record<BuildTool, string> = {
    cottage_red: '红瓦小屋', cottage_ochre: '暖黄砖屋', cabin_wood: '雪松木屋',
    bakery: '面包咖啡馆', windmill: '海岸风车', gazebo: '水榭凉亭', lighthouse: '红白灯塔',
    wheat: '金麦浪', sakura: '樱花树', lush: '阔叶树', cypress: '地中海柏', lamp: '街灯', erase: '移除',
  };
  let currentTool: BuildTool = 'cottage_red';
  function changeBuild(build: boolean) {
    buildPanel.hidden = !build;
    byId('deck').hidden = build || !!outing || stroll.active;
    townMap.hoverCursor.visible = false;
    townMap.hoveredStructure = null;
    if (build) {
      closePanel();
      notify('选择物件后，点击草地放置');
    }
  }
  byId('build').onclick = () => {
    if (outing || stroll.active) nav.goTo('aerial');
    else nav.takeOver();
    changeBuild(true);
  };
  byId('roam').onclick = () => changeBuild(false);
  const palette = byId('palette');
  for (const tool of Object.keys(tools) as BuildTool[]) {
    const button = document.createElement('button');
    button.textContent = tools[tool];
    button.setAttribute('aria-pressed', String(tool === currentTool));
    button.onclick = () => {
      currentTool = tool;
      for (const item of palette.children) item.setAttribute('aria-pressed', String(item === button));
    };
    palette.append(button);
  }
  const reset = byId<HTMLDialogElement>('confirm-reset');
  byId('btn-reset-town').onclick = () => {
    reset.returnValue = '';
    reset.showModal();
  };
  reset.onclose = () => {
    if (reset.returnValue !== 'reset') return;
    townMap.resetDefaultTown();
    atmosphere.setFountainCenter(townMap.getFountainWorldPos());
    notify('已恢复海岛初始布局');
    stroll.layoutChanged(true);
  };

  function renderPerson(v: VillagerAgent) {
    byId('villager-badge').style.background = v.accentHex;
    byId('villager-name').textContent = v.name;
    byId('villager-role').textContent = v.role;
    byId('villager-goal').textContent = v.currentGoal;
    const log = byId('villager-log');
    log.replaceChildren(...v.logs.slice(-6).map(entry => {
      const row = document.createElement('p');
      row.textContent = entry.time + '　' + entry.text;
      return row;
    }));
    log.scrollTop = log.scrollHeight;
  }
  const input = byId<HTMLInputElement>('whisper-input');
  function selectPerson(v: VillagerAgent, instant = false) {
    visit();
    changeBuild(false);
    setPanel(card);
    sim.selectedId = v.id;
    input.value = '';
    renderPerson(v);
    nav.follow(v.pos, instant);
    updateQuery({ select: v.id });
  }
  for (const v of sim.villagers) {
    const button = document.createElement('button');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = v.accentHex;
    button.append(dot, v.name);
    button.onclick = () => selectPerson(v);
    byId('roster-strip').append(button);
  }
  byId('whisper-form').onsubmit = event => {
    event.preventDefault();
    if (sim.selectedId && input.value.trim()) {
      sim.whisperToVillager(sim.selectedId, input.value.trim());
      input.value = '';
    }
  };

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function cast(event: PointerEvent) {
    pointer.set(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
    ray.setFromCamera(pointer, camera);
  }
  let down: PointerEvent | null = null;
  canvas.addEventListener('pointerdown', event => {
    down = event.button === 0 && event.isPrimary ? event : null;
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointerleave', () => {
    townMap.hoveredStructure = null;
    townMap.hoverCursor.visible = false;
  });
  canvas.addEventListener('pointermove', event => {
    if (down && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > 6) down = null;
    if (event.buttons || event.pointerType === 'touch' || ui.hidden) return;
    cast(event);
    if (!buildPanel.hidden) {
      const point = ray.intersectObject(townMap.terrainMesh)[0]?.point;
      townMap.hoverCursor.visible = !!point && point.y > .15;
      if (point) townMap.hoverCursor.position.set(point.x, point.y + .08, point.z);
    } else {
      const houses = townMap.structures.filter(item => item.roofMesh).map(item => item.root);
      const hit = ray.intersectObjects(houses)[0];
      townMap.hoveredStructure = hit?.object.userData.structure ?? null;
    }
  });
  canvas.addEventListener('pointerup', event => {
    if (ui.hidden || down?.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY);
    down = null;
    if (distance > 6) return;
    cast(event);
    if (!buildPanel.hidden) {
      const point = ray.intersectObject(townMap.terrainMesh)[0]?.point;
      if (!point) return notify('请选择岛上的草地');
      const result = townMap.applyBuildTool(currentTool, point.x, point.z);
      atmosphere.setFountainCenter(townMap.getFountainWorldPos());
      notify(result.msg);
      if (result.ok) stroll.layoutChanged();
      return;
    }
    if (birthday && party && !outing?.indoor && ray.intersectObject(party.cake).length) {
      if (outing?.id === 'garden') return wish.click();
      return nav.goTo('garden');
    }
    if (birthday && party && outing?.id === 'garden') {
      const greeting = party.greet(ray);
      if (greeting) {
        home.gesture('dance');
        return notify(greeting);
      }
    }
    if (visitors.click(ray)) return;
    if (stroll.active) return stroll.click(ray);
    if (indoor) {
      const hit = ray.intersectObjects(home.actors)[0];
      if (hit) {
        for (let node: THREE.Object3D | null = hit.object; node; node = node.parent) {
          if (node === home.actors[0] || node === home.actors[1]) return selectActor(node === home.actors[0] ? 0 : 1);
        }
      }
      if (ray.intersectObject(home.table).length) return moment.click();
      if (ray.intersectObjects([home.sofa, home.frame]).length) return openBook('movie');
      if (ray.intersectObject(home.kitchen).length) return openBook('kitchen');
      const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -cottage[1]), new THREE.Vector3());
      if (point) {
        home.root.worldToLocal(point).setY(0);
        if (outing?.id === 'tea') nav.goTo('home');
        if (!indoor.go(point)) notify('点屋里的空地，就能走过去。');
      }
      return;
    }
    if (outing && ray.intersectObjects(home.actors).length) return moment.click();
    if (ray.intersectObject(garden.post).length) return openBook();
    if (!outing?.indoor && garden.shell.visible && ray.intersectObject(garden.shell).length) return nav.goTo('home');
    const hit = ray.intersectObjects(sim.root.children)[0];
    for (let obj: THREE.Object3D | null = hit?.object; obj; obj = obj.parent) {
      if (obj.userData.villager) return selectPerson(obj.userData.villager);
    }
  });

  const shortcuts: Record<string, string> = {
    KeyH: 'hide', KeyP: 'shot', KeyF: 'full', KeyC: 'weather', KeyT: 'play', Space: 'orbit',
  };
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (event.code === 'Escape') {
      if (ui.hidden) byId('restore').click();
      else if (!closePanel(true)) {
        if (stroll.active) stroll.cancel();
        else if (indoor) selectActor(controlled);
        else changeBuild(false);
      }
      return;
    }
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    if ((stroll.active || indoor) && panels.some(panel => !panel.hidden)) return;
    if (event.target instanceof HTMLInputElement) {
      if (event.target.type === 'text' || ['Home', 'End', 'Space'].includes(event.code) || event.code.startsWith('Arrow')) return;
    }
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) return;
    if (stroll.active && event.code === 'KeyE') {
      const interact = byId('interact');
      if (!ui.hidden && !event.repeat && !interact.hidden) interact.click();
      return;
    }
    if (stroll.active && event.code === 'Space') return;
    const id = shortcuts[event.code];
    const chapter = chapters[Number(event.key) - 1];
    if (!id && !chapter) return nav.keydown(event);
    event.preventDefault();
    if (event.repeat) return;
    if (chapter) nav.goTo(chapter.id);
    else if (buildPanel.hidden || (id !== 'orbit' && id !== 'play')) byId(id).click();
  });

  const initial = params.get('cam') ?? (!birthday && store.state.walk ? 'walk' : 'garden');
  if (initial === 'walk') startWalk();
  else nav.goTo(initial, true);
  if (store.issue) notify(store.issue);
  const selected = sim.villagers.find(v => v.id === params.get('select'));
  if (selected) selectPerson(selected, true);
  let nextClockCheck = 0;
  function checkBirthday(now: number) {
    if (now < nextClockCheck) return;
    nextClockCheck = now+1000;
    const next = birthdayAt(new Date(), preview);
    if (next === birthday) return;
    const changed = !!next !== !!birthday;
    birthday = next;
    if (changed) {
      void decorate().then(stroll.refreshObstacles);
      if (outing?.id === 'garden') visit(outing);
      else partyControls();
      if (birthday) notify('今天是小绿的生日，去花园看看吧！');
      else night.close();
    }
    if (next && !byId<HTMLDialogElement>('star-night').open) lighting.birthday(next);
  }

  let last = 0;
  let elapsed = 0;
  let frame = 0;
  function animate(now: number) {
    checkBirthday(now);
    const delta = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(delta, .1);
    elapsed += dt;
    const paused = !!document.querySelector('dialog[open]') || panels.some(p => !p.hidden);
    if (stroll.active) stroll.move(dt, paused);
    if (indoor && !paused) {
      const input = nav.walkInput();
      if (input.lengthSq() && outing?.id === 'tea') nav.goTo('home');
      indoor.update(dt, input, reducedMotion.matches);
      if (indoor.atTable && outing?.id === 'home') nav.goTo('tea');
    }
    nav.update(delta, !!indoor);
    worldPass.camera = night.update(camera.aspect) ?? camera;
    if (stroll.active) stroll.draw();
    atmosphere.update(dt, elapsed, townMap.waterUniforms, lighting.sync, !!outing?.indoor, !!night.frame, reducedMotion.matches);
    home.update(indoor && paused ? 0 : delta, atmosphere.curNightTint,night.frame,party?.keepsake);
    garden.update(elapsed, atmosphere.curNightTint, dt, !!birthday, reducedMotion.matches, worldPass.camera.position, stroll.walker, atmosphere);
    if (birthday) party?.update(elapsed,dt,atmosphere.curNightTint,stroll.active,night.frame);
    const outdoors = stroll.active ? 'walk' : outing && !outing.indoor ? outing.id : null;
    const available = !paused && !ui.classList.contains('in-moment') && !(birthday && outdoors==='garden');
    visitors.update(dt, available ? outdoors : null, camera.position, atmosphere.curNightTint>.48,
      atmosphere.shelter, reducedMotion.matches);
    townMap.update(dt, elapsed, atmosphere.wind, worldPass.camera.position);
    const topic = atmosphere.weather==='clear' || night.frame || atmosphere.watchingSunset
      ? atmosphere.currentPreset : atmosphere.weather;
    sim.update(dt, elapsed, camera, topic, innerWidth, innerHeight);
    const skyOnly = night.frame && night.frame.sky >= .65 && night.frame.pier <= 0;
    renderer.shadowMap.autoUpdate = refreshShadows(now, skyOnly ? null : worldPass.camera);
    bloom.strength = atmosphere.curBloom;
    lens.uniforms.uWarmth.value = atmosphere.curWarmth;
    lens.uniforms.uNightTint.value = atmosphere.curNightTint;
    composer.render(dt);
    frame = requestAnimationFrame(animate);
  }
  document.addEventListener('visibilitychange', () => {
    last = 0;
    nav.release();
    stroll.flush();
  });
  canvas.addEventListener('webglcontextlost', event => {
    night.close();
    event.preventDefault();
    cancelAnimationFrame(frame);
    showFailure('图形连接中断，请重新加载海岛。');
  });
  animate(0);
  loader.hidden = true;
  ui.hidden = false;
}

function showFailure(message: string) {
  const loader = byId('loader');
  loader.hidden = false;
  loader.querySelector('progress')!.hidden = true;
  byId('phase').textContent = message;
  const retry = loader.querySelector('button')!;
  retry.hidden = false;
  retry.onclick = () => location.reload();
}

bootstrap().catch(error => {
  console.error('Island initialization failed', error);
  showFailure('海岛加载失败，请检查网络和浏览器的 WebGL 2 支持后重试。');
});
