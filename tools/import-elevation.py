#!/usr/bin/env python3
"""Bake a georeferenced elevation raster into one compressed sample per atlas tile."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
from io import BytesIO
import json
from pathlib import Path
import struct
import subprocess
from urllib.request import urlopen

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
NO_DATA = -32768
TILE_PIXELS = 256


def atlas_coordinates():
    # Derive the inverse affine transform from the game's existing geographic projection.
    geometry = subprocess.check_output(
        ["node", "--input-type=module", "-e", """
            import { geoToTerrain } from './src/world/britain.js';
            import { TERRAIN_WIDTH, TERRAIN_HEIGHT } from './src/config.js';
            console.log(JSON.stringify([
              TERRAIN_WIDTH, TERRAIN_HEIGHT, geoToTerrain(0, 55), geoToTerrain(1, 55), geoToTerrain(0, 56)
            ]));
        """],
        cwd=ROOT,
    )
    width, height, origin, lon_axis, lat_axis = json.loads(geometry)
    origin = np.asarray(origin)
    inverse = np.linalg.inv(np.column_stack((lon_axis - origin, lat_axis - origin)))
    u, v = np.meshgrid(np.arange(width) + 0.5 - origin[0], np.arange(height) + 0.5 - origin[1])
    return inverse[0, 0] * u + inverse[0, 1] * v, 55 + inverse[1, 0] * u + inverse[1, 1] * v


def sample(raster, x, y):
    west = np.floor(x).astype(int)
    north = np.floor(y).astype(int)
    east_weight, south_weight = x - west, y - north
    values = np.zeros(x.shape)
    weights = np.zeros(x.shape)
    for dx, distance_x in enumerate((1 - east_weight, east_weight)):
        for dy, distance_y in enumerate((1 - south_weight, south_weight)):
            height = raster[north + dy, west + dx]
            valid = np.isfinite(height)
            weight = distance_x * distance_y
            values += np.where(valid, height * weight, 0)
            weights += np.where(valid, weight, 0)
    return np.divide(values, weights, out=np.full(x.shape, np.nan), where=weights > 0)


def load_terrarium(lon, lat, zoom):
    from PIL import Image

    extent = TILE_PIXELS * 2**zoom
    x = (lon + 180) * extent / 360 - 0.5
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * extent / 2 - 0.5
    left, top = int(x.min()) // TILE_PIXELS, int(y.min()) // TILE_PIXELS
    right, bottom = (int(x.max()) + 1) // TILE_PIXELS, (int(y.max()) + 1) // TILE_PIXELS
    mosaic = np.empty(((bottom - top + 1) * TILE_PIXELS, (right - left + 1) * TILE_PIXELS))

    def read_tile(tile):
        tx, ty = tile
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
        with urlopen(url, timeout=25) as response, Image.open(BytesIO(response.read())) as image:
            r, g, b = np.asarray(image.convert("RGB"), dtype=np.float32).transpose(2, 0, 1)
        return tx, ty, r * 256 + g + b / 256 - 32768

    tiles = [(tx, ty) for ty in range(top, bottom + 1) for tx in range(left, right + 1)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        for tx, ty, tile in pool.map(read_tile, tiles):
            u, v = (tx - left) * TILE_PIXELS, (ty - top) * TILE_PIXELS
            mosaic[v:v + TILE_PIXELS, u:u + TILE_PIXELS] = tile
    return sample(mosaic, x - left * TILE_PIXELS, y - top * TILE_PIXELS)


def load_local(path, lon, lat):
    import rasterio
    from rasterio.transform import from_bounds
    from rasterio.warp import reproject, Resampling

    height, width = lon.shape
    west, east = lon.min() - .02, lon.max() + .02
    south, north = lat.min() - .02, lat.max() + .02
    # Warp to a bounded scratch raster. GDAL reads the relevant blocks from disk.
    raster = np.full((2 * height, 2 * width), np.nan, dtype=np.float32)
    transform = from_bounds(west, south, east, north, raster.shape[1], raster.shape[0])
    with rasterio.open(path) as source:
        if not source.crs:
            raise ValueError("The input raster needs a coordinate reference system.")
        reproject(
            rasterio.band(source, 1), raster, dst_crs="EPSG:4326",
            dst_transform=transform, dst_nodata=np.nan, resampling=Resampling.bilinear,
        )
    return sample(raster, (lon - west) / transform.a - .5, (lat - north) / transform.e - .5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--input", type=Path, help="Local georeferenced elevation raster in metres")
    source.add_argument("--public", action="store_true", help="Download public Terrarium elevation tiles")
    parser.add_argument("--output", type=Path, default=ROOT / "assets/britain-elevation.bin.gz")
    args = parser.parse_args()

    lon, lat = atlas_coordinates()
    elevation = load_local(args.input, lon, lat) if args.input else load_terrarium(lon, lat, 8)
    valid = np.isfinite(elevation)
    if not valid.any():
        parser.error("No elevation data overlaps the atlas.")
    # Store land heights and retain nodata for procedural fill outside source coverage.
    metres = np.clip(np.rint(elevation), 0, 32767)
    data = np.where(valid, metres, NO_DATA).astype("<i2")
    header = struct.pack("<4sHH", b"DEM1", *data.shape[::-1])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    packed = gzip.compress(header + data.tobytes(), compresslevel=9, mtime=0)
    args.output.write_bytes(packed)
    print(f"{args.output}: {len(packed):,} bytes ({data.shape[1]} × {data.shape[0]})")


if __name__ == "__main__":
    main()
