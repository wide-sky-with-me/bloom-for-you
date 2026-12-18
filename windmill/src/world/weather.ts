export const skies = ['clear', 'mist', 'snow', 'cloudy', 'rain', 'storm'] as const;
export interface GardenWeather {wind:number; wetness:number; shelter:boolean}
export type Climate = typeof skies[number];
export const skyNames = {clear:'晴空', mist:'薄雾', snow:'飘雪', cloudy:'多云', rain:'落雨', storm:'雷雨'};

function inRange(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error('Invalid weather reading');
  }
  return value;
}

export function localForecastURL(coords: Pick<GeolocationCoordinates,'latitude'|'longitude'>) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: inRange(coords.latitude,-90,90).toFixed(1),
    longitude: inRange(coords.longitude,-180,180).toFixed(1),
    current: 'temperature_2m,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,visibility',
    timeformat:'unixtime', wind_speed_unit:'ms', forecast_days:'1',
  }).toString();
  return url;
}

// Open-Meteo uses WMO weather interpretation codes, including separate shower codes.
const codes: Record<Climate,number[]> = {
  clear:[0,1], cloudy:[2,3], mist:[45,48], rain:[51,53,55,56,57,61,63,65,66,67,80,81,82],
  snow:[71,73,75,77,85,86], storm:[95,96,99],
};
function record(value:unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function readWeather(data:unknown, now=Date.now()) {
  if (!record(data) || !record(data.current)) throw new Error('Missing current weather');
  const v = data.current;
  const code = inRange(v.weather_code,0,99);
  const kind = skies.find(key => codes[key].includes(code));
  if (!kind || (v.is_day !== 0 && v.is_day !== 1)) throw new Error('Unsupported weather');
  return {
    kind, day: v.is_day === 1, time: inRange(v.time, now/1000-5400, now/1000+900)*1000,
    temperature: inRange(v.temperature_2m,-100,70),
    precipitation: inRange(v.precipitation,0,1000),
    cover: inRange(v.cloud_cover,0,100)/100,
    speed: inRange(v.wind_speed_10m,0,150),
    direction: inRange(v.wind_direction_10m,0,360),
    visibility: inRange(v.visibility,0,1000000),
  };
}
export type LocalWeather = ReturnType<typeof readWeather>;

const coverage = {clear:0, mist:.54, snow:.65, cloudy:.62, rain:.84, storm:1};
export function skyFor(kind:Climate, reading?:LocalWeather) {
  const wet = kind === 'rain' || kind === 'storm';
  const wind = Math.min(16, reading?.speed ?? (kind === 'storm' ? 11 : wet ? 5 : 3));
  const bearing = (reading?.direction ?? 250)*Math.PI/180;
  const overcast = reading ? Math.max(coverage[kind]*.68, reading.cover*.86, kind==='storm' ? 1 : 0) : coverage[kind];
  // Compress kilometres of real visibility to a walkable island. North is -Z.
  const haze = reading ? .014 / (1 + reading.visibility/1800) : 0;
  return {
    overcast, wind, windX: -Math.sin(bearing)*wind, windZ: Math.cos(bearing)*wind,
    fog: Math.max(haze,kind==='mist' ? .013 : wet ? .007 : .004*overcast),
    rain: wet ? Math.min(1,(kind==='storm' ? .69 : .23)+Math.sqrt(reading?.precipitation ?? .55)*.51) : 0,
    snow: kind==='snow' ? Math.min(1,.38+Math.sqrt(reading?.precipitation ?? 1)*.62) : 0,
  };
}
