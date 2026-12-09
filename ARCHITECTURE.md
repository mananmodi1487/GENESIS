# Architecture

GENESIS has three deliberately separate runtime layers.

## 1. Simulation core — `src/simulation.js`

`LivingWorld` owns the full state. It uses a world-local 32-bit linear-congruential random generator; the simulation never reads `Math.random()` or wall-clock time. Its main interface is:

- `getSnapshot()` — returns UI-safe copies of all visible state.
- `step(realSeconds)` — advances bounded discrete model days while unpaused.
- `setPaused()` / `setSpeed()` — controls simulation time.
- `intervene(action)` — applies a supported environmental change.
- `reset({ seed, scenario })` — creates a new initial condition without replacing the instance.
- `serialize()` / `LivingWorld.fromJSON()` — round-trips the full world state and random sequence.
- `inspectAgent()` / `inspectSettlement()` — resolve an entity by stable ID.

The model maintains two population invariants: the sum of species populations and the sum of settlement populations both equal the aggregate world population. Visible organisms are a sample and are not included in these ledgers.

## 2. Planet renderer — `src/planet.js`

`PlanetView` owns the Three.js scene, camera, orbit controls, procedural surface shader, atmosphere, star field and picking. The surface shader layers value noise into ocean, land, elevation and polar regions, then combines lighting, cloud detail, night-side illumination and an optional systems grid.

The star field uses a fixed decorative seed. The renderer receives snapshots through `sync()` and never writes to the model. Simulation state is not advanced by rendering time.

## 3. Observatory interface — `src/main.js` and `src/style.css`

The interface binds model snapshots to metrics, settlement selection, an observation-history plot, the event stream and the inspection card. World creation, interventions and time controls call the model API directly. World import/export is local to the browser and uses the versioned JSON schema implemented by the simulation core.

## Update flow

```text
Pointer / keyboard input
          │
          ▼
    Observatory UI
          │
          ▼
      LivingWorld ◄──── seeded random generator
          │
          ├──────────► UI snapshot and metric history
          │
          └──────────► PlanetView.sync()
                            │
                            ▼
                      Three.js scene
```

## Build and deployment

Vite builds the static application to `dist/`. `vite.config.js` uses the repository subpath when running in GitHub Actions so the GitHub Pages deployment can be served from `/GENESIS/`. CI runs syntax checks, the Node test suite and a production build before a deployment artifact is published.

## Model boundaries

The model is an intentionally compact, abstract simulation. Its equations are not calibrated against empirical ecological or climate data. See [`docs/MODEL.md`](docs/MODEL.md) for assumptions and known limits.
