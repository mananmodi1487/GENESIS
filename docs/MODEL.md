# GENESIS model notes

This document describes the current implementation, not a claim of scientific validity. All environmental values are dimensionless indices except temperature (°C-like model units), and all population values are abstract inhabitants.

## State

The world state contains:

- calendar: `year`, `day`, `elapsedDays` and a fractional day accumulator;
- environment: `biomass`, `temperature`, `water`, `climate`, `energy` and `resilience`;
- populations: three species ledgers and eight settlement ledgers;
- visible sample: up to 2,000 organism records with location, age and vitality;
- reproducibility: world seed and the current 32-bit pseudo-random generator state;
- observations: a 12-entry event log and 36-entry metric history.

The population invariant is:

```text
sum(species.population) == world.population
sum(settlement.population) == world.population
```

The visible sample is deliberately not included in either sum.

## Update order

Each model day advances in a fixed order:

1. Advance the 360-day calendar and calculate seasonal phase.
2. Update accessible water using seasonal input, stochastic rainfall, biomass feedback and temperature-dependent evaporation.
3. Update temperature, biomass, energy and resilience with bounded state transitions.
4. Derive the climate index from thermal, water and biomass penalties plus resilience.
5. Update settlement prosperity, habitat and aggregate population under a carrying-capacity term.
6. Reconcile the total population across ecological classes using a small suitability-weighted adjustment.
7. Move sampled organisms and update their vitality.
8. Optionally record a seeded natural event and a periodic history observation.

The order is intentional: changes later in the sequence observe the earlier changes from the same simulated day.

## Suitability

Each ecological class has an ideal temperature and resource requirements. Thermal suitability is a smooth exponential falloff around its ideal temperature. Water, biomass and climate contribute bounded resource factors. A weighted suitability score influences class population shares and sampled-organism vitality.

The model does not include explicit births, deaths, predation, genetics, migration networks or spatially resolved resource fields. Settlement habitat and water-access traits are local modifiers, not geographic raster cells.

## Determinism

The core uses a linear-congruential pseudo-random generator with a 32-bit state. For the same seed, scenario and sequence of calls, the model produces the same state sequence. Export files preserve the current generator state and fractional day accumulator so an imported run can continue from the same point.

The star field has a separate fixed seed and is visual-only. Three.js rendering time does not affect simulation time.

## Interventions

Interventions apply bounded state changes to water, biomass, temperature, energy or resilience. They do not directly invent a population outcome. Subsequent daily updates respond to the altered environmental state using the same rules as the rest of the simulation.

## Known limits

- The planet surface is a procedural shader, not a GIS or physical terrain dataset.
- Environmental indices are global averages; settlement-specific resource fields are simplified modifiers.
- Organism markers are a visual sample and do not represent the complete population.
- Climate and ecological rules have not been calibrated, peer reviewed or validated against observations. Long-run regression tests check numerical stability and ledger consistency; they do not establish scientific validity.
- Numerical stability is protected with bounds and tests, but long-run behaviour should be treated as an experiment, not a forecast.
