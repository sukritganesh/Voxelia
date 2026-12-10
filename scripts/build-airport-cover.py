"""Classify the 2022 USDA NAIP airfield vicinity into 8 m land-cover swatches.

Run python3 scripts/build-airport-cover.py with NumPy and Pillow installed.
An optional --source path reuses a cached image from the export below.
Only the categorical color swatches and a feathered confidence mask ship.
"""
import argparse
import gzip
from io import BytesIO
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "scripts/data/airport-cover.pam.gz"
SERVICE = "https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer/exportImage"
# EPSG:32610 bounds, matching game X=[5600,7136), Z=[19136,22208).
WIDTH, HEIGHT, STEP = 1536, 3072, 8
PARAMETERS = {
    "bbox": "759600,4307792,761136,4310864", "bboxSR": 32610, "imageSR": 32610,
    "size": f"{WIDTH},{HEIGHT}", "bandIds": "0,1,2", "format": "jpg",
    "compressionQuality": 90, "interpolation": "RSP_BilinearInterpolation",
    "adjustAspectRatio": "false", "f": "image",
}


def cover_image(image):
    if image.size != (WIDTH, HEIGHT):
        raise ValueError(f"Expected a {WIDTH} × {HEIGHT} RGB export, got {image.size}")
    red, green, blue = np.asarray(image.convert("RGB"), dtype=np.int16).transpose(2, 0, 1)
    light = (red + green * 2 + blue) * 0.25

    def fraction(values):
        return values.reshape(HEIGHT // STEP, STEP, WIDTH // STEP, STEP).mean(axis=(1, 3))

    # A shadowed pine, low green vegetation and cured meadow grass occupy
    # distinct parts of this summer RGB survey. Aggregate subcell evidence
    # before selecting a swatch so individual shadows and objects disappear.
    canopy_pixels = (light < 115) & (green > red + 4) & (green > blue + 2)
    leafy_pixels = (green > red + 4) & (green > blue + 10) & (light < 154)
    meadow_pixels = (red > blue + 12) & (green > blue + 10) & (light < 203)
    canopy = fraction(canopy_pixels)
    leafy = fraction(leafy_pixels)
    covered = fraction(canopy_pixels | leafy_pixels | meadow_pixels)

    # Dry meadow, greener meadow, low shrubs, open woodland and pine canopy.
    kind = np.select([canopy >= 0.65, canopy >= 0.31, canopy >= 0.12,
                      leafy >= 0.62], [4, 3, 2, 1], default=0)
    colors = np.array([[148, 153, 102], [128, 145, 93], [114, 133, 89],
                       [96, 120, 84], [69, 96, 74]], dtype=np.int16)
    normal_light = np.array([155, 125, 117, 100, 71], dtype=np.float32)
    tone = np.clip(np.rint((fraction(light) - normal_light[kind]) / 13), -2, 2)
    rgb = colors[kind] + (3 * tone[:, :, None]).astype(np.int16)

    # Near-neutral roads, buildings, water and bright stone get low confidence.
    # Fade the whole layer over the outer 128 m to meet the basin color model.
    confidence = np.clip((covered - 0.18) / 0.62, 0, 1)
    z, x = np.indices(kind.shape)
    edge = np.minimum.reduce([x, z, kind.shape[1] - 1 - x, kind.shape[0] - 1 - z])
    fade = np.clip(edge * STEP / 128, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    alpha = np.rint(255 * confidence * fade).astype(np.uint8)
    rgba = np.dstack((rgb.astype(np.uint8), alpha))
    rgba[alpha == 0] = 0
    return Image.fromarray(rgba, "RGBA")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Cached georeferenced NAIP export")
    args = parser.parse_args()
    if args.source:
        source = args.source.read_bytes()
    else:
        with urlopen(SERVICE + "?" + urlencode(PARAMETERS), timeout=75) as response:
            source = response.read()
    with Image.open(BytesIO(source)) as aerial:
        result = cover_image(aerial)
    OUT.parent.mkdir(exist_ok=True)
    header = (f"P7\nWIDTH {result.width}\nHEIGHT {result.height}\nDEPTH 4\n"
              "MAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n").encode("ascii")
    OUT.write_bytes(gzip.compress(header + result.tobytes(), mtime=0))
    print(f"Wrote {result.width} × {result.height} land-cover cells to {OUT}")
