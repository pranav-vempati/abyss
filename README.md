# Abyss

Look up ocean depth, identify named seafloor features and draw elevation profiles across the world's oceans. The default **Depth** mode keeps the numeric reading front and center. Switch to **Feature Explorer** or **Profile** for a closer look at the terrain.

## What's new in v0.4

Choose **Map style** above the map to compare the same location in four views. Switching styles keeps your pin, zoom, tool and numerical reading.

![Abyss in Hybrid mode with NASA imagery over land and NOAA bathymetry across the Pacific](docs/hybrid.jpg)

| Style | What you see |
| --- | --- |
| Bathymetry (default) | Shaded NOAA ocean relief with a depth scale and plain land. |
| Hybrid | NASA imagery on land and the same depth colors at sea. Try zooming in on Japan to follow the offshore trench. |
| Satellite | The full NASA Blue Marble composite. Open Terrain settings to trace depth contours over it. |
| Outline | Coastlines and country boundaries without raster imagery. |

Imagery courtesy of NASA Earth Observatory, Blue Marble Next Generation, August 2004. This historical composite uses uniform blue for the deep ocean. Only the relief colors and contours encode depth. The app still uses NOAA for all numerical estimates. See [image credits, resolution and limitations](DATA.md#nasa-blue-marble-next-generation).

Abyss only requests imagery tiles when Satellite or Hybrid is active. Save and Copy link remember the style, and Map PNG includes the imagery credit. Views from v0.3 open in Bathymetry or Outline as before.

![Abyss Feature Explorer with an A–B section across the Mariana Trench](docs/feature-explorer.jpg)

## Explore the seafloor

| Tool | Try it |
| --- | --- |
| Feature Explorer | Hover over a highlighted shape for a preview. Click or tap to pin the cross-section. Search for Mariana Trench, Axial Seamount or Hatteras Abyssal Plain to jump to a feature. |
| Profile | Add 2–16 waypoints by map click or decimal coordinates. Compare the total great-circle distance with the elevation trace. Move across the plot or use the slider and arrow keys to locate a sample on the map. |
| Terrain settings | Open the sliders beside Grid. Choose contour intervals of 500, 1,000 or 2,000 meters, change hillshading and opacity, switch between Ocean, Contrast and Grayscale, or enable cursor elevation. |
| Views and exports | Jump between oceans, save views in your browser, copy a link or download a map or profile as a PNG. |

Feature Explorer loads a local snapshot of **2,903 records** from the [IHO-IOC GEBCO Gazetteer of Undersea Feature Names, www.gebco.net](https://www.gebco.net/data-products/undersea-feature-names) only when selected. A dot represents a location or a small feature at the current scale. Zoom in for more detail. Lines and polygons generalize the gazetteer's geometry. The profile follows the marked cut and can miss the deepest or highest part of a feature.

The chart shows signed elevation in meters and distance in kilometers. Negative elevations lie below mean sea level. Vertical scale changes the chart height and its labeled exaggeration factor. For map colors, cursor readings and profiles, the underlying ETOPO5 grid is relatively coarse. Use Depth for a finer point estimate.

![Abyss showing shaded seafloor relief across the Pacific, a selected point and the corresponding depth scale](docs/abyss.jpg)

## Look up a point

- Choose **Outline** for a coastline map. Labels and the latitude/longitude grid can be toggled independently.
- **Select a point** by clicking the map or entering decimal degrees. For example, enter `45 N` and `150 W`, or `45` and `-150`. Use the crosshair to return to the pin and the globe to restore the world view.
- **Read the scale** below the map in Bathymetry or Hybrid. In the Ocean palette, turquoise shows shallower areas. Blue, indigo and violet show progressively deeper terrain. The orange tick marks the selected depth in meters, even if you switch the numerical result to feet or miles.
- **Compare locations** using the three presets or the five most recent successful lookups. History stays in the current browser until cleared. Copy result includes coordinates, unit conversions and the source.

## Run locally

Use Node.js 22.13 or newer and npm. Install development dependencies as well as runtime dependencies.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The first dev start or production build downloads NOAA's ETOPO5 grid (18.7 MB) and NASA's Blue Marble JPEG (21.2 MB), verifies their SHA-256 digests and prepares local tiles. Subsequent runs reuse the generated assets. No map key, database or paid tile service is required.

An automatic build can continue if a source is unreachable. Without NASA imagery, Hybrid falls back to Bathymetry and Satellite to Outline. Without the NOAA grid, relief, contours, cursor elevation, local depth backup and profiles are unavailable. Live point lookups can still work. Use `npm run data:prepare` to require both sources, or `npm run data:satellite` to regenerate only the imagery.

For a build without upstream data access, download the original [JPEG](DATA.md#nasa-blue-marble-next-generation) and [ETOPO5.DAT](DATA.md#etopo5-map-and-fallback) in advance.

```sh
export ABYSS_BLUE_MARBLE=/path/to/world.200408.3x21600x10800.jpg
npm run data:prepare -- /path/to/ETOPO5.DAT
npm run test:tiles
```

Restart the server after preparing missing data. Set `ABYSS_SKIP_DATA=1` to skip automatic preparation. A checksum mismatch stops preparation. Generated tiles are excluded from Git.

## Why the number can differ from the color

| What you see | Source | Nominal spacing at the equator |
| --- | --- | --- |
| Seafloor colors and illustrative shading | Historical NOAA ETOPO5 | 5 arc-minutes, about 9.3 km |
| Selected point and presets | NOAA ETOPO 2022 ice-surface grid | 15 arc-seconds, about 463 m |
| Coarse numerical backup during outages | NOAA ETOPO5 | 5 arc-minutes, about 9.3 km |
| Satellite imagery | NASA Blue Marble, August 2004 | About 2.45 km at the finest rendered level |
| Coastlines and countries | Natural Earth via world-atlas | 1:50 million cartographic scale |

A narrow underwater canyon may appear in the point reading while blending into its surroundings on the coarser map. The legend uses a nonlinear scale to show more detail in shallow water. Shading also changes brightness. Zooming past the finest prepared tiles magnifies existing pixels. Use the result card to read the value and its source.

Both grids describe modeled elevation relative to sea level. Negative values can occur on dry land, and a grid cell near a coastline may straddle land and water. Ice-surface elevation does not measure the seabed beneath ice. Grid spacing does not guarantee local accuracy.

**For exploration and education only. Do not use for navigation or safety-critical decisions.** Abyss is independent of NOAA and NASA.

## Production and testing

[Verify Abyss](.github/workflows/verify.yml) runs unit tests and type checking on Node 22 and 24 for pull requests and pushes to `main`. A separate job verifies generated assets, builds the app and exercises Chromium. The workflow can also be run manually after it lands on the default branch.

```sh
npm test
npm run typecheck
npm run data:prepare
npm run test:tiles
npm run build
npm start
```

For browser tests, stop the running server, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. The suite starts its own production server. See [verification and troubleshooting](docs/verification.md) for the full procedure.

Deploy the Next.js application with its server route and generated public assets. Static-only hosting cannot serve the live lookup API. Explicitly prepare and test tiles before deployment to ensure all four styles are available. The public NOAA endpoints can be unavailable. Add shared caching and rate limits before running a high-traffic service.

## Inside Abyss

The React form and map share a selected point. Leaflet draws the relief, imagery and Natural Earth layers locally. The browser sends non-preset coordinates to the Next.js route, which queries NOAA. It requests a local binary tile if live lookup fails. Panning and zooming do not query NOAA. Profiles and hover readings use cached local grid blocks.

Saved views and history are browser-local. A copied link encodes the selected coordinates, layers, map view and any pinned feature or profile waypoints in the URL fragment. Recipients can read those details. Opening a link can repeat the selected point lookup. A new link is needed to share subsequent changes.

- [Architecture, coordinate conventions and rendering](docs/architecture.md)
- [Data provenance and limitations](DATA.md)
- [Verification and troubleshooting](docs/verification.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

The original application code is available under the [MIT License](LICENSE). Third-party software and datasets retain their own terms.
