import { clamp, hash, mix } from '../math.js';
import { Road } from '../world/roads.js';

// Step 2 road dressing. Everything stays inside the road's own one-cell
// corridor: edges are broken up by letting the surface fall short of the
// verge, never by spreading material onto neighbouring cells. Edges that
// touch another road stay full width so adjoining roads read as one surface.

// Fraction of the half-width the surface always reaches. The rest of the
// verge is filled irregularly.
const EDGE_MIN = { [Road.STONE]: .9, [Road.GRAVEL]: .74, [Road.MUD]: .7 };

export const roadCoreFraction = surface => EDGE_MIN[surface] ?? .8;

// Smooth 1D value noise along the road, keyed to distance so the pattern
// runs on across short segments, curves and chunk edges.
function noise(seed, distance, scale, salt) {
  const x = distance / scale, i = Math.floor(x), t = x - i, s = t * t * (3 - 2 * t);
  return mix(hash(seed, i, salt), hash(seed, i + 1, salt), s);
}

function sample({p, q, start = 0, roadSeed = 0, nx = 0, ny = 0}, spacing, salt, draw) {
  const dx = q[0] - p[0], dy = q[1] - p[1], length = Math.hypot(dx, dy);
  if (!length) return;
  for (let i = Math.floor(start / spacing); i * spacing < start + length; i++) {
    const distance = (i + .5 + (hash(roadSeed, i, salt) - .5) * .7) * spacing - start;
    if (distance < 0 || distance >= length) continue;
    draw(p[0] + dx * distance / length, p[1] + dy * distance / length,
      dx / length, dy / length, nx, ny, i, roadSeed);
  }
}

// Fill the verge between the core and an irregular outer edge on each side.
// `shared(x, y)` reports whether the ground beyond the edge is also road.
export function paintRaggedEdges(ctx, segments, surface, width, color, tier, shared, probe) {
  const half = width / 2, min = roadCoreFraction(surface);
  const step = tier === 0 ? 1.6 : tier === 1 ? .9 : .55;
  const verge = new Path2D();
  for (const {p, q, nx = 0, ny = 0, start = 0, roadSeed = 0} of segments) {
    const dx = q[0] - p[0], dy = q[1] - p[1], length = Math.hypot(dx, dy);
    if (!length) continue;
    const count = Math.max(1, Math.ceil(length / step));
    for (const side of [-1, 1]) {
      const seed = roadSeed + (side < 0 ? 7919 : 104729);
      const outer = [], inner = [];
      for (let k = 0; k <= count; k++) {
        const t = k / count, d = start + length * t;
        const x = p[0] + dx * t, y = p[1] + dy * t;
        let reach = 1;
        if (!shared(x + nx * side * (half + probe), y + ny * side * (half + probe))) {
          const broad = noise(seed, d, 4.2, 211), fine = noise(seed, d, 1.15, 212);
          reach = mix(min, 1, clamp(broad * .62 + fine * .38, 0, 1) ** 1.3);
        }
        outer.push([x + nx * side * half * reach, y + ny * side * half * reach]);
        inner.push([x + nx * side * half * (min - .05), y + ny * side * half * (min - .05)]);
      }
      verge.moveTo(...outer[0]);
      for (let k = 1; k < outer.length; k++) verge.lineTo(...outer[k]);
      for (let k = inner.length - 1; k >= 0; k--) verge.lineTo(...inner[k]);
      verge.closePath();
    }
  }
  ctx.fillStyle = color;
  ctx.fill(verge);
}

// Tonal wear on the surface: damp hollows, sun-dried stretches, puddles in
// the ruts, a grassy crown on quiet tracks and moss along paving edges.
export function paintRoadWear(ctx, segments, surface, width, tier) {
  if (tier === 0 || !segments.length) return;
  const stone = surface === Road.STONE, mud = surface === Road.MUD;
  const damp = new Path2D(), dry = new Path2D();
  const puddles = new Path2D(), water = new Path2D(), glint = new Path2D();
  const blades = new Path2D(), moss = new Path2D();
  const patch = (path, x, y, dx, dy, along, across) => {
    path.moveTo(x + dx * along, y + dy * along);
    path.ellipse(x, y, along, across, Math.atan2(dy, dx), 0, Math.PI * 2);
  };
  for (const segment of segments) {
    sample(segment, 3.6, 221, (x, y, dx, dy, nx, ny, i, seed) => {
      const kind = hash(seed, i, 222);
      if (kind > .62) return;
      const offset = (hash(seed, i, 223) - .5) * width * .34;
      const along = 1 + hash(seed, i, 224) * 1.6, across = width * (.16 + hash(seed, i, 225) * .16);
      patch(kind < .36 ? damp : dry, x + nx * offset, y + ny * offset, dx, dy, along, across);
    });
    if (tier < 2) continue;
    if (!stone) {
      sample(segment, mud ? 7.5 : 10.5, 231, (x, y, dx, dy, nx, ny, i, seed) => {
        if (hash(seed, i, 232) > (mud ? .5 : .32)) return;
        const offset = (hash(seed, i, 233) < .5 ? -1 : 1) * width * .22;
        const along = .45 + hash(seed, i, 234) * .7, across = width * (.09 + hash(seed, i, 235) * .05);
        const px = x + nx * offset, py = y + ny * offset;
        patch(puddles, px, py, dx, dy, along + .14, across + .1);
        patch(water, px, py, dx, dy, along, across);
        glint.moveTo(px - dx * along * .35 - .1, py - dy * along * .35 - across * .3);
        glint.lineTo(px + dx * along * .15 - .1, py + dy * along * .15 - across * .3);
      });
      // A grassy crown survives between the wheel ruts on quieter stretches.
      sample(segment, .42, 241, (x, y, dx, dy, nx, ny, i, seed) => {
        if (noise(seed, i * .42, 7, 242) < .5 || hash(seed, i, 243) > .7) return;
        const offset = (hash(seed, i, 244) - .5) * width * .14;
        const px = x + nx * offset, py = y + ny * offset;
        const tall = .22 + hash(seed, i, 245) * .3, lean = (hash(seed, i, 246) - .5) * .24;
        blades.moveTo(px, py); blades.lineTo(px + lean, py - tall);
        blades.moveTo(px + .12, py); blades.lineTo(px + .12 - lean * .7, py - tall * .75);
      });
    } else {
      sample(segment, .8, 251, (x, y, dx, dy, nx, ny, i, seed) => {
        if (hash(seed, i, 252) > .55) return;
        const side = hash(seed, i, 253) < .5 ? -1 : 1;
        const offset = side * width * (.36 + hash(seed, i, 254) * .1);
        const r = .1 + hash(seed, i, 255) * .16;
        const px = x + nx * offset, py = y + ny * offset;
        moss.moveTo(px + r, py);
        moss.ellipse(px, py, r, r * .65, 0, 0, Math.PI * 2);
      });
    }
  }
  ctx.save();
  ctx.globalAlpha = stone ? .12 : .17;
  ctx.fillStyle = stone ? '#4b4f47' : '#3d3024'; ctx.fill(damp);
  ctx.globalAlpha = stone ? .1 : .13;
  ctx.fillStyle = stone ? '#d2cdb6' : '#cdb48d'; ctx.fill(dry);
  if (tier === 2) {
    ctx.globalAlpha = .55; ctx.fillStyle = '#3f3122'; ctx.fill(puddles);
    ctx.globalAlpha = .62; ctx.fillStyle = '#7d8f92'; ctx.fill(water);
    ctx.globalAlpha = .45; ctx.lineCap = 'round'; ctx.lineWidth = .1; ctx.strokeStyle = '#d8e2df'; ctx.stroke(glint);
    ctx.globalAlpha = .6; ctx.lineWidth = .11; ctx.strokeStyle = '#6a7444'; ctx.stroke(blades);
    ctx.globalAlpha = .38; ctx.fillStyle = '#5e6a3c'; ctx.fill(moss);
  }
  ctx.restore();
}
