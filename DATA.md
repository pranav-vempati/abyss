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

## Derived map images and terrain

The bathymetric layer uses the historical ETOPO5 grid documented above. The build derives a three-level WebP pyramid with a continuous depth palette and illustrative shading. Natural Earth land polygons mask the colored grid. Images are generated at build time and excluded from version control. The default map uses pre-rendered tiles. Custom styles and contours use a parallel pyramid of signed height samples.

The numerical backup retains the unmodified source samples. The selected point can differ from the underlying map color, particularly near coastlines, steep gradients and ice margins. See [rendering and registration](docs/architecture.md) for the method and [verification](docs/verification.md) for reproducibility checks.

## Named features in v0.3

**IHO-IOC GEBCO Gazetteer of Undersea Feature Names, [www.gebco.net](https://www.gebco.net/data-products/undersea-feature-names)**

Source organizations are the IHO Data Centre for Digital Bathymetry (IHO DCDB), General Bathymetric Chart of the Oceans (GEBCO) and NOAA National Centers for Environmental Information (NCEI). See the [NOAA service item and use terms](https://noaa.maps.arcgis.com/home/item.html?id=f09d579c68b84c5184fef1ac69ea7b24) and [ArcGIS service](https://services2.arcgis.com/C8EMgrsFcRFL6LrL/arcgis/rest/services/Undersea_Features/FeatureServer). Preserve the acknowledgment when using or reproducing these data. The application code's MIT license does not relicense the gazetteer.

The December 16, 2026 snapshot contains 1,515 point or multipoint records, 562 line records and 826 polygon records. It selects ten source types covering trenches, seamounts and chains, abyssal plains, ridges, plateaus, basins, shelves and canyons. It is a subset of the full gazetteer. Coordinates are in decimal degrees, ordered longitude then latitude. The query requests a 0.035° generalization tolerance and four decimal places. Precision of representation does not imply surveyed accuracy.

Run `npm run data:catalog` to replace the compressed snapshot from the upstream service. Review the date, counts, attribution, geometry and any ID changes before committing a refresh. Then run `npm run data:prepare` and the verification suite. Ordinary builds unpack the committed snapshot without contacting the gazetteer.

The colored highlights represent generalized gazetteer features. Category explanations are general context. A–B lines are calculated by Abyss. Elevations along them are sampled from ETOPO5, independently of the gazetteer. Some small seamounts or canyons are poorly resolved. A cross-section describes only its own route.
