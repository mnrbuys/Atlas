import { clamp, mix } from "../math.js";

export function densify(points) {
  const result = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax,ay] = points[i-1], [bx,by] = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx-ax, by-ay) / 1.35));
    for (let step = 1; step <= steps; step++) {
      result.push([mix(ax,bx,step/steps), mix(ay,by,step/steps)]);
    }
  }
  return result;
}

function findRiver(terrain, centerline, point, direction, radius) {
  const [u,v] = point;
  const directionLength = Math.hypot(...direction);
  if (!directionLength) return null;
  let match = null, best = radius ** 2;
  const reachRadius = Math.ceil(radius) + 1;
  for (let y = Math.floor(v) - reachRadius; y <= Math.floor(v) + reachRadius; y++) {
    for (let x = Math.floor(u) - reachRadius; x <= Math.floor(u) + reachRadius; x++) {
      const index = terrain.sampleIndex(x,y);
      if (!terrain.channel[index]) continue;
      const points = centerline(index);
      if (!points) continue;
      const start = points[0], end = points.at(-1);
      const dx = end[0] - start[0], dy = end[1] - start[1];
      const length = Math.hypot(dx,dy);
      if (!length) continue;
      const parallel = Math.abs(dx * direction[0] + dy * direction[1]) / (length * directionLength);
      if (parallel < .64) continue;
      for (let j = 1; j < points.length; j++) {
        const a = points[j-1], b = points[j];
        const sx = b[0] - a[0], sy = b[1] - a[1];
        const f = clamp(((u-a[0])*sx + (v-a[1])*sy) / (sx*sx + sy*sy || 1), 0, 1);
        const bx = a[0] + sx*f, by = a[1] + sy*f;
        const score = (u-bx)**2 + (v-by)**2 + (1-parallel) * .55 + (terrain.channel[index] === 1 ? .22 : 0);
        if (score >= best) continue;
        best = score;
        match = {index, position: j-1+f, point: [bx,by]};
      }
    }
  }
  return match;
}

function downstreamSpan(terrain, centerline, a, b) {
  let index = a.index, position = a.position;
  const result = [a.point];
  for (let hop = 0; hop < 7; hop++) {
    const points = centerline(index);
    if (!points) return null;
    if (index === b.index) {
      if (position > b.position) return null;
      for (let i = Math.floor(position)+1; i < b.position; i++) result.push(points[i]);
      result.push(b.point);
      return result;
    }
    result.push(...points.slice(Math.floor(position) + 1));
    index = terrain.downstream[index];
    position = 0;
  }
  return null;
}

function spanLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i-1][0], points[i][1] - points[i-1][1]);
  }
  return length;
}

export function alignRiverFrontier(terrain, centerline, controlPath, radius) {
  const path = densify(controlPath);
  const matches = path.map((point, i) => {
    if (i === 0 || i === path.length-1) return null; // Keep common realm junctions fixed.
    const a = path[i-1], b = path[i+1];
    return findRiver(terrain, centerline, point, [b[0]-a[0], b[1]-a[1]], radius);
  });
  const links = matches.slice(1).map((b, i) => {
    const a = matches[i];
    if (!a || !b) return null;
    const forward = downstreamSpan(terrain, centerline, a,b);
    const span = forward ?? downstreamSpan(terrain, centerline, b,a)?.reverse();
    // Ignore close passes across a bend that would send the boundary far from its corridor.
    return span && spanLength(span) <= 5.25 ? {span, forward: Boolean(forward)} : null;
  });
  const points = [path[0]], riverSpans = [];
  for (let i = 0; i < links.length;) {
    const link = links[i];
    if (!link || links[i+1]?.forward !== link.forward) {
      points.push(path[++i]);
      continue;
    }
    const start = i;
    const span = link.span.slice();
    for (i++; links[i]?.forward === link.forward; i++) span.push(...links[i].span.slice(1));
    if (points.at(-1) === path[start]) points.pop();
    points.push(...span);
    riverSpans.push(span);
  }
  return {points, riverSpans};
}
