"""Build eight-metre South Lake Tahoe ground cover (NumPy, SciPy, Pillow, rasterio).

The 10 m ESA WorldCover 2021 v200 tree and land classes provide a common
reference across flights. The USDA 2022 NAIP photograph resolves parking lots,
small grassy clearings and exposed soil within those classes.
"""
import argparse
import gzip
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
X, Z, EXTENT, SIZE = 2048, 12288, 10240, 1280
WEST, NORTH = 754000 + X, 4330000 - Z
SOURCE = "https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer/exportImage"
BOUNDARY = "https://maps.trpa.org/server/rest/services/Boundaries/MapServer/2/query"
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map"


def cached(path, url, **params):
    if not path.exists():
        with urlopen(url + "?" + urlencode(params), timeout=180) as response:
            path.write_bytes(response.read())
    return path


def land_classes(cache):
    path = cache / "worldcover.npy"
    if not path.exists():
        # The city crosses the 120th meridian. WarpedVRT range-reads only the
        # relevant blocks in each cloud-optimized GeoTIFF and aligns their grids.
        classes = np.zeros((SIZE, SIZE), dtype="uint8")
        transform = from_origin(WEST, NORTH, EXTENT / SIZE, EXTENT / SIZE)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                          CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
            for tile in ["N36W123", "N36W120"]:
                url = f"{WORLDCOVER}/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"
                with rasterio.open(url) as source, WarpedVRT(
                    source, crs="EPSG:32610", transform=transform,
                    width=SIZE, height=SIZE, nodata=0,
                ) as window:
                    pixels = window.read(1)
                    valid = pixels != 0
                    classes[valid] = pixels[valid]
        if not classes.all():
            raise ValueError("WorldCover tiles do not cover the entire town window")
        np.save(path, classes)
    return np.load(path, allow_pickle=False)


def aerial(cache):
    # Four square queries preserve the exact UTM pixel grid at the service's export limit.
    mosaic = Image.new("RGB", (SIZE * 2, SIZE * 2))
    for row in range(2):
        for col in range(2):
            west, north = WEST + col * EXTENT // 2, NORTH - row * EXTENT // 2
            path = cached(
                cache / f"cover-{row}-{col}.jpg", SOURCE, f="image",
                bbox=f"{west},{north-EXTENT//2},{west+EXTENT//2},{north}",
                bboxSR=32610, imageSR=32610, size=f"{SIZE},{SIZE}", bandIds="0,1,2",
                format="jpg",
            )
            with Image.open(path) as tile:
                mosaic.paste(tile, (col * SIZE, row * SIZE))
    return np.asarray(mosaic.resize((SIZE, SIZE), Image.Resampling.BOX), dtype=np.int16)


def classify(photo, classes):
    red, green, blue = photo.transpose(2, 0, 1)
    tree = classes == 10
    built = classes == 50

    # Asphalt in the image corresponds to both roads and lots. Fill gaps from
    # parked cars, then require a broad paved core. The game rebuilds streets
    # separately so the photograph's narrow diagonal ribbons can disappear.
    neutral = (abs(red - green) < 14) & (abs(green - blue) < 14) & (green > 75)
    pavement = ndimage.binary_closing(neutral & ndimage.maximum_filter(built, size=3))
    lots = ndimage.binary_opening(pavement, structure=np.ones((3, 3), dtype=bool))
    lots |= ndimage.binary_dilation(lots) & pavement

    # A road through an otherwise continuous grove inherits its neighbours'
    # canopy. Let sunlit yards and clearings break up the coarser satellite
    # canopy. Compare against nearby tree pixels from the same aerial strip.
    tree_fraction = ndimage.uniform_filter(tree.astype("float32"), 7)
    forest = tree | ((tree_fraction > .65) & built)
    weight = ndimage.gaussian_filter(tree.astype("float32"), 16)
    tree_light = ndimage.gaussian_filter((green * tree).astype("float32"), 16)
    local_light = tree_light / np.maximum(.03, weight)
    bright = (green > local_light + np.maximum(13, .18 * local_light)) & (red > blue + 8) & tree
    clearing = ndimage.uniform_filter(bright.astype("float32"), 3) > .44
    forest &= ~ndimage.binary_opening(clearing)

    grass = np.isin(classes, [20, 30, 40, 90]) | (
        (green - red > 1) & (green - blue > 10) & (classes != 80)
    )
    return np.select([lots, forest, grass], [3, 1, 2], default=4).astype("uint8")


def build(cache):
    cache.mkdir(parents=True, exist_ok=True)
    cover = classify(aerial(cache), land_classes(cache))
    boundary = cached(cache / "city.json", BOUNDARY, f="json", where="1=1",
                      outFields="OBJECTID", outSR=32610)
    mask = Image.new("1", (SIZE, SIZE))
    brush = ImageDraw.Draw(mask)
    for feature in json.loads(boundary.read_text())["features"]:
        for ring in feature["geometry"]["rings"]:
            brush.polygon([((x - WEST) / 8, (NORTH - y) / 8) for x, y in ring], fill=1)
    if not mask.getbbox():
        raise ValueError("City boundary missing")
    cover[~np.asarray(mask)] = 0
    asset = ROOT / "assets/tahoe/slt-cover.vtz"
    asset.write_bytes(gzip.compress(cover.tobytes(), mtime=0))
    print(f"Wrote {asset.stat().st_size:,} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    build(parser.parse_args().cache)
