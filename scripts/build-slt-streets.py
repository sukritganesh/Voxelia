#!/usr/bin/env python3
"""Build the offline city street network from TRPA public road centerlines.

Usage: python3 scripts/build-slt-streets.py [--cache /tmp/voxelia-slt-roads]
The source geometry is clipped to the municipal boundary before rectification.
Both services return EPSG:32610 coordinates, the Tahoe game's metre grid.
"""
import argparse
import gzip
import json
import math
import struct
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://maps.trpa.org/server/rest/services/'
CITY = BASE + 'Boundaries/MapServer/2'
STREETS = BASE + 'DataDownloader_Transportation/MapServer/2'
# Lane widths and striping are representative gameplay cross sections.
HIGHWAYS = {'US ROUTE 50', 'US HWY 50', 'STATE ROUTE 89'}
ARTERIALS = {'PIONEER TR', 'LAKE TAHOE BLVD', 'SKI RUN BLVD', 'AL TAHOE BLVD', 'LAKE PKWY'}
COLLECTORS = {'TAHOE KEYS BLVD', 'JOHNSON BLVD', 'VENICE DR', 'TAHOE ISLAND DR',
              'ALA WAI BLVD', 'SUSIE LN', 'SIERRA BLVD', 'TAHOE MTN RD', 'GLENWOOD WAY',
              'NEEDLE PEAK RD', 'KELLER RD', 'HEAVENLY VILLAGE WAY', 'PARK AVE'}
NAMES = {'US ROUTE 50': 'US 50', 'US HWY 50': 'US 50', 'STATE ROUTE 89': 'State Route 89'}


def query(layer, **params):
    url = layer + '/query?' + urlencode(dict(f='json', **params))
    with urlopen(url, timeout=60) as response:
        data = json.load(response)
    if 'error' in data:
        raise ValueError(f'ArcGIS query failed: {data["error"]}')
    return data


def load_sources(cache):
    cache.mkdir(exist_ok=True, parents=True)
    boundary = cache / 'boundary.json'
    roads = cache / 'streets.json'
    if not boundary.exists():
        data = query(CITY, where='1=1', returnGeometry='true', outFields='OBJECTID',
                     outSR=32610, geometryPrecision=2)
        boundary.write_text(json.dumps(data))
    rings = [ring for feature in json.loads(boundary.read_text())['features']
             for ring in feature['geometry']['rings']]
    if not roads.exists():
        xs, ys = zip(*(p for ring in rings for p in ring))
        bounds = ','.join(map(str, [min(xs), min(ys), max(xs), max(ys)]))
        rows = []
        while True:
            page = query(STREETS, where='1=1', geometry=bounds,
                         geometryType='esriGeometryEnvelope', inSR=32610, outSR=32610,
                         outFields='OBJECTID,NAME,MAINT_JURISDICTION', orderByFields='OBJECTID',
                         returnGeometry='true', geometryPrecision=2,
                         resultOffset=len(rows), resultRecordCount=1000)
            if not page['features']:
                break
            rows.extend(page['features'])
            if not page.get('exceededTransferLimit'):
                break
        roads.write_text(json.dumps(rows))
    return rings, json.loads(roads.read_text())


def world(point):
    return point[0] - 754000, 4330000 - point[1]


class Boundary:
    def __init__(self, rings):
        self.strips = defaultdict(list)
        for ring in rings:
            pts = list(map(world, ring))
            for p, q in zip(pts, pts[1:] + pts[:1]):
                if p == q:
                    continue
                for strip in range(math.floor(min(p[1], q[1]) / 128),
                                   math.floor(max(p[1], q[1]) / 128) + 1):
                    self.strips[strip].append((p, q))

    def inside(self, x, z):
        inside = False
        for (x1,z1),(x2,z2) in self.strips[math.floor(z / 128)]:
            if (z1 > z) != (z2 > z) and x < (x2-x1)*(z-z1)/(z2-z1)+x1:
                inside = not inside
        return inside

    def clip(self, path):
        # Preserve roads with both endpoints outside that cross the city line.
        part = []
        for a,b in zip(path,path[1:]):
            dx = b[0]-a[0]
            dz = b[1]-a[1]
            if dx == 0 and dz == 0:
                continue
            cuts = {0.0, 1.0}
            for strip in range(math.floor(min(a[1],b[1])/128),
                               math.floor(max(a[1],b[1])/128)+1):
                for (x,z),(x1,z1) in self.strips[strip]:
                    ex, ez = x1-x, z1-z
                    det = dx*ez-dz*ex
                    if abs(det) < 1e-10:
                        continue
                    t = ((x-a[0])*ez-(z-a[1])*ex)/det
                    u = ((x-a[0])*dz-(z-a[1])*dx)/det
                    if 0 < t < 1 and 0 <= u <= 1:
                        cuts.add(t)
            cuts = sorted(cuts)
            for t0,t1 in zip(cuts,cuts[1:]):
                mid = (t0+t1)/2
                if self.inside(a[0]+mid*dx,a[1]+mid*dz):
                    if not part:
                        part.append((a[0]+t0*dx,a[1]+t0*dz))
                    part.append((a[0]+t1*dx,a[1]+t1*dz))
                elif part:
                    yield part
                    part = []
        if part:
            yield part


def simplify(path, tolerance=2.75):
    if len(path) < 3:
        return path
    ax, az = path[0]
    dx, dz = path[-1][0]-ax, path[-1][1]-az
    length2 = dx*dx + dz*dz
    furthest = tolerance * tolerance
    pivot = None
    for i,(x,z) in enumerate(path[1:-1], 1):
        t = min(1,max(0,((x-ax)*dx+(z-az)*dz)/length2)) if length2 else 0
        error = (x-ax-t*dx)**2 + (z-az-t*dz)**2
        if error > furthest:
            furthest, pivot = error, i
    return [path[0],path[-1]] if pivot is None else simplify(path[:pivot+1], tolerance)[:-1] + simplify(path[pivot:], tolerance)


def compact(points):
    result = []
    for point in points:
        if result and result[-1] == point:
            continue
        if len(result) >= 2 and any(
            result[-2][axis] == result[-1][axis] == point[axis] for axis in (0, 1)
        ):
            result.pop()
        if not result or result[-1] != point:
            result.append(point)
    return result


class Waterfront:
    def __init__(self, path):
        data = gzip.decompress(path.read_bytes())
        magic, self.x, self.z, self.width, self.height = struct.unpack_from('<4siiHH', data)
        self.cells = data[16:]
        if magic != b'TKW1' or len(self.cells) != self.width * self.height:
            raise ValueError('Invalid Keys waterfront survey')

    def near(self, point):
        x, z = point
        return self.x <= x < self.x + self.width and self.z <= z < self.z + self.height

    def wet(self, x, z):
        if not self.near((x, z)) or (5058 <= x <= 5092 and 16936 <= z <= 16946):
            return 0
        cell = self.cells[(z - self.z) * self.width + x - self.x]
        return int(0 < cell & 15 <= 8)

    @lru_cache(maxsize=16384)
    def crossings(self, a, b, half):
        # Include both carriageway edges so a driver's lane stays on the bank.
        (x, z), (xx, zz) = a, b
        total = 0
        if z == zz:
            for u in range(min(x, xx), max(x, xx) + 1):
                total += 5 * self.wet(u, z) + self.wet(u, z - half) + self.wet(u, z + half)
        else:
            for v in range(min(z, zz), max(z, zz) + 1):
                total += 5 * self.wet(x, v) + self.wet(x - half, v) + self.wet(x + half, v)
        return total


class Buildings:
    """Price a route against surveyed footprint wings before rectifying the street."""

    def __init__(self, path):
        data = gzip.decompress(path.read_bytes())
        if data[:4] != b'SLB1':
            raise ValueError('Invalid town building survey')
        (count,) = struct.unpack_from('<I', data, 4)
        self.tiles = defaultdict(list)
        pos = 8
        for i in range(count):
            x, z, w, d, _, _, n = struct.unpack_from('<hhHHBBH', data, pos)
            pos += 12
            rects = [struct.unpack_from('<4H', data, pos + 8 * k) for k in range(n)]
            pos += n * 8
            if not rects:
                rects = [(0, 0, w, d)]
            area = sum((c - a) * (e - b) for a, b, c, e in rects)
            for j, (a, b, c, e) in enumerate(rects):
                r = (x + a, z + b, x + c, z + e, area, i, j)
                for u in range(r[0] // 64, (r[2] - 1) // 64 + 1):
                    for v in range(r[1] // 64, (r[3] - 1) // 64 + 1):
                        self.tiles[u, v].append(r)

    @lru_cache(maxsize=32768)
    def loss(self, a, b, radius):
        x0, z0 = min(a[0], b[0]) - radius, min(a[1], b[1]) - radius
        x1, z1 = max(a[0], b[0]) + radius + 1, max(a[1], b[1]) + radius + 1
        seen = set()
        total = 0
        for u in range(x0 // 64, (x1 - 1) // 64 + 1):
            for v in range(z0 // 64, (z1 - 1) // 64 + 1):
                for r in self.tiles.get((u, v), ()):
                    if r in seen:
                        continue
                    seen.add(r)
                    x, z, xx, zz, area, _, _ = r
                    w, d = min(xx, x1) - max(x, x0), min(zz, z1) - max(z, z0)
                    if w > 0 and d > 0:
                        total += w * d / area
        # The paved bay southwest of US 50 and Ski Run is a public map
        # arrival point. Keep the carriageway and shoulder out of its stalls.
        if x0 < 9654 and x1 > 9649 and z0 < 14561 and z1 > 14552:
            total += 1000
        return total


def routes(a, b, deviation):
    x, z = a
    dx, dz = b[0] - x, b[1] - z
    if not dx or not dz:
        yield [a, b], 0
        return
    chord = math.hypot(dx, dz)
    height = abs(dx * dz) / chord
    # A direct elbow, or a single jog along the dominant heading, is usually
    # enough for a block. Longer diagonals still have a bounded survey error.
    # Extra candidates near canals give the router a dry option on narrow spits.
    excess = max(1, math.ceil(height / (2 * deviation)))
    for steps in sorted(
        {excess, math.ceil(height / 32), math.ceil(height / 20), math.ceil(height / 11)}
    ):
        for start_horizontal in (abs(dx) >= abs(dz), abs(dx) < abs(dz)):
            for phase in (0, 0.5, 1, 0.25, 0.75):
                offset = height * max(phase, 1 - phase) / steps
                if offset > deviation + 0.5:
                    continue
                points = [a]
                for k in range(steps):
                    if start_horizontal:
                        u = x + round(dx * (k + phase) / steps)
                        points.extend(
                            [(u, z + round(dz * k / steps)), (u, z + round(dz * (k + 1) / steps))]
                        )
                    else:
                        v = z + round(dz * (k + phase) / steps)
                        points.extend(
                            [(x + round(dx * k / steps), v), (x + round(dx * (k + 1) / steps), v)]
                        )
                yield compact([*points, b]), offset


def axial(path, style, water, buildings):
    near_water = any(map(water.near, path))
    # Bank geometry needs a finer set of anchors than an inland road curve.
    vertices = [
        (round(x / 2) * 2, round(z / 2) * 2) for x, z in simplify(path, 4 if near_water else 7)
    ]
    out = []
    half = (3, 4, 5, 8)[style]
    deviation = (32, 40, 60, 65)[style]
    for a, b in zip(vertices, vertices[1:]):
        if a == b:
            continue
        best_cost = math.inf
        best = None
        for route, error in routes(a, b, deviation):
            joined = compact(out[-2:] + route)
            bends = len(joined) - 2
            cost = bends * 6 + error * 0.08
            if cost >= best_cost:
                continue
            cost += 120 * sum(
                buildings.loss(p, q, half + (1 if style < 2 else 2))
                for p, q in zip(route, route[1:])
            )
            if near_water:
                cost += 300 * sum(water.crossings(p, q, half) for p, q in zip(route, route[1:]))
            if cost < best_cost:
                best, best_cost = route, cost
        out = compact(out + best)
    return out


def build(rings, rows, water, buildings):
    boundary = Boundary(rings)
    names = []
    paths = []
    junctions = defaultdict(set)
    for row in sorted(rows, key=lambda r: r['attributes']['OBJECTID']):
        road = row['attributes']['NAME'] or ''
        if road in ('', 'NO NAME'):
            continue
        label = NAMES.get(road, road.title())
        style = (
            3 if road in HIGHWAYS else 2 if road in ARTERIALS else 1 if road in COLLECTORS else 0
        )
        for p in row['geometry']['paths']:
            for clipped in boundary.clip(list(map(world, p))):
                # The centerline survey extends this cul-de-sac into a canal.
                # The 2022 aerial places the asphalt end at the bank to its east.
                if road == 'EL CAPITAN WAY' and math.dist(clipped[0], (5391, 17051)) < 3:
                    clipped = [(5412, 17044)] + [p for p in clipped if p[0] > 5415]
                # The Venice weir is the sole mapped road bridge across these
                # lagoons. Hold a straight approach on both sides of its deck.
                if road == 'VENICE DR' and any(
                    5060 < x < 5080 and 16936 < z < 16946 for x, z in clipped
                ):
                    if clipped[0][0] > clipped[-1][0]:
                        clipped.reverse()
                    west = [p for p in clipped if p[0] < 5037] + [(5048, 16941)]
                    east = [(5100, 16941)] + [p for p in clipped if p[0] > 5110]
                    # Pins are odd metre rows, independent of junction quantization.
                    left, right = (
                        axial(west, style, water, buildings),
                        axial(east, style, water, buildings),
                    )
                    left_z, right_z = left[-1][1], right[0][1]
                    for i in range(len(left) - 1, -1, -1):
                        if left[i][1] != left_z:
                            break
                        left[i] = (left[i][0], 16941)
                    for i in range(len(right)):
                        if right[i][1] != right_z:
                            break
                        right[i] = (right[i][0], 16941)
                    track = compact(left + right)
                else:
                    track = axial(clipped, style, water, buildings)
                if len(track) < 2:
                    continue
                if label not in names:
                    names.append(label)
                name = names.index(label)
                # Store the first axis and signed segment lengths; alternating
                # axes are guaranteed after coalescing consecutive collinear legs.
                axis = 0 if track[0][1] == track[1][1] else 1
                lengths = []
                for a,b in zip(track,track[1:]):
                    if (a[0] == b[0]) == (a[1] == b[1]):
                        raise ValueError('non-cardinal street segment')
                    lengths.append(b[0]-a[0] if a[1] == b[1] else b[1]-a[1])
                paths.append([name,style,*track[0],axis,*lengths])
                for end in (track[0],track[-1]):
                    junctions[end].add((name,style))
    crossings = [list(p) for p,roads in sorted(junctions.items())
                 if len(roads)>1 and max(s for _,s in roads)>=2]
    return {'version':1,'names':names,'paths':paths,'crossings':crossings}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,default=Path('/tmp/voxelia-slt-roads'))
    args = parser.parse_args()
    water = Waterfront(ROOT / 'assets/tahoe/slt-waterfront.vtz')
    buildings = Buildings(ROOT / 'assets/tahoe/south-buildings.vtz')
    catalog = build(*load_sources(args.cache), water, buildings)
    asset = ROOT / 'assets/tahoe/slt-streets.vtz'
    asset.write_bytes(gzip.compress(json.dumps(catalog,separators=(',',':')).encode(),mtime=0))
    print(f"{len(catalog['names'])} streets, {len(catalog['paths'])} paths, "
          f"{len(catalog['crossings'])} arterial junctions, {asset.stat().st_size} bytes.")
