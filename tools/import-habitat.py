#!/usr/bin/env python3
"""Sample the ESA WorldCover 2021 land-cover map on the atlas grid."""

from concurrent.futures import ThreadPoolExecutor
import gzip
import os
from pathlib import Path
import runpy
import struct
import subprocess
import tempfile

import numpy as np
import rasterio

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map"


def sample_square(tile, lon, lat, result, cache):
    west, south = tile
    cell = (lon >= west) & (lon < west + 3) & (lat >= south) & (lat < south + 3)
    if not cell.any():
        return
    name = f"N{south:02d}{'W' if west < 0 else 'E'}{abs(west):03d}"
    tiff = cache / f"{name}.tif"
    env = dict(os.environ, GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
               CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif")
    url = f"/vsicurl/{SOURCE}/ESA_WorldCover_10m_2021_v200_{name}_Map.tif"
    subprocess.run(["gdal_translate", "-q", "-ovr", "3", "-outsize", "2250", "2250", url, str(tiff)],
                   env=env, check=True)
    with rasterio.open(tiff) as source:
        column = np.minimum(source.width - 1, ((lon[cell] - west) * source.width / 3).astype(int))
        row = np.minimum(source.height - 1, ((south + 3 - lat[cell]) * source.height / 3).astype(int))
        result[cell] = source.read(1)[row, column]


def main():
    coords = runpy.run_path(str(ROOT / "tools/import-elevation.py"))["atlas_coordinates"]
    lon, lat = coords()
    result = np.zeros(lon.shape, dtype=np.uint8)
    # Source squares that intersect the atlas coastline, including Orkney and Shetland.
    squares = [(west, south) for south, west_edges in [
        (48, [-9, -6, -3, 0]), (51, [-9, -6, -3, 0]),
        (54, [-9, -6, -3]), (57, [-9, -6, -3]), (60, [-3])
    ] for west in west_edges]
    with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(max_workers=4) as pool:
        work = [pool.submit(sample_square, tile, lon, lat, result, Path(folder)) for tile in squares]
        for future in work:
            future.result()
    header = struct.pack("<4sHH", b"ECO1", *result.shape[::-1])
    asset = ROOT / "assets/britain-habitat.bin.gz"
    asset.write_bytes(gzip.compress(header + result.tobytes(), compresslevel=9, mtime=0))
    print(f"{asset}: {asset.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
