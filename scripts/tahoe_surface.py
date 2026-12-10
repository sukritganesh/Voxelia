"""Build GPU-ready landscape colors from the packaged elevation and water grids."""

import gzip
import struct
from pathlib import Path

import numpy as np
from PIL import Image


def make_texture(path, spacing, size):
    with gzip.open(path, "rb") as stream:
        magic, width, height = struct.unpack("<4sHH", stream.read(8))
        assert magic == b"THG1"
        levels = np.frombuffer(stream.read(512), "<i2")
        delta = np.frombuffer(stream.read(2 * width * height), "<i2").reshape(height, width)
        elevation = delta.cumsum(axis=1, dtype=np.int16).astype(np.float32)
        water = np.frombuffer(stream.read(), np.uint8).reshape(height, width)
    depth = np.maximum(0, levels[water] - elevation)
    elevation += 1340
    dz, dx = np.gradient(elevation, spacing)
    slope = np.hypot(dx, dz)

    # Alpine meadow, pine woodland, bare granite, and persistent summit snow.
    # A constant oblique light picks out metre-scale ridges that the coarse
    # geometry cannot reproduce. The renderer applies the world's sky tint.
    rock = np.clip((slope - 0.56) * 1.8 + np.maximum(elevation - 2680, 0) / 270, 0, 1)
    snow = np.clip((elevation - 2940 + 90 * dz) / 170, 0, 1) * np.clip(2 - slope, 0, 1)
    forest = np.clip(slope * 2.1 + (elevation - 1850) / 650, 0, 1)
    light = (0.76 - 0.38 * dx - 0.49 * dz) / np.sqrt(1 + slope * slope)
    light = 0.61 + 0.56 * np.clip(light, -0.10, 1)
    depth_ramp = [0, 4, 16, 60, 200, 505]
    lake_tints = np.array([[77, 148, 139], [61, 138, 144], [43, 116, 139],
                           [35, 92, 126], [31, 75, 110], [30, 64, 98]])
    channels = []
    for c, (meadow, conifer, granite, ice) in enumerate(zip(
            (137, 150, 105), (67, 98, 77), (156, 153, 144), (226, 231, 224))):
        color = meadow + forest * (conifer - meadow)
        color += rock * (granite - color)
        color += snow * (ice - color)
        wet = np.interp(depth, depth_ramp, lake_tints[:, c])
        channels.append(np.where(depth > 0, wet, color * light))
    rgb = np.uint8(np.clip(np.stack(channels, axis=-1), 0, 255))
    image = Image.fromarray(rgb).resize((size, size), Image.Resampling.LANCZOS)
    image.save(path.with_name(path.stem + "-surface.webp"), quality=91, method=6)


def build_surfaces(output):
    make_texture(output / "basin.vtz", 32, 1024)
    make_texture(output / "emerald.vtz", 4, 512)


if __name__ == "__main__":
    build_surfaces(Path(__file__).resolve().parents[1] / "assets" / "tahoe")
