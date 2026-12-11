import { TERRAIN_TILE_SPAN } from "../config.js";
import { clamp, fade, hash } from "../math.js";

function cloudTexture(variant) {
  const sprite = document.createElement("canvas");
  sprite.width = 384;
  sprite.height = 174;
  const ink = sprite.getContext("2d");
  ink.scale(1, .59);
  for (let lobe = 0; lobe < 34; lobe++) {
    const x = 62 + hash(variant, lobe, 302) * 258;
    const center = Math.sin(x * .014 + variant) * 29;
    const y = 137 + center + (hash(variant, lobe, 303) - .5) * 85;
    const radius = 22 + hash(variant, lobe, 304) * 39;
    const mist = ink.createRadialGradient(x - 5, y - 8, 0, x, y, radius);
    mist.addColorStop(0, "rgba(243,245,232,.28)");
    mist.addColorStop(.46, "rgba(220,231,225,.14)");
    mist.addColorStop(1, "rgba(204,218,214,0)");
    ink.fillStyle = mist;
    ink.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return sprite;
}

export function makeClouds(sky) {
  const canvas = document.createElement("canvas");
  canvas.className = "sky-clouds";
  sky.appendChild(canvas);
  const ink = canvas.getContext("2d");
  const textures = Array.from({length: 6}, (_, i) => cloudTexture(i));
  let ratio = 1;
  let lastPaint = -Infinity;
  let lastFrame;
  let broadTravel = 0;
  let detailTravel = 0;

  function paintField(camera, opacity, spacing, width, travel, salt) {
    if (opacity < .01) return;
    const [left, top, right, bottom] = camera.bounds();
    const driftX = travel;
    const driftY = -driftX * .19;
    const margin = width * 2.7;
    const rowStep = spacing * .65;
    for (let row = Math.floor((top - driftY - margin) / rowStep);
      row <= Math.ceil((bottom - driftY + margin) / rowStep); row++) {
      for (let col = Math.floor((left - driftX - margin) / spacing);
        col <= Math.ceil((right - driftX + margin) / spacing); col++) {
        const seed = hash(col, row, salt);
        if (seed < .17) continue;
        const x = (col + hash(col, row, salt + 1) * 1.30) * spacing + driftX;
        const y = (row + hash(col, row, salt + 2) * 1.30) * rowStep + driftY;
        const cluster = seed > .68;
        const count = cluster ? (seed > .88 ? 4 : 3) : 1;
        const diameter = width * (cluster ? .84 + seed * .55 : .27 + seed * .81);
        for (let i = 0; i < count; i++) {
          const dx = (i - (count - 1) * .5) * diameter * .41;
          const dy = (hash(col, row, salt + 11 + i) - .5) * diameter * .50;
          const [sx, sy] = camera.screenAt(x + dx, y + dy);
          const w = diameter * (.57 + hash(col, row, salt + 19 + i) * .60) * camera.zoom;
          const h = w * (.28 + hash(col, row, salt + 28 + i) * .24);
          if (sx + w * .5 < 0 || sx - w * .5 > camera.width
            || sy + h * .5 < 0 || sy - h * .5 > camera.height) continue;
          ink.globalAlpha = opacity * (cluster ? .56 : .74);
          const texture = textures[Math.floor(hash(col, row, salt + 45 + i) * textures.length)];
          ink.drawImage(texture, sx - w * .5, sy - h * .5, w, h);
        }
      }
    }
  }

  return {
    resize(width, height) {
      ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      lastPaint = -Infinity;
    },
    draw(camera, now, moved) {
      const drifting = !camera.reducedMotion && !document.hidden;
      if (drifting && lastFrame !== undefined) {
        const dt = Math.min(.20, (now - lastFrame) / 1000);
        const [a, b, c, d] = camera.projection;
        // Keep the wind perceptible in the overview without making nearby clouds race by.
        const projected = camera.zoom * Math.hypot(a - .19 * c, b - .19 * d);
        broadTravel += clamp(2.0 / projected, 8, 420 * TERRAIN_TILE_SPAN) * dt;
        detailTravel += clamp(4.0 / projected, .7, 35) * dt;
      }
      lastFrame = now;
      if (!moved && (now - lastPaint < 1000 / 30 || (!drifting && Number.isFinite(lastPaint)))) return;
      lastPaint = now;
      ink.setTransform(ratio, 0, 0, ratio, 0, 0);
      ink.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
      const detail = fade(clamp((camera.zoom - .17) / .54, 0, 1));
      const broad = 1 - fade(clamp((camera.zoom - .072) / .32, 0, 1));
      paintField(camera, broad * .52, 5400 * TERRAIN_TILE_SPAN, 3100 * TERRAIN_TILE_SPAN, broadTravel, 411);
      paintField(camera, detail * .70, 390, 170, detailTravel, 403);
    },
  };
}
