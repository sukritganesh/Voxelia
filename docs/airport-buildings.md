# Lake Tahoe Airport buildings

The 14 building footprints and roof profiles come from the public-domain 2010 Lake Tahoe Basin lidar survey. Watershed Sciences acquired the survey with BLM, TRPA and USGS, and OpenTopography distributes the rasters. The builder samples the 0.5 m highest-hit and bare-earth rasters at one-metre spacing. It takes the difference to locate elevated structures and measures their roofs from those returns. The source uses NAD83 / UTM zone 10 coordinates and NAVD88 elevations. [Survey DOI](https://doi.org/10.5069/G9PN93H2) · [OpenTopography raster metadata](https://portal.opentopography.org/raster?opentopoID=OTSDEM.032011.26910.1)

The city’s existing-facilities plan and 2022 USDA NAIP aerial imagery identify the terminal, six southern hangar rows, three northern hangars, fixed-base operator building, maintenance shed, apron trailer and former control tower. City photographs informed the terminal’s green cladding, white window frames, glazed gable and deck. Dark roof sections represent solar panels visible on three southern hangars. Window bays, doors, railings and interiors are simplified. These sources span different years. [City facilities map, figure 6](https://www.cityofslt.gov/DocumentCenter/View/23688/LakeTahoeAirportMasterPlan_DISMND_2025-10-06#page=16) · [City terminal and hangar photographs](https://www.cityofslt.gov/DocumentCenter/View/5029/Airport-Master-Plan-Update---Phase-I-Report-Compressed#page=53) · [California NAIP 2022 imagery](https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer)

## Grid alignment

The game turns the developed airport by about 11° around the runway midpoint so that its long walls follow block faces. The builder projects the surveyed roof samples into that frame, fits straight eaves to the occupied rows and columns, and carries the measured cross-section along each roof bay. The terminal keeps its low east deck and central A-frame, and three of the southern rows have stepped outlines where smaller bays join their main roof. The terminal spans 31 × 58 blocks. Its apron faces east at X 6,372, Z 20,913.

The 13 buildings on the main grounds share the runway’s Y 569 foundation. The former tower stands on a separate hillside footing at Y 581. Its octagonal gallery and glazed cab reach Y 598. Foundation levels and building orientations on the field reflect the playable layout. The source coordinates remain in the generator for rebuilding it.

## Rebuild

With Python, NumPy, Rasterio and SciPy installed, run the following from the repository root. The first command caches the airport survey window. Later builds can use the same cache offline.

```sh
python scripts/build-airport-buildings.py /tmp/voxelia-airport-buildings
node --test tests/airport-buildings.test.js
```

The game reads the resulting roof profiles from `src/airport-building-data.js`. Their decoded one-byte grids total 11,575 bytes. Facades use the same editable materials available in the build menu.
