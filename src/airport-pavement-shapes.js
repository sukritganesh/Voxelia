// One station/offset pair is a point in metres relative to the north runway end.
// Widths follow the municipal master plan’s inventory, table 2-5 (Caltrans).
// Taxiway A parallels the runway. K and J form the north-end loop; B turns at
// the south end. The diagonal exits on either side of F remain distinct.
export const taxiways = [
  { id: 'A-north', w: 22.9, points: [[48, 90], [796, 90]] },
  { id: 'A-south', w: 18.3, points: [[796, 90], [2572, 90]] },
  { id: 'K', w: 23, points: [[62, 90], [47, 90], [35, 87], [24, 78], [16, 66], [12, 54], [11, 39], [11, 16]] },
  { id: 'J', w: 23, points: [[67, 90], [80, 88], [92, 78], [102, 68], [106, 55], [106, 39], [106, 15]] },
  { id: 'J-south', w: 21, points: [[137, 90], [126, 87], [115, 78], [108, 65], [106, 54]] },
  { id: 'H', w: 22.9, points: [[778, 90], [778, 15]] },
  { id: 'G', w: 15.8, points: [[1200, 90], [1200, 138]] },
  { id: 'F', w: 27.4, points: [[1501, 90], [1501, 146]] },
  { id: 'F-north', w: 22.9, points: [[1501, 90], [1499, 77], [1490, 67], [1470, 54], [1447, 42], [1422, 27], [1401, 15]] },
  { id: 'E', w: 22.9, points: [[1501, 90], [1500, 77], [1515, 65], [1533, 54], [1555, 41], [1580, 26], [1599, 15]] },
  { id: 'D', w: 12.2, points: [[1838, 90], [1838, 134]] },
  { id: 'B', w: 22.9, points: [[2558, 90], [2571, 88], [2581, 80], [2589, 70], [2592, 56], [2592, 38], [2592, 16]] },
];

export function registerPavementShapes(polygon, line) {
  // Keep the mapped meadow perimeter irregular. Inside it, square off the long
  // paved edges so blocks and buildings meet cleanly on the same level.
  const grass = 'GRASS', asphalt = 'ASPHALT', concrete = 'CONCRETE', yellow = 'YELLOW_PAINT';
  polygon([[-76, 48], [-55, 105], [0, 116], [190, 119], [400, 110], [727, 116], [786, 193],
    [827, 246], [870, 251], [1075, 246], [1078, 225], [1398, 222], [1415, 296],
    [1450, 325], [1608, 271], [1650, 237], [1865, 236], [1886, 120], [2320, 122],
    [2550, 111], [2622, 105], [2672, 62], [2683, 5], [2670, -37], [2590, -50],
    [2380, -53], [2090, -65], [1720, -48], [1430, -52], [1070, -40], [780, -51],
    [525, -52], [310, -58], [98, -54], [-65, -51]], grass);

  // North apron, terminal slab and southern hangar lanes share flush edges.
  polygon([[880, 125], [880, 250], [954, 250], [954, 243], [1018, 243], [1018, 257],
    [1074, 257], [1074, 225], [1464, 225], [1464, 125]], asphalt);
  polygon([[1464, 138], [1464, 225], [1556, 225], [1556, 138]], concrete);
  polygon([[1556, 138], [1556, 225], [1596, 225], [1596, 237], [1624, 237],
    [1624, 225], [1864, 225], [1864, 125], [1624, 125], [1624, 138]], asphalt);
  // The public lot wraps around the terminal's west face.
  polygon([[1416, 225], [1416, 307], [1430, 321], [1510, 321], [1510, 308],
    [1564, 308], [1564, 286], [1608, 286], [1620, 274], [1620, 240], [1605, 240], [1605, 264],
    [1472, 264], [1472, 240], [1464, 240], [1464, 225]], asphalt);
  line([[1422, 386], [1422, 308], [1430, 300], [1430, 264], [1422, 256], [1422, 225]], 7, asphalt);

  // Paint crosses the centers of cells. A one-block stripe otherwise straddles
  // two rows of blocks when its geometric center is an integer grid line.
  function stripe(points, material = yellow) {
    line(points.map(([s, w]) => [s + 0.5, w + 0.5]), 1, material);
  }
  for (let station = 1442; station <= 1502; station += 4) {
    stripe([[station, 312], [station, 317]], 'WHITE_PAINT');
    stripe([[station, 287], [station, 292]], 'WHITE_PAINT');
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

  for (const taxiway of taxiways) stripe(taxiway.points);
  stripe([[1200, 138], [1196, 151], [1184, 159], [906, 159], [894, 166],
    [891, 178], [891, 188], [897, 198], [906, 201], [1070, 201]]);
  stripe([[1200, 138], [1210, 150], [1216, 158], [1440, 158], [1468, 162]]);
  stripe([[1501, 146], [1487, 146], [1474, 153], [1465, 162]]);
  stripe([[1501, 146], [1510, 154], [1522, 162], [1547, 162]]);
  for (const station of [1110, 1137, 1173, 1240, 1263, 1349, 1370]) {
    stripe([[station, 137], [station, 150]]);
    stripe([[station - 3, 137], [station + 3, 137]]);
  }
}
