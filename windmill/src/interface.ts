import { skies, skyNames, type Climate, type LocalWeather } from './world/weather';
import { weatherSync } from './world/weatherSync';
import { setIcon } from './icons';
import { AtmosphereDirector, PRESET_CONFIGS, type WeatherPreset } from './world/lighting';

export function byId<T extends HTMLElement = HTMLElement>(id: string) {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing element #' + id);
  return el as T;
}

export function updateQuery(changes: Record<string, string | null>) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (location.href !== url.href) history.replaceState(null, '', url);
}

let toastTimer = 0;
export function notify(message: string) {
  const toast = byId('toast');
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 2600);
}

export function lightingControls(atmosphere: AtmosphereDirector, params: URLSearchParams) {
  const auto = byId<HTMLInputElement>('btn-auto-cycle');
  const lights = document.querySelectorAll<HTMLButtonElement>('[data-light]');
  const weather = byId('weather');
  const local = byId('local-weather');
  const status = byId('weather-status');
  const stars = byId<HTMLDialogElement>('star-night');
  let reading: LocalWeather | undefined;
  let followSun = true;
  let manual: Climate = 'clear';
  const icons = { clear:'sun', cloudy:'cloud', mist:'mist', snow:'snow', rain:'rain', storm:'storm' } as const;
  function sync(preset:WeatherPreset) {
    const climate = reading?.kind ?? manual;
    atmosphere.setWeather(climate, reading);
    const light = preset === 'mist' || preset === 'snow' ? 'sunny' : preset;
    for (const button of lights) button.setAttribute('aria-pressed', String(button.dataset.light === light));
    weather.dataset.weather = climate;
    weather.dataset.local = String(!!reading);
    const title = skyNames[climate]+(reading ? ' '+Math.round(reading.temperature)+'°' : '');
    weather.querySelector('span')!.textContent = title;
    weather.setAttribute('aria-label', (reading ? '当地天气' : '天气') + title + '，点击切换手动天气');
    setIcon(weather.querySelector('i')!, icons[climate]);
    updateQuery({preset, weather: !reading && climate !== 'clear' && climate !== preset ? climate : null});
  }
  function apply(light:WeatherPreset, snap=false) {
    const climate = reading?.kind ?? manual;
    const preset = light==='sunny' && !reading && (climate==='mist'||climate==='snow') ? climate : light;
    atmosphere.setPreset(preset, sync, snap);
  }
  const initial = params.get('preset');
  const preset = Object.keys(PRESET_CONFIGS).find(key => key === initial) as WeatherPreset | undefined;
  manual = preset === 'mist' || preset === 'snow' ? preset : skies.find(mode=>mode===params.get('weather')) ?? 'clear';
  apply(preset ?? 'sunny',true);

  const localSync = weatherSync(result=>{
    const pending=result.state==='loading';
    const on=result.state==='live';
    local.setAttribute('aria-pressed',String(on||pending));
    local.querySelector('span')!.textContent = pending ? '取消同步' : on ? '停止同步' : result.state==='error' ? '重试定位' : '当地天气';
    if (pending) {
      status.textContent='正在获取当地天气…';
      return;
    }
    if (result.state==='live') {
      reading=result.reading;
      const time = new Date(reading.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
      status.textContent = time+' · '+skyNames[reading.kind]+' '+reading.temperature+' °C · 风速 '+reading.speed.toFixed(1)+' m/s';
      if (followSun && !auto.checked && !stars.open && !atmosphere.watchingSunset) {
        apply(reading.day ? 'sunny' : 'night');
      } else sync(atmosphere.currentPreset);
    } else {
      status.textContent=result.state==='error' ? result.message+' 现为手动天气。' : '';
      if (result.state==='error' && byId('options').hidden) notify(status.textContent);
      reading=undefined;
      sync(atmosphere.currentPreset);
    }
  });
  local.onclick=()=>{
    if (localSync.active) return localSync.stop();
    followSun=true;
    void localSync.start();
  };
  function refresh() {
    if (!document.hidden && localSync.active) void localSync.refresh();
  }
  window.setInterval(refresh,30000);
  document.addEventListener('visibilitychange',refresh);
  auto.onchange = () => {
    followSun=false;
    atmosphere.autoCycle = auto.checked;
    notify(auto.checked ? '已开启昼夜流转' : '已固定当前光照');
  };
  function fixed(light:WeatherPreset, snap=false) {
    auto.checked = atmosphere.autoCycle = false;
    followSun=false;
    apply(light,snap);
  }
  for (const button of lights) {
    button.onclick = () => fixed(button.dataset.light as WeatherPreset);
  }
  weather.onclick = () => {
    manual = skies[(skies.indexOf(atmosphere.weather) + 1) % skies.length];
    if (localSync.active) localSync.stop();
    status.textContent='';
    const preset = atmosphere.currentPreset;
    fixed(preset === 'mist' || preset === 'snow' ? 'sunny' : preset);
    if (byId('options').hidden) notify(skyNames[manual]);
    else status.textContent='手动天气 · '+skyNames[manual];
  };
  return { sync, sunset() {
    if (!reading) manual='clear';
    fixed('sunset');
  }, birthday(time:'day'|'night', snap=false) {
    if (!reading) manual='clear';
    fixed(time==='day' ? 'sunny' : 'night',snap);
  }};
}

export function screenControls(canvas: HTMLCanvasElement, render: () => void, toggleHud: () => void) {
  const full = byId('full');
  full.onclick = async () => {
    if (!document.fullscreenEnabled) return notify('浏览器不支持全屏，可使用隐藏界面取景');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn('Fullscreen unavailable', error);
      notify('无法切换全屏，请检查浏览器权限');
    }
  };
  document.addEventListener('fullscreenchange', () => {
    setIcon(full, document.fullscreenElement ? 'shrink' : 'expand');
  });
  byId('hide').onclick = byId('restore').onclick = toggleHud;
  const about = byId<HTMLDialogElement>('about');
  byId('help').onclick = () => about.showModal();
  about.querySelector('button')!.onclick = () => about.close();
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) {
        dialog.close('cancel');
      }
    };
  }
  byId('shot').onclick = () => {
    render();
    canvas.toBlob(blob => {
      if (!blob) return notify('图片保存失败，请重试');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = '风车海湾岛-' + Date.now() + '.png';
      link.click();
      requestAnimationFrame(() => URL.revokeObjectURL(link.href));
    });
  };
}

export function noteControls(onOpen: () => void) {
  const dialog = byId<HTMLDialogElement>('notebook');
  const error = dialog.querySelector('p')!;
  const pages = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-photo]'), button => {
    const id = button.dataset.photo!;
    const page = byId(id);
    return { button, page, input: page.querySelector('textarea')!, key: 'windmill.cottage.note.' + id };
  });
  function showPhoto(id: string) {
    for (const { button, page } of pages) {
      page.hidden = page.id !== id;
      button.setAttribute('aria-pressed', String(!page.hidden));
    }
  }
  for (const { button, page } of pages) button.onclick = () => showPhoto(page.id);
  function open(id: 'movie' | 'kitchen' = 'movie') {
    onOpen();
    showPhoto(id);
    try {
      for (const { input, key } of pages) input.value = localStorage.getItem(key) ?? '';
      error.hidden = true;
    } catch {
      error.hidden = false;
    }
    dialog.showModal();
  }
  byId('letter').onclick = () => open();
  dialog.querySelector('button')!.onclick = () => dialog.close();
  byId('note-form').onsubmit = event => {
    event.preventDefault();
    try {
      for (const { input, key } of pages) {
        if (input.value.trim()) localStorage.setItem(key, input.value.trim());
        else localStorage.removeItem(key);
      }
      dialog.close();
      notify('回忆册已保存');
    } catch {
      error.hidden = false;
    }
  };
  return open;
}
