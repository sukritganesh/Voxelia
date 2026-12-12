# South Lake Tahoe

Open **Lake Tahoe Basin**, press **M**, pick a survey landmark and choose **Travel here**. One block represents one metre. Roads, buildings and the shoreline use the same coordinate system as the airport and the rest of the basin.

| Atlas destination | What to explore |
| --- | --- |
| Tahoe Keys Marina | The floating pier leads northwest through the slips. Launch a boat in open water to reach the lake, then follow the separate western entrance into residential finger lagoons. [Waterfront survey](tahoe-keys.md) |
| Heavenly Village | Walk through the timber-framed gondola terminal, between the boarding platforms and beneath the suspended cabins. The lower station is a static reconstruction. [Village map](https://assets.vailresorts.com/-/media/heavenly/files/Getting-To-Heavenly-From-South-Lake-Tahoe.ashx) · [Terminal photographs](https://liftblog.com/gondola-heavenly-ca/) |
| Lakeview Commons | Walk down the concrete stair aisle between the stone seating terraces to El Dorado Beach, or visit the boat launch at the foot of Harrison Avenue. [California Tahoe Conservancy](https://tahoe.ca.gov/el-dorado-beach-at-lakeview-commons/) · [City boat ramp](https://www.cityofslt.gov/296/Boat-Ramp-at-El-Dorado-Beach) |
| South Lake Tahoe · The Y | Start beside the US 50 junction. A parked sedan provides a way to explore the street grid. |

![The lower gondola terminal with suspended cabins beside the loading platform in Voxelia](images/heavenly-village.webp)

## Streets and buildings

The street layer contains 1,560 clipped paths and 396 names. Routes turn at right angles while retaining their junctions and their positions at the scale of a neighborhood. Local streets, collectors and the highway have different widths, shoulders, lane markings and crossings. [TRPA street centerlines](https://maps.trpa.org/server/rest/services/DataDownloader_Transportation/MapServer/2) · [TRPA municipal boundary](https://maps.trpa.org/server/rest/services/Boundaries/MapServer/2)

The town fits 8,973 buildings from 9,119 ORNL/FEMA footprints. Complexes retain orthogonal wings and courtyards. Small buildings are fitted into the space left by straightened streets and canals. Roof heights for 5,890 source footprints use the difference between airborne lidar ground and surface returns. The remaining heights follow building type. Houses, lodges, stores, schools and workshops use representative entrances, windows, roofs and finishes. The surveyed lower gondola terminal parcel has its own model. [ORNL/FEMA USA Structures, CC BY 4.0](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) · [2010 Lake Tahoe Basin LiDAR](https://doi.org/10.5069/G9PN93H2) · [US Census incorporated places](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4)

The ground-cover layer distinguishes wooded lots, grass, paved areas and open earth. Buildings, streets, docks and the public beach take precedence. The atlas uses an image baked from the playable cells. In flight, the renderer draws simpler roof and wall geometry until the editable buildings come into range. [USDA 2022 aerial imagery via CDFW](https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer) · [ESA WorldCover 2021, CC BY 4.0](https://doi.org/10.5281/zenodo.7254221)

## Rebuild

The game reads the bundled town without a GIS connection. The authoring scripts use Node.js, Python, NumPy, SciPy, Rasterio and Pillow. Keep the download caches to reproduce a particular snapshot of the source services.

```sh
python3 scripts/build-slt-waterfront.py --cache /tmp/voxelia-slt-keys
python3 scripts/build-south-buildings.py /tmp/voxelia-slt-buildings
python3 scripts/build-slt-streets.py --cache /tmp/voxelia-slt-roads
python3 scripts/build-slt-cover.py /tmp/voxelia-slt-cover
node scripts/build-town-views.mjs
node scripts/build-keys-view.mjs
```

The attribution file ships with the game. [Survey credits](../assets/tahoe/CREDITS.txt)
