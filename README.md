# Abyss

Look up ocean depth, identify named seafloor features and draw elevation profiles across the world's oceans. The default **Depth** mode keeps the numeric reading front and center. Switch to **Feature Explorer** or **Profile** for a closer look at the terrain.

## Measure part of a profile · v0.7

How far does a path stay deeper than 6,000 meters? Open **Profile** and select **Japan Trench**. Drag across the graph, or adjust Start and End with the arrow keys. The selected part lights up on the map or globe. **Distance by depth** shows the kilometers and share of the track in each band. **Low** and **High** locate the extreme samples. Use **Look up depth at this sample** for a separate point estimate.

![An interval across the Japan Trench with the linked chart, depth bands and sample export panel](docs/profile.jpg)

Try the Hawaiian Ridge and Mid-Atlantic Ridge examples, paste two columns of coordinates, or pin a named feature and choose **Open in Profile**. Save a view, copy a link to the selected interval or download the samples as CSV or GeoJSON. The [profile guide](docs/profiles.md) walks through the example above and explains the calculations and file formats.

Profiles use the local NOAA ETOPO5 grid. Its coarse spacing limits what the graph can show. Treat the results as regional estimates. Abyss is unsuitable for navigation.

## Globe and 3D terrain

Select **Globe** beside **Map**. Drag the Earth until an ocean comes into view, then click or tap it in **Depth** mode. The pin and result card use the same NOAA lookup as the flat map. Zoom in to bring finer tiles into focus. Satellite and Hybrid load NASA imagery on demand.

![North Pacific on the Abyss globe in Hybrid, with a depth reading at 45° N, 150° W](docs/globe.jpg)

Try a cross-section through the Mariana Trench.

1. Select **Feature Explorer** and choose **Mariana Trench**. A and B mark the ends of the cross-section.
2. Open **Terrain settings** beside Grid and choose **1,000 m** contours. Select **Perspective** below the globe to tilt the camera and raise the relief.
3. Trace the low point on the graph with the **Inspect profile** slider. The marker follows the cut on the globe. Adjust **Vertical relief** from 1× to 30× to see the slope more clearly. The graph has its own scale. All readings and distances keep their original values.
4. Choose **Open in Profile** to edit the same cut, switch to **Profile** to draw your own route or return to **Map** to inspect a long section in one view. The two projections share your selection, overlays, waypoints and tool.

![Tilted Mariana Trench at 10× relief with 1,000 m contours and the corresponding 760 km A–B section](docs/terrain.jpg)

**Navigation.** Pinch to zoom, use the + and − buttons, or focus the globe and scroll. With keyboard focus, use the arrows to rotate, + and − to zoom, Enter to pick the center, F to center the pin and Home to see the whole globe. Tilt and heading change the viewing angle. The compass restores north up and a straight-down view.

**Compatibility.** The default 2D map works without WebGL. The globe loads Three.js on demand and needs WebGL 2. If it cannot start or loses its graphics context, Abyss returns to Map and offers a retry. Links saved before the globe release still open in Map. New links and saved views also retain the projection, camera angles and terrain settings.

## Map styles

Both Map and Globe support four styles. Switching styles keeps your pin, zoom, tool and numerical reading.

| Style | What you see |
| --- | --- |
| Bathymetry (default) | Shaded NOAA ocean relief with a depth scale and plain land. |
| Hybrid | NASA imagery on land and the same depth colors at sea. Try zooming in on Japan to follow the offshore trench. |
| Satellite | The full NASA Blue Marble composite. Open Terrain settings to trace depth contours over it. |
| Outline | Coastlines and country boundaries without raster imagery. |

Imagery courtesy of NASA Earth Observatory, Blue Marble Next Generation, August 2004. This historical composite uses uniform blue for the deep ocean. Depth colors, contours and the optional 3D surface come from NOAA. The app still uses NOAA for all numerical estimates. See [image credits, resolution and limitations](DATA.md#nasa-blue-marble-next-generation).

Map PNG exports the current projection with credits. On the globe, the caption also records any vertical exaggeration. Wait for the globe to finish refining before exporting.

## Explore the seafloor

| Tool | Try it |
| --- | --- |
| Feature Explorer | Hover over a highlighted shape for a preview. Click or tap to pin the cross-section. Search for Mariana Trench, Axial Seamount or Hatteras Abyssal Plain to jump to a feature. |
| Profile | Add 2–16 waypoints by clicking either view or entering decimal coordinates. Compare the total great-circle distance with the elevation trace. Move across the plot or use the slider and arrow keys to locate a sample on the map. |
| Terrain settings | Open the sliders beside Grid. Choose contour intervals of 500, 1,000 or 2,000 meters, change hillshading and opacity, switch between Ocean, Contrast and Grayscale, or enable cursor elevation. |
| Views and exports | Save views in your browser, copy a link, download a map or profile as a PNG, or export selected profile samples as CSV or GeoJSON. |

Feature Explorer loads a local snapshot of **2,903 records** from the [IHO-IOC GEBCO Gazetteer of Undersea Feature Names, www.gebco.net](https://www.gebco.net/data-products/undersea-feature-names) only when selected. A dot represents a location or a small feature at the current scale. Zoom in for more detail. Lines and polygons generalize the gazetteer's geometry. The profile follows the marked cut and can miss the deepest or highest part of a feature.

The chart shows signed elevation in meters and distance in kilometers. Negative elevations lie below mean sea level. Vertical scale changes the chart height and its labeled exaggeration factor. For map colors, cursor readings and profiles, the underlying ETOPO5 grid is relatively coarse. Use Depth for a finer point estimate.

![Abyss showing shaded seafloor relief across the Pacific, a selected point and the corresponding depth scale](docs/abyss.jpg)

## Look up a point

- Choose **Outline** for a coastline map. Labels and the latitude/longitude grid can be toggled independently.
- **Select a point** by clicking the map or globe, or entering decimal degrees. Enter `45 N` and `150 W` separately or paste `45, -150` into either field. Use the crosshair to return to the pin and Show whole world to restore the world view.
- **Read the scale** below the map in Bathymetry or Hybrid. In the Ocean palette, turquoise shows shallower areas. Blue, indigo and violet show progressively deeper terrain. The orange tick marks the selected depth in meters, even if you switch the numerical result to feet or miles.
- **Compare locations** using the three presets or the five most recent successful lookups. History stays in the current browser until cleared. Copy result includes coordinates, unit conversions and the source.

## Run locally

Use Node.js 22.13 or newer and npm. Install development dependencies as well as runtime dependencies.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The first dev start or production build downloads NOAA's ETOPO5 grid (18.7 MB) and NASA's Blue Marble JPEG (21.2 MB), verifies their SHA-256 digests and prepares local tiles. Subsequent runs reuse the generated assets. No map key, database or paid tile service is required.

An automatic build can continue if a source is unreachable. Without NASA imagery, Hybrid falls back to Bathymetry and Satellite to Outline. Without the NOAA grid, relief, terrain geometry, contours, cursor elevation, local depth backup and profiles are unavailable. Live point lookups can still work. Use `npm run data:prepare` to require both sources, or `npm run data:satellite` to regenerate only the imagery.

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
| Seafloor colors, terrain, profiles and contours | Historical NOAA ETOPO5 | 5 arc-minutes, about 9.3 km |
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

For browser tests, stop the running server, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. The suite starts its own production server and exercises both projections, including WebGL through Chromium’s software renderer. See [verification and troubleshooting](docs/verification.md) for the full procedure.

Deploy the Next.js application with its server route and generated public assets. Static-only hosting cannot serve the live lookup API. Explicitly prepare and test tiles before deployment to ensure all four styles are available. The public NOAA endpoints can be unavailable. Add shared caching and rate limits before running a high-traffic service.

## Inside Abyss

The React form, Leaflet map and Three.js globe share a selected point. Both renderers use the same geographic tiles, contour algorithm and Natural Earth boundaries. The browser sends non-preset coordinates to the Next.js route, which queries NOAA. It requests a local binary tile if live lookup fails. Panning and zooming do not query NOAA. Profiles and hover readings use cached local grid blocks.

Saved views and history are browser-local. A copied link encodes the selected coordinates, layers, map view and any pinned feature or profile waypoints and selected interval in the URL fragment. Recipients can read those details. Opening a link can repeat the selected point lookup. A new link is needed to share subsequent changes.

- [Architecture, coordinate conventions and rendering](docs/architecture.md)
- [Data provenance and limitations](DATA.md)
- [Verification and troubleshooting](docs/verification.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

The original application code is available under the [MIT License](LICENSE). Third-party software and datasets retain their own terms.
