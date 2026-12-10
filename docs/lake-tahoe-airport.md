# Lake Tahoe Airport (KTVL)

In **Lake Tahoe Basin**, press **M**, select **Lake Tahoe Airport**, then choose **Travel here**. You arrive on the apron facing the terminal’s glazed A-frame. The six southern hangar rows lie to your left. The former control tower stands uphill to your right. Turn around to see the apron and parallel taxiway. Press **F** and hold **Space** to see how the airfield fits into the Upper Truckee valley.

![The terminal from the apron in Voxelia, with the central gable and green lower facade](images/tahoe-airport-terminal.webp)

## How the airfield lines up

| Feature | Source and treatment |
| --- | --- |
| Runway 18/36 | The FAA runway-end coordinates are projected into the same UTM metre grid as the Tahoe terrain. The asphalt is 8,541 ft long by 100 ft wide, approximately 2,603 × 30.5 m. A slight rise follows the published end and threshold elevations. The displaced thresholds are 800 ft from the north end and 2,033 ft from the south end. [FAA airport diagram](https://aeronav.faa.gov/d-tpp/2612/05416ad.pdf) · [FAA runway dataset](https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/Runways_View/FeatureServer/0) |
| Taxiways and apron | The centerlines, connectors, turning pavement, apron, parking and mown margins were traced from USDA NAIP imagery and cross-checked against the city’s plan. Striping and curves snap to metre cells. Three small stationary aircraft represent occupied apron tie-downs visible in the imagery. [2022 California NAIP imagery](https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer) · [City master plan](https://www.cityofslt.gov/DocumentCenter/View/12389/Airport-Master-Plan-Update-Executive-Summary) |
| Buildings | Fourteen footprints and roof profiles come from the 2010 lidar. The terminal, deck, six southern hangar rows, northern hangars, hillside tower and smaller apron buildings use editable blocks. City photographs informed cladding, glazing and window frames. Door bays, interiors, and individual pieces of hardware are approximations. [Measurements, photographs and roof extraction](airport-buildings.md) |
| Lights and wind indicator | Runway-edge lights, blue taxiway lights and a rotating white/green beacon make the field legible after sunset. A striped wind cone marks the center of the midfield circle. The 2025 city report describes the beacon near the segmented circle east of the runway. Its mast design, exact offset, individual lamp positions and visual range are representative. [City existing facilities, page 8](https://www.cityofslt.gov/DocumentCenter/View/23688/LakeTahoeAirportMasterPlan_DISMND_2025-10-06#page=16) |

The northern pavement end is at approximately **X 6,841.5, Z 19,427.4** and the southern end at **X 6,343.5, Z 21,983.0**. The apron waypoint is **X 6,370, Z 20,870**. A block spans one metre in all three dimensions. The survey origin is 754,000 m east, 4,330,000 m north in UTM zone 10N. The reconstruction combines observations made in different years.

## Rendering and editing

The game generates the airport when a Tahoe chunk intersects its footprint. Existing world edits take precedence over generated cells. The same pavement and roof samples produce the zoomable atlas overlay and a compact distant mesh. Eight-metre land-cover cells classified from NAIP imagery add the surrounding meadow and tree lines. From outside the streamed chunks you see the original survey geometry. Local edits and new structures appear at full detail as you approach.

Use **E** to equip asphalt, line paint, corrugated metal, clear glass, panes and deck plates. Sheet panels and panes align to your facing direction. Runway lights, taxiway lights and beacons can be placed in other worlds as well.

To rebake the installed atlas texture and distant model from the checked-in geometry, run the following from the repository root with Node and Python Pillow installed. The build uses the bundled Tahoe terrain and runs offline.

```sh
node scripts/build-airport-views.mjs
node --test tests/tahoe-airport.test.js
```

To regenerate the intermediate land-cover swatches from the referenced USDA aerial export, run `python3 scripts/build-airport-cover.py` with NumPy and Pillow, then rebake the views.
