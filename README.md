<div align="center">
  <img src="./favicon.svg" width="54" height="54" alt="GENESIS mark" />
  <h1>GENESIS</h1>
  <p><strong>World Systems Laboratory</strong></p>
  <p>A seeded biosphere you can observe, perturb, save and reproduce.</p>
  <p>
    <a href="https://github.com/mananmodi1487/GENESIS/actions/workflows/ci.yml"><img alt="Quality checks" src="https://github.com/mananmodi1487/GENESIS/actions/workflows/ci.yml/badge.svg" /></a>
    <img alt="Three.js" src="https://img.shields.io/badge/Three.js-0.187.0-111111?logo=threedotjs&logoColor=white" />
    <img alt="Vite" src="https://img.shields.io/badge/Vite-8.4.2-646CFF?logo=vite&logoColor=white" />
    <img alt="License" src="https://img.shields.io/badge/License-MIT-8c9b91.svg" />
  </p>
</div>

---

GENESIS is an interactive, rule-driven model of a small artificial biosphere. A procedural planet provides the view; a deterministic simulation core updates environmental conditions, three abstract ecological classes, eight settlements and a sample of visible organisms.

The project is designed as a laboratory rather than a game loop. Start a world from a seed, run its clock, inspect a settlement, introduce an intervention, and export the exact state to continue or share elsewhere.

## Open the observatory

**Live application:** enable GitHub Pages with **Settings → Pages → Build and deployment → GitHub Actions**. The deployment workflow publishes the site after a successful build on `main`.

**Run locally:**

```bash
git clone https://github.com/mananmodi1487/GENESIS.git
cd GENESIS
npm install
npm run dev
```

Open the local URL printed by Vite. The 3D view requires a browser with WebGL enabled.

## What is in the model

| System | State represented |
|---|---|
| Environment | Surface temperature, accessible water, biomass, climate index, energy and resilience |
| Ecological classes | Aeris, Mycel and Terran populations with distinct environmental suitability curves |
| Settlements | Eight persistent locations with population, prosperity, habitat and water-access traits |
| Organism sample | Individually tracked markers with position, age and vitality |
| Time | 360-day model years, pause state and 1× / 2× / 4× / 8× simulation speeds |
| History | Rolling observations for population, biomass, water, temperature and climate |
| Events | A bounded log of environmental events and user interventions |

The population total is an aggregate quantity. The visible organism markers are a sample of the simulated biosphere—not a one-marker-per-inhabitant display.

## Experiments

Three initial-condition presets are included:

- **Balanced biosphere** — moderate initial resource availability and ecosystem resilience.
- **Arid transition** — lower accessible water, lower biomass and higher mean temperature.
- **Ecological recovery** — higher biomass, water availability and resilience.

The intervention lab introduces precipitation, rewilding, conservation corridors or a heat event. These changes are applied to the same world state; the event stream records the input. The simulation does not claim that these simplified inputs predict real ecological outcomes.

## Reproducibility and world files

A world seed determines the initial settlement traits, sampled organisms and subsequent pseudo-random events. Reusing the same seed and scenario produces the same starting state.

Use **Copy seed** to share the seed, **Export** to save a complete JSON world file, and **Import** to restore it. Exports include the simulation schema version, pseudo-random generator state, day accumulator, ledgers, event log and rolling history. A restored world resumes from the saved random state rather than starting a new random sequence.

World files are local to the browser session. GENESIS does not send them to a server or require an account, API key or telemetry service.

## Controls

| Input | Result |
|---|---|
| Drag on the planet | Orbit the camera |
| Scroll over the planet | Zoom |
| Select a marker | Inspect an organism sample or settlement |
| Globe / Systems / Night | Change the rendering layer |
| Play / Pause | Start or stop model time |
| 1× / 2× / 4× / 8× | Change simulation speed |
| Space | Start or pause when focus is outside a control |
| Escape | Close the inspector or dialog |

## Development

**Requirements:** Node.js 22.12 or later and npm.

```bash
npm install
npm run check
npm run build
npm run preview
```

`npm run check` validates JavaScript syntax and runs the model tests with Node's built-in test runner. `npm run build` creates the production site in `dist/`.

### Project map

```text
GENESIS/
├── .github/
│   └── workflows/       # CI and GitHub Pages deployment
├── docs/
│   └── MODEL.md         # State, rules and model boundaries
├── src/
│   ├── main.js          # UI, input handling and animation loop
│   ├── planet.js        # Three.js scene, shaders and picking
│   ├── simulation.js    # Seeded world model and world-file schema
│   └── style.css        # Observatory interface
├── tests/
│   └── simulation.test.js
├── index.html
├── package.json
└── vite.config.js
```

## Model boundaries

GENESIS is an educational and exploratory software model. Its climate, biomass, water, energy, suitability and population equations are intentionally compact and are not calibrated against measured planetary or ecological data. Species are abstract classes; the model does not simulate consciousness, genetics, food webs or real animal behaviour. See [the model notes](./docs/MODEL.md) for the current equations and assumptions.

## Contributing

Bug reports and focused pull requests are welcome. Keep model changes deterministic, preserve the population-ledger invariants, and add a regression test for each new rule. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT. See [LICENSE](./LICENSE).
