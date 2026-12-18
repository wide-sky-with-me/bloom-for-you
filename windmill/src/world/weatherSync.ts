import { localForecastURL, readWeather, type LocalWeather } from './weather.ts';

type Status =
  | {state:'manual'|'loading'}
  | {state:'live'; reading:LocalWeather}
  | {state:'error'; message:string};

function locate(): Promise<URL> {
  return new Promise((resolve,reject)=>{
    if (!window.isSecureContext || !navigator.geolocation) {
      reject(new Error('请通过 HTTPS 或本机地址打开，并允许浏览器定位。'));
      return;
    }
    navigator.geolocation.getCurrentPosition(position=>{
      try { resolve(localForecastURL(position.coords)); }
      catch { reject(new Error('定位结果无效，请重试。')); }
    }, error=>{
      reject(new Error(error.code === 1 ? '定位未获允许，可在浏览器设置中开启。' : '暂时无法定位，请稍后重试。'));
    },{enableHighAccuracy:false, timeout:10000, maximumAge:300000});
  });
}

async function forecast(url:URL,signal:AbortSignal) {
  const response = await fetch(url,{signal, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer'});
  if (!response.ok) throw new Error('Weather unavailable');
  return readWeather(await response.json());
}

const refreshMs = 15 * 60 * 1000;
export function weatherSync(change:(status:Status)=>void, position=locate, load=forecast) {
  let current:AbortController | undefined;
  let active=false, due=0;
  async function refresh() {
    if (!active || current || Date.now()<due) return;
    const request = new AbortController();
    current = request;
    let locating = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const url=await position();
      // Geolocation has no cancellation API. Never send a late result.
      if (current !== request) return;
      locating=false;
      timer=setTimeout(()=>request.abort(),12000);
      const reading=await load(url,request.signal);
      if (current !== request) return;
      due=Date.now()+refreshMs;
      change({state:'live', reading});
    } catch (error) {
      if (current !== request) return;
      active=false;
      change({state:'error',message:locating && error instanceof Error ? error.message : '天气数据暂时不可用，请稍后重试。'});
    } finally {
      clearTimeout(timer);
      if (current===request) current=undefined;
    }
  }
  return {
    start() {
      if (active) return;
      active=true;
      due=0;
      change({state:'loading'});
      return refresh();
    },
    stop() {
      active=false;
      current?.abort();
      current=undefined;
      change({state:'manual'});
    },
    refresh,
    get active(){return active;},
  };
}
