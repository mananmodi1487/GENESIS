import './style.css';
import { LivingWorld } from './simulation.js';
import { PlanetView } from './planet.js';

const $ = (selector) => document.querySelector(selector);
let world = new LivingWorld();
let planetView;
let rendererAvailable = true;
let frameTime = 0;
let uiTime = 0;
let animationFrame = 0;
let clockInterval = 0;
let selectedEntity = null;

const number = (value) => Math.round(value).toLocaleString('en-US');
const signed = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function timeLabel() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date()) + ' UTC';
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function setMeter(id, value) {
  const element = $(id);
  element.style.width = `${clamp(value, 0, 100)}%`;
}

function drawHistory(history) {
  const canvas = $('#history-chart');
  if (!canvas) return;
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(bounds.width * ratio);
  const height = Math.round(bounds.height * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, bounds.width, bounds.height);
  const left = 2;
  const top = 5;
  const plotWidth = bounds.width - 4;
  const plotHeight = bounds.height - 12;
  context.strokeStyle = 'rgba(173, 196, 190, .10)';
  context.lineWidth = 1;
  for (let row = 0; row < 3; row += 1) {
    const y = top + (plotHeight * row) / 2;
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(left + plotWidth, y);
    context.stroke();
  }
  if (history.length < 2) return;

  const drawSeries = (key, color) => {
    const values = history.map((point) => Number(point[key]));
    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = Math.max(high - low, key === 'population' ? 1 : 0.5);
    context.beginPath();
    values.forEach((value, index) => {
      const x = left + (index / (values.length - 1)) * plotWidth;
      const normalized = (value - low) / span;
      const y = top + plotHeight - normalized * plotHeight;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = color;
    context.lineWidth = 1.6;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
  };

  drawSeries('population', '#a6d8bd');
  drawSeries('biomass', '#8eb5c9');
}

function render(snapshot = world.getSnapshot()) {
  $('#population-value').textContent = number(snapshot.population);
  $('#biomass-value').innerHTML = `${snapshot.biomass.toFixed(1)}<span class="unit">%</span>`;
  $('#temperature-value').innerHTML = `${snapshot.temperature.toFixed(1)}<span class="unit">°C</span>`;
  $('#water-value').innerHTML = `${snapshot.water.toFixed(1)}<span class="unit">%</span>`;
  $('#population-delta').textContent = signed(snapshot.populationDelta);
  $('#population-delta').className = snapshot.populationDelta < 0 ? 'negative' : '';
  $('#biomass-delta').textContent = `${snapshot.biomass >= 78.4 ? '+' : ''}${(snapshot.biomass - 78.4).toFixed(1)} pts`;
  setMeter('#population-meter', (snapshot.population / 25000) * 100);
  setMeter('#biomass-meter', snapshot.biomass);
  setMeter('#temperature-meter', ((snapshot.temperature + 8) / 52) * 100);
  setMeter('#water-meter', snapshot.water);

  snapshot.species.forEach((species) => {
    const share = (species.population / Math.max(snapshot.population, 1)) * 100;
    $(`#species-${species.id}`).textContent = number(species.population);
    $(`#share-${species.id}`).textContent = `${share.toFixed(1)}%`;
    $(`#bar-${species.id}`).style.width = `${share}%`;
  });

  $('#climate-value').textContent = snapshot.climate.toFixed(1);
  setMeter('#climate-track', snapshot.climate);
  $('#climate-copy').textContent = snapshot.climate > 80 ? 'Within model comfort band' : snapshot.climate > 55 ? 'Elevated environmental stress' : 'System under sustained stress';
  $('#hydro-value').textContent = snapshot.water.toFixed(1);
  setMeter('#hydro-track', snapshot.water);
  $('#hydro-copy').textContent = snapshot.water > 55 ? 'Surface reserves stable' : 'Fresh water reserve low';
  $('#energy-value').textContent = snapshot.energy.toFixed(1);
  setMeter('#energy-track', snapshot.energy);
  $('#energy-copy').textContent = snapshot.energy > 65 ? 'Net positive generation' : 'Energy reserve contracting';
  $('#resilience-value').textContent = snapshot.resilience.toFixed(1);
  setMeter('#resilience-track', snapshot.resilience);

  $('#simulation-date').textContent = `YEAR ${String(snapshot.year).padStart(3, '0')} / DAY ${String(snapshot.day).padStart(3, '0')}`;
  $('#cycle-label').textContent = `CYCLE ${String(Math.floor(snapshot.elapsedDays / 30) + 1).padStart(3, '0')}`;
  const yearProgress = ((snapshot.day - 1) / 360) * 100;
  $('#timeline-fill').style.width = `${yearProgress}%`;
  $('#timeline-marker').style.left = `${yearProgress}%`;
  $('#time-status').innerHTML = `<i></i> ${snapshot.paused ? 'PAUSED' : 'RUNNING'}`;
  $('#time-status').classList.toggle('running', !snapshot.paused);
  $('#play-button').classList.toggle('is-playing', !snapshot.paused);
  $('#play-button').setAttribute('aria-label', snapshot.paused ? 'Start simulation' : 'Pause simulation');
  if (rendererAvailable) $('#loading-state').classList.add('hidden');
  $('#world-seed-label').textContent = `SEED ${String(snapshot.seed).padStart(6, '0')}`;
  $('#world-instance').textContent = `${snapshot.scenario.toUpperCase()} / FIELD ${String(snapshot.seed).slice(-3)}`;

  const settlementMarkup = snapshot.settlements.map((settlement) => `
    <button class="settlement-row" data-settlement="${escapeHtml(settlement.id)}" aria-label="Inspect ${escapeHtml(settlement.name)} settlement">
      <span class="settlement-marker"></span><span class="settlement-name">${escapeHtml(settlement.name)}</span><span class="settlement-pop">${(settlement.population / 1000).toFixed(1)}k</span><span class="settlement-health">${Math.round(settlement.prosperity)}<small>%</small></span>
    </button>`).join('');
  $('#settlement-list').innerHTML = settlementMarkup;
  $('#settlement-count').textContent = `${snapshot.settlements.length.toString().padStart(2, '0')} ACTIVE`;

  const eventMarkup = snapshot.events.slice(0, 4).map((event) => `<span class="feed-item ${event.type}"><b>Y${String(event.year).padStart(3, '0')}·D${String(event.day).padStart(3, '0')}</b> ${escapeHtml(event.message)}</span>`).join('');
  $('#event-feed').innerHTML = eventMarkup;
  const systemStatus = snapshot.climate < 45 || snapshot.water < 22 ? 'STRESSED' : snapshot.climate < 70 || snapshot.water < 40 ? 'WATCH' : 'NOMINAL';
  $('#system-status').textContent = `● ${systemStatus}`;
  $('#system-status').className = `pulse-status ${systemStatus.toLowerCase()}`;
  drawHistory(snapshot.history);
  planetView?.sync(snapshot);
  refreshSelection(snapshot);
}

function getSelection(selection) {
  if (!selection) return null;
  return selection.kind === 'agent' ? world.inspectAgent(selection.id) : world.inspectSettlement(selection.id);
}

function showSelection(selection) {
  const data = getSelection(selection);
  if (!data) return;
  $('#focus-type').textContent = `${selection.kind === 'agent' ? 'SAMPLED ORGANISM' : 'SETTLEMENT'} / ${selection.id}`;
  $('#focus-name').textContent = selection.kind === 'agent' ? `Organism ${selection.id.slice(-4)}` : data.name;
  const species = world.species.find((item) => item.id === data.species);
  const catalog = LivingWorld.speciesCatalog.find((item) => item.id === data.species);
  $('#focus-description').textContent = selection.kind === 'agent'
    ? `${catalog?.trait ?? 'A sampled organism'} represented in the visible field sample. This marker is not an individual from the full population ledger.`
    : `A ${catalog?.name ?? data.species} settlement with ${number(data.population)} inhabitants and ${Math.round(data.prosperity)}% prosperity.`;
  $('#focus-species').textContent = species?.name ?? data.species;
  const coordinateLabel = `LAT ${Math.abs(data.latitude).toFixed(2)}° ${data.latitude >= 0 ? 'N' : 'S'} / LNG ${Math.abs(data.longitude).toFixed(2)}° ${data.longitude >= 0 ? 'E' : 'W'}`;
  $('#focus-region').textContent = coordinateLabel.replace('LAT ', '').replace(' / LNG ', ' / ');
  $('#view-coordinates').textContent = coordinateLabel;
  $('#focus-status').textContent = selection.kind === 'agent' ? (data.vitality > 0.5 ? 'ACTIVE' : 'LOW VITALITY') : (data.prosperity > 55 ? 'THRIVING' : 'ADAPTING');
  $('#focus-card').classList.remove('hidden');
  planetView?.focus(data.latitude, data.longitude, selection.kind === 'agent' ? 7.9 : 8.7);
  selectedEntity = selection;
}

function refreshSelection(snapshot) {
  const selection = selectedEntity;
  if (!selection) return;
  const collection = selection.kind === 'agent' ? snapshot.agents : snapshot.settlements;
  const data = collection.find((item) => item.id === selection.id);
  if (!data) return;
  $('#focus-region').textContent = `${Math.abs(data.latitude).toFixed(1)}° ${data.latitude >= 0 ? 'N' : 'S'} / ${Math.abs(data.longitude).toFixed(1)}° ${data.longitude >= 0 ? 'E' : 'W'}`;
  $('#focus-status').textContent = selection.kind === 'agent' ? (data.vitality > 0.5 ? 'ACTIVE' : 'LOW VITALITY') : (data.prosperity > 55 ? 'THRIVING' : 'ADAPTING');
}

function closeSelection() {
  selectedEntity = null;
  $('#focus-card').classList.add('hidden');
  $('#view-coordinates').textContent = 'LAT 00.00° / LNG 00.00°';
  planetView?.resetCamera();
}

function openModal(id) {
  const modal = $(id);
  modal.classList.remove('hidden');
  modal.querySelector('input, select, button')?.focus();
}

function closeModal(id) {
  $(id).classList.add('hidden');
}

function startNewWorld() {
  const input = $('#seed-input');
  const seed = Number(input.value);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295) {
    input.setCustomValidity('Enter a whole number between 0 and 4,294,967,295.');
    input.reportValidity();
    return;
  }
  input.setCustomValidity('');
  world = new LivingWorld({ seed, scenario: $('#scenario-input').value });
  world.setPaused(true);
  planetView?.setSimulation(world);
  closeModal('#world-modal');
  closeSelection();
  render();
}

function exportWorld() {
  const payload = JSON.stringify(world.serialize(), null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `genesis-world-${world.seed}-y${world.year}-d${world.day}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function importWorld(file) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) throw new Error('World files must be smaller than 8 MB.');
  const restored = LivingWorld.fromJSON(await file.text());
  world = restored;
  planetView?.setSimulation(world);
  closeSelection();
  render();
}

function bindControls() {
  $('#play-button').addEventListener('click', () => {
    world.setPaused(!world.paused);
    render();
  });
  document.querySelectorAll('.speed-button').forEach((button) => button.addEventListener('click', () => {
    world.setSpeed(Number(button.dataset.speed));
    document.querySelectorAll('.speed-button').forEach((item) => item.classList.toggle('active', item === button));
  }));
  document.querySelectorAll('.view-chip').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('.view-chip').forEach((item) => item.classList.toggle('active', item === button));
    planetView?.setView(button.dataset.view);
  }));
  document.querySelectorAll('.intervention-button').forEach((button) => button.addEventListener('click', () => {
    if (world.intervene(button.dataset.action)) {
      button.classList.add('triggered');
      window.setTimeout(() => button.classList.remove('triggered'), 420);
      render();
    }
  }));
  $('#focus-close').addEventListener('click', closeSelection);
  $('#about-button').addEventListener('click', () => openModal('#about-modal'));
  $('#about-close').addEventListener('click', () => closeModal('#about-modal'));
  $('#new-world-button').addEventListener('click', () => {
    $('#seed-input').value = String(world.seed);
    $('#scenario-input').value = world.scenario;
    $('#import-status').textContent = '';
    openModal('#world-modal');
  });
  $('#world-form').addEventListener('submit', (event) => { event.preventDefault(); startNewWorld(); });
  $('#world-close').addEventListener('click', () => closeModal('#world-modal'));
  $('#export-button').addEventListener('click', exportWorld);
  $('#import-button').addEventListener('click', () => $('#world-file-input').click());
  $('#world-file-input').addEventListener('change', async (event) => {
    try {
      await importWorld(event.target.files?.[0]);
      $('#import-status').textContent = '';
    } catch (error) {
      $('#import-status').textContent = error instanceof Error ? error.message : 'Unable to import this world file.';
      openModal('#world-modal');
    } finally {
      event.target.value = '';
    }
  });
  $('#copy-seed-button').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(String(world.seed));
      $('#world-seed-label').textContent = 'COPIED';
      window.setTimeout(() => { $('#world-seed-label').textContent = `SEED ${String(world.seed).padStart(6, '0')}`; }, 1200);
    } catch {
      $('#world-seed-label').textContent = `SEED ${String(world.seed).padStart(6, '0')}`;
    }
  });
  ['#about-modal', '#world-modal'].forEach((id) => $(id).addEventListener('click', (event) => {
    if (event.target.id === id.slice(1)) closeModal(id);
  }));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeModal('#about-modal');
      closeModal('#world-modal');
      closeSelection();
    }
    if (event.code === 'Space' && !['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(document.activeElement.tagName)) {
      event.preventDefault();
      world.setPaused(!world.paused);
      render();
    }
  });
  $('#settlement-list').addEventListener('click', (event) => {
    const row = event.target.closest('[data-settlement]');
    if (row) showSelection({ kind: 'settlement', id: row.dataset.settlement });
  });
  window.addEventListener('resize', () => drawHistory(world.getSnapshot().history), { passive: true });
}

function animate(now) {
  animationFrame = requestAnimationFrame(animate);
  if (!frameTime) frameTime = now;
  const delta = Math.min((now - frameTime) / 1000, 0.1);
  frameTime = now;
  const changed = world.step(delta);
  if (changed || (now - uiTime > 900)) {
    render();
    uiTime = now;
  }
}

function boot() {
  bindControls();
  try {
    planetView = new PlanetView($('#scene-container'), world, showSelection);
  } catch (error) {
    console.error('GENESIS renderer initialisation failed:', error);
    rendererAvailable = false;
    $('#loading-state').classList.remove('hidden');
    $('#loading-state').setAttribute('role', 'status');
    $('#loading-state').innerHTML = '<span>3D VIEW UNAVAILABLE — WEBGL SUPPORT REQUIRED</span>';
  }
  $('#local-clock').textContent = timeLabel();
  clockInterval = window.setInterval(() => { $('#local-clock').textContent = timeLabel(); }, 1000);
  render();
  animationFrame = requestAnimationFrame(animate);
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(animationFrame);
    window.clearInterval(clockInterval);
    planetView?.destroy();
  }, { once: true });
}

boot();
