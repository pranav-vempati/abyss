# Data provenance

## ETOPO 2022

NOAA National Centers for Environmental Information. 2022: ETOPO 2022 15 Arc-Second Global Relief Model. DOI: [10.25921/fd45-gt74](https://doi.org/10.25921/fd45-gt74).

- [Dataset overview](https://www.ncei.noaa.gov/products/etopo-global-relief-model)
- [OceanWatch ERDDAP dataset (ice surface)](https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.html)
- [CoastWatch ERDDAP dataset](https://coastwatch.pfeg.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.html)
- [NOAA dataset paper](https://repository.library.noaa.gov/view/noaa/71027): the underlying dataset is CC0-1.0; the paper has its own license.

Abyss requests the nearest grid value from the variable z. Sample readings for the three presets were retrieved on December 15, 2026. Values describe elevation relative to mean sea level and are subject to model uncertainties. Public endpoint terms and availability apply.

## ETOPO5 map and fallback

NOAA National Geophysical Data Center historic ETOPO5 global relief model.

- [Original directory and file format documentation](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/)
- [Source file](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DAT)
- [Format specification](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.txt)

The source grid contains 2160 rows and 4320 columns, encoded as big-endian signed 16-bit meter values, starting at 90° N and 0° E. Columns advance east; rows advance south. The original file has no South Pole row; sampling clamps to the last available row. The preparation script checks the pinned original SHA-256 and partitions the grid into 30° x 30° tiles without changing elevations. Generated assets are not committed. This data is sourced separately under NOAA's terms, not relicensed by the project.

## Natural Earth

Made with [Natural Earth](https://www.naturalearthdata.com/), whose vector data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/). Abyss uses the countries-50m dataset redistributed by [world-atlas 2.0.2](https://github.com/topojson/world-atlas). The map is for geographic orientation and is not an authoritative boundary or shoreline product.

## Derived map images in v0.2

The bathymetric layer uses the historical ETOPO5 grid documented above. The build derives a three-level WebP pyramid with a continuous depth palette and illustrative shading. Natural Earth land polygons mask the colored grid. Images are generated at build time and excluded from version control. The README screenshot shows these layers together with a pre-sampled ETOPO 2022 point.

The numerical backup retains the unmodified source samples. The selected point can differ from the underlying map color, particularly near coastlines, steep gradients and ice margins. See [rendering and registration](docs/architecture.md) for the method and [verification](docs/verification.md) for reproducibility checks.
