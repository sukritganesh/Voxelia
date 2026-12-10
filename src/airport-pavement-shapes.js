// One station/offset pair is a point in metres relative to the north runway end.
// Widths follow the municipal master plan’s inventory, table 2-5 (Caltrans).
// Taxiway A parallels the runway. K and J form the north-end loop; B turns at
// the south end. The diagonal exits on either side of F remain distinct.
export const taxiways = [
  { id: 'A-north', w: 22.9, points: [[48, 91], [796, 90]] },
  { id: 'A-south', w: 18.3, points: [[796, 90], [1194, 90], [1496, 90], [1828, 90], [2572, 90]] },
  { id: 'K', w: 23, points: [[62, 91], [47, 91], [35, 87], [24, 78], [16, 66], [12, 54], [11, 39], [11, 16]] },
  { id: 'J', w: 23, points: [[67, 91], [80, 88], [92, 78], [102, 68], [106, 55], [106, 39], [106, 15]] },
  { id: 'J-south', w: 21, points: [[137, 91], [126, 87], [115, 78], [108, 65], [106, 54]] },
  { id: 'H', w: 22.9, points: [[785, 90], [781, 65], [778, 45], [778, 18]] },
  { id: 'G', w: 15.8, points: [[1200, 90], [1200, 130]] },
  { id: 'F', w: 27.4, points: [[1501, 89], [1501, 143]] },
  { id: 'F-north', w: 22.9, points: [[1499, 77], [1490, 67], [1470, 54], [1447, 42], [1422, 27], [1401, 15]] },
  { id: 'E', w: 22.9, points: [[1500, 77], [1515, 65], [1533, 54], [1555, 41], [1580, 26], [1599, 15]] },
  { id: 'D', w: 12.2, points: [[1838, 90], [1838, 134]] },
  { id: 'B', w: 22.9, points: [[2558, 90], [2571, 88], [2581, 80], [2589, 70], [2592, 56], [2592, 38], [2592, 16]] },
];

export function registerPavementShapes(polygon, line) {
  // Outlines and bends traced from the 2022 NAIP orthophoto. The regional DEM
  // supplies the apron and parking heights, including the uphill side of City Hall.
  const grass = 'GRASS', asphalt = 'ASPHALT', concrete = 'CONCRETE', yellow = 'YELLOW_PAINT';
  polygon([[-76, 48], [-55, 105], [0, 116], [190, 119], [400, 110], [727, 116], [786, 193],
    [827, 246], [870, 251], [1075, 246], [1078, 225], [1398, 222], [1415, 296],
    [1450, 325], [1608, 271], [1650, 237], [1865, 236], [1886, 120], [2320, 122],
    [2550, 111], [2622, 105], [2672, 62], [2683, 5], [2670, -37], [2590, -50],
    [2380, -53], [2090, -65], [1720, -48], [1430, -52], [1070, -40], [780, -51],
    [525, -52], [310, -58], [98, -54], [-65, -51]], grass);

  // Surface polygons for the apron, terminal slab, hangar lanes and public car park.
  polygon([[880, 129], [880, 248], [950, 250], [953, 242], [1015, 243], [1018, 257],
    [1073, 255], [1074, 225], [1465, 225], [1465, 125], [1285, 125], [1152, 123], [1050, 124]], asphalt);
  polygon([[1464, 138], [1464, 224], [1556, 225], [1556, 138]], concrete);
  polygon([[1555, 138], [1555, 226], [1595, 237], [1623, 237], [1623, 224],
    [1864, 223], [1864, 128], [1826, 125], [1663, 124], [1608, 130]], asphalt);
  polygon([[1417, 229], [1413, 268], [1414, 285], [1420, 306], [1431, 316], [1463, 321],
    [1500, 321], [1526, 314], [1576, 293], [1608, 282], [1621, 270], [1619, 244],
    [1606, 241], [1598, 262], [1540, 263], [1473, 264], [1467, 239]], asphalt);
  // Entrance drive ends at the airport parking area and the airport road junction.
  line([[1418, 386], [1420, 357], [1423, 326], [1424, 309], [1430, 291], [1430, 270], [1422, 248], [1419, 222]], 7, asphalt);
  line([[1440, 308], [1494, 307], [1518, 301], [1557, 285], [1599, 268], [1604, 244]], 5.5, asphalt);
  for (let station = 1442; station <= 1502; station += 4) {
    line([[station, 312], [station + 1, 317]], 0.8, 'WHITE_PAINT');
    line([[station, 287], [station + 1, 292]], 0.8, 'WHITE_PAINT');
  }

  for (const taxiway of taxiways) line(taxiway.points, taxiway.w, asphalt);

  // Flared intersection pavement seen around the larger turnoffs. The bridge
  // between the two high-speed exits is asphalt only on the taxiway side.
  for (const points of [
    [[764, 15], [771, 28], [771, 46], [785, 50], [789, 32], [803, 15]],
    [[764, 81], [773, 73], [776, 56], [788, 56], [792, 73], [805, 81]],
    [[1178, 123], [1186, 116], [1188, 99], [1211, 99], [1214, 116], [1222, 123]],
    [[1440, 82], [1458, 74], [1480, 59], [1501, 60], [1518, 59], [1539, 72], [1557, 82]],
    [[1468, 137], [1484, 132], [1483, 103], [1455, 96], [1535, 96], [1517, 106], [1517, 128], [1533, 137]],
    [[1817, 128], [1828, 119], [1829, 99], [1846, 99], [1847, 117], [1860, 128]],
    [[2570, 80], [2583, 75], [2599, 62], [2603, 85], [2601, 96], [2585, 100]],
  ]) polygon(points, asphalt);

  // A one-block painted stripe keeps narrow markings legible on a diagonal grid.
  for (const taxiway of taxiways) line(taxiway.points, 1.05, yellow);
  line([[1200, 137], [1195, 152], [1183, 159], [906, 159], [894, 166], [891, 183], [896, 197], [906, 201], [1070, 201]], 1.0, yellow);
  line([[1200, 137], [1210, 147], [1216, 157], [1440, 157], [1468, 161]], 1.0, yellow);
  line([[1498, 141], [1487, 146], [1474, 152], [1465, 161]], 1.1, yellow);
  line([[1499, 146], [1510, 153], [1522, 160], [1547, 161]], 1.1, yellow);
  for (const station of [1110, 1137, 1173, 1240, 1263, 1349, 1370]) {
    line([[station, 137], [station, 150]], 0.9, yellow);
    line([[station - 3, 137], [station + 3, 137]], 0.9, yellow);
  }
}
