<div align="center">
  <img src="./favicon.svg" width="48" height="48" alt="GENESIS mark" />
  <h1>GENESIS</h1>
  <p><strong>Earth Systems Observatory</strong></p>
  <p>Real Earth imagery. Real environmental data. Traceable observations.</p>
  <p>
    <a href="https://github.com/mananmodi1487/GENESIS/actions/workflows/ci.yml"><img alt="Quality checks" src="https://github.com/mananmodi1487/GENESIS/actions/workflows/ci.yml/badge.svg" /></a>
    <img alt="Three.js" src="https://img.shields.io/badge/Three.js-0.187.0-111111?logo=threedotjs&logoColor=white" />
    <img alt="Vite" src="https://img.shields.io/badge/Vite-8.4.2-646CFF?logo=vite" />
    <img alt="License" src="https://img.shields.io/badge/License-MIT-8c9b91.svg" />
  </p>
</div>

---

GENESIS is a browser-based Earth observation workspace. It replaces the original fictional biosphere with a real-data interface: NASA satellite imagery and curated natural-event records, Open-Meteo weather and air-quality model outputs, NASA POWER daily gridded meteorology, and GBIF georeferenced biodiversity occurrences.

**Live application:** https://mananmodi1487.github.io/GENESIS/

## What is real in GENESIS

| View | Data | What the interface shows |
|---|---|---|
| 3D Earth | NASA Global Imagery Browse Services (GIBS) | MODIS Terra corrected-reflectance true-colour imagery with the actual observation date. If recent imagery is not available, GENESIS labels and uses NASA's historical Blue Marble composite instead. |
| Natural events | NASA EONET v3 | Open curated event metadata, categories, dates, source links and reported GeoJSON locations. |
| Local weather | Open-Meteo Forecast API | Current model conditions and a 24-hour hourly temperature series for a place selected by the user. |
| Air quality | Open-Meteo Air Quality API | European AQI and pollutant model fields for the selected grid cell. These are model estimates, not certified station observations. |
| Historical context | NASA POWER Daily API | Daily gridded temperature, precipitation, relative humidity and wind values for the selected coordinates. |
| Biodiversity | GBIF Occurrence API | Published, georeferenced collection and observation records returned by a live taxon search, including media when supplied by the record. |

The UI shows empty or explicit error states when a provider cannot be reached. It does not fabricate replacement readings, event counts, species populations or locations.

## Data provenance and interpretation

- NASA EONET provides curated natural-event metadata. Its event locations may be points or polygons, and some events do not contain geocoded geometry. Only returned coordinates are plotted.
- NASA GIBS imagery is a satellite visualisation product, not a continuous live video stream. The image date displayed in the globe header is the imagery date, not the browser retrieval time.
- Open-Meteo fields are numerical weather and air-quality model outputs. A model grid value must not be interpreted as a nearby weather-station measurement.
- NASA POWER provides gridded solar and meteorological data. The chart uses the dates and values in the returned parameter series; missing-value sentinels are excluded.
- GBIF occurrence counts represent indexed records matching a query, not the number of living organisms or a complete census of a species.

Full endpoints, attribution and limitations are documented in the data sources guide.

## Use it

    git clone https://github.com/mananmodi1487/GENESIS.git
    cd GENESIS
    npm install
    npm run dev

Node.js 22.12+ is recommended. The 3D globe needs a browser with WebGL. The data panels need an internet connection; no API key or account is required for the configured public endpoints.

## Controls

- Search for a city to load local weather, air-quality and NASA POWER data.
- Drag the globe to rotate it and scroll to zoom.
- Select a NASA EONET event in the feed or on the globe to inspect its record and open the provider source.
- Filter open events by category.
- Search a taxon in GBIF; open the original occurrence record or focus its coordinates on the globe.
- Choose a NASA POWER variable to change the daily history chart.
- Refresh the feeds without reloading the page.

## Quality checks

    npm run check
    npm run build
    npm run preview

The test suite covers endpoint construction, GeoJSON coordinate handling, missing-value treatment and data-label mappings without depending on live network availability.

## Model boundary

GENESIS is an observation and discovery interface, not an ecological forecast or a population simulator. It does not infer unobserved populations, create fictional settlements, or claim that a set of occurrence records represents all life on Earth.

## License

MIT. Third-party datasets and imagery remain subject to their own attribution and usage terms.
