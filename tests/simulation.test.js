import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGibsUrl, buildWeatherUrl, buildPowerUrl, buildGbifUrl,
  normalizeEvent, normalizePower, weatherDescription, aqiDescription, geometryCenter, validNumericSamples, eventMatchesCategory,
} from '../src/data.js';

test('NASA GIBS imagery request is a dated true-colour WMS request', () => {
  const url = new URL(buildGibsUrl('2026-12-01'));
  assert.equal(url.hostname, 'gibs.earthdata.nasa.gov');
  assert.equal(url.searchParams.get('LAYERS'), 'MODIS_Terra_CorrectedReflectance_TrueColor');
  assert.equal(url.searchParams.get('TIME'), '2026-12-01');
  assert.equal(url.searchParams.get('BBOX'), '-180,-90,180,90');
});
test('Open-Meteo request uses selected coordinates and declared current variables', () => {
  const url = new URL(buildWeatherUrl(23.02, 72.57));
  assert.equal(url.searchParams.get('latitude'), '23.02');
  assert.equal(url.searchParams.get('longitude'), '72.57');
  assert.ok(url.searchParams.get('current').includes('temperature_2m'));
});
test('NASA POWER uses daily parameters and a bounded observation window', () => {
  const url = new URL(buildPowerUrl(23, 72, new Date('2026-12-09T00:00:00Z')));
  assert.equal(url.searchParams.get('parameters'), 'T2M,PRECTOTCORR,RH2M,WS2M,ALLSKY_SFC_SW_DWN');
  assert.equal(url.searchParams.get('end'), '20261204');
  assert.equal(url.searchParams.get('start'), '20261031');
});
test('GBIF query is encoded and limited to georeferenced occurrence records', () => {
  const url = new URL(buildGbifUrl('Panthera tigris'));
  assert.equal(url.searchParams.get('q'), 'Panthera tigris');
  assert.equal(url.searchParams.get('hasCoordinate'), 'true');
});
test('NASA EONET point events normalise reported coordinates and source links', () => {
  const event = normalizeEvent({
    id: 'EONET_123', title: 'Test event',
    categories: [{ id: 'wildfires', title: 'Wildfires' }],
    sources: [{ id: 'EO', title: 'Earth Observatory', url: 'https://earthobservatory.nasa.gov/' }],
    geometry: [{ date: '2026-12-01T00:00:00Z', type: 'Point', coordinates: [72.5, 23] }],
  });
  assert.equal(event.latitude, 23);
  assert.equal(event.longitude, 72.5);
  assert.equal(event.categories[0].id, 'wildfires');
  assert.equal(event.sources[0].url, 'https://earthobservatory.nasa.gov/');
});
test('polygon coordinates are reduced to their geometric coordinate mean', () => {
  const center = geometryCenter({ type: 'Polygon', coordinates: [[[10,20],[14,20],[14,24],[10,24],[10,20]]] });
  assert.ok(Math.abs(center.latitude - 21.6) < 0.001);
  assert.ok(Math.abs(center.longitude - 11.6) < 0.001);
});
test('NASA POWER missing sentinels are excluded without inventing values', () => {
  const points = normalizePower({ properties: { parameter: {
    T2M: { '20261201': 23.5, '20261202': -999 },
    PRECTOTCORR: { '20261201': 0.2, '20261202': -999 },
    RH2M: { '20261201': 61, '20261202': 50 },
    WS2M: { '20261201': 1.4, '20261202': 1.1 },
  } } });
  assert.equal(points.length, 2);
  assert.equal(points[0].T2M, 23.5);
  assert.equal(points[1].T2M, null);
  assert.equal(points[1].RH2M, 50);
});
test('WMO weather and European AQI values map to readable labels', () => {
  assert.equal(weatherDescription(95), 'Thunderstorm');
  assert.equal(weatherDescription(0), 'Clear sky');
  assert.equal(aqiDescription(10), 'Good');
  assert.equal(aqiDescription(72), 'Poor');
  assert.equal(aqiDescription(140), 'Extremely poor');
});
test('invalid event coordinates remain unlocated, never guessed', () => {
  const event = normalizeEvent({ id: 'x', geometry: [{ type: 'Point', coordinates: ['unknown', null] }] });
  assert.equal(event.latitude, null);
  assert.equal(event.longitude, null);
});

test('missing chart values remain gaps and are never coerced to zero', () => {
  const samples = validNumericSamples([21, null, undefined, -999, 24, '']);
  assert.deepEqual(samples, [
    { value: 21, index: 0 },
    { value: -999, index: 3 },
    { value: 24, index: 4 },
  ]);
});
test('event categories match source titles even when IDs are numeric', () => {
  const event = { categories: [{ id: 8, title: 'Wildfires' }, { id: 12, title: 'Severe Storms' }] };
  assert.equal(eventMatchesCategory(event, 'wildfires'), true);
  assert.equal(eventMatchesCategory(event, 'severeStorms'), true);
  assert.equal(eventMatchesCategory(event, 'volcanoes'), false);
});
test('NASA POWER normalisation includes wind and solar radiation values', () => {
  const points = normalizePower({ properties: { parameter: {
    T2M: { '20261201': 21 }, PRECTOTCORR: { '20261201': 0.4 },
    RH2M: { '20261201': 52 }, WS2M: { '20261201': 3.2 },
    ALLSKY_SFC_SW_DWN: { '20261201': 5.7 },
  } } });
  assert.equal(points[0].WS2M, 3.2);
  assert.equal(points[0].ALLSKY_SFC_SW_DWN, 5.7);
});
