# Data sources, attribution and limitations

GENESIS requests public data directly from the provider services listed below. Provider payloads remain the authority; this application normalises fields for display but does not generate replacement measurements.

## NASA Global Imagery Browse Services

- Service: [NASA GIBS WMS](https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi)
- Layer: MODIS_Terra_CorrectedReflectance_TrueColor
- Interface: WMS 1.1.1, geographic bounding box, dated imagery request.
- Documentation: [GIBS API documentation](https://nasa-gibs.github.io/gibs-api-docs/)
- Attribution: NASA Earthdata / EOSDIS Global Imagery Browse Services; MODIS Terra corrected-reflectance product.
- Date handling: GENESIS tries recent candidate dates in sequence and displays the date of the image actually loaded. Gaps are possible for cloudy, missing or not-yet-published scenes.
- Fallback: [NASA Blue Marble global imagery](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/), a historical composite based on satellite observations from June–September 2001. The fallback is explicitly labelled archival and is not presented as current imagery.

## NASA Earth Observatory Natural Event Tracker (EONET)

- Endpoint: [EONET v3 events](https://eonet.gsfc.nasa.gov/api/v3/events)
- Documentation: [EONET API v3](https://eonet.gsfc.nasa.gov/docs/v3)
- Query: open events, bounded to a recent 90-day window, with a maximum of 100 returned records.
- Fields used: event identifier, title, description, event geometry/date, categories, source references and event link.
- Location handling: Point and coordinate-bearing geometries are reduced to a representative location for globe display. Events without valid coordinates remain in the list and are not assigned invented positions.
- Attribution: NASA EONET and the underlying sources linked on each event record. Event curation is not a substitute for the primary authority's official alert.

## Open-Meteo weather

- Endpoint: [Forecast API](https://api.open-meteo.com/v1/forecast)
- Geocoding: [Geocoding API](https://geocoding-api.open-meteo.com/v1/search)
- Documentation: [Weather API](https://open-meteo.com/en/docs)
- Fields used: 2 m temperature, relative humidity, apparent temperature, precipitation, WMO weather code, cloud cover, 10 m wind speed/direction, hourly temperature.
- Interpretation: model output at the requested coordinates. The returned model time is displayed; it is not silently relabelled as a station observation.

## Open-Meteo air quality

- Endpoint: [Air Quality API](https://air-quality-api.open-meteo.com/v1/air-quality)
- Documentation: [Air Quality API](https://open-meteo.com/en/docs/air-quality-api)
- Fields used: European and US AQI, PM2.5, PM10, ozone, nitrogen dioxide and carbon monoxide where returned.
- Interpretation: model/grid estimates; not an official regulatory monitor or a medical exposure assessment.

## NASA POWER

- Endpoint: [Daily Point API](https://power.larc.nasa.gov/api/temporal/daily/point)
- Documentation: [NASA POWER Daily API](https://power.larc.nasa.gov/docs/services/api/temporal/daily/)
- Parameters used and exposed in the selector: T2M (°C), PRECTOTCORR (mm/day), RH2M (%), WS2M (m/s) and ALLSKY_SFC_SW_DWN (kWh/m²/day).
- The request uses a trailing 35-day date window ending five days before request time to reduce the chance of querying incomplete recent daily products. The plotted dates still come from the service response.
- Missing sentinels (values at or below -900) are represented as missing data, never as real measurements.

## Global Biodiversity Information Facility (GBIF)

- Endpoint: [Occurrence search API](https://api.gbif.org/v1/occurrence/search)
- Documentation: [GBIF Occurrence API](https://techdocs.gbif.org/en/openapi/v1/occurrence)
- Query: free-text taxon query with coordinate-bearing records, limited to a visible page of results.
- Fields used: taxon/scientific name, event date/year, locality, administrative area, country, coordinates, basis of record and supplied media.
- Each result links to its GBIF occurrence page. Images are shown only when the individual record supplies a still-image media identifier.
- A result total is the number of indexed records matching that query, not a population estimate or a complete count of the taxon.

## Availability and licensing

Public endpoints may change, rate-limit requests, or be temporarily unavailable. GENESIS displays a source error rather than fabricating data. The application does not proxy provider responses or collect user searches on a GENESIS server. The selected place and search terms are sent directly to the corresponding provider API from the browser.

Third-party data, imagery, metadata and media are subject to their publishers' terms, licences and attribution requirements. Check the linked provider record before reusing any returned media.
