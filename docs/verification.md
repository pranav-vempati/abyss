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

If you already have Chromium installed, skip the browser installation and set `CHROMIUM_PATH` to its executable. Set `TEST_PORT` to change the test server port from 3480. The browser suite starts and stops its own Next.js process.

| Check | Coverage |
| --- | --- |
| Unit tests | Palette and legend agreement, depth limits, longitude wrapping, block boundaries and poles |
| Tile tests | Reconstruct all 72 binary blocks and compare the original checksum, check representative land and ocean readings, decode all 42 WebP files and compare each with the expected raster window |
| Orientation test | Render four synthetic quadrants with known depths to detect hemisphere swaps independently of the real grid |
| Browser tests | Desktop and narrow layouts, overlap checks, layer controls, zoom, map click, unavailable live service, local fallback, units, bad input, land and raster recovery |

The browser tests simulate a live-service outage for repeatability. To check a real NOAA request separately, run `npm start` after building and use another terminal.

```sh
curl -i 'http://localhost:3000/api/depth?lat=35&lon=-140'
curl -i 'http://localhost:3000/api/depth?lat=91&lon=0'
```

Expect a signed elevation and source metadata for the first request when NOAA is available. The second should return HTTP 400. A live reading can change with the upstream data. Passing tests checks the software and file registration, without independently validating NOAA's ocean model.

## Common issues

- **Outline map only** — Check that the Bathymetry button is active and the server serves `/atlas/relief/0/0-0.webp`. Run explicit preparation before building, then redeploy or restart. Use Retry layer after a temporary network error.
- **NOAA download unavailable** — Obtain the original binary from the directory linked in [DATA.md](../DATA.md) and run `npm run data:prepare -- /path/to/ETOPO5.DAT`. A checksum failure may indicate an HTML error page or a changed upstream file. Inspect the source before changing the pinned hash.
- **Only coarse results** — Check outbound access to both ERDDAP hosts from the server. The client loads local backup data after the route fails.
- **Missing native image libraries** — Install dependencies on the build platform with development and optional dependencies enabled. The renderer uses sharp.
- **Unexpected coastline colors** — The historical relief model and the Natural Earth shoreline have different resolutions and vintages. Small islands, ice margins and narrow coastal features can disagree.
