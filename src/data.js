export const SOURCES = {
  nasaEvents: 'https://eonet.gsfc.nasa.gov/api/v3/events',
  gibsWms: 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi',
  blueMarble: 'https://assets.science.nasa.gov/dynamicimage/assets/science/esd/eo/content-feature/bluemarble/images/land_ocean_ice_2048.jpg',
  openMeteo: 'https://api.open-meteo.com/v1/forecast',
  geocoding: 'https://geocoding-api.open-meteo.com/v1/search',
  airQuality: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  nasaPower: 'https://power.larc.nasa.gov/api/temporal/daily/point',
  gbif: 'https://api.gbif.org/v1/occurrence/search',
};

export async function requestJSON(url, timeout = 18000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error('Source returned HTTP ' + response.status);
    const type = response.headers.get('content-type') || '';
    if (!type.includes('json')) throw new Error('Source returned a non-JSON response');
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export function buildGibsUrl(date, width = 2048, height = 1024) {
  const url = new URL(SOURCES.gibsWms);
  const params = {
    SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: '1.1.1',
    LAYERS: 'MODIS_Terra_CorrectedReflectance_TrueColor', STYLES: '',
    FORMAT: 'image/jpeg', SRS: 'EPSG:4326', BBOX: '-180,-90,180,90',
    WIDTH: String(width), HEIGHT: String(height), TIME: date,
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

export function buildGeocodingUrl(query) {
  const url = new URL(SOURCES.geocoding);
  url.search = new URLSearchParams({ name: query, count: '8', language: 'en', format: 'json' }).toString();
  return url.toString();
}

export function buildWeatherUrl(latitude, longitude) {
  const url = new URL(SOURCES.openMeteo);
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m',
    hourly: 'temperature_2m', forecast_days: '2', timezone: 'auto',
  }).toString();
  return url.toString();
}

export function buildAirQualityUrl(latitude, longitude) {
  const url = new URL(SOURCES.airQuality);
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude),
    current: 'european_aqi,us_aqi,pm10,pm2_5,ozone,nitrogen_dioxide,carbon_monoxide',
    timezone: 'auto',
  }).toString();
  return url.toString();
}

function dateKey(date) {
  return date.toISOString().slice(0, 10).replaceAll('-', '');
}

export function buildPowerUrl(latitude, longitude, now = new Date()) {
  const end = new Date(now);
  end.setUTCDate(end.getUTCDate() - 5);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 34);
  const url = new URL(SOURCES.nasaPower);
  url.search = new URLSearchParams({
    parameters: 'T2M,PRECTOTCORR,RH2M,WS2M,ALLSKY_SFC_SW_DWN',
    community: 'RE', longitude: String(longitude), latitude: String(latitude),
    start: dateKey(start), end: dateKey(end), format: 'JSON',
  }).toString();
  return url.toString();
}

export function buildGbifUrl(query, limit = 12) {
  const url = new URL(SOURCES.gbif);
  url.search = new URLSearchParams({
    q: query, hasCoordinate: 'true',
    limit: String(Math.max(1, Math.min(50, limit))), offset: '0',
  }).toString();
  return url.toString();
}

function collectPairs(value, pairs) {
  if (!Array.isArray(value)) return;
  if (value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1]))) {
    pairs.push([Number(value[0]), Number(value[1])]);
    return;
  }
  for (const child of value) {
    if (pairs.length >= 300) break;
    collectPairs(child, pairs);
  }
}

export function geometryCenter(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return null;
  if (geometry.type === 'Point') {
    const pair = geometry.coordinates;
    if (pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])) {
      return { longitude: pair[0], latitude: pair[1] };
    }
    return null;
  }
  const pairs = [];
  collectPairs(geometry.coordinates, pairs);
  if (!pairs.length) return null;
  const latitude = pairs.reduce((sum, point) => sum + point[1], 0) / pairs.length;
  const sinLongitude = pairs.reduce((sum, point) => sum + Math.sin(point[0] * Math.PI / 180), 0);
  const cosLongitude = pairs.reduce((sum, point) => sum + Math.cos(point[0] * Math.PI / 180), 0);
  const longitude = Math.atan2(sinLongitude, cosLongitude) * 180 / Math.PI;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { longitude, latitude };
}

export function normalizeEvent(event) {
  const geometries = Array.isArray(event?.geometry) ? event.geometry : [];
  let location = null;
  let geometryDate = null;
  for (let index = geometries.length - 1; index >= 0 && !location; index -= 1) {
    location = geometryCenter(geometries[index]);
    geometryDate = geometries[index]?.date || null;
  }
  const categories = Array.isArray(event?.categories) ? event.categories : [];
  const sources = Array.isArray(event?.sources) ? event.sources : [];
  const magnitude = event?.magnitudeValue;
  return {
    id: String(event?.id ?? ''),
    title: String(event?.title ?? 'Untitled NASA event'),
    description: String(event?.description ?? ''),
    date: geometryDate || null,
    closed: event?.closed || null,
    categories: categories.map((item) => ({ id: String(item.id ?? ''), title: String(item.title ?? 'Natural event') })),
    sources: sources.map((item) => ({
      id: String(item.id ?? ''), title: String(item.title ?? 'Source'),
      url: String(item.url ?? item.source ?? ''),
    })).filter((item) => item.url.startsWith('http')),
    url: typeof event?.link === 'string' ? event.link : 'https://eonet.gsfc.nasa.gov/',
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
    magnitudeValue: magnitude !== null && magnitude !== undefined && Number.isFinite(Number(magnitude)) ? Number(magnitude) : null,
    magnitudeUnit: event?.magnitudeUnit ? String(event.magnitudeUnit) : '',
    magnitudeDescription: event?.magnitudeDescription ? String(event.magnitudeDescription) : '',
  };
}

export function normalizePower(payload) {
  const parameters = payload?.properties?.parameter;
  if (!parameters || typeof parameters !== 'object') throw new Error('NASA POWER returned no parameter series');
  const keys = ['T2M', 'PRECTOTCORR', 'RH2M', 'WS2M', 'ALLSKY_SFC_SW_DWN'];
  const dates = Object.keys(parameters.T2M || parameters.PRECTOTCORR || {}).sort();
  return dates.map((date) => {
    const point = { date };
    for (const key of keys) {
      const value = Number(parameters[key]?.[date]);
      point[key] = Number.isFinite(value) && value > -900 ? value : null;
    }
    return point;
  }).filter((point) => keys.some((key) => point[key] !== null));
}

export function weatherDescription(code) {
  const labels = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Depositing rime fog', 51: 'Light drizzle', 53: 'Moderate drizzle',
    55: 'Dense drizzle', 56: 'Freezing drizzle', 57: 'Heavy freezing drizzle',
    61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain', 66: 'Freezing rain',
    67: 'Heavy freezing rain', 71: 'Slight snowfall', 73: 'Moderate snowfall',
    75: 'Heavy snowfall', 77: 'Snow grains', 80: 'Rain showers',
    81: 'Moderate rain showers', 82: 'Violent rain showers', 85: 'Snow showers',
    86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail',
    99: 'Heavy thunderstorm with hail',
  };
  return labels[Number(code)] || 'Weather condition not classified';
}

export function aqiDescription(value) {
  const aqi = Number(value);
  if (!Number.isFinite(aqi)) return 'Awaiting data';
  if (aqi <= 20) return 'Good';
  if (aqi <= 40) return 'Fair';
  if (aqi <= 60) return 'Moderate';
  if (aqi <= 80) return 'Poor';
  if (aqi <= 100) return 'Very poor';
  return 'Extremely poor';
}

export function validNumericSamples(values) {
  return values.map((value, index) => ({ value, index }))
    .filter(({ value }) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) > -900)
    .map(({ value, index }) => ({ value: Number(value), index }));
}

export function eventMatchesCategory(event, filter) {
  if (filter === 'all') return true;
  const patterns = {
    wildfires: /wild\s*fires?/i,
    severeStorms: /storms?/i,
    volcanoes: /volcano(?:es)?/i,
  };
  const pattern = patterns[filter];
  if (!pattern) return false;
  return (event?.categories || []).some((category) =>
    pattern.test(String(category?.title || '')) ||
    String(category?.id || '').toLowerCase() === filter.toLowerCase()
  );
}

export function shortDate(value) {
  if (!value) return 'Date not reported';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
  return new Intl.DateTimeFormat('en', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}
