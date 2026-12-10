# Tahoe Keys waterfront

Tahoe Keys Marina sits on the eastern lake entrance. From its atlas landing, walk northwest along the main floating pier or launch a boat in a slip. The residential Main Lagoon has a separate outlet farther west. Venice Drive crosses the gated drain to Lake Tallac along the south edge of the Keys.

The one-metre water and bank grid uses USGS National Hydrography Dataset lake polygons published by the Tahoe Regional Planning Agency. The eastern channel and sand spit follow the 2022 aerial photograph. Narrow beaches and banks blend into the basin elevation survey. Dredged waterways use representative one- to four-metre depths, and the approach channels join the existing lake bathymetry. [TRPA waterbody layer](https://maps.trpa.org/server/rest/services/DataDownloader_SoilsandHydro/MapServer/29) · [USDA NAIP aerial imagery via CDFW](https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer)

Marina pier spines were traced from the aerial. Finger lengths and spacing are simplified for the voxel boats. Residential landings use visible boat or dock clusters beside the surveyed banks. The beachfront pier follows the regional pier layer. The gate under Venice Drive represents the drainage connection shown in the water-quality plan. [TRPA piers](https://maps.trpa.org/server/rest/services/DataDownloader_Shorezone/MapServer/7) · [Tahoe Keys Property Owners Association 2018 Nonpoint Source Management Plan](https://www.waterboards.ca.gov/lahontan/water_issues/programs/tahoe_keys_weed_control/docs/NPS_Plan_2018.pdf)

To regenerate the bundled asset, install Python with NumPy, SciPy, rasterio, and Pillow, then run the following from the repository root. The builder downloads and caches the public source extracts. The game reads the derived survey offline.

```sh
python3 scripts/build-slt-waterfront.py --cache /tmp/voxelia-slt-keys
```
