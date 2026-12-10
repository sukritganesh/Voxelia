# Lake Tahoe survey

One horizontal or vertical block represents one metre. The survey spans **49.152 km east–west by 77.824 km north–south** across the basin and surrounding ridges. The regional elevation grid has 32 m spacing. Around Emerald Bay, a 4.096 × 3.072 km inset uses a 4 m lidar grid. Voxelia interpolates between samples and rounds to the nearest block.

The builder checks all 5,339 polygon vertices of USGS hydrologic unit 16050101, including the southern Upper Truckee headwaters. The survey extends beyond the watershed by 8.23 km west, 7.63 km east, 5.45 km north and 3.25 km south. The Meiss Lake waypoint stands on the east shore of a mapped headwater lake. [USGS Watershed Boundary Dataset](https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer/4)

## Terrain sources

| Layer | Survey and processing |
| --- | --- |
| Regional terrain | USGS 3D Elevation Program bare-earth DEM, requested in UTM coordinates with bilinear resampling. [USGS elevation service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer) |
| Emerald Bay terrain | **Lake Tahoe Basin LiDAR**, distributed by OpenTopography. Watershed Sciences acquired the 2010 airborne survey with BLM, TRPA and USGS. The 0.5 m bare-earth product resolves Fannette Island and the slopes beneath Inspiration Point. The game uses a 4 m overview and blends the outer 96 m into the regional grid. [Dataset DOI](https://doi.org/10.5069/G9PN93H2) · [Raster metadata](https://portal.opentopography.org/raster?opentopoID=OTSDEM.032011.26910.1) |
| Tahoe lakebed | USGS 1998 multibeam sonar elevations, originally gridded at 10 m. The survey covers about 93% of the regional grid points inside the modeled shoreline. The builder interpolates unmeasured gaps toward the nearest measured bed and shoreline. The deepest sampled water column is 499 m. [USGS data and survey metadata](https://pubs.usgs.gov/dds/dds-55/pacmaps/lt_data.htm) |
| Waterbodies | USGS National Hydrography Dataset polygons served by the Tahoe Regional Planning Agency. The map includes lakes and reservoirs of at least 0.04 km². Each smaller lake uses a surface elevation sampled from the regional DEM and an estimated shallow bed up to 8 m deep. [TRPA hydrography service](https://maps.trpa.org/server/rest/services/DataDownloader_SoilsandHydro/MapServer/29) |

## Coordinates and fidelity

The survey uses **WGS84 / UTM zone 10N**. At the survey origin, easting is 754,000 m and northing is 4,330,000 m. Local X increases toward grid east and Z toward grid south. Subtract 1,340 m from a real elevation to get voxel Y. Tahoe’s modeled water level is 1,898 m, or Y = 558. The 3DEP water surface in this export is 1,897.89 m. The builder shifts the older sonar elevations down one metre to align their approximate 1,899 m lake surface with the chosen water level. This is a local alignment between survey epochs. The multibeam grid explicitly uses WGS84 / UTM 10N. The 2010 lidar is NAD83 / UTM 10N with NAVD88 heights. Its inset uses the corresponding UTM metre coordinates, with metre-scale horizontal datum uncertainty. [Sonar grid reference](https://pubs.usgs.gov/dds/dds-55/pacmaps/lt_data.htm) · [Lidar grid reference](https://portal.opentopography.org/raster?opentopoID=OTSDEM.032011.26910.1)

Across the Sierra divide, the southwest corner includes a canyon draining away from Tahoe. Its lowest source elevation is 1,098 m. Fitting that canyon together with Freel Peak into the 2,048 m world height requires compressing elevations below 1,460 m in that corner. The lowest terrain there appears at about 1,347 m. This affects 16,803 regional grid samples (0.45%). The builder checks that all of those samples are outside the watershed. Zero mapped waterbody samples fall within the adjusted area. The lakebed and land elevations in the underlying watershed survey retain their measured scale.

South Lake Tahoe adds surveyed streets, buildings and navigable waterways to the south shore. [Town reconstruction and sources](south-lake-tahoe.md)

Lake Tahoe Airport levels the developed ground, turns the runway and buildings onto the block axes, and grades the edge back into the bare-earth terrain. [Airport reconstruction](lake-tahoe-airport.md)
The game chooses vegetation, bed material, exposed granite and snow from elevation and slope.

The map samples about **498 km²** of open Lake Tahoe. Freel Peak’s waypoint is about 3,309 m, within 10 m of its published summit. At Emerald Bay the inset resolves dry island ground above water, with submerged lakebed just west of it. The survey tests also check that the lower Carson Valley stays dry and Fallen Leaf Lake has its own higher water surface.

## Rebuild

The game loads its survey files from the installed game assets. Rebuilding those files requires Python with NumPy, Pillow, Rasterio and SciPy and access to the cited services.

```sh
python scripts/build-tahoe.py /tmp/voxelia-tahoe-sources
node --test tests/tahoe.test.js
```

The script caches the raw products in the supplied directory. Subsequent runs can use that cache offline. USGS and TRPA update their services over time. Source product hashes used for this edition are listed below.

| Cached product | SHA-256 |
| --- | --- |
| Regional 3DEP export | `74005190a4d8311d0365f4ab504d1856e12cb5f9e623b3f8bb2b771d95480639` |
| Emerald Bay lidar window | `68fca005b39205e057fd77a99232101eb4f06c61e5847265ac97d1a03b40938f` |
| USGS bathymetry archive | `59ba7f215e2d7b5f0e1d293b2c309d24ba2ab1447631c63e141d237384852037` |
| USGS watershed polygon | `712ee2d3282c673430f455bdfd58f8c2993dca4384a29cfe4dfe4b5e2197029c` |
| NHD waterbody response | `60888a97f1942300c3a265987168bb7168b193d60b158d8b05e50fe6308c9b3b` |

The packed rasters store a 16-bit ground elevation and 8-bit waterbody index per sample. Their tables occupy about 13.0 MiB after decompression. The runtime shares these read-only grids among Tahoe worlds.
