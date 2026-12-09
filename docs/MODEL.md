# Observation model and limits

GENESIS is an observation interface. It is not a simulation of a fictional world and does not claim to forecast Earth's ecosystems.

## Source-to-view pipeline

1. NASA GIBS supplies a dated true-colour satellite visualisation. A historical NASA Blue Marble composite may be shown only as a clearly labelled fallback.
2. NASA EONET supplies curated event records. Event geometry is read from the latest geometry attached to each record. A record without usable coordinates is not plotted.
3. Open-Meteo geocoding resolves a user-entered place to coordinates. The selected coordinates are passed to the weather and air-quality endpoints.
4. NASA POWER supplies a dated daily parameter series. Missing-value sentinels are omitted from charting.
5. GBIF supplies occurrence records for an explicit search. Each record is linked to its original GBIF occurrence page; supplied record media is displayed only when present.

## Important distinctions

- Satellite imagery is not a live video stream. Its observation date is presented separately from the time the browser fetched the image.
- Weather and air-quality values are model output for a grid cell. They are not necessarily measurements from a nearby physical station.
- NASA POWER is gridded daily data. The location coordinate selects a grid value; it does not make the result a point sensor observation.
- EONET is an event metadata and curation service. An event marker indicates the geometry supplied by the record, not a complete hazard footprint or an authoritative warning.
- GBIF is an index of contributed occurrence records. It does not represent total population, abundance or all species present in a place.

## Missing data

If a source fails, the related panel remains empty or displays a source error. No random values, placeholder event markers, estimated populations, synthetic species lists or interpolated locations are substituted.

## Reproducibility

The source endpoint builders and payload normalisers are isolated in the data module. Their deterministic behaviour is covered by offline tests. Live data availability is time-dependent and cannot be guaranteed by a local unit test.
