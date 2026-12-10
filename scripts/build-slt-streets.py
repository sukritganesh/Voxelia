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
from collections import defaultdict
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


def axial(path):
    # Shared survey junctions snap identically. Centred orthogonal jogs follow
    # diagonal corridors without routing a long elbow across neighboring lots.
    out = []
    def add(x,z):
        pt = (round(x), round(z))
        if out and pt == out[-1]:
            return
        if len(out) > 1 and ((out[-2][0] == pt[0] == out[-1][0]) or
                            (out[-2][1] == pt[1] == out[-1][1])):
            out.pop()
        if not out or pt != out[-1]:
            out.append(pt)
    path = [(round(x/2)*2,round(z/2)*2) for x,z in simplify(path)]
    add(*path[0])
    for (x,z),(x1,z1) in zip(path,path[1:]):
        dx, dz = x1-x, z1-z
        steps = max(1, math.ceil(min(abs(dx), abs(dz))/12))
        prev = (x,z)
        for i in range(1,steps+1):
            nx, nz = round(x+dx*i/steps), round(z+dz*i/steps)
            px, pz = prev
            if abs(dx) >= abs(dz):
                mx = round((px+nx)/2)
                add(mx,pz)
                add(mx,nz)
            else:
                mz = round((pz+nz)/2)
                add(px,mz)
                add(nx,mz)
            add(nx,nz)
            prev = (nx,nz)
    return out


def build(rings, rows):
    boundary = Boundary(rings)
    names = []
    paths = []
    junctions = defaultdict(set)
    for row in sorted(rows,key=lambda r:r['attributes']['OBJECTID']):
        road = row['attributes']['NAME'] or ''
        if road in ('', 'NO NAME'):
            continue
        label = NAMES.get(road,road.title())
        style = 3 if road in HIGHWAYS else 2 if road in ARTERIALS else 1 if road in COLLECTORS else 0
        for p in row['geometry']['paths']:
            for clipped in boundary.clip(list(map(world,p))):
                track = axial(clipped)
                # Align the Venice Drive weir to its surveyed crossing. The
                # source centreline follows the same bridge on a slight diagonal.
                if road == 'VENICE DR':
                    track = [(5099 if x == 5096 and 16936 <= z <= 16944 else x,
                              16941 if z == 16944 and 5040 <= x <= 5098 else z) for x,z in track]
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
    catalog = build(*load_sources(args.cache))
    asset = ROOT / 'assets/tahoe/slt-streets.vtz'
    asset.write_bytes(gzip.compress(json.dumps(catalog,separators=(',',':')).encode(),mtime=0))
    print(f"{len(catalog['names'])} streets, {len(catalog['paths'])} paths, "
          f"{len(catalog['crossings'])} arterial junctions, {asset.stat().st_size} bytes.")
