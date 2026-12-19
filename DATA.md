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

### Globe relief and contours

Both map projections use the same resampled ETOPO5 grids. Globe vertices move along the local radius using signed elevation, a mean Earth radius of 6,371,008.8 m and the selected vertical multiplier. Positive terrain rises and negative terrain recedes. At 10×, an elevation of −4,000 m appears 40 km below the reference sphere. The measurement still reads 4,000 m of depth. The globe represents the terrain surface directly, including in Satellite mode. There is no simulated water surface.

A wider view uses a coarser mesh. A closer view can reveal more of the prepared grid, up to its native detail. The contour algorithm interpolates crossings between samples. Mesh simplification, interpolation and the different precision of the point dataset can all affect comparisons. The North Pole has a uniform source row. For the missing South Pole row all globe patches meet at the elevation of the last available row at 180° longitude. This affects only the visual mesh. Point lookups and cross-sections sample their respective grids independently.

## NASA Blue Marble Next Generation

Imagery courtesy of **NASA Earth Observatory**. Blue Marble Next Generation by Reto Stöckli, based on MODIS observations. Abyss uses the August 2004 base map without added shaded relief or bathymetry.

- [NASA base map collection](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/) and [original 21,600 × 10,800 JPEG](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/august/world.200408.3x21600x10800.jpg)
- [Composite method and limitations](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) and [NASA imagery guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)
- Original SHA-256 `926be7253be90a1fd57071a33afbfe7a712a2dfe0d5b5b4602bc5dfbcfdc2c89`

This is a historical monthly composite. Cloud removal and gap filling combine observations, and NASA fills the deep ocean with uniform blue. Water color cannot establish depth. The image cannot show current ice, weather, water conditions or recent coastal changes. The source spacing is about 1.85 km at the equator and the finest rendered level is about 2.45 km. Zooming further enlarges the same pixels.

Abyss resizes and compresses the image. Hybrid clips it to the Natural Earth land polygons and displays NOAA relief offshore. Those shorelines can disagree with the image, particularly around islands, inland water, estuaries and ice. Satellite displays the entire composite. Neither rendering changes the elevations used for readings or profiles. Keep the NASA credit with reproduced imagery. No NASA endorsement is implied.

## Natural Earth

Made with [Natural Earth](https://www.naturalearthdata.com/), whose vector data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/). Abyss uses the countries-50m dataset redistributed by [world-atlas 2.0.2](https://github.com/topojson/world-atlas). The map is for geographic orientation and is not an authoritative boundary or shoreline product.

## Derived map images and terrain

The bathymetric layer uses the historical ETOPO5 grid documented above. The build derives a three-level WebP pyramid with a continuous depth palette and illustrative shading. Natural Earth land polygons mask the colored grid. Images are generated at build time and excluded from version control. The default map uses pre-rendered tiles. Custom styles and contours use a parallel pyramid of signed height samples.

The numerical backup retains the unmodified source samples. The selected point can differ from the underlying map color, particularly near coastlines, steep gradients and ice margins. See [rendering and registration](docs/architecture.md) for the method and [verification](docs/verification.md) for reproducibility checks.

## Named features

**IHO-IOC GEBCO Gazetteer of Undersea Feature Names, [www.gebco.net](https://www.gebco.net/data-products/undersea-feature-names)**

Source organizations are the IHO Data Centre for Digital Bathymetry (IHO DCDB), General Bathymetric Chart of the Oceans (GEBCO) and NOAA National Centers for Environmental Information (NCEI). See the [NOAA service item and use terms](https://noaa.maps.arcgis.com/home/item.html?id=f09d579c68b84c5184fef1ac69ea7b24) and [ArcGIS service](https://services2.arcgis.com/C8EMgrsFcRFL6LrL/arcgis/rest/services/Undersea_Features/FeatureServer). Preserve the acknowledgment when using or reproducing these data. The application code's MIT license does not relicense the gazetteer.

The December 16, 2026 snapshot contains 1,515 point or multipoint records, 562 line records and 826 polygon records. It selects ten source types covering trenches, seamounts and chains, abyssal plains, ridges, plateaus, basins, shelves and canyons. It is a subset of the full gazetteer. Coordinates are in decimal degrees, ordered longitude then latitude. The query requests a 0.035° generalization tolerance and four decimal places. Precision of representation does not imply surveyed accuracy.

Run `npm run data:catalog` to replace the compressed snapshot from the upstream service. Review the date, counts, attribution, geometry and any ID changes before committing a refresh. Then run `npm run data:prepare` and the verification suite. Ordinary builds unpack the committed snapshot without contacting the gazetteer.

The colored highlights represent generalized gazetteer features. Category explanations are general context. A–B lines are calculated by Abyss. Elevations along them are sampled from ETOPO5, independently of the gazetteer. Some small seamounts or canyons are poorly resolved. A cross-section describes only its own route.
