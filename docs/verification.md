# Verification and troubleshooting

Use a clean checkout with Node.js 22.13 or newer. The following commands exercise a production build. The download and browser installation require network access unless you supply the files locally.

```sh
npm ci
npm test
npm run typecheck
npm run data:prepare
npm run test:tiles
npm run build
npx playwright install chromium
npm run test:browser
```

For the same imagery comparison as CI, set `ABYSS_BLUE_MARBLE` to the absolute path of the [original NASA JPEG](../DATA.md#nasa-blue-marble-next-generation) before both preparation and tile tests. The test then compares a 64 × 64 sample grid in every decoded tile to the corresponding region of the resized original. Without this variable the test still verifies file hashes, dimensions, coverage and geographic landmarks.

If you already have Chromium installed, skip the browser installation and set `CHROMIUM_PATH` to its executable. Set `TEST_PORT` to change the test server port from 3480. The browser suite starts and stops its own Next.js process.

| Check | Coverage |
| --- | --- |
| Unit tests | Palette and legend agreement, depth limits, longitude wrapping, block boundaries and poles |
| Profile math | Uneven station spacing, reversal, mixed elevations, flat thresholds, band length conservation, malformed coordinates, antimeridian framing, GeoJSON order and interval validation |
| Profile browser | Initial number above the fold, pair paste, failed tile retry, example route, mouse and touch drag, keyboard changes, real map and globe highlight pixels, save/link round trips, coordinate replacement, feature handoff and a separate point request |
| Download checks | Parse both formats. Compare the same 40 stations in the Japan Trench interval against signed 16-bit values read directly from the corresponding binary tiles |
| Tile tests | Reconstruct all 72 binary blocks and compare the original checksum, check representative land and ocean readings, decode all 42 WebP files and compare each with the expected raster window |
| Satellite tiles | Check all 682 WebP tiles at five levels, including registration in the Sahara, central Pacific and Antarctica |
| Orientation test | Render four synthetic quadrants with known depths to detect hemisphere swaps independently of the real grid |
| Globe math | Coordinate round trips, ray misses and off-axis picks, front and back visibility, tilted terrain intersection, date-line continuity and all five zoom levels |
| Terrain registration | Check displaced vertices against the reconstructed NOAA grid across levels, including both poles and the date line |
| Globe browser | Compare rendered pixels before and after enabling 1,000 m contours. Exercise tap, drag, two-finger pinch, keyboard input, hover, feature cuts, custom profiles, response handling, links, PNG content, tile retries, WebGL context loss and fallback |
| Browser tests | Desktop and narrow layouts, overlap checks, layer controls, zoom, map click, unavailable live service, local fallback, units, bad input, land and raster recovery, Hybrid land masking, transparent contours, style restoration and PNG credits |

The browser tests cover a simulated service outage and a successful response with a known fixture. They do not rely on the public ERDDAP hosts. To check a real NOAA request separately, run `npm start` after building and use another terminal.

```sh
curl -i 'http://localhost:3000/api/depth?lat=35&lon=-140'
curl -i 'http://localhost:3000/api/depth?lat=91&lon=0'
```

Expect a signed elevation and source metadata for the first request when NOAA is available. The second should return HTTP 400. A live reading can change with the upstream data. Passing tests checks the software and file registration, without independently validating NOAA's ocean model.

## Check the styles by hand

1. Open the default Pacific view. Switch between Bathymetry and Hybrid. Compare the ocean colors, pin and number. Australia should show imagery only in Hybrid.
2. Select Satellite and turn on 2,000 m contours. The thin contours should appear over the darker ocean. Export Map PNG and check the NASA credit at the bottom.
3. Save the view, copy its link and open the link in another tab. Compare the style, pin and contour setting. Try a profile across the date line.
4. Block requests to `/atlas/satellite/*` with browser caching disabled and reload before choosing Hybrid. Verify that depth colors remain available. Unblock the requests and select Retry imagery.

## Check the globe by hand

1. Choose **Globe** in Depth mode. Click beyond the limb and confirm the reading stays put. Click on the ocean, then compare the coordinates and reading after switching to Map. Returning to Globe should keep the same point.
2. In **Hybrid**, open **Terrain settings** and enable 1,000 m contours. Select **Feature Explorer**, choose **Mariana Trench** and press **Perspective**. Verify that the dashed A–B cut crosses the trench, the graph tracks the cursor and the contours follow the surface.
3. Increase vertical relief to 30× and rotate the heading. Confirm the shape changes while the elevations and A–B distance remain steady. Copy a link, open it in a new tab and compare the camera and section. Export both PNGs and check their captions.
4. Pick **Profile** and add points on opposite sides of 180° longitude. Verify the short crossing on the globe and the flat map. Try a longer route and inspect a sample on the far side. The globe should bring it into view.
5. Run the globe on a physical touch device if available. The automated Chromium run uses software WebGL and emulated touch events. GPU performance, browser memory limits and thermal throttling vary by device.

## Common issues

- **Globe falls back to Map** — Check WebGL 2 availability. If the browser lost its graphics context, close other graphics-heavy tabs, then use Retry globe. The rest of the app can be used in Map.
- **Terrain unavailable** — Check `/atlas/relief/0/0-0.height.gz` and regenerate the NOAA assets if needed. Retry terrain after service is restored. Narrow features can look smoother than expected even when all tiles load.
- **Globe export asks you to wait** — Let the detail indicator clear and retry Map PNG. The export requires a complete frame.

- **Outline map only** — Select Bathymetry under Map style and the server serves `/atlas/relief/0/0-0.webp`. Run explicit preparation before building, then redeploy or restart. Use Retry layer after a temporary network error.
- **Imagery unavailable** — Check `/atlas/satellite/0/0-0.webp` and the generated directory on the deployed server. Run `npm run data:satellite` to rebuild imagery, restart or redeploy, and select Retry imagery. If NASA is unreachable, supply the original local JPEG via `ABYSS_BLUE_MARBLE`. Never substitute a different month or a shaded version.
- **NOAA download unavailable** — Obtain the original binary from the directory linked in [DATA.md](../DATA.md) and run `npm run data:prepare -- /path/to/ETOPO5.DAT`. A checksum failure may indicate an HTML error page or a changed upstream file. Inspect the source before changing the pinned hash.
- **Only coarse results** — Check outbound access to both ERDDAP hosts from the server. The client loads local backup data after the route fails.
- **Missing native image libraries** — Install dependencies on the build platform with development and optional dependencies enabled. The renderer uses sharp.
- **Unexpected coastline colors** — The historical relief model and the Natural Earth shoreline have different resolutions and vintages. Small islands, ice margins and narrow coastal features can disagree.

## GitHub Actions

[Verify Abyss](../.github/workflows/verify.yml) runs for pull requests, pushes to main and manual dispatch. Jobs have read-only contents access, use no application secrets and do not deploy or merge code. Newer runs on the same ref cancel superseded runs.

- **Node 22 and 24** independently install from the lockfile, run the unit suite and check TypeScript. Coverage includes palette anchors, contour saddles, polar and dateline paths, multi-leg distances, sharing validation, cache behavior and a section through every catalog record.
- **Data and browser integration** uses Node 24. It downloads the original NOAA grid and NASA composite with retries and verifies both pinned checksums. It checks the satellite tiles against the downloaded JPEG. The tile suite reconstructs the full source from 72 blocks, checks 42 decoded WebP images, compares registered nodes in 42 custom terrain grids and exercises a synthetic orientation test. The job builds the production app and runs Chromium against a local server. Headless testing explicitly enables SwiftShader for the trusted local test pages. The public app makes no browser configuration changes.
- **Interaction coverage** includes the original four layout widths and dedicated desktop and touch-sized scenarios. They cover opt-in catalog loading, hover, pinning, type filters, local elevation sampling, terrain styles, PNG decoding, link restoration, bookmarks, keyboard chart inspection, map clicks, dateline measurement, undo and reset.

The integration job needs access to npm, NOAA, NASA and the Playwright browser distribution. If an upstream service fails, inspect the failing step and rerun when available. The independent unit and type checks run without either data download. A passing workflow is evidence of software behavior, not validation of the accuracy of a particular sounding.


## Recheck the profile workflow

Follow the [Japan Trench example](profiles.md#walk-through-the-japan-trench) on desktop and a narrow touch screen. Switch Map → Globe → Map and check that the cyan line remains on the same stretch of the path. Change vertical relief and chart scale. Distances, elevations and the exported station rows should stay unchanged. A profile PNG should show the interval on the original chart.

The profile browser coverage in `tests/profile-browser.mjs` runs through the existing `npm run test:browser` entry point in Verify Abyss. It uses local tiles, simulates an offline point service and verifies that moving the cursor never requests a point reading. The explicit point action exercises the fallback. These checks do not establish live NOAA service availability or independent survey accuracy.
