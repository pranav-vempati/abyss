# Map and point lookup architecture

## From a click to a reading

1. `app/WorldMap.tsx` loads the Leaflet adapter on the client. `lib/atlas/map.mjs` wraps longitudes to the interval from −180° inclusive to 180° exclusive. The pin uses the nearest visible copy of the world.
2. `app/page.tsx` validates the selection, cancels the previous request and moves the pin. A preset can return its recorded value immediately.
3. For other points, `GET /api/depth?lat=35&lon=-140` accepts decimal degrees within ±90° and ±180°. The server queries OceanWatch, then CoastWatch on failure, with an 8.5 second timeout per attempt. The route returns signed elevation in meters, coordinates, source, source URL, grid and sampling method. Invalid input returns HTTP 400. If both services fail, the route returns HTTP 503.
4. The browser can then read the corresponding binary tile from the same origin. The card identifies this as a coarse estimate. Direct callers of the API must handle a 503 themselves.
5. Successful readings update the local history. The orange indicator maps a below-sea-level reading onto the legend. It disappears while loading, on errors and at or above sea level. Changing display units preserves the scale in meters.

The server forwards lookup coordinates to NOAA. Map navigation uses the app's own assets. Lookup history is stored in localStorage under `abyss.recent`.

## Preparing one grid for two purposes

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

## Extending the map

To revise the palette, edit the stops and regenerate the data. To add higher-resolution sources, define the grid registration, coordinate origin, nodata handling, provenance and distribution terms first. Keep visual tiles separate from numerical sampling so changes to the palette cannot change reported values.
