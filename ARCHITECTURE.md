# GENESIS architecture

## Runtime

- Vite serves the static application and builds the GitHub Pages bundle.
- Three.js renders a textured Earth sphere, atmosphere and provider-sourced event coordinates.
- The browser calls the public provider APIs directly. There is no application backend, telemetry service, API key or database.

## Modules

- Application module: state, data requests, accessible UI rendering, controls and charts.
- Data module: endpoint builders, source request handling and normalisation of NASA EONET / NASA POWER payloads.
- Globe module: Three.js globe, imagery loading, event markers, location marker and pointer picking.
- Stylesheet: responsive observatory interface.
- Offline tests: endpoint parameters and data normalisation.

## Data flow

User place search → Open-Meteo geocoding → coordinates → weather, air quality and NASA POWER.

NASA EONET → event payload → coordinate normalisation → event feed and globe markers.

GBIF search → occurrence payload → record list and original record links.

NASA GIBS WMS → dated satellite image → Earth sphere texture.

Every displayed value belongs to a provider response. The app does not invent data to fill loading, missing or failed states.
