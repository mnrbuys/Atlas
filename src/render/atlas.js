import { terrainColor } from "./ground.js";
import { BIOME_PALETTES, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN, TERRAIN_WIDTH } from "../config.js";
import { hash } from "../math.js";
import { riverHalfWidth } from "../world/channel-width.js";
import { OPEN_WATER, waterChannel } from "../world/water-material.js";

export function makeAtlasCanvas(terrain, shoreline, rapids) {
  const canvas = document.createElement("canvas");
  canvas.width = TERRAIN_WIDTH;
  canvas.height = TERRAIN_HEIGHT;
  const context = canvas.getContext("2d");
  const image = context.createImageData(TERRAIN_WIDTH, TERRAIN_HEIGHT);
  const color = [0, 0, 0];
  for (let v = 0; v < TERRAIN_HEIGHT; v++) {
    for (let u = 0; u < TERRAIN_WIDTH; u++) {
      const i = v * TERRAIN_WIDTH + u;
      terrainColor(terrain, i, u, v, color, shoreline.influence[i]);
      const muted = terrain.land[i] && !terrain.lake[i] ? [222, 207, 167] : OPEN_WATER;
      const paper = terrain.land[i] && !terrain.lake[i] ? .095 : .045;
      for (let channel = 0; channel < 3; channel++) {
        image.data[i * 4 + channel] = color[channel] * (1 - paper) + muted[channel] * paper;
      }
      image.data[i * 4 + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  context.lineCap = "round";
  const waterColor = tide => "rgb(" + [0, 1, 2].map(k => Math.round(waterChannel(k, .10, .14, tide))).join(",") + ")";
  const tidalRiver = waterColor(.73), river = waterColor(0);

  for (let v = 1; v < TERRAIN_HEIGHT - 1; v++) {
    for (let u = 1; u < TERRAIN_WIDTH - 1; u++) {
      const i = v * TERRAIN_WIDTH + u;
      const palette = BIOME_PALETTES[terrain.biome[i]];
      if (terrain.land[i] && !terrain.lake[i] && hash(u, v, 72) > .79) {
        context.globalAlpha = .38;
        context.fillStyle = palette.accent;
        context.fillRect(u + .2, v + .35, .63, .33);
      }
      if (terrain.channel[i] < 2 || terrain.lake[i] && terrain.lake[terrain.downstream[i]]) continue;
      const next = terrain.downstream[i];
      if (next < 0) continue;
      const width = Math.max(.48, riverHalfWidth(terrain.flow[i]) / 12);
      context.globalAlpha = .86;
      context.lineWidth = width;
      const [start, controlA, controlB, end] = terrain.channelCurve(i).map(point => point.map(value => value / TERRAIN_TILE_SPAN));
      context.strokeStyle = terrain.estuary[i] ? tidalRiver : river;
      if (terrain.lake[i] !== terrain.lake[next]) {
        const mouth = context.createLinearGradient(...start, ...end);
        const intoLake = terrain.lake[next];
        mouth.addColorStop(intoLake ? 0 : 1, river);
        mouth.addColorStop(intoLake ? .9 : .1, "transparent");
        context.strokeStyle = mouth;
      }
      context.beginPath();
      context.moveTo(...start);
      context.bezierCurveTo(...controlA, ...controlB, ...end);
      context.stroke();
    }
  }
  rapids.paintAtlas(context);
  return canvas;
}
