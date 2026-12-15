import { clamp, hash, mix } from "../math.js";
import { Road, ROAD_SURFACES } from "../world/roads.js";
import { PLACEMENT_CELL_SIZE, TILE_HEIGHT, project, unproject } from "../world/grid.js";
import { path, polygon } from "./chunk-surface.js";
import { paintCloseRoadDetail } from "./road-detail.js";

// A cell's projected height sets the nominal width unit for road profiles.
const cellWidth = TILE_HEIGHT * PLACEMENT_CELL_SIZE;
const rampLength = cellWidth * 4;
export const roadWidth = surface => ROAD_SURFACES[surface].widthCells * cellWidth;
const deckHalf = surface => ROAD_SURFACES[surface].deckCells * cellWidth / 2;

const SURFACES = {
  [Road.STONE]: { width: roadWidth(Road.STONE), edge: "#58594d", fill: "#a7a695", light: "#c5c3ad", dark: "#77796d" },
  [Road.GRAVEL]: { width: roadWidth(Road.GRAVEL), edge: "#615742", fill: "#9c8968", light: "#cbb593", dark: "#695d48" },
  [Road.MUD]: { width: roadWidth(Road.MUD), edge: "#5f5841", fill: "#796046", light: "#a38763", dark: "#594737" },
};

function stroke(context, points, width, color) {
  path(context, points);
  context.lineWidth = width;
  context.strokeStyle = color;
  context.stroke();
}

function roadSegments(points, seed, surface) {
  const segments = [];
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1];
    const [xx, yy] = points[i];
    const length = Math.hypot(xx - x, yy - y);
    if (!length) continue;
    const steps = Math.ceil(length / 2);
    const nx = (y - yy) / length, ny = (xx - x) / length;
    for (let j = 0; j < steps; j++) {
      const p = [mix(x, xx, j / steps), mix(y, yy, j / steps)];
      const q = [mix(x, xx, (j + 1) / steps), mix(y, yy, (j + 1) / steps)];
      segments.push({p, q, nx, ny, seed: seed + segments.length, surface, start: run + length * j / steps, roadSeed: seed});
    }
    run += length;
  }
  return segments;
}

function paving(context, at, from, to, half, seed, tier) {
  const count = Math.max(1, Math.ceil((to - from) / 1.78));
  const stones = ["#7d8279", "#a3a297", "#aead9d", "#929789", "#b7b19b",
    "#8b897d", "#9c9d90", "#a49a8d"];
  for (let row = 0; row < count; row++) {
    const start = mix(from, to, row / count);
    const end = mix(from, to, (row + 1) / count);
    const rowSeed = seed + row * 191;
    const columns = hash(rowSeed, 0, 143) < .28 ? 4 : 3;
    let left = -half;
    for (let col = 0; col < columns; col++) {
      const id = rowSeed + col;
      const last = col === columns - 1;
      const right = last ? half : mix(-half, half, (col + 1) / columns)
        + (hash(id, 0, 145) - .5) * half * .36;
      const edge = .05 + hash(id, 0, 146) * .18;
      const back = start + .04 + hash(id, 0, 149) * .21;
      const front = Math.max(back + .12, end - edge);
      const bevel = .08 + hash(id, 0, 150) * .30;
      const p = at(back + bevel, left + edge);
      const q = at(back, right - bevel);
      const r = at(front - bevel, right - .04);
      const t = at(front, left + bevel * .8);
      const stone = stones[Math.floor(hash(id, 0, 147) * stones.length)];
      polygon(context, [p, at(back,left+bevel), q, at(back+bevel,right-.06),
        r, at(front,right-bevel), t, at(front-bevel,left+.08)], stone);
      if (tier === 2) {
        stroke(context, [t, p, q], .17, "#d3cfb77e");
        stroke(context, [q, r, t], .21, "#53594e8f");
        context.fillStyle = "#636b568f";
        const [sx, sy] = at(mix(back,front,.4), mix(left,right,.55));
        context.fillRect(sx, sy, .33 + edge, .23);
      }
      left = right;
    }
  }
}

function paintSurface(context, segments, surface, tier) {
  if (!segments.length) return;
  const {width, edge, fill, light, dark} = SURFACES[surface];
  context.lineCap = "round";
  for (const [size, color] of [
    [width + 2.7, edge + "26"], [width + 1.2, edge + "55"], [width, fill + "9c"], [width - 1.2, fill + "de"],
  ]) {
    context.beginPath();
    for (const {p, q} of segments) {
      context.moveTo(...p);
      context.lineTo(...q);
    }
    context.lineWidth = size;
    context.strokeStyle = color;
    context.stroke();
  }
  if (tier === 0) return;
  if (tier === 2) {
    paintCloseRoadDetail(context,segments,surface,width);
    return;
  }

  for (const {p, q, nx, ny, seed} of segments) {
    const [x, y] = p, [xx, yy] = q;
    if (surface === Road.MUD) {
      for (const offset of [-1.2, 1.2]) {
        stroke(context, [[x+nx*offset,y+ny*offset], [xx+nx*offset,yy+ny*offset]], .43, dark + "aa");
      }
    } else if (surface === Road.STONE) {
      const run = Math.hypot(xx-x, yy-y);
      const at = (d, across) => [mix(x,xx,d/run) + nx*across, mix(y,yy,d/run) + ny*across];
      paving(context, at, 0, run, width * (.37 + hash(seed, 0, 35) * .077), seed, tier);
    }
    for (let i = 0; i < 3; i++) {
      const t = hash(seed, i, 36);
      const side = i % 2 ? -1 : 1;
      const offset = i < 3 ? (hash(seed, i, 37) - .5) * (width - 2)
        : side * (width * .41 + hash(seed, i, 37) * 1.9);
      const size = .24 + hash(seed, i, 38) * (surface === Road.STONE ? .71 : .91);
      context.fillStyle = i % 3 ? light + "89" : dark + "83";
      context.fillRect(mix(x,xx,t) + nx*offset, mix(y,yy,t) + ny*offset, size, size * .63);
    }
  }
}

function makeRamp(segments, first, step, limit, surface) {
  const samples = [];
  let run = 0;
  let index = first;
  for (let n = 0; n < limit && index >= 0 && index < segments.length; n++) {
    const segment = segments[index];
    const [inner, outer] = step < 0 ? [segment.q, segment.p] : [segment.p, segment.q];
    if (!samples.length) samples.push({point:inner, run:0});
    run += Math.hypot(outer[0]-inner[0], outer[1]-inner[1]);
    samples.push({point:outer, run});
    if (run >= rampLength) break;
    index += step;
  }
  for (let i = 0; i < samples.length - 1; i++) {
    Object.assign(segments[first + i * step], {ramp: true,
      clearance: mix(deckHalf(surface), roadWidth(surface) / 2, samples[i].run / run)});
  }
  return {samples, run};
}

function paintRamp(context, ramp, rise, half, deckNormal, surface, tier, stone) {
  if (!ramp.run) return;
  const {samples, run} = ramp;
  const offsets = samples.map(({point}, i) => {
    if (i === 0) return deckNormal;
    const [dx,dy] = direction(samples[Math.max(0,i-1)].point, samples[Math.min(samples.length-1,i+1)].point);
    const sign = -dy*deckNormal[0] + dx*deckNormal[1] >= 0 ? 1 : -1;
    return [-dy*sign, dx*sign];
  });

  function at(distance, side, ground = false) {
    const d = clamp(distance, 0, run);
    const i = samples.findIndex(sample => sample.run >= d);
    const last = samples[Math.max(1,i)];
    const first = samples[Math.max(0,i-1)];
    const t = (d-first.run)/(last.run-first.run);
    const [x, y] = first.point.map((value, axis) => mix(value,last.point[axis],t));
    const n = offsets[Math.max(0,i-1)].map((value, axis) => mix(value,offsets[Math.max(1,i)][axis],t));
    const down = clamp(d / run, 0, 1);
    const height = rise * (1 - down*down*(3 - 2*down));
    const across = side * mix(1, SURFACES[surface].width/(2*half), down);
    return [x+n[0]*across, y+n[1]*across-(ground ? 0 : height)];
  }

  const {edge, dark} = SURFACES[surface];
  const steps = Math.max(1, Math.ceil(run / .75));
  const profile = [...new Set([...samples.map(sample => sample.run),
    ...Array.from({length:steps}, (_,i) => run*i/steps)])].sort((a,b) => a-b);
  const seed = Math.round(samples[0].point[0] + samples[0].point[1]);
  for (const side of [-half, half]) {
    const upper = profile.map(d => at(d,side));
    const base = profile.map(d => at(d,side,true)).reverse();
    polygon(context, [...upper,...base], side < 0 ? edge : stone ? "#70736a" : "#61523e");
    if (tier === 2 && stone) {
      const rows = Math.max(1, Math.ceil(rise / .92));
      const blocks = side < 0 ? ["#585b51","#646659","#6c6e60"] : ["#727368","#808071","#8c8b7a"];
      const face = (d, t) => {
        const [x,y] = at(d,side);
        return [x,mix(y,at(d,side,true)[1],t)];
      };
      for (let row = 0; row < rows; row++) {
        const t = row / rows, bottom = (row + .89) / rows;
        for (let d = -(row % 2) * .82; d < run; d += 1.9) {
          const a = Math.max(0,d), b = Math.min(run,d+1.76);
          const tint = hash(seed,row,Math.round(d*31));
          polygon(context, [face(a,t),face(b,t),face(b,bottom),face(a,bottom)],blocks[Math.floor(tint*3)]);
        }
      }
    } else if (tier === 2) {
      const beam = d => {
        const [x,y] = at(d,side);
        const foot = at(d,side,true)[1];
        return [x,Math.min(foot,y+.59)];
      };
      polygon(context, [...upper,...profile.map(beam).reverse()], side < 0 ? "#553e2e" : "#745336");
      for (let d = 1; d < run*.79; d += 2.9) {
        stroke(context, [at(d,side),at(d,side,true)], .48, "#513b2b");
        stroke(context, [beam(d+.28),at(d+.28,side,true)], .20, "#ae8659");
      }
    } else if (tier > 0) {
      for (let d = 1.1; d < run * .87; d += stone ? 1.85 : 2.8) {
        const top = at(d,side), foot = at(d,side,true);
        stroke(context, [top,foot], .29, dark);
      }
    }
  }
  polygon(context, [
    ...profile.map(d => at(d,-half)), ...profile.slice().reverse().map(d => at(d,half)),
  ], stone ? "#929486" : tier === 2 ? "#6d5139" : "#a28459");
  context.save();
  context.clip();
  if (tier === 2 && stone) {
    paving(context, at, 0, run, half*.84, seed, tier);
    for (const side of [-1,1]) {
      for (let d = 0; d < run; d += 1.9) {
        const b = Math.min(run,d+1.77);
        polygon(context, [at(d,side*half),at(b,side*half),at(b,side*half*.85),at(d,side*half*.85)],
          side < 0 ? "#929182" : "#b0aa94");
      }
    }
  } else if (tier === 2) {
    timberPlanks(context,at,run,half,seed);
    for (const side of [-half,half]) {
      const inner = side*.90;
      polygon(context, [...profile.map(d => at(d,side)),...profile.slice().reverse().map(d => at(d,inner))],
        side < 0 ? "#7b5d40" : "#92714e");
      stroke(context, profile.map(d => at(d,inner)), .22, "#bc976a");
    }
  } else if (tier > 0) {
    const step = stone ? 1.65 : 1.48;
    for (let d = step; d < run; d += step) {
      stroke(context, [at(d,-half*.96),at(d,half*.96)], stone ? .24 : .44, stone ? "#555b53" : "#634d36");
      if (stone) stroke(context, [at(d-step*.5,0),at(d+step*.5,0)], .20, "#c4c0ad");
    }
  }
  context.restore();
  for (const side of [-half, half]) {
    stroke(context, profile.map(d => at(d,side)), .42, stone ? "#66685c" : "#654931");
  }
}

function dressStoneArch(context, at, from, span, half, depth) {
  // Follow the same cubic as the opening so the fitted stones sit on its rim.
  const arch = (t, offset) => {
    const u = 1 - t;
    const d = span * (.15*u**3 + .66*u*u*t + 2.34*u*t*t + .85*t**3);
    const y = depth - 3*u*t*(depth + 1.05);
    const dx = 3*span*(.07*u*u + 1.12*u*t + .07*t*t), dy = 3*(depth + 1.05)*(2*t - 1);
    const length = Math.hypot(dx,dy);
    return at(from+d+offset*dy/length,half,y-offset*dx/length);
  };
  const count = Math.max(7, Math.round(span * .48));
  for (let i = 0; i < count; i++) {
    const a = i / count, b = (i + .9) / count;
    const outer = i === (count >> 1) ? 1.43 : 1.02;
    polygon(context, [arch(a,.04),arch(b,.04),arch(b,outer),arch(a,outer)],
      i % 3 === 0 ? "#b0ad98" : i % 3 === 1 ? "#8a8c7c" : "#999987");
    stroke(context, [arch(a,outer),arch(b,outer)], .22, "#d0c8ad84");
    stroke(context, [arch(a,.04),arch(b,.04)], .29, "#414a43");
  }
}

function paintParapets(context, at, length, half) {
  for (const side of [-half,half]) {
    const face = side < 0 ? "#62665b" : "#747569";
    const cap = side < 0 ? "#a6a68f" : "#bdb8a0";
    for (let d = 0; d < length; d += 2.85) {
      const end = Math.min(d+2.71,length);
      polygon(context, [at(d,side,-1.22), at(end,side,-1.22), at(end,side,.65), at(d,side,.65)], face);
      polygon(context, [at(d,side-.64,-1.22), at(end,side-.64,-1.22),
        at(end,side+.56,-1.22), at(d,side+.56,-1.22)], cap);
      stroke(context, [at(d,side+.56,-1.22), at(end,side+.56,-1.22)], .26, "#665f4caf");
    }
  }
}

function timberSupports(context, at, length, half, rise) {
  const bays = Math.max(1, Math.ceil(length / 8));
  const span = length / bays;
  for (let bay = 0; bay < bays; bay++) {
    const d = (bay + .5) * span;
    const foot = at(d,half,rise+4.75);
    stroke(context, [at(d,-half,rise+3.2),at(d,-half,.6)], 1.2, "#564638");
    stroke(context, [foot,at(d,half,.35)], 1.55, "#4b392c");
    stroke(context, [at(d+.37,half,rise+4.5),at(d+.37,half,1.1)], .37, "#9c7953");
    stroke(context, [at(d,-half-.3,1.32),at(d,half+.55,1.32)], 1.15, "#6b4e35");
    if (bay + 1 < bays) {
      const top = at(d+span,half,1.02);
      stroke(context, [foot,top], .95, "#674d35");
      stroke(context, [at(d,half,rise+4.12),at(d+span,half,.62)], .28, "#99744e");
    }
  }
  polygon(context, [at(0,half),at(length,half),at(length,half,1.45),at(0,half,1.45)], "#62462e");
  stroke(context, [at(0,half,.48),at(length,half,.48)], .32, "#bd986a");
}

function timberPlanks(context, at, length, half, seed) {
  const count = Math.max(1,Math.round(length/1.46));
  const colors = ["#a3835b","#b49366","#98764f","#ad9066","#927452"];
  for (let i = 0; i < count; i++) {
    const a = length * i / count;
    const b = length * (i+1) / count;
    const back = mix(a,b,.15), front = mix(a,b,.94);
    const tone = colors[Math.floor(hash(seed,i,153)*colors.length)];
    polygon(context, [at(back,-half),at(front,-half),at(front,half),at(back,half)], tone);
    stroke(context, [at(back,-half),at(back,half)], .2, "#d0ae7f");
    for (let knot = 0; knot < 2; knot++) {
      const s = mix(-half*.73,half*.48,hash(seed,i*2+knot,154));
      const d = mix(back,front,.35+knot*.3);
      stroke(context, [at(d,s),at(d+.08,Math.min(half-.34,s+half*.38))], .19,
        knot === 0 ? "#654832c7" : "#d0ae7fba");
    }
    for (const side of [-half+.64,half-.64]) {
      const [x,y] = at(mix(back,front,.54),side);
      context.fillStyle = "#49433a";
      context.fillRect(x-.18,y-.18,.36,.36);
      context.fillStyle = "#b8ae94";
      context.fillRect(x-.13,y-.18,.15,.15);
    }
  }
}

function paintBridgeShadow(context, start, end, length, half) {
  const [x,y] = start.map((value,i) => mix(value,end[i],.5));
  context.save();
  context.translate(x,y+2.2);
  context.rotate(Math.atan2(end[1]-start[1],end[0]-start[0]));
  context.scale(length*.58,half+2.7);
  const shade = context.createRadialGradient(0,0,0,0,0,1);
  shade.addColorStop(0,"#233d4044");
  shade.addColorStop(.55,"#233d4030");
  shade.addColorStop(.84,"#233d4013");
  shade.addColorStop(1,"#233d4000");
  context.fillStyle = shade;
  context.fillRect(-1,-1,2,2);
  context.restore();
}

function paintBridge(context, bridge, tier) {
  const {start, end, surface, ramps, rise} = bridge;
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (!length) return;
  const face = dx >= 0 ? 1 : -1;
  const nx = -dy / length * face, ny = dx / length * face;
  const stone = ROAD_SURFACES[surface].bridge === "stone";
  const half = deckHalf(surface);
  const at = (d, side = 0, drop = 0) =>
    [start[0] + d * dx / length + side * nx, start[1] + d * dy / length + side * ny - rise + drop];
  const rail = (side, drop, width, color) => stroke(context,
    [at(0, side, drop), at(length, side, drop)], width, color);
  const slab = (from, to, left, right, color) =>
    polygon(context, [at(from,left), at(to,left), at(to,right), at(from,right)], color);

  context.lineCap = "butt";
  paintBridgeShadow(context,start,end,length,half);
  for (const ramp of ramps) paintRamp(context, ramp, rise, half, [nx,ny], surface, tier, stone);
  if (stone) {
    const spans = Math.max(1, Math.round(length / 27));
    const span = length / spans;
    const depth = rise + Math.min(6.0, 2.6 + span * .15);
    context.beginPath();
    context.moveTo(...at(0, half));
    context.lineTo(...at(length, half));
    context.lineTo(...at(length, half, depth));
    for (let i = spans - 1; i >= 0; i--) {
      const from = i * span;
      context.lineTo(...at(from + span * .85, half, depth));
      context.bezierCurveTo(...at(from + span * .78, half, -1.05),
        ...at(from + span * .22, half, -1.05), ...at(from + span * .15, half, depth));
      context.lineTo(...at(from, half, depth));
    }
    context.closePath();
    context.fillStyle = "#5d635b";
    context.fill();
    if (tier === 2) {
      context.save();
      context.clip();
      for (let course = 0; course < Math.ceil(depth / 1.17); course++) {
        const y = .35 + course * 1.17;
        for (let d = (course % 2) * 1.1 - 1.3; d < length; d += 2.35) {
          const h = hash(Math.floor(start[0] + d * 31), course, 155);
          const a = Math.max(0, d), b = Math.min(length, d + 2.15);
          if (b <= a) continue;
          polygon(context, [at(a,half,y), at(b,half,y+.08), at(b,half,y+.94), at(a,half,y+.96)],
            h < .33 ? "#686d63" : h < .66 ? "#77786a" : "#5f6259");
          stroke(context, [at(a,half,y), at(b,half,y+.08)], .18, "#a09d878f");
        }
      }
      for (let i = 0; i < spans; i++) dressStoneArch(context,at,i*span,span,half,depth);
      context.restore();
    }
    slab(0, length, -half, half, "#a6a593");
    if (tier > 0) paving(context, at, 0, length, half * .86, Math.round(start[0] + start[1]), tier);
    if (tier === 2) {
      paintParapets(context,at,length,half);
      return;
    }
    rail(-half, 0, 1.65, "#66685c");
    rail(half, 0, 1.85, "#7b7d70");
    rail(half, -.65, .62, "#b7b6a2");
    if (tier > 0) {
      for (let d = 1.5; d < length; d += 2.5) {
        stroke(context, [at(d,half,-.9), at(d,half,.9)], .32, "#53594f");
        stroke(context, [at(d,-half,-.63), at(d,-half,.52)], .28, "#53594f");
      }
    }
    return;
  }

  if (tier === 2) timberSupports(context,at,length,half,rise);
  else for (let d = 2; d <= length - 1; d += 8) {
    if (tier > 0 && d + 4.1 < length) {
      stroke(context, [at(d,half,rise + 4.8), at(d+4.1,half,.4)], .86, "#594735");
    }
    stroke(context, [at(d,half, -.75), at(d,half, rise + 5.1)], 1.55, "#524339");
    stroke(context, [at(d,-half,-.8), at(d,-half, rise + 3.8)], 1.3, "#504037");
  }
  slab(0, length, -half, half, tier === 2 ? "#6d5139" : "#a28459");
  if (tier === 2) timberPlanks(context,at,length,half,Math.round(start[0]+start[1]));
  else if (tier > 0) {
    for (let d = 1.05; d < length; d += 1.48) {
      stroke(context, [at(d,-half), at(d,half)], .44, "#634d36");
    }
  }
  for (const side of [-half, half]) {
    if (tier === 2) {
      rail(side, -.48, .37, "#593f2d");
      for (let d = .56; d < length; d += 5.7) {
        stroke(context, [at(d,side,-2.35),at(d,side,.73)], .95, "#5c422e");
        stroke(context, [at(d+.24,side,-2.29),at(d+.24,side,.42)], .28, "#a88458");
      }
    }
    rail(side, -1.35, 1.05, "#654931");
    rail(side, -1.65, .43, "#c5a075");
    if (tier < 2) for (let d = 1; d < length; d += 5.7) {
      stroke(context, [at(d,side,-2.1), at(d,side,.55)], .78, "#6c4e35");
    }
  }
}

function pointDistanceSquared(x, y, [a,b], [c,d]) {
  const dx = c-a, dy = d-b;
  const t = clamp(((x-a)*dx + (y-b)*dy) / (dx*dx + dy*dy || 1), 0, 1);
  return (x-a-dx*t)**2 + (y-b-dy*t)**2;
}

export function roadPlacementCell(u, v, size) {
  const corners = [project(u,v), project(u+size,v), project(u+size,v+size), project(u,v+size)];
  return {u, v, size, corners, bounds: [corners[3][0], corners[0][1], corners[1][0], corners[2][1]]};
}

function corridorOverlapsCell({u,v,size,corners,bounds}, p, q, half) {
  const [left,top,right,bottom] = bounds;
  if (Math.max(p[0],q[0])+half < left || Math.min(p[0],q[0])-half > right
    || Math.max(p[1],q[1])+half < top || Math.min(p[1],q[1])-half > bottom) return false;
  // Placement reserves the road surface. Feathered verge texture can meet neighboring plots.
  const radius = half**2 - 1e-8;
  const a = unproject(...p), b = unproject(...q);
  let enter = 0, exit = 1;
  for (const [i, start] of [u,v].entries()) {
    const delta = b[i]-a[i];
    if (!delta) {
      if (a[i] < start || a[i] > start+size) enter = Infinity;
      continue;
    }
    const from = (start-a[i])/delta, to = (start+size-a[i])/delta;
    enter = Math.max(enter, Math.min(from,to));
    exit = Math.min(exit, Math.max(from,to));
  }
  if (enter <= exit) return true;
  return corners.some(([x,y], i) => {
    const next = corners[(i+1)%corners.length];
    return pointDistanceSquared(x,y,p,q) < radius
      || pointDistanceSquared(...p,corners[i],next) < radius
      || pointDistanceSquared(...q,corners[i],next) < radius;
  });
}

function roadCoversCellCenter(cell, from, to, widthCells) {
  const [ax,ay] = unproject(...from);
  const [bx,by] = unproject(...to);
  const dx=bx-ax, dy=by-ay;
  const length=Math.hypot(dx,dy);
  if (!length) return false;
  const x=cell.u+cell.size/2-ax, y=cell.v+cell.size/2-ay;
  const t=clamp((x*dx+y*dy)/(length*length),0,1);
  const half=widthCells*PLACEMENT_CELL_SIZE/2;
  const distance=Math.hypot(x-dx*t,y-dy*t);
  if (Math.abs(distance-half)>1e-8) return distance<half;
  // Pick one side of an exact tie, independent of the direction of the route.
  return (x*dy-y*dx)*(dx<0 || (dx===0 && dy<0) ? -1 : 1)>0;
}

function segmentOccupies(cell, {p,q,surface,clearance}) {
  return clearance === undefined ? roadCoversCellCenter(cell,p,q,ROAD_SURFACES[surface].widthCells)
    : corridorOverlapsCell(cell,p,q,clearance);
}

export function* roadFootprintCells(segments) {
  const size=PLACEMENT_CELL_SIZE;
  const seen=new Set();
  for (const segment of segments) {
    const a=unproject(...segment.p), b=unproject(...segment.q);
    const pad=segment.clearance === undefined ? 2 : 3;
    const fromU=Math.floor(Math.min(a[0],b[0])/size)-pad, toU=Math.floor(Math.max(a[0],b[0])/size)+pad;
    const fromV=Math.floor(Math.min(a[1],b[1])/size)-pad, toV=Math.floor(Math.max(a[1],b[1])/size)+pad;
    for (let v=fromV;v<=toV;v++) for (let u=fromU;u<=toU;u++) {
      const key=u+","+v;
      if (seen.has(key)) continue;
      const cell=roadPlacementCell(u*size,v*size,size);
      if (!segmentOccupies(cell,segment)) continue;
      seen.add(key);
      yield cell;
    }
  }
}

export function farmTrackOccupies(cell, points) {
  return points.some((point, i) => i > 0
    && roadCoversCellCenter(cell, points[i-1], point, ROAD_SURFACES[Road.MUD].widthCells));
}

export function paintRoadSample(canvas, surface) {
  canvas.width=120;
  canvas.height=64;
  const context=canvas.getContext("2d");
  context.scale(3,3);
  context.fillStyle="#5f6947";
  context.fillRect(0,0,40,22);
  const points=[[-4,11],[44,11]];
  paintSurface(context,roadSegments(points,327,surface),surface,2);
}

export function paintFarmTrack(context, points, tier) {
  paintSurface(context, roadSegments(points, Math.round(points[0][0] + points[0][1]), Road.MUD), Road.MUD, tier);
}

function direction(a, b) {
  const x = b[0]-a[0], y = b[1]-a[1];
  const length = Math.hypot(x, y) || 1;
  return [x/length,y/length];
}

function approachCurve(a, b, startTangent, endTangent) {
  const span = Math.hypot(b[0]-a[0], b[1]-a[1]);
  const handle = span * .48;
  const p = [a[0]+startTangent[0]*handle, a[1]+startTangent[1]*handle];
  const q = [b[0]-endTangent[0]*handle, b[1]-endTangent[1]*handle];
  const steps = Math.max(5, Math.ceil(span / 1.3));
  return Array.from({length: steps + 1}, (_, k) => {
    const t = k / steps, s = 1 - t;
    return a.map((value, axis) => s**3 * value + 3*s*s*t*p[axis] + 3*s*t*t*q[axis] + t**3*b[axis]);
  });
}

function crossingsAndApproaches(segments, surface, waterways, landAt) {
  const points = [segments[0].p, ...segments.map(segment => segment.q)];
  const crossings = [];
  let current;
  for (let i = 0; i < segments.length; i++) {
    const {p, q} = segments[i];
    const edge = waterways.distance((p[0]+q[0])/2, (p[1]+q[1])/2);
    if (edge < 2.75) {
      current ??= {first:i, wet:false};
      current.last = i + 1;
      current.wet ||= edge < 0;
    } else if (current) {
      if (current.wet) crossings.push(current);
      current = null;
    }
  }
  if (current?.wet) crossings.push(current);

  const replacements = [];
  const bridges = [];
  const dry = curve => curve.every(([x,y]) => landAt(x,y) && waterways.distance(x,y) >= 0);
  for (const [i, {first, last}] of crossings.entries()) {
    const start = points[first], end = points[last];
    const axis = direction(start, end);
    bridges.push({start, end, surface});
    replacements.push({first, last, points:[start, end]});
    const previous = crossings[i-1]?.last ?? 0;
    const next = crossings[i+1]?.first ?? points.length - 1;
    const leftLimit = i > 0 ? Math.ceil((previous + first) / 2) : 0;
    const rightLimit = i+1 < crossings.length ? Math.floor((next + last) / 2) : points.length - 1;
    for (const limit of [16, 12, 8, 5]) {
      const left = Math.max(leftLimit, first - limit);
      if (first - left < 3) continue;
      const tangent = direction(points[Math.max(0,left-2)], points[left+1]);
      const curve = approachCurve(points[left], start, tangent, axis);
      if (!dry(curve)) continue;
      replacements.push({first:left, last:first, points:curve});
      break;
    }
    for (const limit of [16, 12, 8, 5]) {
      const right = Math.min(rightLimit, last + limit);
      if (right - last < 3) continue;
      const tangent = direction(points[right-1], points[Math.min(points.length-1,right+2)]);
      const curve = approachCurve(end, points[right], axis, tangent);
      if (!dry(curve)) continue;
      replacements.push({first:last, last:right, points:curve});
      break;
    }
  }
  if (!crossings.length) return {points, bridges};
  const aligned = [];
  let cursor = 0;
  for (const part of replacements.sort((a,b) => a.first-b.first)) {
    aligned.push(...points.slice(cursor, part.first), ...part.points.slice(0,-1));
    cursor = part.last;
  }
  aligned.push(...points.slice(cursor));
  return {points:aligned, bridges};
}

export function makeRoadPainter(roads, waterways, landAt = () => true) {
  const buckets = new Map();
  const bridges = [];
  const cell = 64;
  const key = (x, y) => x + ',' + y;
  function near(left, top, right, bottom) {
    const found = [];
    for (let y = Math.floor(top / cell); y <= Math.floor(bottom / cell); y++) {
      for (let x = Math.floor(left / cell); x <= Math.floor(right / cell); x++) {
        found.push(...(buckets.get(key(x,y)) ?? []));
      }
    }
    return found;
  }

  // Ripples test several points along every crest. Index the entire deck
  // so those tests only visit bridges in the same part of the map.
  const decks = new Map();
  function indexDeck(bridge, adding) {
    const {start: [a,b], end: [c,d], rise, surface} = bridge;
    const pad = deckHalf(surface) + 1 + rise;
    for (let y = Math.floor((Math.min(b,d) - pad) / cell); y <= Math.floor((Math.max(b,d) + pad) / cell); y++) {
      for (let x = Math.floor((Math.min(a,c) - pad) / cell); x <= Math.floor((Math.max(a,c) + pad) / cell); x++) {
        const id = key(x, y);
        if (adding) {
          if (!decks.has(id)) decks.set(id, new Set());
          decks.get(id).add(bridge);
        } else {
          const bucket = decks.get(id);
          if (bucket?.delete(bridge) && !bucket.size) decks.delete(id);
        }
      }
    }
  }

  let nextSeed = 0;

  function prepare({points, surface}) {
    const seed = nextSeed * 100003;
    const original = roadSegments(points, seed, surface);
    if (!original.length) return {points,segments:[],bridges:[]};
    const adjusted = crossingsAndApproaches(original, surface, waterways, landAt);
    const segments = adjusted.bridges.length ? roadSegments(adjusted.points, seed, surface) : original;
    const crossings = adjusted.bridges.map(bridge => ({
      ...bridge,
      first: segments.findIndex(({p}) => Math.hypot(p[0]-bridge.start[0], p[1]-bridge.start[1]) < 1e-7),
      last: segments.findIndex(({q}) => Math.hypot(q[0]-bridge.end[0], q[1]-bridge.end[1]) < 1e-7),
    }));
    const crossingsWithRamps = [];
    for (const [i, bridge] of crossings.entries()) {
      const {first, last} = bridge;
      const previous = crossings[i-1]?.last ?? -1;
      const next = crossings[i+1]?.first ?? segments.length;
      const left = i > 0 ? Math.floor((first - previous - 1) / 2) : first;
      const right = i+1 < crossings.length ? Math.ceil((next - last - 1) / 2) : segments.length - last - 1;
      const ramps = [makeRamp(segments,first-1,-1,left,surface), makeRamp(segments,last+1,1,right,surface)];
      const rise = Math.min(surface === Road.STONE ? 3.3 : 2.7, Math.min(...ramps.map(ramp => ramp.run)) * .29);
      for (let j = Math.max(0, first); j <= last; j++) {
        Object.assign(segments[j], {ramp:true, clearance:deckHalf(surface)});
      }
      const startIndex=first-Math.max(0,ramps[0].samples.length-1);
      const endIndex=last+Math.max(0,ramps[1].samples.length-1);
      const crossing={...bridge, ramps, rise, startIndex, endIndex};
      for (let j=first;j<=last;j++) segments[j].lift=rise;
      crossingsWithRamps.push(crossing);
    }
    return {points:adjusted.points,segments,bridges:crossingsWithRamps};
  }

  function add({segments, bridges: newBridges}) {
    nextSeed++;
    bridges.push(...newBridges);
    for (const bridge of newBridges) indexDeck(bridge, true);
    for (const segment of segments) {
      const [x,y] = segment.p;
      const id = key(Math.floor(x / cell), Math.floor(y / cell));
      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id).push(segment);
    }
  }

  const existing = roads.map(road => {
    const prepared=prepare(road);
    add(prepared);
    return {road,prepared};
  });

  function remove({segments,bridges: removedBridges}) {
    for (const bridge of removedBridges) {
      indexDeck(bridge, false);
      const index=bridges.indexOf(bridge);
      if (index>=0) bridges.splice(index,1);
    }
    for (const segment of segments) {
      const [x,y]=segment.p;
      const id=key(Math.floor(x/cell),Math.floor(y/cell));
      const list=buckets.get(id);
      const index=list?.indexOf(segment) ?? -1;
      if (index>=0) list.splice(index,1);
      if (list && !list.length) buckets.delete(id);
    }
  }

  function pick(x,y,radius) {
    const pad=radius+7;
    let nearest=Infinity, section=null;
    for (const {p,q,lift=0,surface,clearance,section: owner} of near(x-pad,y-pad,x+pad,y+pad)) {
      if (!owner) continue;
      const d=pointDistanceSquared(x,y+lift,p,q);
      if (d>Math.max(radius,clearance ?? roadWidth(surface)/2)**2 || d>=nearest) continue;
      nearest=d;
      section=owner;
    }
    return section;
  }

  function paint(context, [left, top, right, bottom], crossings, tier) {
    if (crossings) {
      for (const bridge of bridges) {
        const [x, y] = bridge.start, [xx, yy] = bridge.end;
        if (Math.max(x,xx)+28 >= left && Math.min(x,xx)-28 <= right
          && Math.max(y,yy)+28 >= top && Math.min(y,yy)-28 <= bottom) paintBridge(context, bridge, tier);
      }
      return;
    }
    const local = near(left-10,top-10,right+10,bottom+10).filter(({p, ramp}) =>
      !ramp && p[0]>=left-10 && p[0]<=right+10 && p[1]>=top-10 && p[1]<=bottom+10);
    for (const surface of [Road.MUD, Road.GRAVEL, Road.STONE]) {
      paintSurface(context, local.filter(segment => segment.surface === surface), surface, tier);
    }
  }

  function distance(x, y, radius = 36) {
    let nearest = Infinity;
    const pad = radius + 2;
    for (const {p, q} of near(x-pad,y-pad,x+pad,y+pad)) {
      const dx = q[0]-p[0], dy = q[1]-p[1];
      const t = clamp(((x-p[0])*dx+(y-p[1])*dy)/(dx*dx+dy*dy || 1), 0, 1);
      nearest = Math.min(nearest, Math.hypot(x-p[0]-dx*t, y-p[1]-dy*t));
    }
    return nearest;
  }

  function occupies(cell) {
    const [left, top, right, bottom] = cell.bounds;
    const pad = deckHalf(Road.STONE) + 3;
    return near(left-pad, top-pad, right+pad, bottom+pad).some(({p,q,surface,clearance}) =>
      segmentOccupies(cell,{p,q,surface,clearance}));
  }

  // Sample the road footprint, excluding the decorative verge. At a
  // junction the faster surface wins, regardless of placement order.
  function walkingSpeed(x,y) {
    const [u,v]=unproject(x,y);
    const sample={u,v,size:0};
    let speed=1;
    for(const {p,q,surface,clearance} of near(x-6,y-6,x+6,y+6)) {
      const {villagerSpeed,widthCells}=ROAD_SURFACES[surface];
      if(villagerSpeed<=speed) continue;
      if(clearance===undefined ? roadCoversCellCenter(sample,p,q,widthCells)
        : pointDistanceSquared(x,y,p,q)<=clearance**2) speed=villagerSpeed;
    }
    return speed;
  }

  function bridgeAt(x, y) {
    const nearby = decks.get(key(Math.floor(x / cell), Math.floor(y / cell)));
    if (!nearby) return false;
    for (const {start: [a,b], end: [c,d], rise, surface} of nearby) {
      const dx = c-a, dy = d-b;
      const t = ((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy || 1);
      if (t >= 0 && t <= 1 && Math.hypot(x-a-dx*t, y-b-dy*t) < deckHalf(surface) + 1 + rise) return true;
    }
    return false;
  }

  return {paint, distance, walkingSpeed, bridgeAt, occupies, prepare, add, remove, pick, existing};
}
