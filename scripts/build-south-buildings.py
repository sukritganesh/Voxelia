"""Build the offline South Lake Tahoe architecture pack. Run with Python 3, NumPy,
and rasterio: python3 scripts/build-south-buildings.py /path/to/cache

The ORNL/FEMA September 2026 footprint service (CC BY 4.0) supplies location,
dimensions and occupancy. The bundled geometry is a metrically simplified,
cardinal version. The US Census incorporated-place polygon clips the town.
2010 Tahoe lidar supplies plausible roof heights within the original footprint.
Windows, finishes, entrances, roof types, and interior floors are game designs.
All network access is confined to this authoring tool; keep the cache to replay
the same source snapshot. Only non-personal building attributes are requested.
"""

import argparse
import gzip
import itertools
import json
import math
import struct
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
import rasterio
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[1]
FOOTPRINTS = (
    "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/"
    "USA_Structures_View/FeatureServer/0/query"
)
BOUNDARY = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/"
    "Places_CouSub_ConCity_SubMCD/MapServer/4/query"
)
LIDAR = "https://opentopography.s3.sdsc.edu/raster/TAHOE"
TILES = ["38119H81", "38119H82", "38119H83", "38119H84", "38120H12", "38120H14"]
WEST, SOUTH, EAST, NORTH = 758050, 4307900, 766110, 4317270
ORIGIN_X, ORIGIN_N = 754000, 4330000
# These numbers are the on-disk occupancy IDs, in model order.
HOUSE, TRAILER, APARTMENT, LODGE, SHOP, WORKSHOP, SCHOOL, CIVIC, CHURCH, SHED = range(
    10
)


def cached_query(file, url, params, key):
    if not file.exists():
        with urlopen(
            url + "?" + urlencode({"f": "json", **params}), timeout=100
        ) as response:
            result = json.load(response)
        if key not in result:
            raise ValueError(f"GIS query did not return {key}: {result.get('error')}")
        file.write_text(json.dumps(result))
    return json.loads(file.read_text())[key]


def footprint_pages(cache):
    ids = sorted(
        cached_query(
            cache / "object-ids.json",
            FOOTPRINTS,
            {
                "where": "1=1",
                "geometryType": "esriGeometryEnvelope",
                "inSR": 32610,
                "geometry": f"{WEST},{SOUTH},{EAST},{NORTH}",
                "returnIdsOnly": "true",
            },
            "objectIds",
        )
    )

    def get_page(i):
        subset = ids[i : i + 100]
        rows = cached_query(
            cache / f"roofs-{i // 100:04}.json",
            FOOTPRINTS,
            {
                "objectIds": ",".join(map(str, subset)),
                "outSR": 32610,
                "geometryPrecision": 1,
                "outFields": "OBJECTID,OCC_CLS,PRIM_OCC,HEIGHT,SQMETERS,OUTBLDG",
            },
            "features",
        )
        if {r["attributes"]["OBJECTID"] for r in rows} != set(subset):
            raise ValueError(
                "Missing or changed building IDs; refresh the source snapshot."
            )
        return rows

    with ThreadPoolExecutor(max_workers=4) as pool:
        return [
            row for page in pool.map(get_page, range(0, len(ids), 100)) for row in page
        ]


def heights_grid(cache):
    """Mosaic highest-hit and bare-earth overviews onto a common two-metre grid.
    Store decimetres relative to 1300 m. Overlap of quadrangle boxes is nodata."""

    def tile(q):
        tile_id, product = q
        prefix = "he" if product == "be" else "hh"
        path = cache / f"{prefix}_{tile_id}.npz"
        if not path.exists():
            url = f"{LIDAR}/TAHOE_{product}/{prefix}_{tile_id}.img"
            with (
                rasterio.Env(
                    GDAL_DISABLE_READDIR_ON_OPEN="TRUE",
                    CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".img,.rrd",
                    GDAL_HTTP_TIMEOUT=90,
                ),
                rasterio.open("/vsicurl/" + url) as ds,
            ):
                left = max(WEST, math.ceil(ds.bounds.left / 2) * 2)
                right = min(EAST, math.floor(ds.bounds.right / 2) * 2)
                bottom = max(SOUTH, math.ceil(ds.bounds.bottom / 2) * 2)
                top = min(NORTH, math.floor(ds.bounds.top / 2) * 2)
                raw = ds.read(
                    1,
                    window=from_bounds(left, bottom, right, top, ds.transform),
                    out_shape=((top - bottom) // 2, (right - left) // 2),
                )
            good = (raw > 1300) & (raw < 3000)
            data = np.zeros(raw.shape, dtype="i2")
            data[good] = np.rint((raw[good] - 1300) * 10).astype("i2")
            np.savez_compressed(path, x=left, y=top, data=data)
        return path

    grids = [
        np.zeros(((NORTH - SOUTH) // 2, (EAST - WEST) // 2), dtype="i2")
        for _ in range(2)
    ]
    jobs = [(t, p) for t in TILES for p in ["be", "hh"]]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for (_, product), path in zip(jobs, pool.map(tile, jobs)):
            with np.load(path) as file:
                x = (int(file["x"]) - WEST) // 2
                y = (NORTH - int(file["y"])) // 2
                data = file["data"]
                dest = grids[product == "hh"][y : y + len(data), x : x + data.shape[1]]
                np.copyto(dest, data, where=data > 0)
    be, hh = grids
    return np.where((be > 0) & (hh >= be), hh - be, 0)


def classify(attrs):
    detail, use = attrs["PRIM_OCC"], attrs["OCC_CLS"]
    if detail == "Manufactured Home":
        return TRAILER
    if detail == "Temporary Lodging":
        return LODGE
    if detail == "Multi - Family Dwelling":
        return APARTMENT
    if use == "Education":
        return SCHOOL
    if use == "Assembly":
        return CHURCH
    if use == "Government" or detail in ("Hospital", "Nursing Home"):
        return CIVIC
    if use in ("Industrial", "Utility and Misc") or detail in (
        "Marine",
        "Wholesale Trade",
        "Parking",
    ):
        return WORKSHOP
    if use == "Commercial":
        return SHOP
    return SHED if attrs["SQMETERS"] < 48 else HOUSE


def edges_at(rings, z):
    """Even/odd crossings preserve interior rings (courts) and disjoint wings."""
    intersections = []
    for ring in rings:
        for (ax, az), (bx, bz) in itertools.pairwise(ring):
            if (az > z) != (bz > z):
                intersections.append(ax + (bx - ax) * (z - az) / (bz - az))
    intersections.sort()
    return list(zip(intersections[::2], intersections[1::2]))


def envelope(rings):
    xs, zs = zip(*(p for ring in rings for p in ring))
    return min(xs), min(zs), max(xs), max(zs)


def center(rings):
    area = x = z = 0
    for ring in rings:
        for (ax, az), (bx, bz) in itertools.pairwise(ring):
            cross = ax * bz - bx * az
            area += cross
            x += (ax + bx) * cross
            z += (az + bz) * cross
    if not area:
        return rings[0][0]
    return x / (3 * area), z / (3 * area)


def measured_height(grid, original, kind):
    _x0, z0, _x1, z1 = envelope(original)
    # Restrict storage and multiplication to the data window. Discard the outer
    # metre of a roof to reduce half-pixel ground returns along the eaves.
    samples = []
    for z in range(math.ceil((z0 + 1) / 2) * 2, math.ceil(z1), 2):
        iy = (NORTH - ORIGIN_N + z) // 2
        if iy < 0 or iy >= grid.shape[0]:
            continue
        for a, b in edges_at(original, z):
            ix0 = max(0, math.ceil((a + ORIGIN_X - WEST + 1) / 2))
            ix1 = min(grid.shape[1], math.floor((b + ORIGIN_X - WEST - 1) / 2) + 1)
            if ix1 > ix0:
                samples.extend(grid[iy, ix0:ix1])
    if len(samples) < 4:
        return 0
    values = np.array(samples)
    # Highest-hit elevations include trees; reject implausible ranges and
    # old ground-level returns rather than treating a later building as flat.
    ceiling = (17, 10, 22, 48, 26, 24, 27, 45, 25, 15)[kind]
    use = values[(values >= 26) & (values <= 10 * ceiling)]
    if len(use) < max(4, len(values) * 0.52):
        return 0
    return round(float(np.median(use)) / 10)


def blockify(rings, area, cx, cz):
    x0, z0, x1, z1 = envelope(rings)
    # Snap a freestanding building to its dominant eave axis about its centroid.
    # For large complexes, retain the wing/courtyard positions on a metre grid.
    if area < 1100 and max(x1 - x0, z1 - z0) < 60:
        sine = cosine = 0
        for ring in rings:
            for (x, z), (xx, zz) in itertools.pairwise(ring):
                dx, dz = xx - x, zz - z
                a = 4 * math.atan2(dz, dx)
                weight = dx * dx + dz * dz
                sine += math.sin(a) * weight
                cosine += math.cos(a) * weight
        a = -math.atan2(sine, cosine) / 4
        c, s = math.cos(a), math.sin(a)
        rings = [
            [
                (cx + c * (x - cx) - s * (z - cz), cz + s * (x - cx) + c * (z - cz))
                for x, z in ring
            ]
            for ring in rings
        ]
        x0, z0, x1, z1 = envelope(rings)
    if area >= 0.89 * (x1 - x0) * (z1 - z0):
        return [
            (
                round(x0),
                round(z0),
                max(round(x0) + 2, round(x1)),
                max(round(z0) + 2, round(z1)),
            )
        ]
    # Merge two- or three-metre scan bands with identical occupied spans.
    # Every output part is cardinal. Each span retains hollow courts and gaps.
    step = 2 if area < 1100 else 3
    left, north = round(x0), round(z0)
    east, south = max(left + 2, round(x1)), max(north + 2, round(z1))
    complete = []
    active = {}
    for z in range(north, south, step):
        end = min(z + step, south)
        current = {}
        for a, b in edges_at(rings, (z + end) / 2):
            ax = max(left, left + round((a - left) / step) * step)
            bx = min(east, left + round((b - left) / step) * step)
            if bx <= ax:
                continue
            key = (ax, bx)
            prev = active.pop(key, None)
            current[key] = (ax, prev[1] if prev else z, bx, end)
        complete.extend(active.values())
        active = current
    complete.extend(active.values())
    return complete


def build(cache):
    city = cached_query(
        cache / "census-city.json",
        BOUNDARY,
        {
            "where": "GEOID='0673108'",
            "outFields": "GEOID",
            "outSR": 32610,
            "returnGeometry": "true",
        },
        "features",
    )[0]["geometry"]["rings"]
    city = [[(x - ORIGIN_X, ORIGIN_N - n) for x, n in ring] for ring in city]
    grid = heights_grid(cache)
    rows = []
    kinds = Counter()
    measured = 0
    for f in footprint_pages(cache):
        attrs = f["attributes"]
        rings = [
            [(x - ORIGIN_X, ORIGIN_N - n) for x, n in ring]
            for ring in f["geometry"]["rings"]
        ]
        cx, cz = center(rings)
        if not any(a <= cx < b for a, b in edges_at(city, cz)):
            continue
        # Airport terminal and hangars already have a dedicated lidar model.
        if 6100 < cx < 6870 and 19480 < cz < 22200:
            continue
        # The modeled lower gondola terminal occupies this surveyed footprint.
        if (
            math.hypot(cx - 10925, cz - 13572) < 22
            and attrs["PRIM_OCC"] == "Entertainment and Recreation"
        ):
            continue
        area = attrs["SQMETERS"] or 0
        if area < 12:
            continue
        parts = blockify(rings, area, cx, cz)
        if not parts:
            continue
        x0 = min(v[0] for v in parts)
        z0 = min(v[1] for v in parts)
        x1 = max(v[2] for v in parts)
        z1 = max(v[3] for v in parts)
        kind = classify(attrs)
        height = measured_height(grid, rings, kind)
        measured += bool(height)
        kinds[kind] += 1
        rows.append((z0, x0, z1, x1, kind, height, parts))
    data = bytearray(b"SLB1" + struct.pack("<I", len(rows)))
    for z0, x0, z1, x1, kind, height, parts in sorted(rows):
        extra = parts if len(parts) > 1 else []
        data.extend(
            struct.pack("<hhHHBBH", x0, z0, x1 - x0, z1 - z0, kind, height, len(extra))
        )
        for a, b, c, d in extra:
            data.extend(struct.pack("<4H", a - x0, b - z0, c - x0, d - z0))
    out = ROOT / "assets/tahoe/south-buildings.vtz"
    out.write_bytes(gzip.compress(bytes(data), compresslevel=9, mtime=0))
    print(
        f"{len(rows)} buildings, {measured} lidar-informed heights, {out.stat().st_size} compressed bytes.",
        kinds,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    cache = parser.parse_args().cache
    cache.mkdir(parents=True, exist_ok=True)
    build(cache)
