# Working with seafloor profiles

A profile is a vertical slice along a path. A waypoint is a position you choose. A sample, sometimes called a station, is one of the positions Abyss reads along the path. The horizontal axis measures great-circle distance from waypoint A. The vertical axis shows signed elevation in meters relative to mean sea level.

## Walk through the Japan Trench

Open **Profile** on the map or globe, then choose **Japan Trench**. The path runs from 39° N, 141° E to 39° N, 148° E. Even though the endpoints have the same latitude, a great-circle path bows slightly north. The first part crosses land. The whole-path mean therefore describes elevation.

Drag from about 119 km to 430 km along the chart. On a phone, use **View profile** on the map to reach the chart. You can also adjust Start and End with the arrow keys. Each step advances by one sample. The two turquoise lines enclose your selection and the corresponding section lights up on the map or globe.

![The Japan Trench with a 310 km interval selected and its elevation statistics and distance bands](profile.jpg)

To reproduce the screenshot, start from the full path and advance Start 15 samples. Move End back 22 samples. This selects stations 15–54 using zero-based indices. The shipped ETOPO5 grid gives the following approximate values.

| Measurement | Value | Interpretation |
| --- | ---: | --- |
| Full path | 604.75 km | 77 samples, including both endpoints |
| Selected portion | 310.3 km | 40 samples, from 119.4 to 429.7 km along the path |
| Mean depth | 4,317 m | All selected samples lie below zero |
| Lowest sample | −6,969 m | At 278.5 km along this particular path |
| Relief | 5,994 m | Difference between the highest and lowest selected samples |
| Net change | −4,274 m | The end is lower than the start |
| Net grade | −1.38% | Net vertical change divided by horizontal distance |
| Deeper than 6,000 m | 53.6 km | Estimated 17.3% of the interval |

Press **Low** or **High** to move the chart cursor to that sample. **Look up depth at this sample** switches to Depth and requests a point reading. The finer ETOPO 2022 grid can return a different number. If the live request fails, look for the coarse backup label. Switch back to Profile to resume the path and its interval.

## Bring a path of your own

- Start with an empty profile and select **Use depth pin**, click the map or globe, or add a decimal coordinate. Add at least one more point.
- For an existing set of waypoints, select **Paste coordinates** or **Edit coordinates**. Paste two columns from a spreadsheet, separated by commas, spaces or tabs. Without a header, the first column is latitude. Specify longitude first with a header such as the one below.
- In **Feature Explorer**, pin a feature and select **Open in Profile**. This carries the two endpoints and the representative center into an editable three-waypoint path. Its original A–B cut is now labeled A–B–C. The center is B. If another path is active, save it first or use the explicitly labeled replacement action.
- **Fit path** frames the track, including date-line crossings. On the globe it also resets tilt and bearing. For a path stretching beyond a hemisphere, use Map to see more of it at once.

```csv
longitude,latitude
179,0
-179,0
-179,1
```

The example travels about 334 km over the date line and then north. A paste accepts 2–16 waypoints, decimal degrees, one pair per line. Empty lines are ignored. Headers can use lat, lon, latitude or longitude. Extra columns, invalid coordinates and adjacent duplicates produce an error with the offending line number. The current path stays in place until the new list passes validation. This is a two-column editor, so remove quotes, unrelated columns and spreadsheet formatting before pasting.

**Undo** removes the last point. **Waypoints** lets you remove a particular point. **Reverse** reverses the full path. Editing a path resets the interval because the sample indices can change. **Reset interval** keeps the route and returns to the whole profile.

## What the numbers mean

Abyss uses nearest-node values from [NOAA ETOPO5](../DATA.md), at 5 arc-minutes (roughly 9.3 km north to south). The spacing between stations is about 8 km or less on short profiles. It increases on long profiles to bound the number of samples. Multiple samples can hit the same grid node. Short lines, especially near a coast, may miss details or exaggerate a step between neighboring nodes.

The mean integrates a straight line between each adjacent pair of samples. It divides the resulting signed area by the selected length. For a path with elevations of −100, −500 and −1,000 m at distances of 0, 1 and 10 km, the first kilometer averages −300 m and the next nine average −750 m. The mean is therefore −705 m. Giving every station equal weight would overrepresent the short first leg.

When every selected elevation is negative, the app reports the positive magnitude of the mean as depth. If any sample is at or above zero, it reports signed mean elevation over the entire interval. A negative value alone cannot distinguish a lake bed or low-lying land from the ocean.

Net grade uses the two endpoints. A deep trench with equal-height endpoints can have zero net grade. Measure each flank separately to explore the difference. Relief captures the span of elevations. Neither metric estimates the steepest local slope. Vertical exaggeration in the chart and globe changes only the display.

**Distance by depth** splits each segment where its linearly interpolated elevation crosses 0, −200, −1,000, −4,000 or −6,000 m. The bar groups distances by depth, independent of where those stretches occur. A flat segment exactly on a depth boundary goes into the shallower band. Zero counts with positive elevations. These display intervals are descriptive and carry no ecological classification. Percentages can differ slightly from 100% after rounding.

## Share or export

**Save** stores the current view in the browser. **Copy link** includes the route, the active interval if any, and the view settings in the URL fragment. Anyone with the link can read these coordinates. Opening it can repeat the saved point lookup. Cursor position and unfinished edits stay out of shared views.

The export panel uses the full path or the current interval, including both ends. Distances retain their original origin at A. CSV columns are `distance_km,latitude,longitude,elevation_m,source`. GeoJSON contains one Point per sample in path order, with longitude first and signed elevation in the properties. This avoids drawing a spurious line across the globe and keeps sea-level elevation separate from ellipsoidal altitude. Open the GeoJSON directly in a GIS, or plot the CSV using distance and elevation. These files contain sampled results, which can have many more rows than the waypoint editor accepts.

**Profile PNG** retains the full trace, highlights the interval and includes the source, axes and vertical exaggeration. **Map PNG** captures the current projection and annotation layer. Sampling and file generation run in the browser using the app's own grid tiles. The explicit point lookup has a separate [request path](architecture.md#from-a-click-to-a-reading).

Abyss supports regional exploration. Use survey data and authoritative nautical charts for work requiring local accuracy or navigation.

## Why these tools

The [GIS Stack Exchange question on averaging seafloor depth along a line](https://gis.stackexchange.com/questions/416239/average-depth-of-linear-features-in-qgis) brings up a practical choice between averaging vertices and sampling along the path. The [Japan Trench study by Polina Lemenkova](https://doi.org/10.3846/gac.2020.11524) illustrates why comparing cross-sections and the two sides of a trench is useful. Those workflows motivated the controls. The example here uses an independent path and a different grid from the study.
