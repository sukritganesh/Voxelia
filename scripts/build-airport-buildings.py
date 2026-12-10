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
SURVEY_NORTH = np.array([6841.4954, 19427.4001])
SURVEY_SOUTH = np.array([6343.5011, 21983.0473])
MODEL_NORTH = (6593, 19403)
AX, AZ = (SURVEY_SOUTH - SURVEY_NORTH) / np.linalg.norm(SURVEY_SOUTH - SURVEY_NORTH)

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


def aligned_samples(grid, survey_x, survey_z):
    """Turn the roof samples about the runway onto the cardinal game grid."""
    zs, xs = np.nonzero(grid)
    dx = xs + survey_x + 0.5 - SURVEY_NORTH[0]
    dz = zs + survey_z + 0.5 - SURVEY_NORTH[1]
    x = MODEL_NORTH[0] + dx * AZ - dz * AX
    z = MODEL_NORTH[1] + dx * AX + dz * AZ
    x0, z0 = int(np.floor(x.min() - 0.5)), int(np.floor(z.min() - 0.5))
    xx, zz = np.meshgrid(np.arange(x0, np.ceil(x.max() + 1)), np.arange(z0, np.ceil(z.max() + 1)))
    dx = xx + 0.5 - MODEL_NORTH[0]
    dz = zz + 0.5 - MODEL_NORTH[1]
    survey_col = SURVEY_NORTH[0] + dx * AZ + dz * AX - survey_x - 0.5
    survey_row = SURVEY_NORTH[1] - dx * AX + dz * AZ - survey_z - 0.5
    return x0, z0, ndimage.map_coordinates(grid, [survey_row, survey_col], order=0, mode="grid-constant")


def fit_box(mask):
    """Fit straight eaves through the dominant edges, ignoring isolated returns."""
    columns = mask.sum(axis=0)
    rows = mask.sum(axis=1)
    xs = np.flatnonzero(columns >= 0.5 * columns.max())
    zs = np.flatnonzero(rows >= 0.5 * rows.max())
    return xs[0], zs[0], xs[-1] + 1, zs[-1] + 1


def straight_roof(samples, kind):
    aligned = np.zeros_like(samples)
    present = samples > 0
    zs, xs = np.indices(samples.shape)

    def section(box, axis=0, quantile=0.5):
        x0, z0, x1, z1 = box
        region = np.s_[z0:z1, x0:x1]
        values = samples[region]
        # One cross-section from the actual roof runs the full length of a bay.
        # Each lane contains survey returns even where individual pixels drop out.
        lanes = values.T if axis == 0 else values
        heights = [np.rint(np.quantile(lane[lane > 0], quantile)) for lane in lanes]
        aligned[region] = np.asarray(heights) if axis == 0 else np.asarray(heights)[:, None]

    x0, z0, x1, z1 = box = fit_box(present)
    if kind == "terminal":
        # The apron-side deck sits below the two wings. The transverse cut
        # through the main roof preserves the tall glazed A-frame between them.
        east_wall = fit_box(samples >= 8)[2]
        section((x0, z0, east_wall, z1), axis=1, quantile=0.82)
        aligned[z0:z1, east_wall:x1] = 4
    elif kind == "hangarA":
        east_bay = fit_box(samples >= 8)[0]
        south_end = fit_box(present & (zs >= z1))[3]
        section((x0, z0, east_bay, z1), axis=1)
        section((east_bay, z0, x1, south_end), axis=1)
    elif kind == "northGable":
        main = fit_box(samples >= 6)
        section(main, axis=1)
        section(fit_box(present & (xs < main[0])), axis=1)
        section(fit_box(present & (zs >= main[3])), axis=1)
    elif kind == "tower":
        # The octagonal gallery steps out below the projecting glazed cab.
        cx = round(np.median(xs[samples >= 16]))
        cz = round(np.median(zs[samples >= 16]))
        dx, dz = np.abs(xs - cx), np.abs(zs - cz)
        gallery = (dx <= 5) & (dz <= 5) & (dx + dz <= 8)
        cab = (dx <= 4) & (dz <= 4) & (dx + dz <= 6)
        aligned[gallery] = 13
        aligned[cab] = int(np.max(samples))
    else:
        section(box, axis=0 if kind in ("maintenance", "trailer") else 1)
        if kind == "hangarD":
            section(fit_box(present & (zs < z0)), axis=1)
        elif kind == "hangarF":
            section(fit_box(present & (zs >= z1)), axis=1)
    return aligned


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
        grid_x, grid_z, samples = aligned_samples(heights, x0 + ORIGIN_X, z0 + ORIGIN_Z)
        aligned = straight_roof(samples, kind)
        zs, xs = np.nonzero(aligned)
        heights = aligned[zs.min():zs.max()+1, xs.min():xs.max()+1]
        rows.append(dict(name=name, kind=kind, x=int(grid_x + xs.min()), z=int(grid_z + zs.min()),
                         width=heights.shape[1], depth=heights.shape[0], base=base if kind == "tower" else 569,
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
