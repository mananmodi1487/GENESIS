import './style.css';
import { EarthGlobe } from './planet.js';
import {
  SOURCES, requestJSON, buildGeocodingUrl, buildWeatherUrl, buildAirQualityUrl,
  buildPowerUrl, buildGbifUrl, normalizeEvent, normalizePower,
  weatherDescription, aqiDescription, shortDate, validNumericSamples, eventMatchesCategory,
} from './data.js';

const $ = (selector) => document.querySelector(selector);
const state = {
  events: [], filter: 'all', selectedEvent: null, location: null, weather: null,
  air: null, power: [], bioRecords: [], suggestions: [], powerVariable: 'T2M',
  globe: null, refreshedAt: null,
};
const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value ?? '—';
}
function setSourceStatus(source, status, text) {
  const dot = $('#status-' + source);
  const label = $('#status-' + source + '-text');
  if (dot) dot.className = 'source-indicator ' + status;
  if (label) label.textContent = text || status.toUpperCase();
}
function updateNetworkState() {
  const states = ['nasa', 'meteo', 'gbif'].map((key) => $('#status-' + key).className);
  const ready = states.filter((value) => value.includes('ready')).length;
  const failed = states.filter((value) => value.includes('error')).length;
  $('#network-state').textContent = ready >= 2 ? 'ONLINE' : failed ? (ready ? 'PARTIAL' : 'DEGRADED') : 'CONNECTING';
}

function drawLineChart(selector, values, unit) {
  const canvas = $(selector);
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const left = 5, right = width - 7, top = 10, bottom = height - 12;
  ctx.strokeStyle = 'rgba(176,199,210,.11)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i += 1) {
    const y = top + (bottom - top) * i / 3;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
  }
  const valid = validNumericSamples(values);
  if (valid.length < 2) {
    ctx.fillStyle = '#71818b'; ctx.font = '11px sans-serif'; ctx.fillText('No data series available', 8, height / 2);
    return;
  }
  const min = Math.min(...valid.map((point) => point.value));
  const max = Math.max(...valid.map((point) => point.value));
  const spread = Math.max(max - min, 0.5);
  const xAt = (index) => left + index / Math.max(1, values.length - 1) * (right - left);
  const yAt = (value) => bottom - (value - min) / spread * (bottom - top);
  ctx.beginPath();
  let segmentOpen = false;
  values.forEach((rawValue, index) => {
    if (rawValue === null || rawValue === undefined || rawValue === '' || !Number.isFinite(Number(rawValue))) {
      segmentOpen = false;
      return;
    }
    const x = xAt(index), y = yAt(Number(rawValue));
    if (segmentOpen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    segmentOpen = true;
  });
  ctx.strokeStyle = '#a4d9c2'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  const last = valid[valid.length - 1];
  ctx.fillStyle = '#d1eadb'; ctx.beginPath(); ctx.arc(xAt(last.index), yAt(last.value), 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#84939c'; ctx.font = '10px monospace';
  ctx.fillText(numberFormat.format(max) + ' ' + unit, left, 8);
  ctx.fillText(numberFormat.format(min) + ' ' + unit, left, height - 1);
}

function setEmptyWeather(message) {
  state.weather = null; state.air = null;
  ['#temperature-value', '#humidity-value', '#wind-value', '#rain-value', '#aqi-value', '#pm25-value', '#pm10-value', '#ozone-value'].forEach((key) => setText(key, '—'));
  setText('#temperature-note', '°C · no observation');
  setText('#weather-description', message);
  setText('#weather-time', '—');
  setText('#aqi-state', 'Awaiting data');
  drawLineChart('#forecast-chart', [], '');
}

function renderLocationResults(results) {
  const host = $('#location-results');
  if (!results.length) {
    host.innerHTML = '<div class="search-message">No matching places found. Try a city and country name.</div>';
    return;
  }
  host.innerHTML = results.map((item, index) => {
    const meta = [item.admin1, item.country].filter(Boolean).join(', ');
    return '<button class="location-result" type="button" data-place-index="' + index + '">' +
      '<span class="result-pin">◎</span><span><b>' + escapeHTML(item.name) + '</b><small>' + escapeHTML(meta) + '</small></span>' +
      '<small class="result-coords">' + Number(item.latitude).toFixed(2) + '° / ' + Number(item.longitude).toFixed(2) + '°</small></button>';
  }).join('');
}

async function searchLocation(query) {
  const host = $('#location-results');
  host.innerHTML = '<div class="search-message"><span class="mini-spinner"></span>Searching the geocoding index…</div>';
  setSourceStatus('meteo', 'loading', 'SEARCHING');
  try {
    const result = await requestJSON(buildGeocodingUrl(query));
    const results = Array.isArray(result.results) ? result.results : [];
    state.suggestions = results;
    renderLocationResults(results);
    setSourceStatus('meteo', 'ready', 'GEOCODER READY');
    updateNetworkState();
    if (!results.length) setText('#place-meta', 'No geocoding match');
  } catch (error) {
    host.innerHTML = '<div class="search-message error-copy">' + escapeHTML(error.message) + '</div>';
    setSourceStatus('meteo', 'error', 'SOURCE ERROR');
    updateNetworkState();
  }
}

function renderWeather(weather) {
  state.weather = weather;
  const current = weather.current || {};
  setText('#temperature-value', Number.isFinite(current.temperature_2m) ? numberFormat.format(current.temperature_2m) + '°' : '—');
  setText('#humidity-value', Number.isFinite(current.relative_humidity_2m) ? numberFormat.format(current.relative_humidity_2m) + '%' : '—');
  setText('#wind-value', Number.isFinite(current.wind_speed_10m) ? numberFormat.format(current.wind_speed_10m) : '—');
  setText('#rain-value', Number.isFinite(current.precipitation) ? numberFormat.format(current.precipitation) : '—');
  setText('#temperature-note', 'Feels ' + (Number.isFinite(current.apparent_temperature) ? numberFormat.format(current.apparent_temperature) + '°C' : '—'));
  setText('#wind-note', 'km/h · ' + (Number.isFinite(current.wind_direction_10m) ? Math.round(current.wind_direction_10m) + '° direction' : '10 m'));
  setText('#weather-description', Number.isFinite(Number(current.weather_code)) ? weatherDescription(current.weather_code) : 'Current conditions unavailable');
  setText('#weather-time', current.time ? 'MODEL ' + current.time.replace('T', ' ') : 'Model time unavailable');
  const hourly = weather.hourly || {};
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const values = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
  let start = times.findIndex((time) => time >= String(current.time || ''));
  if (start < 0) start = 0;
  const labels = times.slice(start, start + 24);
  drawLineChart('#forecast-chart', values.slice(start, start + 24), '°C');
  setText('#forecast-start', labels[0] ? labels[0].slice(11, 16) : '—');
  setText('#forecast-mid', labels[Math.floor(labels.length / 2)] ? labels[Math.floor(labels.length / 2)].slice(11, 16) : '—');
  setText('#forecast-end', labels[labels.length - 1] ? labels[labels.length - 1].slice(11, 16) : '—');
}

function renderAirQuality(air) {
  state.air = air;
  const current = air.current || {};
  const aqi = Number(current.european_aqi);
  setText('#aqi-value', Number.isFinite(aqi) ? Math.round(aqi) : '—');
  setText('#aqi-state', aqiDescription(aqi));
  $('#aqi-state').className = 'aqi-state ' + (Number.isFinite(aqi) ? (aqi <= 40 ? 'good' : aqi <= 80 ? 'moderate' : 'poor') : '');
  setText('#pm25-value', Number.isFinite(current.pm2_5) ? numberFormat.format(current.pm2_5) : '—');
  setText('#pm10-value', Number.isFinite(current.pm10) ? numberFormat.format(current.pm10) : '—');
  setText('#ozone-value', Number.isFinite(current.ozone) ? numberFormat.format(current.ozone) : '—');
}

function renderPower() {
  const variable = state.powerVariable;
  const values = state.power.map((point) => point[variable]);
  const valid = state.power.filter((point) => Number.isFinite(point[variable]));
  const units = { T2M: '°C', PRECTOTCORR: 'mm/day', RH2M: '%', WS2M: 'm/s', ALLSKY_SFC_SW_DWN: 'kWh/m²/day' };
  const labels = {
    T2M: '2 m air temperature',
    PRECTOTCORR: 'corrected precipitation',
    RH2M: 'relative humidity',
    WS2M: '2 m wind speed',
    ALLSKY_SFC_SW_DWN: 'all-sky surface shortwave radiation',
  };
  drawLineChart('#power-chart', values, units[variable] || '');
  $('#power-variable').disabled = !valid.length;
  const label = labels[variable] || 'parameter';
  setText('#power-description', valid.length ? valid.length + ' daily grid values · ' + label : 'NASA POWER series not available for this location.');
  setText('#power-start', state.power[0]?.date || '—');
  setText('#power-end', state.power[state.power.length - 1]?.date || '—');
}

async function loadPlace(place) {
  state.location = place;
  state.power = [];
  setEmptyWeather('Loading local weather and air-quality model data…');
  setText('#place-name', place.name);
  setText('#place-meta', [place.admin1, place.country].filter(Boolean).join(' · ') + ' / ' + Number(place.latitude).toFixed(3) + '°, ' + Number(place.longitude).toFixed(3) + '°');
  setText('#map-coordinate', 'LAT ' + Number(place.latitude).toFixed(2) + '° / LON ' + Number(place.longitude).toFixed(2) + '°');
  $('#location-results').innerHTML = '';
  $('#location-query').value = place.name + (place.country ? ', ' + place.country : '');
  state.globe?.setLocation(place.latitude, place.longitude);
  setSourceStatus('meteo', 'loading', 'FETCHING');
  const results = await Promise.allSettled([
    requestJSON(buildWeatherUrl(place.latitude, place.longitude)),
    requestJSON(buildAirQualityUrl(place.latitude, place.longitude)),
    requestJSON(buildPowerUrl(place.latitude, place.longitude)),
  ]);
  const [weatherResult, airResult, powerResult] = results;
  if (weatherResult.status === 'fulfilled') renderWeather(weatherResult.value);
  else setText('#weather-description', 'Weather source unavailable: ' + weatherResult.reason.message);
  if (airResult.status === 'fulfilled') renderAirQuality(airResult.value);
  else setText('#aqi-state', 'Air-quality source unavailable');
  if (powerResult.status === 'fulfilled') {
    try { state.power = normalizePower(powerResult.value); renderPower(); }
    catch (error) { setText('#power-description', error.message); }
  } else {
    setText('#power-description', 'NASA POWER unavailable: ' + powerResult.reason.message);
    renderPower();
  }
  const weatherReady = weatherResult.status === 'fulfilled';
  const airReady = airResult.status === 'fulfilled';
  setSourceStatus('meteo', weatherReady || airReady ? 'ready' : 'error', weatherReady && airReady ? 'LIVE MODELS' : 'PARTIAL');
  updateNetworkState();
}

function categoryLabel(event) {
  return event.categories.map((item) => item.title).filter(Boolean).join(' / ') || 'Natural event';
}
function filteredEvents() {
  if (state.filter === 'all') return state.events;
  return state.events.filter((event) => eventMatchesCategory(event, state.filter));
}
function renderEvents() {
  const list = $('#event-list');
  const filtered = filteredEvents();
  const geolocated = state.events.filter((event) => Number.isFinite(event.latitude) && Number.isFinite(event.longitude)).length;
  setText('#event-count', String(state.events.length).padStart(2, '0'));
  setText('#map-event-count', geolocated + ' GEOLOCATED EVENTS');
  setText('#event-shown', 'SHOWING ' + filtered.length + ' / ' + state.events.length);
  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state">No open events match this filter in the current NASA feed.</div>';
    return;
  }
  list.innerHTML = filtered.slice(0, 36).map((event) => {
    const selected = state.selectedEvent?.id === event.id ? ' selected' : '';
    const coordinate = Number.isFinite(event.latitude) ? event.latitude.toFixed(1) + '°, ' + event.longitude.toFixed(1) + '°' : 'Location not geocoded';
    const date = event.date ? shortDate(event.date) : 'Date not reported';
    return '<button type="button" class="event-card' + selected + '" data-event-id="' + escapeHTML(event.id) + '">' +
      '<span class="event-timeline"><i></i></span><span class="event-content"><span class="event-card-top"><b>' + escapeHTML(categoryLabel(event).toUpperCase()) + '</b><time>' + escapeHTML(date) + '</time></span>' +
      '<strong>' + escapeHTML(event.title) + '</strong><small>' + escapeHTML(coordinate) + '</small></span><span class="event-arrow">↗</span></button>';
  }).join('');
}

function renderEventFocus(event) {
  if (!event) {
    $('#focus-content').classList.add('hidden');
    $('.focus-empty').classList.remove('hidden');
    return;
  }
  $('.focus-empty').classList.add('hidden');
  $('#focus-content').classList.remove('hidden');
  setText('#focus-category', categoryLabel(event).toUpperCase());
  setText('#focus-date', event.date ? shortDate(event.date) : 'DATE NOT REPORTED');
  setText('#focus-title', event.title);
  setText('#focus-description', event.description || 'NASA EONET does not provide a longer description for this event. Open the source record for the latest details.');
  const source = event.sources[0]?.url || event.url || 'https://eonet.gsfc.nasa.gov/';
  $('#focus-source').href = source;
  $('#focus-source').textContent = event.sources[0]?.title ? 'SOURCE: ' + event.sources[0].title.toUpperCase() + ' ↗' : 'OPEN NASA RECORD ↗';
  setText('#focus-location', Number.isFinite(event.latitude) ? 'LAT ' + event.latitude.toFixed(3) + '° / LON ' + event.longitude.toFixed(3) + '°' : 'NO COORDINATES REPORTED');
  setText('#focus-magnitude', event.magnitudeValue !== null ? event.magnitudeValue + ' ' + event.magnitudeUnit + (event.magnitudeDescription ? ' · ' + event.magnitudeDescription : '') : 'NO MAGNITUDE REPORTED');
  setText('#focus-status', event.closed ? 'CLOSED ' + shortDate(event.closed) : 'OPEN EVENT');
  if (Number.isFinite(event.latitude) && Number.isFinite(event.longitude)) {
    setText('#map-coordinate', 'LAT ' + event.latitude.toFixed(2) + '° / LON ' + event.longitude.toFixed(2) + '°');
    state.globe?.focus(event.latitude, event.longitude);
  }
}
function selectEvent(id) {
  const event = state.events.find((item) => item.id === id);
  if (!event) return;
  state.selectedEvent = event;
  renderEvents();
  renderEventFocus(event);
}
async function loadEvents() {
  setSourceStatus('nasa', 'loading', 'FETCHING');
  $('#event-list').innerHTML = '<div class="empty-state"><span class="mini-spinner"></span>Updating NASA EONET events…</div>';
  try {
    const url = new URL(SOURCES.nasaEvents);
    url.search = new URLSearchParams({ status: 'open', limit: '100', days: '90' }).toString();
    const payload = await requestJSON(url.toString());
    state.events = (Array.isArray(payload.events) ? payload.events : []).map(normalizeEvent);
    state.selectedEvent = null;
    state.globe?.addEvents(state.events);
    renderEvents();
    renderEventFocus(null);
    setSourceStatus('nasa', 'ready', 'FEED OK');
    setText('#event-updated', 'RETRIEVED ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  } catch (error) {
    $('#event-list').innerHTML = '<div class="empty-state error-copy">NASA EONET could not be reached: ' + escapeHTML(error.message) + '</div>';
    setSourceStatus('nasa', 'error', 'SOURCE ERROR');
  }
  updateNetworkState();
}

function renderBioResults(payload) {
  const results = Array.isArray(payload.results) ? payload.results : [];
  state.bioRecords = results;
  $('#bio-summary').innerHTML = '<span>INDEX MATCHES</span><b>' + numberFormat.format(Number(payload.count) || 0) + ' georeferenced occurrence records</b>';
  if (!results.length) {
    $('#bio-results').innerHTML = '<div class="empty-state">No georeferenced occurrence records were returned for this query.</div>';
    return;
  }
  $('#bio-results').innerHTML = results.map((record, index) => {
    const image = Array.isArray(record.media) ? record.media.find((item) => item.type === 'StillImage' && item.identifier) : null;
    const name = record.species || record.scientificName || 'Unidentified taxon';
    const place = [record.locality, record.stateProvince, record.country].filter(Boolean).join(', ');
    const date = record.eventDate || record.year || 'Date not supplied';
    const coordinates = Number.isFinite(record.decimalLatitude) && Number.isFinite(record.decimalLongitude)
      ? record.decimalLatitude.toFixed(3) + '°, ' + record.decimalLongitude.toFixed(3) + '°' : 'No coordinates';
    return '<article class="bio-record">' +
      (image ? '<img class="bio-image" loading="lazy" src="' + escapeHTML(image.identifier) + '" alt="' + escapeHTML(name) + '" referrerpolicy="no-referrer">' : '<div class="bio-image no-image"><span>NO<br>MEDIA</span></div>') +
      '<div class="bio-record-body"><a class="bio-name" href="https://www.gbif.org/occurrence/' + encodeURIComponent(record.key) + '" target="_blank" rel="noreferrer">' + escapeHTML(name) + ' ↗</a>' +
      '<small>' + escapeHTML(place || 'Location not provided') + '</small><small>' + escapeHTML(String(date)) + ' · ' + escapeHTML(coordinates) + '</small>' +
      '<div class="bio-record-foot"><span>' + escapeHTML(record.basisOfRecord || 'Occurrence') + '</span><span>GBIF ' + escapeHTML(record.key) + '</span>' +
      (Number.isFinite(record.decimalLatitude) && Number.isFinite(record.decimalLongitude) ? '<button type="button" class="record-focus" data-record-index="' + index + '">VIEW ON GLOBE ↗</button>' : '') +
      '</div></div></article>';
  }).join('');
}

async function searchBiodiversity(query) {
  setSourceStatus('gbif', 'loading', 'SEARCHING');
  $('#bio-results').innerHTML = '<div class="empty-state"><span class="mini-spinner"></span>Querying the GBIF occurrence index…</div>';
  $('#bio-summary').innerHTML = '<span>QUERY</span><b>' + escapeHTML(query) + '</b>';
  try {
    const payload = await requestJSON(buildGbifUrl(query));
    renderBioResults(payload);
    setSourceStatus('gbif', 'ready', 'INDEX OK');
  } catch (error) {
    $('#bio-results').innerHTML = '<div class="empty-state error-copy">GBIF search failed: ' + escapeHTML(error.message) + '</div>';
    setSourceStatus('gbif', 'error', 'SOURCE ERROR');
  }
  updateNetworkState();
}

function setImageryStatus(result) {
  const loader = $('#globe-loader');
  const error = $('#globe-error');
  if (result.mode === 'current') {
    setText('#imagery-status', result.label);
    setText('#imagery-date', 'OBSERVED ' + result.date);
    setText('#map-caption-sub', 'MODIS TERRA · ' + result.date + ' · NASA GIBS');
    error.classList.add('hidden');
  } else if (result.mode === 'archive') {
    setText('#imagery-status', 'ARCHIVAL TRUE COLOUR');
    setText('#imagery-date', '2001 COMPOSITE');
    setText('#map-caption-sub', 'NASA BLUE MARBLE · MODIS TERRA · 2001');
    error.classList.add('hidden');
  } else {
    setText('#imagery-status', 'IMAGERY OFFLINE');
    setText('#imagery-date', 'NO IMAGE');
    error.classList.remove('hidden');
  }
  loader.classList.add('hidden');
}

async function refreshAll() {
  const button = $('#refresh-button');
  button.classList.add('spinning');
  await Promise.allSettled([loadEvents(), state.location ? loadPlace(state.location) : Promise.resolve()]);
  state.refreshedAt = new Date();
  setText('#last-refresh', 'UPDATED ' + state.refreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  button.classList.remove('spinning');
}

function bindEvents() {
  $('#location-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const query = $('#location-query').value.trim();
    if (query.length >= 2) searchLocation(query);
  });
  $('#location-results').addEventListener('click', (event) => {
    const button = event.target.closest('[data-place-index]');
    if (!button) return;
    const place = state.suggestions[Number(button.dataset.placeIndex)];
    if (place) loadPlace(place);
  });
  $('#event-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-event-id]');
    if (button) selectEvent(button.dataset.eventId);
  });
  $('#event-filters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    state.filter = button.dataset.filter;
    $('#event-filters').querySelectorAll('button').forEach((item) => item.classList.toggle('active', item === button));
    renderEvents();
  });
  $('#event-refresh').addEventListener('click', loadEvents);
  $('#refresh-button').addEventListener('click', refreshAll);
  $('#reset-view').addEventListener('click', () => state.globe?.reset());
  $('#bio-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const query = $('#bio-query').value.trim();
    if (query.length >= 2) searchBiodiversity(query);
  });
  document.querySelectorAll('.sample-query').forEach((button) => button.addEventListener('click', () => {
    $('#bio-query').value = button.dataset.query;
    searchBiodiversity(button.dataset.query);
  }));
  $('#bio-results').addEventListener('click', (event) => {
    const button = event.target.closest('[data-record-index]');
    if (!button) return;
    const record = state.bioRecords[Number(button.dataset.recordIndex)];
    if (!record) return;
    state.globe?.setLocation(record.decimalLatitude, record.decimalLongitude);
    state.globe?.focus(record.decimalLatitude, record.decimalLongitude);
    setText('#map-coordinate', 'LAT ' + record.decimalLatitude.toFixed(2) + '° / LON ' + record.decimalLongitude.toFixed(2) + '°');
  });
  $('#power-variable').addEventListener('change', (event) => {
    state.powerVariable = event.target.value;
    renderPower();
  });
  window.addEventListener('resize', () => {
    if (state.weather) renderWeather(state.weather);
    if (state.power.length) renderPower();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') $('#location-results').innerHTML = '';
  });
}

function updateClock() {
  setText('#utc-clock', new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date()) + ' UTC');
}

function initialize() {
  bindEvents();
  updateClock();
  window.setInterval(updateClock, 1000);
  setEmptyWeather('Search for a place to load real model output.');
  state.globe = new EarthGlobe($('#globe-container'), selectEvent, setImageryStatus);
  state.globe.loadImagery().catch(() => {});
  loadEvents();
}
initialize();
