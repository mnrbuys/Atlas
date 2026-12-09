import { Road } from "../world/roads.js";
import { terrainColor } from "./ground.js";
import { BIOME_PALETTES, Biome, MAP_HEIGHT, MAP_SCALE, MAP_WIDTH } from "../config.js";
import { unproject } from "../world/grid.js";
import { hash } from "../math.js";
import { riverHalfWidth } from "../world/channel-width.js";

export function makeAtlasCanvas(terrain, shoreline, roads) {
  const canvas = document.createElement("canvas");
  canvas.width = MAP_WIDTH;
  canvas.height = MAP_HEIGHT;
  const context = canvas.getContext("2d");
  const image = context.createImageData(MAP_WIDTH, MAP_HEIGHT);
  const color = [0, 0, 0];
  for (let v = 0; v < MAP_HEIGHT; v++) {
    for (let u = 0; u < MAP_WIDTH; u++) {
      const i = v * MAP_WIDTH + u;
      terrainColor(terrain, i, u, v, color);
      const biome = terrain.biome[i];
      const muted = terrain.land[i] ? [222, 207, 167] : [111, 154, 153];
      const paper = terrain.land[i] ? .095 : biome === Biome.DEEP_OCEAN ? .10 : .16;
      for (let channel = 0; channel < 3; channel++) {
        const tint = terrain.land[i] ? 0 : shoreline.influence[i] * (channel === 0 ? 18 : channel === 1 ? 7 : -3);
        image.data[i * 4 + channel] = color[channel] * (1 - paper) + muted[channel] * paper + tint;
      }
      image.data[i * 4 + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  context.lineCap = "round";

  for (let v = 1; v < MAP_HEIGHT - 1; v++) {
    for (let u = 1; u < MAP_WIDTH - 1; u++) {
      const i = v * MAP_WIDTH + u;
      const palette = BIOME_PALETTES[terrain.biome[i]];
      if (terrain.land[i] && hash(u, v, 72) > .79) {
        context.globalAlpha = .38;
        context.fillStyle = palette.accent;
        context.fillRect(u + .2, v + .35, .63, .33);
      }
      if (!terrain.channel[i]) continue;
      const next = terrain.downstream[i];
      if (next < 0) continue;
      const width = Math.max(.23, riverHalfWidth(terrain.flow[i]) / 17) * MAP_SCALE;
      context.globalAlpha = .86;
      context.lineWidth = width;
      context.strokeStyle = terrain.estuary[i] ? "#85b8b0" : "#4b8e9b";
      context.beginPath();
      const [start, controlA, controlB, end] = terrain.channelCurve(i);
      context.moveTo(...start);
      context.bezierCurveTo(...controlA, ...controlB, ...end);
      context.stroke();
    }
  }
  context.globalAlpha = .8;
  for (const [surface, color, width] of [
    [Road.MUD, "#806247", .31], [Road.GRAVEL, "#af9368", .44], [Road.STONE, "#d0bd96", .58],
  ]) {
    context.strokeStyle = color;
    context.lineWidth = width * MAP_SCALE;
    for (const {points} of roads.filter(road => road.surface === surface)) {
      context.beginPath();
      context.moveTo(...unproject(...points[0]));
      for (const point of points.slice(1)) context.lineTo(...unproject(...point));
      context.stroke();
    }
  }
  return canvas;
}
