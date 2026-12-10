"""Rebuild the offline Tahoe terrain and relief map. See docs/tahoe-survey.md."""

import argparse
import gzip
import json
import struct
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from tahoe_surface import build_surfaces

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
EAST, NORTH, DATUM, LAKE = 754000, 4330000, 1340, 1898
# Pixel centers, in game metres relative to EAST/NORTH. Grid north is up.
REGION = (-24576, -32768, 32, 1537, 2433)
EMERALD = (-4608, 12544, 4, 1025, 769)
DEM_URL = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
SONAR_URL = "https://pubs.usgs.gov/dds/dds-55/pacmaps/exports/lt_bathy.e00.gz"
LAKES_URL = "https://maps.trpa.org/server/rest/services/DataDownloader_SoilsandHydro/MapServer/29/query"
WATERSHED_URL = "https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer/4/query"
LIDAR_URL = "https://opentopography.s3.sdsc.edu/raster/TAHOE/TAHOE_be/he_38120H11.img"


def extent(grid):
    x, z, spacing, width, height = grid
    west, north = EAST + x - spacing / 2, NORTH - z + spacing / 2
    return west, north - height * spacing, west + width * spacing, north


def download(path, url, params=None):
    if not path.exists():
        url = url + "?" + urlencode(params) if params else url
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())


def inputs(cache):
    cache.mkdir(parents=True, exist_ok=True)
    bbox = ",".join(f"{v:.0f}" for v in extent(REGION))
    download(cache / "3dep-full-basin.tif", DEM_URL, dict(
        bbox=bbox, bboxSR=32610, imageSR=32610, size=f"{REGION[3]},{REGION[4]}", format="tiff",
        pixelType="F32", interpolation="RSP_BilinearInterpolation",
        renderingRule='{"rasterFunction":"None"}', f="image"))
    download(cache / "water-full-basin.json", LAKES_URL, dict(
        where="FType IN (390,436) AND AreaSqKm >= 0.04", geometry=bbox,
        geometryType="esriGeometryEnvelope", inSR=32610, outSR=32610,
        spatialRel="esriSpatialRelIntersects", outFields="GNIS_Name,AreaSqKm",
        maxAllowableOffset=4, returnGeometry="true", f="json"))
    download(cache / "watershed-huc8.json", WATERSHED_URL, dict(
        where="huc8='16050101'", outFields="HUC8,NAME", outSR=32610,
        returnGeometry="true", f="json"))
    download(cache / "bathy.e00.gz", SONAR_URL)
    if not (cache / "emerald.tif").exists():
        # Read the airborne survey's 8:1 overview by HTTP range requests.
        left, bottom, right, top = extent(EMERALD)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="TRUE",
                          CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".img,.rrd", GDAL_HTTP_TIMEOUT=60):
            with rasterio.open("/vsicurl/" + LIDAR_URL) as source:
                data = source.read(1, window=source.window(left, bottom, right, top),
                                   out_shape=(EMERALD[4], EMERALD[3]),
                                   resampling=rasterio.enums.Resampling.bilinear)
                with rasterio.open(cache / "emerald.tif", "w", driver="GTiff", count=1,
                                   dtype="float32", width=EMERALD[3], height=EMERALD[4],
                                   transform=rasterio.transform.from_origin(left, top, 4, 4),
                                   crs=source.crs, nodata=source.nodata) as output:
                    output.write(data, 1)


def sonar_grid(path):
    # Arc/Info E00 GRD stores each row in groups of five 14-character floats.
    with gzip.open(path, "rb") as stream:
        assert stream.readline().startswith(b"EXP") and stream.readline().strip() == b"GRD  2"
        line = stream.readline()
        width, height = int(line[:10]), int(line[10:20])
        spacing, _ = map(float, stream.readline().split())
        west, _ = map(float, stream.readline().split())
        _, north = map(float, stream.readline().split())
        grid = np.empty((height, width), np.float32)
        row_bytes = ((width + 4) // 5) * 71
        for i in range(height):
            row = stream.read(row_bytes).replace(b"\n", b"")
            grid[i] = np.frombuffer(row, "S14", count=width).astype(np.float32)
        assert stream.readline().strip() == b"EOG"
    return grid, west + spacing / 2, north - spacing / 2, spacing


def water_mask(grid, features):
    x, z, spacing, width, height = grid
    mask = Image.new("L", (width, height))
    draw = ImageDraw.Draw(mask)
    for lake_id, feature in enumerate(features, 1):
        # Esri exterior rings run clockwise in map coordinates. Draw small
        # islands after the enclosing lake to keep them dry at both resolutions.
        shapes = []
        for ring in feature["geometry"]["rings"]:
            area = sum((a[0]-b[0]) * (a[1]+b[1]) for a,b in zip(ring,ring[1:]))
            points = [(round((e-EAST-x)/spacing), round((NORTH-n-z)/spacing)) for e,n in ring]
            shapes.append((abs(area), points, lake_id if area < 0 else 0))
        for _, points, ink in sorted(shapes, reverse=True):
            draw.polygon(points, fill=ink)
    return np.asarray(mask).copy()


def fit_outer_canyon(land, watersheds):
    # Check the complete hydrologic basin against the four outermost sample
    # centers. Its vertices must have at least a 3 km margin on every side.
    x, z, spacing, width, height = REGION
    west, east = EAST + x, EAST + x + (width - 1) * spacing
    north, south = NORTH - z, NORTH - z - (height - 1) * spacing
    assert len(watersheds) == 1 and watersheds[0]["attributes"]["huc8"] == "16050101"
    points = np.concatenate(watersheds[0]["geometry"]["rings"])[:, :2]
    emin, nmin = points.min(axis=0)
    emax, nmax = points.max(axis=0)
    margins = [emin - west, east - emax, north - nmax, nmin - south]
    print("Watershed margins W/E/N/S in metres:", np.round(margins).astype(int))
    assert min(margins) > 3000

    # Across the Sierra divide the Pacific-draining canyon falls below our
    # vertical datum. Ease its lowest slopes into the available world depth,
    # with continuous height and unit slope at the 1460 m transition.
    xx = x + np.arange(width) * spacing
    zz = z + np.arange(height) * spacing
    low = (land < 1460) & (zz[:, None] > 32768) & (xx[None, :] < -12288)
    assert not np.any(water_mask(REGION, watersheds)[low])
    floor = DATUM + 2
    headroom = 1460 - floor
    result = land.copy()
    result[low] = floor + headroom * np.exp((land[low] - 1460) / headroom)
    print(f"Off-watershed canyon: {low.sum()} samples, "
          f"lowest source {land[low].min():.1f} m, modeled {result[low].min():.1f} m")
    return result


def compile_grid(grid, land, features, sonar, levels=None):
    x, z, spacing, width, height = grid
    assert land.shape == (height, width) and np.isfinite(land).all() and land.min() > DATUM
    bed = land.copy()
    lakes = water_mask(grid, features)
    # Rasterizing a polygon also paints the shoreline pixel. Water features only
    # extend into mapped land below a small tolerance for survey-date variation.
    if levels is None:
        levels = [-1]
        for lake_id, feature in enumerate(features, 1):
            values = land[lakes == lake_id]
            level = LAKE if feature["attributes"]["GNIS_Name"] == "Lake Tahoe" else (
                int(round(np.median(values))) if values.size else -1)
            levels.append(level)
    for lake_id, level in enumerate(levels[1:], 1):
        lakes[(lakes == lake_id) & (land > level + 1.5)] = 0
    main_id = next(i for i,f in enumerate(features,1) if f["attributes"]["GNIS_Name"] == "Lake Tahoe")
    main = lakes == main_id
    secondary = (lakes != 0) & ~main
    inland = distance_transform_edt(lakes != 0) * spacing
    surface = np.take(np.array(levels), lakes)
    # Other lakes have mapped footprints and locally measured surface heights.
    # Use a shallow shelf where there is no published bottom measurement.
    bed[secondary] = surface[secondary] - np.clip(inland[secondary] / 12, 1, 8)
    bath, west, north, step = sonar
    iy, ix = np.nonzero(main)
    cx = (EAST + x + ix * spacing - west) / step
    cy = (north - (NORTH - z - iy * spacing)) / step
    readings = map_coordinates(bath, [cy,cx], order=0, mode="constant", cval=-999)
    valid = (readings > 1300) & (readings < 1900)
    measured = np.zeros_like(main)
    measured[iy[valid], ix[valid]] = True
    # USGS multibeam grid has survey water at ~1899 m. Shift its depths to
    # the 3DEP water surface (1897.89 m rounded to 1898).
    bed[iy[valid], ix[valid]] = np.minimum(LAKE - 1, readings[valid] - 1)
    distance, nearest = distance_transform_edt(~measured, return_indices=True)
    missing = main & ~measured
    depth = LAKE - bed[nearest[0][missing], nearest[1][missing]]
    fraction = inland[missing] / (inland[missing] + spacing * distance[missing])
    bed[missing] = LAKE - np.maximum(1, depth * fraction)
    print(f"{width} × {height}: {np.count_nonzero(valid):,} sonar samples; "
          f"{measured.sum()/main.sum():.1%} of Tahoe water samples measured; "
          f"heights {bed.min():.0f}…{bed.max():.0f} m")
    return bed, lakes, levels


def pack(path, bed, lakes, levels):
    y = np.rint(bed - DATUM).astype("<i2")
    assert y.min() >= 0 and y.max() < 2048 and len(levels) < 256
    # Most adjacent elevations differ by only a few metres. Row deltas keep
    # the gzip payload small. The runtime restores 16-bit heights in place.
    delta = y.copy()
    delta[:, 1:] -= y[:, :-1]
    table = np.full(256, -1, dtype="<i2")
    for i, level in enumerate(levels[1:], 1):
        if level > 0:
            table[i] = level - DATUM
    header = struct.pack("<4sHH", b"THG1", y.shape[1], y.shape[0])
    path.write_bytes(gzip.compress(header + table.tobytes() + delta.tobytes() + lakes.tobytes(),
                                   compresslevel=9, mtime=0))


def relief(path, bed, lakes, levels):
    # Northwest illumination and hypsometric tints, including depth below water.
    dz, dx = np.gradient(bed, REGION[2])
    shading = np.clip((0.82 + 0.45 * dx + 0.58 * dz) / np.sqrt(1 + dx*dx + dz*dz), 0.05, 1.1)
    shading = 0.53 + 0.58 * shading
    heights = [1340, 1800, 2070, 2380, 2650, 2900, 3130, 3340]
    land_colors = np.array([[192,166,119],[149,147,103],[110,133,99],[91,115,94],
                            [140,142,119],[173,163,139],[209,204,180],[240,241,225]])
    depth = np.take(levels, lakes) - bed
    depths = [0, 15, 70, 190, 360, 505]
    water_colors = np.array([[109,176,174],[79,152,158],[50,128,147],[41,103,131],
                             [37,82,115],[29,64,98]])
    colors = np.stack([np.where(lakes == 0,
                      np.interp(bed, heights, land_colors[:,i]) * shading,
                      np.interp(depth, depths, water_colors[:,i]) * (0.85 + shading * 0.15))
                      for i in range(3)], axis=-1)
    # Restrained contour strokes every 100 metres; 50 metres on the lakebed.
    contour = np.floor(np.where(lakes == 0, bed / 100, depth / 50))
    lines = np.zeros_like(lakes, bool)
    lines[1:] |= contour[1:] != contour[:-1]
    lines[:,1:] |= contour[:,1:] != contour[:,:-1]
    colors[lines] *= 0.85
    Image.fromarray(np.uint8(np.clip(colors, 0, 255))).resize((900,1425), Image.Resampling.LANCZOS).save(path, quality=86)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="directory for the source surveys")
    cache = parser.parse_args().cache
    out = ROOT / "assets/tahoe"
    out.mkdir(parents=True, exist_ok=True)
    inputs(cache)
    source = json.loads((cache / "water-full-basin.json").read_text())
    assert not source.get("exceededTransferLimit")
    features = sorted(source["features"], key=lambda f: -f["attributes"]["AreaSqKm"])
    sonar = sonar_grid(cache / "bathy.e00.gz")
    land = np.asarray(Image.open(cache / "3dep-full-basin.tif"))
    watershed = json.loads((cache / "watershed-huc8.json").read_text())
    land = fit_outer_canyon(land, watershed["features"])
    bed, water, levels = compile_grid(REGION, land, features, sonar)
    pack(out / "basin.vtz", bed, water, levels)
    relief(out / "overview.webp", bed, water, levels)
    fine_land = np.asarray(Image.open(cache / "emerald.tif"))
    bed, water, _ = compile_grid(EMERALD, fine_land, features, sonar, levels)
    pack(out / "emerald.vtz", bed, water, levels)
    build_surfaces(out)


if __name__ == "__main__":
    main()
