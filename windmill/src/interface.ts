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
  const modes = ['clear', 'mist', 'snow'] as const;
  const names = { clear: '晴空', mist: '薄雾', snow: '飘雪' };
  function sync(preset: WeatherPreset) {
    const climate = atmosphere.weather;
    const light = preset === 'mist' || preset === 'snow' ? 'sunny' : preset;
    for (const button of lights) button.setAttribute('aria-pressed', String(button.dataset.light === light));
    weather.dataset.weather = climate;
    weather.querySelector('span')!.textContent = names[climate];
    weather.setAttribute('aria-label', '天气为' + names[climate] + '，点击切换');
    setIcon(weather.querySelector('i')!, climate === 'clear' ? 'cloud' : climate);
    const separateWeather = climate !== 'clear' && climate !== preset;
    updateQuery({ preset, weather: separateWeather ? climate : null });
  }
  function apply(light: WeatherPreset, climate: typeof modes[number], snap = false) {
    auto.checked = atmosphere.autoCycle = false;
    const preset = light === 'sunny' && climate !== 'clear' ? climate : light;
    atmosphere.setPreset(preset, undefined, snap);
    atmosphere.weather = climate;
    sync(preset);
  }
  const initial = params.get('preset');
  const preset = Object.keys(PRESET_CONFIGS).find(key => key === initial) as WeatherPreset | undefined;
  const activeWeather = modes.find(mode => mode === params.get('weather'));
  const initialWeather = preset === 'mist' || preset === 'snow' ? preset : activeWeather ?? 'clear';
  apply(preset ?? 'sunny', initialWeather, true);
  auto.onchange = () => {
    atmosphere.autoCycle = auto.checked;
    notify(auto.checked ? '已开启昼夜流转' : '已固定当前光照');
  };
  for (const button of lights) {
    button.onclick = () => apply(button.dataset.light as WeatherPreset, atmosphere.weather);
  }
  weather.onclick = () => {
    const next = modes[(modes.indexOf(atmosphere.weather) + 1) % modes.length];
    const preset = atmosphere.currentPreset;
    apply(preset === 'mist' || preset === 'snow' ? 'sunny' : preset, next);
    notify(names[next]);
  };
  return { sync, sunset: () => apply('sunset', 'clear') };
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
