"""Extract the public KTVL exterior roof profiles from the 2010 Tahoe lidar survey.

Usage: python scripts/build-airport-buildings.py /path/to/cache
Requires numpy, rasterio and scipy. Downloads only the airport window. Pixel
coordinates below select roof components identified against USDA NAIP 2022 and
the city's existing-facilities diagram. The raw aerial photography is not used
as a texture. Distinct labels deliberately omit vegetation, vehicles and homes.
"""
import argparse
import base64
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.windows import from_bounds
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
URL = "https://opentopography.s3.sdsc.edu/raster/TAHOE"
# Aligned grid in NAD83 / UTM 10N, at one metre per sample.
WINDOW = (759900, 4308200, 760900, 4310240)
TILE = "38119H83"
ORIGIN_X, ORIGIN_Z = WINDOW[0] - 754000, 4330000 - WINDOW[3]
DATUM = 1340

# Seed points select each connected elevated roof from the surface-minus-ground
# raster. These are pixel addresses (right, down) in WINDOW, not world metres.
ROOFS = [
    ("Terminal / City Hall", "terminal", 421, 1103),
    ("South hangar A", "hangarA", 410, 1451),
    ("South hangar B", "hangarB", 413, 1414),
    ("South hangar C", "hangarC", 418, 1374),
    ("South hangar D", "hangarD", 428, 1339),
    ("South hangar E", "hangarE", 434, 1302),
    ("South hangar F", "hangarF", 446, 1270),
    ("Maintenance shed", "maintenance", 411, 1191),
    ("South apron trailer", "trailer", 425, 1232),
    ("Fixed-base operator", "office", 463, 981),
    ("Northern hangar", "northHangar", 527, 633),
    ("Northern maintenance hangar", "northShop", 514, 659),
    ("Northern gabled hangar", "northGable", 502, 604),
    ("Former control tower", "tower", 439, 802),
]


def survey_window(cache, product, prefix):
    name = cache / f"{product}{TILE}.npy"
    if not name.is_file():
        url = f"{URL}/TAHOE_{product}/{prefix}_{TILE}.img"
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                          CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".img"):
            with rasterio.open("/vsicurl/" + url) as ds:
                raw = ds.read(1, window=from_bounds(*WINDOW, ds.transform),
                              boundless=True, out_shape=(2040, 1000),
                              resampling=Resampling.nearest)
        np.save(name, raw)
    return np.load(name)


def compress_roof(grid):
    # Row-major (run length, relative roof height) pairs. Zero is outside.
    flat = grid.ravel()
    changes = np.r_[0, np.flatnonzero(flat[1:] != flat[:-1]) + 1, flat.size]
    out = bytearray()
    for start, end in zip(changes[:-1], changes[1:]):
        length = end - start
        while length:
            n = min(255, length)
            out.extend((n, int(flat[start])))
            length -= n
    return base64.b64encode(out).decode("ascii")


def export(cache):
    ground = survey_window(cache, "be", "he")
    roof = survey_window(cache, "hh", "hh")
    labels, _ = ndimage.label(roof - ground > 2.2)
    yy, xx = np.indices(labels.shape)
    rows = []
    for name, kind, seed_x, seed_y in ROOFS:
        label = labels[seed_y, seed_x]
        if not label:
            raise ValueError(f"Missing expected lidar roof at {name}")
        mask = labels == label
        if kind in ("northHangar", "northShop"):
            # The two roof eaves meet in the scan. Their seam follows the axis
            # of the gabled southern building, visible in the aerial photograph.
            north_half = yy < 646 + 0.18 * (xx - 520)
            mask &= north_half if kind == "northHangar" else ~north_half
        footprint = ndimage.binary_fill_holes(mask)
        zs, xs = np.nonzero(footprint)
        x0, x1 = xs.min(), xs.max() + 1
        z0, z1 = zs.min(), zs.max() + 1
        region = np.s_[z0:z1, x0:x1]
        inside = footprint[region]
        roof_heights = roof[region].copy()
        # A few mixed first returns fall lower than nearby roof cells. Use their
        # nearest measured rooftop before the median suppresses one-pixel spikes.
        stable = mask[region]
        nearest = ndimage.distance_transform_edt(~stable, return_distances=False, return_indices=True)
        roof_heights = ndimage.median_filter(roof_heights[tuple(nearest)], size=3)
        # The three-storey terminal is cut into the hillside. Anchor its
        # lower floor to the measured apron just beyond its east facade.
        pad = ground[1104, 445] if kind == "terminal" else np.quantile(ground[mask], 0.1)
        base = round(float(pad) - DATUM)
        heights = np.where(inside, np.clip(np.rint(roof_heights - DATUM - base), 1, 30), 0).astype('uint8')
        rows.append(dict(name=name, kind=kind, x=int(x0 + ORIGIN_X), z=int(z0 + ORIGIN_Z),
                         width=int(x1 - x0), depth=int(z1 - z0), base=base,
                         heights=compress_roof(heights)))
    output = ROOT / "src" / "airport-building-data.js"
    with output.open("w") as f:
        f.write("// Generated by scripts/build-airport-buildings.py from public Tahoe lidar.\n")
        f.write("// Each encoded pair is a run length and roof height above the local foundation.\n")
        f.write("export const AIRPORT_ROOFS = [\n")
        for row in rows:
            f.write("  " + json.dumps(row, separators=(",", ":")) + ",\n")
        f.write("];\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    export(args.cache)
