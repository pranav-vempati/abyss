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
| Tile tests | Reconstruct all 72 binary blocks and compare the original checksum, check representative land and ocean readings, decode all 42 WebP files and compare each with the expected raster window |
| Satellite tiles | Check all 682 WebP tiles at five levels, including registration in the Sahara, central Pacific and Antarctica |
| Orientation test | Render four synthetic quadrants with known depths to detect hemisphere swaps independently of the real grid |
| Browser tests | Desktop and narrow layouts, overlap checks, layer controls, zoom, map click, unavailable live service, local fallback, units, bad input, land and raster recovery, Hybrid land masking, transparent contours, style restoration and PNG credits |

The browser tests simulate a live-service outage for repeatability. To check a real NOAA request separately, run `npm start` after building and use another terminal.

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

## Common issues

- **Outline map only** — Select Bathymetry under Map style and the server serves `/atlas/relief/0/0-0.webp`. Run explicit preparation before building, then redeploy or restart. Use Retry layer after a temporary network error.
- **Imagery unavailable** — Check `/atlas/satellite/0/0-0.webp` and the generated directory on the deployed server. Run `npm run data:satellite` to rebuild imagery, restart or redeploy, and select Retry imagery. If NASA is unreachable, supply the original local JPEG via `ABYSS_BLUE_MARBLE`. Never substitute a different month or a shaded version.
- **NOAA download unavailable** — Obtain the original binary from the directory linked in [DATA.md](../DATA.md) and run `npm run data:prepare -- /path/to/ETOPO5.DAT`. A checksum failure may indicate an HTML error page or a changed upstream file. Inspect the source before changing the pinned hash.
- **Only coarse results** — Check outbound access to both ERDDAP hosts from the server. The client loads local backup data after the route fails.
- **Missing native image libraries** — Install dependencies on the build platform with development and optional dependencies enabled. The renderer uses sharp.
- **Unexpected coastline colors** — The historical relief model and the Natural Earth shoreline have different resolutions and vintages. Small islands, ice margins and narrow coastal features can disagree.

## GitHub Actions

[Verify Abyss](../.github/workflows/verify.yml) runs for pull requests, pushes to main and manual dispatch. Jobs have read-only contents access, use no application secrets and do not deploy or merge code. Newer runs on the same ref cancel superseded runs.

- **Node 22 and 24** independently install from the lockfile, run the unit suite and check TypeScript. Coverage includes palette anchors, contour saddles, polar and dateline paths, multi-leg distances, sharing validation, cache behavior and a section through every catalog record.
- **Data and browser integration** uses Node 24. It downloads the original NOAA grid and NASA composite with retries and verifies both pinned checksums. It checks the satellite tiles against the downloaded JPEG. The tile suite reconstructs the full source from 72 blocks, checks 42 decoded WebP images, compares registered nodes in 42 custom terrain grids and exercises a synthetic orientation test. The job builds the production app and runs Chromium against a local server.
- **Interaction coverage** includes the original four layout widths and dedicated desktop and touch-sized scenarios. They cover opt-in catalog loading, hover, pinning, type filters, local elevation sampling, terrain styles, PNG decoding, link restoration, bookmarks, keyboard chart inspection, map clicks, dateline measurement, undo and reset.

The integration job needs access to npm, NOAA, NASA and the Playwright browser distribution. If an upstream service fails, inspect the failing step and rerun when available. The independent unit and type checks run without either data download. A passing workflow is evidence of software behavior, not validation of the accuracy of a particular sounding.
