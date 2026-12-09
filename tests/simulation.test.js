import test from 'node:test';
import assert from 'node:assert/strict';
import { LivingWorld } from '../src/simulation.js';

function assertLedger(world) {
  const snapshot = world.getSnapshot();
  assert.equal(snapshot.species.reduce((sum, species) => sum + species.population, 0), snapshot.population);
  assert.equal(snapshot.settlements.reduce((sum, settlement) => sum + settlement.population, 0), snapshot.population);
  assert.ok(snapshot.biomass >= 5 && snapshot.biomass <= 99.5);
  assert.ok(snapshot.water >= 4 && snapshot.water <= 99);
  assert.ok(snapshot.climate >= 0 && snapshot.climate <= 100);
  assert.ok(snapshot.energy >= 5 && snapshot.energy <= 100);
  assert.ok(snapshot.resilience >= 5 && snapshot.resilience <= 99);
}

test('world starts with reconciled population, species and settlement ledgers', () => {
  const world = new LivingWorld();
  const snapshot = world.getSnapshot();
  assert.equal(snapshot.population, 12480);
  assert.equal(snapshot.settlements.length, 8);
  assert.equal(snapshot.agents.length, 260);
  assertLedger(world);
});

test('paused worlds do not advance', () => {
  const world = new LivingWorld();
  world.step(10);
  assert.equal(world.elapsedDays, 0);
  assert.equal(world.day, 1);
});

test('running the world advances time and keeps every ledger consistent', () => {
  const world = new LivingWorld();
  world.setPaused(false);
  world.step(12);
  assert.ok(world.elapsedDays > 0);
  assertLedger(world);
  for (let index = 0; index < 500; index += 1) world.step(0.1);
  assertLedger(world);
});

test('interventions modify intended variables and leave the ledgers reconciled', () => {
  const world = new LivingWorld();
  const before = world.getSnapshot();
  assert.equal(world.intervene('rain'), true);
  const after = world.getSnapshot();
  assert.ok(after.water > before.water);
  assert.ok(after.biomass > before.biomass);
  assert.match(after.events[0].message, /Precipitation/);
  assertLedger(world);
});

test('unknown interventions are rejected without changing state', () => {
  const world = new LivingWorld();
  const before = world.serialize();
  assert.equal(world.intervene('warp-drive'), false);
  assert.equal(world.water, before.water);
  assert.equal(world.population, before.population);
});

test('seeded worlds are reproducible from the same seed and scenario', () => {
  const left = new LivingWorld({ seed: 42, scenario: 'arid' });
  const right = new LivingWorld({ seed: 42, scenario: 'arid' });
  assert.deepEqual(left.getSnapshot().agents, right.getSnapshot().agents);
  assert.deepEqual(left.getSnapshot().settlements, right.getSnapshot().settlements);
  left.setPaused(false);
  right.setPaused(false);
  left.step(5);
  right.step(5);
  assert.deepEqual(left.serialize(), right.serialize());
});

test('calendar rolls into a new year after 360 days', () => {
  const world = new LivingWorld();
  world.day = 360;
  world.setPaused(false);
  world.step(1.25);
  assert.equal(world.year, 2);
  assert.equal(world.day, 1);
});

test('scenario presets establish meaningfully different starting conditions', () => {
  const baseline = new LivingWorld({ seed: 9, scenario: 'baseline' }).getSnapshot();
  const arid = new LivingWorld({ seed: 9, scenario: 'arid' }).getSnapshot();
  const recovery = new LivingWorld({ seed: 9, scenario: 'recovery' }).getSnapshot();
  assert.ok(arid.water < baseline.water);
  assert.ok(recovery.biomass > baseline.biomass);
  assert.ok(recovery.resilience > arid.resilience);
});

test('export and import preserve the world and the next random outcomes', () => {
  const original = new LivingWorld({ seed: 713, scenario: 'recovery' });
  original.setPaused(false);
  original.step(5.35);
  original.intervene('rain');
  const restored = LivingWorld.fromJSON(JSON.stringify(original.serialize()));
  restored.setPaused(false);
  original.setPaused(false);
  assert.equal(restored.seed, original.seed);
  assert.equal(restored.elapsedDays, original.elapsedDays);
  original.step(7.2);
  restored.step(7.2);
  assert.deepEqual(restored.serialize(), original.serialize());
});

test('invalid world exports are rejected', () => {
  assert.throws(() => LivingWorld.fromJSON('{"format":"NOPE"}'), /supported GENESIS/);
  const malformed = new LivingWorld().serialize();
  malformed.agents = [];
  assert.throws(() => LivingWorld.fromJSON(malformed), /organism sample/);
});

test('reset can change scenario and seed without replacing the world instance', () => {
  const world = new LivingWorld();
  const reference = world;
  world.reset({ seed: 99, scenario: 'arid' });
  assert.equal(world, reference);
  assert.equal(world.seed, 99);
  assert.equal(world.scenario, 'arid');
  assert.equal(world.elapsedDays, 0);
  assertLedger(world);
});


test('all presets remain bounded and ledger-consistent over a long run', () => {
  for (const scenario of LivingWorld.scenarios) {
    const world = new LivingWorld({ seed: 20261209, scenario });
    world.setPaused(false);
    for (let index = 0; index < 338; index += 1) world.step(40);
    const snapshot = world.getSnapshot();
    assert.ok(snapshot.elapsedDays >= 360 * 30);
    assert.ok(snapshot.population > 1800);
    assert.ok(snapshot.biomass > 5 && snapshot.biomass < 99.5);
    assert.ok(snapshot.water > 4 && snapshot.water < 99);
    assert.ok(snapshot.temperature > -8 && snapshot.temperature < 44);
    assertLedger(world);
  }
});

test('the arid preset starts with a lower climate index than the balanced preset', () => {
  const baseline = new LivingWorld({ seed: 18, scenario: 'baseline' }).getSnapshot();
  const arid = new LivingWorld({ seed: 18, scenario: 'arid' }).getSnapshot();
  assert.ok(arid.climate < baseline.climate);
});
