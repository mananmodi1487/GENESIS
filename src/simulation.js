const DAYS_PER_YEAR = 360;
const MAX_EVENTS = 12;
const MAX_HISTORY = 36;
const MIN_POPULATION = 1800;
const SCENARIOS = Object.freeze({
  baseline: Object.freeze({ population: 12480, biomass: 78.4, temperature: 18.6, water: 63.2, energy: 81.4, resilience: 71.8 }),
  arid: Object.freeze({ population: 10360, biomass: 59.8, temperature: 23.4, water: 37.5, energy: 68.2, resilience: 52.6 }),
  recovery: Object.freeze({ population: 13720, biomass: 87.1, temperature: 17.9, water: 72.6, energy: 86.3, resilience: 84.2 }),
});

const SPECIES = Object.freeze([
  Object.freeze({ id: 'aeris', name: 'Aeris', trait: 'Mobile canopy grazers', temperatureOptimum: 17, waterNeed: 0.58, biomassNeed: 0.52, mobility: 1.7 }),
  Object.freeze({ id: 'mycel', name: 'Mycel', trait: 'Subsurface network feeders', temperatureOptimum: 15, waterNeed: 0.78, biomassNeed: 0.68, mobility: 0.72 }),
  Object.freeze({ id: 'terran', name: 'Terran', trait: 'Generalist surface dwellers', temperatureOptimum: 21, waterNeed: 0.44, biomassNeed: 0.42, mobility: 1.0 }),
]);

const SETTLEMENTS = Object.freeze([
  Object.freeze({ name: 'Aster', latitude: -24, longitude: -132, weight: 1.15 }),
  Object.freeze({ name: 'Veyra', latitude: 8, longitude: -42, weight: 0.94 }),
  Object.freeze({ name: 'Orison', latitude: 37, longitude: 18, weight: 1.24 }),
  Object.freeze({ name: 'Thicket', latitude: -46, longitude: 94, weight: 0.82 }),
  Object.freeze({ name: 'Meridian', latitude: 19, longitude: 148, weight: 1.12 }),
  Object.freeze({ name: 'Nacre', latitude: 54, longitude: -82, weight: 1.08 }),
  Object.freeze({ name: 'Serein', latitude: -8, longitude: 65, weight: 0.91 }),
  Object.freeze({ name: 'Solace', latitude: 31, longitude: 123, weight: 0.88 }),
]);

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const rounded = (value, digits = 1) => Number(value.toFixed(digits));
const finite = (value, label) => {
  if (!Number.isFinite(value)) throw new TypeError(`${label} must be a finite number.`);
  return value;
};

export function seededRandom(seed) {
  let state = Number(seed) >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  random.getState = () => state;
  random.setState = (nextState) => { state = Number(nextState) >>> 0; };
  return random;
}

function distributeInteger(total, weights) {
  const safeWeights = weights.map((weight) => Math.max(0.000001, Number.isFinite(weight) ? weight : 0));
  const weightTotal = safeWeights.reduce((sum, weight) => sum + weight, 0);
  const exact = safeWeights.map((weight) => (total * weight) / weightTotal);
  const values = exact.map(Math.floor);
  let remainder = total - values.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - values[index] })).sort((a, b) => b.fraction - a.fraction);
  for (let cursor = 0; cursor < remainder; cursor += 1) values[order[cursor % order.length].index] += 1;
  return values;
}

function suitabilityFor(species, world) {
  const thermalDistance = Math.abs(world.temperature - species.temperatureOptimum);
  const thermalFit = Math.exp(-(thermalDistance * thermalDistance) / 420);
  const waterFit = clamp(world.water / (species.waterNeed * 100), 0, 1.15);
  const biomassFit = clamp(world.biomass / (species.biomassNeed * 100), 0, 1.15);
  const climateFit = clamp(world.climate / 100, 0.18, 1);
  return clamp(thermalFit * 0.42 + waterFit * 0.25 + biomassFit * 0.23 + climateFit * 0.1, 0.08, 1.12);
}

function cloneEvent(event) {
  return { day: event.day, year: event.year ?? 1, time: event.time, message: event.message, type: event.type };
}

export class LivingWorld {
  constructor({ seed = 186001, visibleAgents = 260, scenario = 'baseline' } = {}) {
    if (!Object.hasOwn(SCENARIOS, scenario)) throw new RangeError(`Unknown scenario: ${scenario}`);
    this.seed = Number(seed) >>> 0;
    this.scenario = scenario;
    this.random = seededRandom(this.seed);
    this.day = 1;
    this.year = 1;
    this.elapsedDays = 0;
    this.paused = true;
    this.speed = 1;
    this._dayAccumulator = 0;
    this._eventClock = 0;
    this._previousPopulation = 0;
    this._metricsHistory = [];

    const initial = SCENARIOS[scenario];
    this.population = initial.population;
    this.biomass = initial.biomass;
    this.temperature = initial.temperature;
    this.water = initial.water;
    this.energy = initial.energy;
    this.resilience = initial.resilience;
    this.climate = this._climateIndex();

    this.species = SPECIES.map((entry, index) => ({
      ...entry,
      population: distributeInteger(this.population, [0.423, 0.338, 0.239])[index],
    }));
    this.settlements = this._createSettlements(this.population);
    this.agents = this._createAgents(clamp(Math.round(visibleAgents), 1, 2000));
    this.events = [{ day: 1, year: 1, time: '00:00', message: `World ${this.seed} initialised. First life signatures detected.`, type: 'system' }];
    this._previousPopulation = this.population;
    this._recordHistory();
  }

  _createSettlements(population) {
    const allocations = distributeInteger(population, SETTLEMENTS.map((item) => item.weight));
    return SETTLEMENTS.map((item, index) => ({
      id: `SET-${String(index + 1).padStart(2, '0')}`,
      name: item.name,
      latitude: item.latitude,
      longitude: item.longitude,
      population: allocations[index],
      prosperity: rounded(62 + this.random() * 27),
      species: SPECIES[index % SPECIES.length].id,
      waterAccess: rounded(clamp(0.42 + this.random() * 0.48, 0, 1), 2),
      habitat: rounded(clamp(0.48 + this.random() * 0.44, 0, 1), 2),
    }));
  }

  _createAgents(count) {
    const speciesShares = [0.423, 0.338, 0.239];
    const cumulative = [speciesShares[0], speciesShares[0] + speciesShares[1], 1];
    return Array.from({ length: count }, (_, index) => {
      const latitude = Math.asin(this.random() * 2 - 1) * 180 / Math.PI;
      const longitude = this.random() * 360 - 180;
      const selector = this.random();
      const speciesIndex = cumulative.findIndex((boundary) => selector <= boundary);
      return {
        id: `BIO-${String(index + 1).padStart(4, '0')}`,
        species: SPECIES[Math.max(0, speciesIndex)].id,
        latitude,
        longitude,
        drift: (this.random() - 0.5) * 0.18,
        phase: this.random() * Math.PI * 2,
        age: 1 + this.random() * 80,
        vitality: 0.55 + this.random() * 0.45,
      };
    });
  }

  _climateIndex() {
    const thermalPenalty = Math.max(0, Math.abs(this.temperature - 18.5) - 3.5) * 2.4;
    const waterPenalty = Math.max(0, 60 - this.water) * 0.35;
    const biomassPenalty = Math.max(0, 72 - this.biomass) * 0.35;
    return clamp(100 - thermalPenalty - waterPenalty - biomassPenalty + (this.resilience - 65) * 0.04, 0, 100);
  }

  getSnapshot() {
    return {
      seed: this.seed,
      scenario: this.scenario,
      day: this.day,
      year: this.year,
      elapsedDays: this.elapsedDays,
      population: this.population,
      biomass: rounded(this.biomass),
      temperature: rounded(this.temperature, 1),
      water: rounded(this.water),
      climate: rounded(this.climate),
      energy: rounded(this.energy),
      resilience: rounded(this.resilience),
      paused: this.paused,
      speed: this.speed,
      populationDelta: this._populationDelta(),
      species: this.species.map(({ id, name, trait, population }) => ({ id, name, trait, population })),
      settlements: this.settlements.map(({ id, name, latitude, longitude, population, prosperity, species }) => ({ id, name, latitude, longitude, population, prosperity, species })),
      agents: this.agents.map(({ id, species, latitude, longitude, age, vitality }) => ({ id, species, latitude, longitude, age, vitality })),
      events: this.events.map(cloneEvent),
      history: this._metricsHistory.map((point) => ({ ...point })),
    };
  }

  _populationDelta() {
    if (!this._previousPopulation) return 0;
    return rounded(((this.population - this._previousPopulation) / this._previousPopulation) * 100, 2);
  }

  setSpeed(speed) {
    this.speed = [1, 2, 4, 8].includes(speed) ? speed : 1;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  step(realSeconds = 1) {
    if (this.paused || !Number.isFinite(realSeconds) || realSeconds <= 0) return false;
    this._dayAccumulator += Math.min(realSeconds, 40) * this.speed * 0.8;
    let changed = false;
    let steps = 0;
    while (this._dayAccumulator >= 1 && steps < 32) {
      this._dayAccumulator -= 1;
      this._advanceDay();
      changed = true;
      steps += 1;
    }
    if (steps === 32) this._dayAccumulator = Math.min(this._dayAccumulator, 1);
    return changed;
  }

  _advanceDay() {
    this.elapsedDays += 1;
    this.day += 1;
    if (this.day > DAYS_PER_YEAR) {
      this.day = 1;
      this.year += 1;
      this._addEvent(`Year ${String(this.year).padStart(3, '0')} begins. A new cycle turns.`, 'system');
    }

    const seasonal = Math.sin(((this.day - 1) / DAYS_PER_YEAR) * Math.PI * 2);
    const seasonalRain = seasonal * 0.025;
    const stochasticRain = (this.random() - 0.5) * 0.02;
    const evaporation = 0.04 + Math.max(0, this.temperature - 16) * 0.0015;
    const thermalStress = Math.max(0, Math.abs(this.temperature - 18.5) - 7);

    const targetTemperature = 18.5 + seasonal * 3.4 + (this.energy - 75) * 0.035 - (this.water - 60) * 0.018 + (this.biomass - 70) * 0.006;
    this.water = clamp(this.water + 0.045 + seasonalRain + stochasticRain + (this.biomass - 65) * 0.0004 - evaporation - (this.water - 60) * 0.001, 4, 99);
    this.temperature = clamp(this.temperature + (targetTemperature - this.temperature) * 0.015 + (this.random() - 0.5) * 0.028, -8, 44);
    this.biomass = clamp(this.biomass + (this.water - 60) * 0.001 + (this.resilience - 65) * 0.0003 - (this.biomass - 76) * 0.0012 - thermalStress * 0.005 + seasonal * 0.002, 5, 99.5);
    this.energy = clamp(this.energy + (this.biomass - 75) * 0.0012 - (this.energy - 76) * 0.0015 - Math.max(0, this.temperature - 22) * 0.001 - 0.005, 5, 100);
    this.resilience = clamp(this.resilience + (this.biomass - 70) * 0.00055 + (this.water - 58) * 0.0003 - (this.resilience - 72) * 0.001 + 0.001, 5, 99);
    this.climate = this._climateIndex();

    this._updateSettlements(thermalStress);
    this._rebalanceSpecies();
    this._moveAgents();

    if (this.random() < 0.012) this._naturalEvent();
    if (this.elapsedDays % 30 === 0) this._recordHistory();
  }

  _updateSettlements(thermalStress) {
    const capacity = 9000 + this.biomass * 80 + this.water * 70;
    const densityPressure = clamp(1 - this.population / capacity, -1, 0.7);
    const populationSuitability = clamp((this.climate * 0.52 + this.biomass * 0.23 + this.water * 0.25) / 100, 0.08, 1.08);
    const globalGrowth = clamp((populationSuitability - 0.8) * 0.00008 + densityPressure * 0.00026 - thermalStress * 0.000015, -0.0012, 0.0009);
    const nextTotal = Math.max(MIN_POPULATION, Math.round(this.population * (1 + globalGrowth)));

    for (const settlement of this.settlements) {
      const localWater = this.water * (0.68 + settlement.waterAccess * 0.32);
      const localHabitat = this.biomass * (0.72 + settlement.habitat * 0.28);
      const localStress = Math.max(0, thermalStress - settlement.habitat * 2);
      const prosperityDelta = ((localWater + localHabitat) / 200 - 0.67) * 0.075 - localStress * 0.018 + (this.random() - 0.5) * 0.045;
      settlement.prosperity = rounded(clamp(settlement.prosperity + prosperityDelta, 8, 99));
      settlement.habitat = rounded(clamp(settlement.habitat + (this.biomass - 60) * 0.00016 - localStress * 0.0005, 0.12, 0.99), 2);
    }

    const localWeights = this.settlements.map((settlement) => {
      const prosperityFactor = 0.55 + settlement.prosperity / 100;
      const resourceFactor = 0.6 + settlement.waterAccess * 0.2 + settlement.habitat * 0.2;
      return Math.max(0.1, settlement.population * prosperityFactor * resourceFactor);
    });
    const allocations = distributeInteger(nextTotal, localWeights);
    this.settlements.forEach((settlement, index) => { settlement.population = allocations[index]; });
    this._previousPopulation = this.population;
    this.population = nextTotal;
  }

  _rebalanceSpecies() {
    const suitabilities = SPECIES.map((species) => suitabilityFor(species, this));
    const current = this.species.map((species) => species.population / Math.max(1, this.population));
    const fitTotal = suitabilities.reduce((sum, value) => sum + value, 0);
    const target = suitabilities.map((value) => value / fitTotal);
    const blended = current.map((share, index) => share * 0.985 + target[index] * 0.015);
    const allocations = distributeInteger(this.population, blended);
    this.species.forEach((species, index) => { species.population = allocations[index]; });
  }

  _moveAgents() {
    for (const agent of this.agents) {
      const species = SPECIES.find((entry) => entry.id === agent.species);
      const mobility = species?.mobility ?? 1;
      agent.longitude = ((agent.longitude + agent.drift * mobility + 540) % 360) - 180;
      agent.latitude = clamp(agent.latitude + Math.sin(this.elapsedDays * 0.025 + agent.phase) * 0.012, -84, 84);
      agent.age += 1 / DAYS_PER_YEAR;
      const localSuitability = suitabilityFor(species ?? SPECIES[2], this);
      agent.vitality = clamp(agent.vitality + (localSuitability - 0.62) * 0.0012 - 0.00035, 0.12, 1);
    }
  }

  _naturalEvent() {
    const events = [
      () => {
        this.water = clamp(this.water - 1.1, 4, 99);
        this.biomass = clamp(this.biomass - 0.25, 5, 99.5);
        this._addEvent('A dry front crossed the western basin. Surface reserves contracted.', 'warning');
      },
      () => {
        this.biomass = clamp(this.biomass + 0.55, 5, 99.5);
        this._addEvent('A seasonal bloom expanded the northern canopy.', 'positive');
      },
      () => {
        this.energy = clamp(this.energy + 0.65, 5, 100);
        this._addEvent('Clear-sky interval increased net energy capture.', 'positive');
      },
      () => {
        this.temperature = clamp(this.temperature + 0.22, -8, 44);
        this._addEvent('A thermal anomaly was recorded across the equatorial belt.', 'warning');
      },
    ];
    events[Math.floor(this.random() * events.length)]();
    this.climate = this._climateIndex();
  }

  _addEvent(message, type = 'system') {
    this.events.unshift({ day: this.day, year: this.year, time: this.paused ? 'MANUAL' : '00:00', message, type });
    this.events = this.events.slice(0, MAX_EVENTS);
  }

  _recordHistory() {
    this._metricsHistory.push({
      day: this.elapsedDays,
      year: this.year,
      population: this.population,
      biomass: rounded(this.biomass),
      water: rounded(this.water),
      temperature: rounded(this.temperature, 1),
      climate: rounded(this.climate),
    });
    this._metricsHistory = this._metricsHistory.slice(-MAX_HISTORY);
  }

  intervene(action) {
    const actions = {
      rain: () => {
        this.water = clamp(this.water + 11.5, 4, 99);
        this.biomass = clamp(this.biomass + 1.8, 5, 99.5);
        this._addEvent('Precipitation seeded across the central basin. Reservoirs are replenishing.', 'positive');
      },
      regrowth: () => {
        this.biomass = clamp(this.biomass + 9.2, 5, 99.5);
        this.resilience = clamp(this.resilience + 3.5, 5, 99);
        this._addEvent('Rewilding protocol initiated. Habitat density increased.', 'positive');
      },
      conservation: () => {
        this.resilience = clamp(this.resilience + 13, 5, 99);
        this.energy = clamp(this.energy + 4.2, 5, 100);
        this._addEvent('Conservation corridors established. Ecosystem resilience improved.', 'positive');
      },
      heatwave: () => {
        this.temperature = clamp(this.temperature + 4.8, -8, 44);
        this.water = clamp(this.water - 7.5, 4, 99);
        this.biomass = clamp(this.biomass - 4.2, 5, 99.5);
        this._addEvent('Heat event introduced. Thermal and water stress are rising.', 'warning');
      },
    };
    if (!Object.hasOwn(actions, action)) return false;
    actions[action]();
    this.climate = this._climateIndex();
    this._recordHistory();
    return true;
  }

  serialize() {
    return {
      format: 'GENESIS_WORLD',
      schemaVersion: 1,
      modelVersion: '0.2.0',
      exportedAt: new Date().toISOString(),
      seed: this.seed,
      scenario: this.scenario,
      randomState: this.random.getState(),
      dayAccumulator: this._dayAccumulator,
      previousPopulation: this._previousPopulation,
      day: this.day,
      year: this.year,
      elapsedDays: this.elapsedDays,
      population: this.population,
      biomass: this.biomass,
      temperature: this.temperature,
      water: this.water,
      climate: this.climate,
      energy: this.energy,
      resilience: this.resilience,
      species: this.species.map(({ id, population }) => ({ id, population })),
      settlements: this.settlements.map((item) => ({ ...item })),
      agents: this.agents.map((item) => ({ ...item })),
      events: this.events.map(cloneEvent),
      history: this._metricsHistory.map((item) => ({ ...item })),
    };
  }

  static fromJSON(input) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    if (!data || data.format !== 'GENESIS_WORLD' || data.schemaVersion !== 1) throw new TypeError('This file is not a supported GENESIS world export.');
    if (!Object.hasOwn(SCENARIOS, data.scenario)) throw new TypeError('The world scenario is not recognised.');
    const numericFields = ['seed', 'day', 'year', 'elapsedDays', 'biomass', 'temperature', 'water', 'climate', 'energy', 'resilience', 'randomState', 'dayAccumulator', 'previousPopulation'];
    for (const field of numericFields) finite(data[field], field);
    if (!Array.isArray(data.species) || data.species.length !== SPECIES.length) throw new TypeError('The species ledger is incomplete.');
    if (!Array.isArray(data.settlements) || data.settlements.length !== SETTLEMENTS.length) throw new TypeError('The settlement ledger is incomplete.');
    if (!Array.isArray(data.agents) || data.agents.length < 1 || data.agents.length > 2000) throw new TypeError('The organism sample is outside the supported range.');

    const world = new LivingWorld({ seed: data.seed, scenario: data.scenario, visibleAgents: data.agents.length });
    world.random.setState(data.randomState);
    world._dayAccumulator = clamp(data.dayAccumulator, 0, 1);
    world.day = clamp(Math.round(data.day), 1, DAYS_PER_YEAR);
    world.year = Math.max(1, Math.round(data.year));
    world.elapsedDays = Math.max(0, Math.round(data.elapsedDays));
    for (const field of ['biomass', 'temperature', 'water', 'climate', 'energy', 'resilience']) world[field] = data[field];
    world.species = data.species.map((item, index) => {
      const catalog = SPECIES.find((entry) => entry.id === item.id);
      if (!catalog || !Number.isFinite(item.population) || item.population < 0) throw new TypeError('The species ledger contains an invalid entry.');
      return { ...catalog, population: Math.round(item.population) };
    });
    world.settlements = data.settlements.map((item, index) => {
      const template = SETTLEMENTS[index];
      if (!item || typeof item.name !== 'string' || !Number.isFinite(item.population) || !Number.isFinite(item.prosperity)) throw new TypeError('The settlement ledger contains an invalid entry.');
      return {
        id: template ? `SET-${String(index + 1).padStart(2, '0')}` : String(item.id),
        name: item.name.slice(0, 40),
        latitude: clamp(finite(item.latitude, 'latitude'), -90, 90),
        longitude: clamp(finite(item.longitude, 'longitude'), -180, 180),
        population: Math.max(0, Math.round(item.population)),
        prosperity: clamp(item.prosperity, 0, 100),
        species: SPECIES.some((entry) => entry.id === item.species) ? item.species : SPECIES[2].id,
        waterAccess: clamp(Number(item.waterAccess) || 0.5, 0, 1),
        habitat: clamp(Number(item.habitat) || 0.5, 0, 1),
      };
    });
    world.population = world.settlements.reduce((sum, item) => sum + item.population, 0);
    const speciesTotal = world.species.reduce((sum, item) => sum + item.population, 0);
    if (speciesTotal !== world.population) {
      const weights = world.species.map((item) => Math.max(0, item.population));
      const adjusted = distributeInteger(world.population, weights);
      world.species.forEach((item, index) => { item.population = adjusted[index]; });
    }
    world.agents = data.agents.map((item, index) => {
      if (!item || typeof item.id !== 'string' || !SPECIES.some((entry) => entry.id === item.species)) throw new TypeError('The organism sample contains an invalid entry.');
      return {
        id: item.id.slice(0, 32), species: item.species,
        latitude: clamp(finite(item.latitude, 'organism latitude'), -84, 84),
        longitude: clamp(finite(item.longitude, 'organism longitude'), -180, 180),
        drift: clamp(finite(item.drift, 'organism drift'), -1, 1),
        phase: finite(item.phase, 'organism phase'),
        age: Math.max(0, finite(item.age, 'organism age')),
        vitality: clamp(finite(item.vitality, 'organism vitality'), 0, 1),
      };
    });
    world.events = Array.isArray(data.events) ? data.events.slice(0, MAX_EVENTS).map((event) => ({
      day: Math.max(1, Math.round(Number(event.day) || 1)),
      year: Math.max(1, Math.round(Number(event.year) || 1)),
      time: typeof event.time === 'string' ? event.time.slice(0, 12) : '00:00',
      message: String(event.message ?? '').slice(0, 240),
      type: ['system', 'positive', 'warning'].includes(event.type) ? event.type : 'system',
    })) : [];
    world._metricsHistory = Array.isArray(data.history) ? data.history.slice(-MAX_HISTORY).map((point) => ({
      day: Math.max(0, Math.round(Number(point.day) || 0)),
      year: Math.max(1, Math.round(Number(point.year) || 1)),
      population: Math.max(0, Math.round(Number(point.population) || 0)),
      biomass: clamp(Number(point.biomass) || 0, 0, 100),
      water: clamp(Number(point.water) || 0, 0, 100),
      temperature: finite(Number(point.temperature) || 0, 'history temperature'),
      climate: clamp(Number(point.climate) || 0, 0, 100),
    })) : [];
    world._previousPopulation = Math.max(1, Math.round(data.previousPopulation));
    world.paused = true;
    world.speed = 1;
    if (!world._metricsHistory.length) world._recordHistory();
    return world;
  }

  reset({ seed = this.seed, scenario = this.scenario } = {}) {
    const fresh = new LivingWorld({ seed, scenario, visibleAgents: this.agents.length });
    Object.assign(this, fresh);
    return this;
  }

  inspectAgent(id) { return this.agents.find((agent) => agent.id === id) ?? null; }
  inspectSettlement(id) { return this.settlements.find((settlement) => settlement.id === id) ?? null; }

  static get speciesCatalog() { return SPECIES.map((species) => ({ ...species })); }
  static get scenarios() { return Object.keys(SCENARIOS); }
}
