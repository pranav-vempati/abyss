# Abyss

Click a point on Earth or enter coordinates to see the estimated depth in meters, feet and miles. The map shows the surrounding seafloor, from shallow continental shelves to deep ocean trenches.

![Abyss showing shaded seafloor relief across the Pacific, a selected point and the corresponding depth scale](docs/abyss.jpg)

## Explore the map

- **Bathymetry** shows shaded NOAA relief. Switch it off for a coastline map. Labels and the latitude/longitude grid can be toggled independently.
- **Select a point** by clicking the map or entering decimal degrees. For example, enter `45 N` and `150 W`, or `45` and `-150`. Use the crosshair to return to the pin and the globe to restore the world view.
- **Read the scale** below the map. Turquoise shows shallower areas. Blue, indigo and violet show progressively deeper terrain. The orange tick marks the selected depth in meters, even if you switch the numerical result to feet or miles.
- **Compare locations** using the three presets or the five most recent successful lookups. History stays in the current browser until cleared. Copy result includes coordinates, unit conversions and the source.

## Run locally

Use Node.js 22.13 or newer and npm. Install development dependencies as well as runtime dependencies.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The first dev start or production build downloads NOAA's 18.7 MB ETOPO5 grid, verifies its SHA-256 digest and generates the local map assets. Subsequent runs reuse prepared assets. No map key, database or paid tile service is required.

If the download fails, the outline map and live lookups remain available. To prepare the data explicitly, run `npm run data:prepare` or pass a previously downloaded [ETOPO5.DAT](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DAT) as follows.

```sh
npm run data:prepare -- /path/to/ETOPO5.DAT
```

Restart the server after preparing missing data. Set `ABYSS_SKIP_DATA=1` to skip automatic preparation. An invalid checksum stops preparation. The generated tiles are excluded from Git.

## Why the number can differ from the color

| What you see | Source | Nominal spacing at the equator |
| --- | --- | --- |
| Seafloor colors and illustrative shading | Historical NOAA ETOPO5 | 5 arc-minutes, about 9.3 km |
| Selected point and presets | NOAA ETOPO 2022 ice-surface grid | 15 arc-seconds, about 463 m |
| Coarse numerical backup during outages | NOAA ETOPO5 | 5 arc-minutes, about 9.3 km |
| Coastlines and countries | Natural Earth via world-atlas | 1:50 million cartographic scale |

A narrow underwater canyon may appear in the point reading while blending into its surroundings on the coarser map. The legend uses a nonlinear scale to show more detail in shallow water. Shading also changes brightness. Zooming past the finest prepared tiles magnifies existing pixels. Use the result card to read the value and its source.

Both grids describe modeled elevation relative to sea level. Negative values can occur on dry land, and a grid cell near a coastline may straddle land and water. Ice-surface elevation does not measure the seabed beneath ice. Grid spacing does not guarantee local accuracy.

**For exploration and education only. Do not use for navigation or safety-critical decisions.** Abyss is independent of NOAA.

## Production and testing

```sh
npm test
npm run typecheck
npm run data:prepare
npm run test:tiles
npm run build
npm start
```

For browser tests, stop the running server, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. The suite starts its own production server. See [verification and troubleshooting](docs/verification.md) for the full procedure.

Deploy the Next.js application with its server route and generated public assets. Static-only hosting cannot serve the live lookup API. Explicitly prepare and test tiles before deployment if bathymetry is required. The public NOAA endpoints can be unavailable. Add shared caching and rate limits before running a high-traffic service.

## Inside Abyss

The React form and map share a selected point. Leaflet draws the bathymetry and Natural Earth layers locally. The browser sends non-preset coordinates to the Next.js route, which queries NOAA. It requests a local binary tile if live lookup fails. Panning and zooming do not query NOAA.

- [Architecture, coordinate conventions and rendering](docs/architecture.md)
- [Data provenance and limitations](DATA.md)
- [Verification and troubleshooting](docs/verification.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

The original application code is available under the [MIT License](LICENSE). Third-party software and datasets retain their own terms.
