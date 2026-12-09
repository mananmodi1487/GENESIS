# Contributing

Thanks for taking an interest in GENESIS. Small, reviewable changes are easier to reason about in a simulation project.

## Before opening a pull request

1. Open an issue for substantial model or architecture changes.
2. Keep the simulation core deterministic. Use the world's seeded generator for any simulation randomness; do not use `Math.random()` in `src/simulation.js`.
3. Preserve both population-ledger invariants: species totals and settlement totals must each reconcile to the aggregate population.
4. Keep the 3D renderer separate from model state. The renderer may read snapshots but should not mutate the simulation.
5. Add or update tests for new transitions, boundaries, imports or interventions.
6. Run `npm run check` and `npm run build` before submitting.

## Style

- Use modern JavaScript modules and descriptive names.
- Prefer small functions with explicit inputs and outputs.
- Keep numerical bounds close to the model rule that needs them.
- Avoid adding a dependency where the platform or existing stack already provides the required capability.
- Document model assumptions and limitations when changing equations.

## Pull requests

Describe the problem, the chosen approach, test coverage and any known limitations. For simulation changes, include the expected effect on the world state and why it is consistent with the model boundaries in `docs/MODEL.md`.
