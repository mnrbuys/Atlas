import { TERRAIN_WIDTH, TERRAIN_HEIGHT } from "../config.js";

export const Cover = Object.freeze({
  TREES: 10, SHRUBS: 20, GRASS: 30, CROPS: 40, BUILT: 50,
  BARE: 60, WATER: 80, WETLAND: 90, MOSS: 100,
});

export async function loadHabitat() {
  try {
    const response = await fetch(new URL("../../assets/britain-habitat.bin.gz", import.meta.url),
      {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    let bytes = await response.arrayBuffer();
    if (new Uint8Array(bytes, 0, Math.min(1, bytes.byteLength))[0] === 0x1f) {
      bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    const data = new DataView(bytes);
    if (data.byteLength !== 8 + TERRAIN_WIDTH * TERRAIN_HEIGHT || data.getUint32(0) !== 0x45434f31
        || data.getUint16(4, true) !== TERRAIN_WIDTH || data.getUint16(6, true) !== TERRAIN_HEIGHT) {
      throw new Error("Habitat raster does not match the atlas grid");
    }
    return new Uint8Array(bytes, 8);
  } catch (error) {
    console.warn("Using terrain-based habitats because the land-cover raster could not load.", error);
    return null;
  }
}
