# Abyss

A small, interactive atlas for exploring the depths of Earth's oceans. Enter latitude and longitude, or click anywhere on the world map, to retrieve an estimated seafloor elevation relative to sea level in meters, feet, and miles.

## Features

- Navigable, Pacific-aware world map with a two-way coordinate selection and a movable marker.
- Global relief lookups from NOAA's ETOPO 2022 grid; meters, feet and miles.
- Optional local ETOPO5 backup, so approximate lookups can continue when live data services are unavailable.
- A local history of recent lookups and a copyable result showing the data source.
- No mapping API key or paid map tiles.

## Run locally

Node.js 22.13 or newer and npm are required.

```sh
npm ci
npm run data:prepare
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The data preparation step is optional but recommended. It downloads the historical NOAA grid (about 19 MB), verifies its SHA-256 hash, and generates 72 local binary tiles. If NOAA's download endpoint is unavailable, download the original ETOPO5.DAT file from the [official directory](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/) and run `npm run data:prepare -- /path/to/ETOPO5.DAT`. Generated tiles are intentionally excluded from Git.

```sh
npm run typecheck
npm run build
npm start
```

Generate the backup tiles before building or deploying if you want offline fallback support. Without them, uncached locations depend on NOAA's live service.

## How it works

The frontend is written in React and TypeScript, with a Next.js server route at `/api/depth`. Leaflet renders Natural Earth geometry locally. Map clicks and coordinate form submissions share the same lookup state. The route queries NOAA's OceanWatch and CoastWatch ERDDAP endpoints, and the client reads a tile from the backup grid when both services fail. The three preset points are pre-sampled ETOPO 2022 readings.

These public NOAA endpoints can experience interruptions. Before operating a high-traffic public service, implement production rate limits and caching or host an appropriate geospatial dataset. There is no production SLA or distributed rate limiter in this project.

## Data and accuracy

| Dataset | Grid spacing near the equator | Use |
| --- | --- | --- |
| NOAA ETOPO 2022 ice-surface model | 15 arc-seconds (~463 m) | Primary live lookup and presets |
| NOAA ETOPO5 | 5 arc-minutes (~9.3 km) | Optional coarse backup |
| Natural Earth 1:50m | Cartographic scale | Coastlines and country polygons |

Grid spacing does not indicate accuracy at the selected point. ETOPO is a modeled surface, can be interpolated between measurements, and may be inaccurate near coastlines and steep seafloor terrain. A negative elevation indicates a location below mean sea level; it does not alone establish that a point is covered by ocean water. The map is a general reference and may not resolve small islands or local boundaries. Ice surface elevations are not depths beneath ice sheets.

**For education and exploration only. Not for navigation, operational or safety-critical use.** Abyss is an independent project and is not affiliated with or endorsed by NOAA.

For sources, terms, technical data provenance and licenses, see [DATA.md](DATA.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

The original Abyss application code is licensed under the [MIT License](LICENSE). Third-party software and datasets retain their own terms, notices and provenance. This project is not an npm package.
