import { TERRAIN_HEIGHT, TERRAIN_WIDTH } from "../config.js";

const NO_ELEVATION = -32768;

export function hasElevation(heights, index) {
  return heights !== null && heights[index] !== NO_ELEVATION;
}

export async function loadElevation(url = new URL("../../assets/britain-elevation.bin.gz", import.meta.url)) {
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    let bytes = await response.arrayBuffer();
    const signature = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2));
    if (signature[0] === 0x1f && signature[1] === 0x8b) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      bytes = await new Response(stream).arrayBuffer();
    }
    const data = new DataView(bytes);
    if (data.byteLength !== 8 + TERRAIN_WIDTH * TERRAIN_HEIGHT * 2
      || data.getUint32(0) !== 0x44454d31
      || data.getUint16(4, true) !== TERRAIN_WIDTH || data.getUint16(6, true) !== TERRAIN_HEIGHT) {
      throw new Error("Elevation raster does not match the atlas grid");
    }
    const heights = new Int16Array(TERRAIN_WIDTH * TERRAIN_HEIGHT);
    for (let i = 0; i < heights.length; i++) heights[i] = data.getInt16(8 + i * 2, true);
    return heights;
  } catch (error) {
    console.warn("Using procedural relief because the elevation raster could not load.", error);
    return null;
  }
}
