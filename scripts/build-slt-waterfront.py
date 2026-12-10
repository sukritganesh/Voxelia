"""Build the editable Keys waterfront from USGS hydrography and a USDA NAIP aerial.

Requires numpy, scipy, rasterio and Pillow. Source downloads are cached outside the
game. Only the derived bank/depth and dock codes are shipped with Voxelia.
"""
import argparse
import gzip
import json
import struct
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
from PIL import Image, ImageDraw
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[1]
WEST, NORTH, WIDTH, HEIGHT = 757850, 4314750, 2450, 2550  # UTM 10N, 1 metre per cell
BBOX = f"{WEST},{NORTH-HEIGHT},{WEST+WIDTH},{NORTH}"
SHAPE = (HEIGHT, WIDTH)
WATER_URL = "https://maps.trpa.org/server/rest/services/DataDownloader_SoilsandHydro/MapServer/29/query"
PHOTO_URL = "https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer/exportImage"
# Orthophoto pixel coordinates run east and south, the same directions as world X and Z.
# Clip the neighborhood along the two marshes. Preserve the existing offshore bathymetry.
NEIGHBORHOOD = [
    (125,710),(730,610),(780,520),(1000,545),(1300,445),(1465,285),
    (1580,255),(1670,324),(1770,235),(1930,170),(2000,190),(2025,320),
    (2000,380),(2060,460),(2120,530),(2110,620),(2090,750),(2195,995),
    (2140,1150),(1990,1390),(1860,1500),(1860,1840),(1870,1930),
    (1940,2210),(1770,2240),(1450,1890),(460,1980),(165,1810),(130,1240),
]
# The older hydrography follows a former dredged pool through the sand spit. The
# 2022 orthophoto shows the current northeast bank and mouth cutting west of it.
EAST_SPIT = [
    (1655,390),(1665,360),(1680,335),(1710,305),(1745,272),(1794,251),
    (1845,226),(1920,205),(2020,211),(2035,320),(2010,380),(2004,401),
    (2017,432),(2040,464),(2090,493),(2130,519),(2110,550),(2095,600),
    (2020,651),(1970,653),(1930,619),(1900,600),(1880,591),(1860,596),
    (1837,611),(1826,618),(1821,611),(1823,582),(1828,572),(1842,561),
    (1802,497),(1780,513),(1702,440),
]
MAIN_ENTRANCE = [(937,856),(936,800),(935,740),(921,694),(904,656),(870,605)]
EAST_ENTRANCE = [(1785,565),(1766,522),(1704,465),(1648,405),(1593,383),(1530,359),(1466,337)]
# Marina walkways and their finger slip rows, measured on NAIP. Point order runs
# from the shore end to the lake end. Slip counts and widths are simplified.
MARINA_ROWS = [
    ((1966,849),(1787,638),0),  # main access spine
    ((1819,679),(1880,626),7), ((1850,716),(1911,662),7),
    ((1879,751),(1920,716),4), ((1939,869),(1890,809),6),
    ((1911,897),(1871,863),4),
    ((1972,995),(2030,1072),7), ((2041,980),(2080,1030),5),
    ((2015,1155),(1974,1110),5), ((1989,1177),(1955,1140),4),
    ((1959,1194),(1928,1160),4), ((1927,1222),(1893,1184),4),
    ((1918,1245),(1882,1205),4), ((1900,1259),(1862,1218),4),
    ((1880,1273),(1843,1238),4), ((1862,1288),(1825,1248),4),
    ((1842,1304),(1805,1266),4),
    ((1673,550),(1674,608),4), ((1720,536),(1735,570),3),
    ((1748,526),(1761,555),3),
]


def cache_file(path, url, params):
    if not path.exists():
        with urlopen(url + "?" + urlencode(params), timeout=120) as response:
            path.write_bytes(response.read())
    return path


def inputs(cache):
    cache.mkdir(parents=True, exist_ok=True)
    water = cache_file(cache / "water.json", WATER_URL, dict(
        f="json", where="1=1", geometry=BBOX, geometryType="esriGeometryEnvelope",
        inSR=32610, outSR=32610, outFields="GNIS_Name,FType",
        maxAllowableOffset=0.75, returnGeometry="true"))
    photo = cache_file(cache / "naip.jpg", PHOTO_URL, dict(
        f="image", bbox=BBOX, bboxSR=32610, imageSR=32610,
        size=f"{WIDTH},{HEIGHT}", format="jpg", bandIds="0,1,2"))
    return json.loads(water.read_text())["features"], np.asarray(Image.open(photo)).astype("int16")


def polygon(points):
    im = Image.new("1", (WIDTH, HEIGHT))
    ImageDraw.Draw(im).polygon(points, fill=1)
    return np.asarray(im)


def line(points, width):
    im = Image.new("1", (WIDTH, HEIGHT))
    ImageDraw.Draw(im).line(points, fill=1, width=width, joint="curve")
    return np.asarray(im)


def hydrography(features):
    # Toggle complete polygon rings, preserving islands as well as the main shore.
    result = np.zeros(SHAPE, dtype=bool)
    for feature in features:
        if feature["attributes"]["FType"] != 390:
            continue
        body = np.zeros(SHAPE, dtype=bool)
        for ring in feature["geometry"]["rings"]:
            pts = np.asarray(ring)
            if (pts[:, 0].max() < WEST or pts[:, 0].min() > WEST + WIDTH or
                    pts[:, 1].max() < NORTH - HEIGHT or pts[:, 1].min() > NORTH):
                continue
            shape = {"type": "Polygon", "coordinates": [ring]}
            body ^= rasterize([(shape, 1)], out_shape=SHAPE,
                              transform=from_origin(WEST, NORTH, 1, 1)).astype(bool)
        result |= body
    return result


def water_and_banks(features):
    wet = hydrography(features)
    spit = polygon(EAST_SPIT)
    # Preserve the navigable cuts into the shallow shelf beyond the survey polygons.
    fairway = line(MAIN_ENTRANCE, 18) | line(EAST_ENTRANCE, 18)
    wet &= ~spit
    wet |= fairway
    # Venice Drive's gated drain provides a hydraulic link, not a boat route.
    wet[1668:1737, 1220:1230] = True
    inside = polygon(NEIGHBORHOOD)
    inland = polygon([(0,786),(630,779),(955,746),(1230,710),(1470,580),
                      (1620,455),(1670,420),(1850,380),(WIDTH,380),
                      (WIDTH,HEIGHT),(0,HEIGHT)])
    from_bank = nd.distance_transform_edt(wet)
    from_water = nd.distance_transform_edt(~wet)
    # Depths are representative. A boat can skim the beach or float in the
    # deeper center of even narrow residential waterways. The lake keeps its sonar bed.
    depth = 1 + (from_bank > 1.5).astype("uint8") + (from_bank > 3.5) + (from_bank > 8)
    depth[fairway] = 4
    ground = np.zeros(SHAPE, dtype="uint8")
    ground[wet & inside] = depth[wet & inside]
    lake = wet & inside & ~inland
    ground[lake] += 4
    # Codes 9..12 approach the natural terrain away from the bank.
    dry = inside & ~wet & ((from_water <= 42) | spit)
    ground[dry] = 12
    ground[dry & (from_water <= 20)] = 11
    ground[dry & (from_water <= 7)] = 10
    ground[dry & ~inland & (from_water <= 9)] = 9
    ground[spit & inside] = 9
    return ground, wet, from_bank


def paint_docks(ground, wet, from_bank, photo):
    # Upper nibble is a structure: floating timber, composite deck or a timber
    # piling. Most of a dock is deck over water, accessible from the dry bank.
    structures = Image.new("L", (WIDTH, HEIGHT))
    brush = ImageDraw.Draw(structures)
    def pier(start, end, width=2, deck=1):
        brush.line([tuple(start), tuple(end)], fill=deck, width=width)
        brush.point(tuple(end), fill=3)
    for start, end, count in MARINA_ROWS:
        start, end = np.array(start), np.array(end)
        vector = end - start
        side = np.array([-vector[1], vector[0]]) / np.linalg.norm(vector)
        pier(start, end, width=3 if count == 0 else 2, deck=2)
        for i in range(count):
            point = start + (i + .6) / count * vector
            for sign in [-1, 1]:
                finger = np.round(point + sign * 5 * side).astype(int)
                if wet[finger[1],finger[0]]:
                    pier(np.round(point).astype(int), finger, deck=2)
    # Tie each floating pier group into its closest bank. Mapped shorelines can
    # differ by several metres from the photograph at a dredged marina.
    dry = ground >= 9
    distance, nearest = nd.distance_transform_edt(~dry, return_indices=True)
    groups, _ = nd.label(np.asarray(structures) > 0)
    for group, section in enumerate(nd.find_objects(groups), start=1):
        iz, ix = section
        member = groups[section] == group
        gaps = np.where(member, distance[section], np.inf)
        v, u = np.unravel_index(np.argmin(gaps), gaps.shape)
        if gaps[v, u] > 0:
            x, z = u + ix.start, v + iz.start
            shore_z, shore_x = nearest[:, z, x]
            brush.line([(x, z), (shore_x, shore_z)], fill=2, width=3)
    # A public fishing pier off the beachfront, from TRPA's mapped pier outline.
    pier((1485,539),(1447,490),width=2)
    pier((1443,491),(1451,486),width=2)

    # Place residential dock representations where the aerial shows bright,
    # low-saturation boat/dock material along the water side of the bank. Limit
    # density by spacing and keep a clear fairway beyond the end of each finger.
    red, green, blue = photo.transpose(2,0,1)
    neutral = ((red>115) & (np.abs(red-green)<25) & (np.abs(red-blue)<32) & wet)
    score = nd.uniform_filter(neutral.astype("float32"),11)
    shore = wet & (from_bank<=1) & (ground>0)
    domain = polygon([(145,1070),(647,1020),(628,816),(795,765),(895,776),
                      (900,833),(970,833),(970,745),(1350,665),(1480,538),
                      (1620,541),(1635,715),(1620,995),(1770,1180),(1800,1410),
                      (1700,1560),(1450,1690),(1150,1700),(890,1715),(400,1680),
                      (215,1650),(125,1440)])
    # Sample every other bank cell and prefer directions toward deeper water.
    yy,xx=np.where((shore & domain)[::2,::2]); yy*=2; xx*=2
    candidates=[]
    for dx,dz in [(0,-1),(1,0),(0,1),(-1,0)]:
        length=7
        tx,tz=xx+dx*length,yy+dz*length
        evidence=score[yy+dz*4,xx+dx*4]
        valid=(from_bank[tz,tx]>4) & (~wet[yy-dz*2,xx-dx*2]) & (evidence>.022)
        for i in np.flatnonzero(valid):
            candidates.append((float(evidence[i])+min(8,from_bank[tz[i],tx[i]])*.012,
                               int(xx[i]),int(yy[i]),dx,dz))
    bins = {}
    for _,x,z,dx,dz in sorted(candidates,reverse=True):
        cell=(x//20,z//20)
        if any((x-x2)**2+(z-z2)**2 < 20**2
               for cx in range(cell[0]-1,cell[0]+2) for cz in range(cell[1]-1,cell[1]+2)
               for x2,z2 in bins.get((cx,cz),[])):
            continue
        end=(x+6*dx,z+6*dz)
        pier((x-2*dx,z-2*dz),end)
        # A short L on alternate landings gives watercraft room to tie up.
        if (x+z)%3:
            pier(end,(end[0]+3*dz,end[1]-3*dx))
        bins.setdefault(cell,[]).append((x,z))
    upper=np.asarray(structures).copy()
    # Moorings land at the bank and float only where the surface is water.
    upper[ground==0]=0
    return upper


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache",type=Path,required=True)
    parser.add_argument("--output",type=Path,default=ROOT/'assets/tahoe/slt-waterfront.vtz')
    args=parser.parse_args()
    features,photo=inputs(args.cache)
    ground,wet,depth=water_and_banks(features)
    upper=paint_docks(ground,wet,depth,photo)
    cells=ground | (upper<<4)
    header=struct.pack("<4siiHH",b"TKW1",WEST-754000,4330000-NORTH,WIDTH,HEIGHT)
    args.output.write_bytes(gzip.compress(header+cells.tobytes(),compresslevel=9,mtime=0))
    print(f"Wrote {args.output.stat().st_size:,} bytes; {np.count_nonzero(upper):,} pier cells")


if __name__=="__main__":
    main()
