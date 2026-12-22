# Map, globe and point lookup architecture

## From a click to a reading

1. `app/WorldMap.tsx` loads one client renderer. Leaflet uses geographic map coordinates and the nearest visible copy of the world. The globe casts a ray from the camera through the pointer. Both adapters wrap longitude into [−180°, 180°) and pass degrees to the same handler. Depth selects a point, Feature Explorer pins a shape and Profile appends a waypoint.
2. `app/page.tsx` validates the selection, cancels the previous request and moves the pin. A preset can return its recorded value immediately.
3. For other points, `GET /api/depth?lat=35&lon=-140` accepts decimal degrees within ±90° and ±180°. The server queries OceanWatch, then CoastWatch on failure, with an 8.5 second timeout per attempt. The route returns signed elevation in meters, coordinates, source, source URL, grid and sampling method. Invalid input returns HTTP 400. If both services fail, the route returns HTTP 503.
4. The browser can then read the corresponding binary tile from the same origin. The card identifies this as a coarse estimate. Direct callers of the API must handle a 503 themselves.
5. Successful readings update the local history. The orange indicator maps a below-sea-level reading onto the legend. It disappears while loading, on errors and at or above sea level. Changing display units preserves the scale in meters.

The server forwards lookup coordinates to NOAA. Map navigation uses the app's own assets. Lookup history is stored in localStorage under `abyss.recent`.

## Two projections, one selection

The React component owns tool state, selection, pins, waypoints, chart cursor, layers and view settings. Both adapters implement the same lifecycle for selection, overlays, camera moves and export. Leaving a projection tears down its event listeners and renderer. Three.js is imported only by the globe adapter. On startup failure or WebGL context loss, the app returns to Leaflet with the current selection and offers a retry.

The views share the Natural Earth polygon decoder and label list in `geography.mjs`, the height decoder in `heights.mjs`, the terrain palette and contour algorithm in `terrain.mjs`, and feature styling and screen-space hit tests in `annotations.mjs`. The adapters differ in coordinate projection, visibility and drawing.

### Camera and picking

In `lib/atlas/globe/math.mjs`, one unit represents 6,371,008.8 m. North is +Y, the equator at Greenwich is +Z and 90° E on the equator is +X. An east and north basis at the focus gives the camera its heading and tilt. The camera aims at the local terrain elevation. At close range it narrows the field of view to keep the eye above the maximum modeled relief. A refined mesh can change the focus height, so the next frame rechecks tile visibility.

For a smooth globe, `rayPick` takes the near intersection with the unit sphere. With terrain enabled, it finds the nearest front-facing triangle and converts its interpolated texture coordinates to longitude and latitude using the tile bounds. A ray that misses Earth produces no selection. The globe sends coordinates to the same lookup code even at 30× exaggeration. Sampling the rendered triangle's height for a numerical reading would mix visual simplification and exaggeration into the result.

### Tile refinement and terrain

- `tiles.mjs` begins with two hemisphere tiles. Camera zoom requests levels 1 through 4. Spherical caps, horizon checks and the camera frustum narrow the visible set. A level requiring over 36 visible tiles falls back to a coarser level, particularly near the poles. Four concurrent tile builds bound outstanding work. Stale completions from a prior style or view are discarded.
- Once an entire visible level is ready, its meshes replace the previous level together. This keeps neighboring edges at the same resolution. Both base levels stay resident. The cache aims for 48 entries and protects the displayed and incoming sets during a swap. Eviction releases the texture, geometry and material. The globe draws on demand at a pixel ratio capped at 2.
- `textures.mjs` combines imagery, relief, contours and land into 512 px textures. For levels 3 and 4, the corresponding level 2 NOAA tile supplies the 256 or 128 px source window. Marching squares runs over that window with a one-cell margin and redraws the strokes at the target resolution. NASA imagery can keep refining after the height grid reaches its finest spacing.
- `mesh.mjs` builds 128 × 128 cells per terrain patch. Vertices at shared edges sample the same nodes, including the antimeridian. Each normalized direction is multiplied by `1 + elevationMeters * exaggeration / 6371008.8`. Each pole closes at a single elevation across levels. The missing South Pole sample uses the last available latitude at 180° longitude. The mesh uses signed heights on land and at sea. A shader lights slopes and adds limb shading. Changing exaggeration updates vertex positions and normals without fetching new tiles.
- `overlay.mjs` projects labels, grid, markers, features and profile paths into a separate canvas. It unwraps successive longitudes and splits strokes at the horizon. An incomplete polygon stays open. The profile cursor can bring a sample on the far side into view. These annotations follow the sampled terrain but remain visible over intervening local ridges. Only the actual terrain pick is depth-tested against triangles.

## Preparing one grid for several uses

`scripts/prepare-data.mjs` checks the length and SHA-256 digest of the original NOAA file. Automatic preparation uses a manifest of output file sizes and a signature of the preparation scripts and palette. The manifest is a cache check. Use the tile tests for full content verification.

### Numerical fallback

The source has 4,320 columns starting at Greenwich and advancing eastward, and 2,160 rows starting at the North Pole and advancing southward. There are 12 samples per degree. The nearest column wraps at 360°. The nearest row is clamped to 2,159 for the missing South Pole row.

The script cuts the original bytes into 72 blocks of 360 × 360 nodes. Each file at `public/atlas/etopo5/{blockRow}-{blockColumn}.bin` holds 259,200 bytes. The client reads a single big-endian signed 16-bit value at the byte offset returned by `fallbackAddress` in `lib/atlas/depth.mjs`.

### Visual relief

`scripts/relief.mjs` rotates the source grid by half a world so the left edge is 180° W. It averages the four surrounding nodes at each pixel center and maps negative elevation to positive depth. A bounded brightness adjustment based on the northwest to southeast elevation difference emphasizes slopes. It is illustrative lighting, without physical slope or illumination units.

The renderer resizes each full-world image before splitting it into 512 × 512 WebP tiles. Leaflet uses the EPSG:4326 geographic grid, with x increasing east and y increasing south. The top left is 180° W, 90° N.

| Native level | Column count | Row count | Global image size | Tile count |
| --- | ---: | ---: | ---: | ---: |
| 0 | 2 | 1 | 1,024 × 512 | 2 |
| 1 | 4 | 2 | 2,048 × 1,024 | 8 |
| 2 | 8 | 4 | 4,096 × 2,048 | 32 |

Each image at `public/atlas/relief/{z}/{x}-{y}.webp` covers a 256 CSS-pixel tile at its native zoom. Higher zoom levels reuse level 2. The canvas layer draws optional grid lines, land and political boundaries above the raster. Geographic labels and the pin remain independent of both. A failed image removes the relief layer and offers a retry to avoid showing partial coverage.

The depth stops in `lib/atlas/depth.mjs` are shared between the renderer and the legend. Both interpolate between the same anchors. The scale gives extra space to shallow shelves. Resampling, shading, compression and differences between the map and point models make the colors approximate. Never decode numerical readings from a displayed color.

## Satellite and Hybrid

`scripts/satellite.mjs` checks the SHA-256 and dimensions of the [August 2004 NASA base map](../DATA.md#nasa-blue-marble-next-generation) before rendering. Each level is resampled as one world image to avoid filter seams. The script splits RGB rows into 512 × 512 WebP tiles (quality 86) and records source details, sizes and tile hashes in `public/atlas/satellite/ready.json`. The generated directory is replaced only after all tiles have been written to a staging directory. Automatic preparation uses a separate script signature and file sizes for the imagery cache.

Levels 0–2 use the relief layout above. Level 3 has 16 × 8 tiles and level 4 has 32 × 16, for 682 tiles in total. The finest image spans 16,384 × 8,192 pixels. The browser loads visible tiles and a small buffer from `/atlas/satellite/{z}/{x}-{y}.webp` only when imagery is selected. Leaflet reuses level 4 at higher zooms. No external imagery service receives browser map requests.

`lib/atlas/imagery.mjs` uses ordinary image tiles for Satellite. Optional contour lines use a separate transparent canvas without a depth color fill. Hybrid draws the same Natural Earth polygons used by the map, preserving holes and wrapped copies, then clips the image with the canvas `source-in` operation. Ocean pixels stay transparent so the NOAA layer below retains its colors, hillshading and contours. The map draws borders, grid, labels and tool overlays separately. A missing image removes the imagery layer and offers a retry. A failed NOAA layer can be retried independently.

`lib/atlas/state.mjs` maps the two flags `depth` and `satellite` to Bathymetry, Hybrid, Satellite or Outline. Only the flags change when a style is selected. Terrain settings survive a round trip through a style that does not use them. Older views without the imagery flag default to `satellite: false`, retaining the v0.3 storage key and links.

## Extending the map

To revise the palette, edit the stops and regenerate the data. To add higher-resolution sources, define the grid registration, coordinate origin, nodata handling, provenance and distribution terms first. Keep visual tiles separate from numerical sampling so changes to the palette cannot change reported values.

## Feature Explorer and profiles

The catalog refresh script queries all three [source layers](../DATA.md) by type and stores a gzipped snapshot in `lib/atlas/catalog.json.gz`. Preparation expands it to `public/atlas/catalog.json`. Only entering exploration mode loads that asset in the browser. The overlay projects geometry into screen-space paths, wraps each part across the date line, and uses the same paths for picking. It suppresses small shapes at low zoom to keep the map readable. All entries remain searchable by name and type.

A hover preview lasts until the pointer leaves. Clicking or tapping pins the selected item. The keyboard-accessible list centers the map on the chosen feature. For a point, the default cut runs east–west. A line uses a perpendicular cut halfway along its longest part. A polygon uses the midpoint of the widest interior span at the middle latitude of the ring with the largest perimeter. These are representative sections with type-dependent half-lengths of 130–650 km. They can cross other terrain or land. Only the cut uses the A and B labels.

Custom profiles join consecutive waypoints using spherical great-circle legs with a mean Earth radius of 6,371.0088 km. Longitude wraps at the antimeridian. A leg between exact antipodes has no unique direction. Add an intermediate point to specify the route. Duplicate points contribute no distance. Sampling targets roughly 8 km and increases spacing for long routes, capping work near 1,200 intervals plus waypoint rounding. Each vertex is preserved. Cached ETOPO5 blocks supply signed nearest-node values. The chart uses cumulative distance on its horizontal axis. Its vertical exaggeration equals horizontal meters per plot pixel divided by vertical meters per plot pixel.

### From a path to an interval

The waypoint editor in `app/Explorer.tsx` passes a complete validated list to `WorldMap`. A pinned feature uses the same three control points that define its original cut. The editor can change the route without modifying the feature catalog. To fit a path, `routeView` unwraps longitudes along the sampled track and computes bounds over curved legs. It uses the map aspect ratio for the flat projection and a distance from the center for the globe. The camera restore runs when the actual renderer instance is ready, including when a cached import resolves in the same React update as the loading state.

`app/Profile.tsx` associates every completed sampling request with its route object. It cancels pending timers and ignores late responses. This prevents a newly restored selection from indexing into the previous profile. The chart maps pointer position to cumulative kilometers and picks the nearest station. Pointer capture handles drags in both directions. Keyboard sliders address the same inclusive pair of indices.

`WorldMap` owns the optional interval. A waypoint edit clears it. Switching projections leaves it intact. `lib/atlas/annotations.mjs` passes the selected slice through the same world wrapping and horizon clipping as the full path. A saved interval must reference distinct, ordered indices on the reconstructed route. Older links omit the field. Changing sampling density in a future version would require migrating those indices or versioning the sampler.

`lib/atlas/profile.mjs` contains the input parser, route framing, statistics, depth bands and export serializers. For cumulative distances $s_i$ in kilometers and signed elevations $z_i$ in meters, the distance-weighted mean between stations $a$ and $b$ is

$$
\bar z = \frac{\sum_{i=a}^{b-1} (s_{i+1}-s_i)(z_i+z_{i+1})/2}{s_b-s_a}.
$$

Signed grade in percent is $(z_b-z_a)/(10(s_b-s_a))$. Relief is the highest elevation minus the lowest. Each segment contributes a fraction of its length to every elevation band it crosses, with linear interpolation and explicit handling of flat segments. All calculations use the original stations. Chart height, terrain exaggeration and imagery have no numerical effect.

`app/ProfileAnalysis.tsx` renders the measurements and exports only the active samples. Both formats retain distance from A. Each GeoJSON point stores elevation as a property because it refers to sea level. See the [worked example and field definitions](profiles.md).

## Terrain controls

The 42 default WebP tiles have 42 matching gzip-compressed 513 × 513 little-endian signed 16-bit height grids. Bilinear resampling places samples on tile edges so adjacent tiles share nodes. In custom styles the browser averages the four corners of each cell for depth, uses a shared palette lookup table, and scales the diagonal relief lighting. Marching squares interpolates depth contour crossings and resolves ambiguous cells using the mean center height. Contours at wide zoom levels can omit narrow features. Styling and opacity leave numerical sampling unchanged.

Cursor inspection requests only the local block under the pointer after a short pause. The browser coalesces in-flight reads and evicts the oldest cached entries. It discards stale hover and profile results. Feature names, map boundaries and chart exports should be interpreted with the [source limitations](../DATA.md).

## Views and output

Up to 40 saved views live in localStorage under `abyss.saved.v3`. The same validated state travels in a shared URL fragment. Zoom is relative to a fitted world in each projection. At world scale a switch from Depth to Globe centers the pin. Otherwise the center and relative zoom transfer, subject to the renderer’s zoom limits. A smaller viewport can display less detail. A shared view contains the selected point and unit, viewport, active mode, terrain layers and the active mode's pinned feature or waypoints and optional interval. Globe views include tilt, heading, terrain state and vertical multiplier. Legacy links without a projection restore Map. Transient hover, chart cursor, search filters and chart height are excluded. Feature references use the snapshot's layer, feature and object IDs, which may change on a catalog refresh.

Map PNG export composites same-origin Leaflet tiles, labels, the marker and the exploration overlay, then adds the style name and attribution. Globe export redraws WebGL on demand and immediately composites the sky, terrain and annotation canvases. It waits for a complete frame by declining an export while tiles are refining. The footer records terrain exaggeration if enabled. Hybrid and Satellite include a NASA credit with the composite date. Wait for visible tiles to load before exporting. Profile PNG export uses the chart canvas and includes axes, source and vertical exaggeration. Neither requires an external screenshot service.
