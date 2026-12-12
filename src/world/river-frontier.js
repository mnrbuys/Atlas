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

function riverCandidates(terrain, centerline, point, direction, radius) {
  const [u,v] = point;
  const directionLength = Math.hypot(...direction);
  if (!directionLength) return [];
  const matches = [];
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
      if (parallel < .28) continue;
      let match = null, best = radius ** 2;
      for (let j = 1; j < points.length; j++) {
        const a = points[j-1], b = points[j];
        const sx = b[0] - a[0], sy = b[1] - a[1];
        const f = clamp(((u-a[0])*sx + (v-a[1])*sy) / (sx*sx + sy*sy || 1), 0, 1);
        const bx = a[0] + sx*f, by = a[1] + sy*f;
        const score = (u-bx)**2 + (v-by)**2 + (1-parallel) * 1.25 + (terrain.channel[index] === 1 ? .8 : 0);
        if (score >= best) continue;
        best = score;
        match = {index, position: j-1+f, point: [bx,by], score};
      }
      if (match) matches.push(match);
    }
  }
  return matches.sort((a, b) => a.score - b.score).slice(0, 7);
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

function connect(terrain, centerline, from, candidates, direction, gap = 1) {
  return candidates.flatMap(to => {
    const forward = direction !== -1 ? downstreamSpan(terrain, centerline, from, to) : null;
    const backward = !forward && direction !== 1 ? downstreamSpan(terrain, centerline, to, from) : null;
    const span = forward ?? backward?.reverse();
    if (!span) return [];
    const length = spanLength(span);
    return length <= 5.25 * gap ? [{span, to, direction: forward ? 1 : -1, score: to.score + .22 * length}] : [];
  }).sort((a, b) => a.score - b.score);
}

export function alignRiverFrontier(terrain, centerline, controlPath, radius) {
  const path = densify(controlPath);
  const matches = path.map((point, i) => {
    // Shared junctions stay fixed so adjacent political rings meet cleanly.
    if (i === 0 || i === path.length - 1) return [];
    const a = path[i - 1], b = path[i + 1];
    return riverCandidates(terrain, centerline, point, [b[0] - a[0], b[1] - a[1]], radius);
  });
  const points = [path[0]], riverSpans = [];
  for (let i = 1; i < path.length;) {
    // Require a continuous stretch of the same channel before leaving the
    // historical line. This also rules out most brief perpendicular crossings.
    let start, score = Infinity;
    if (matches[i + 1]?.length && matches[i + 2]?.length) {
      for (const from of matches[i]) {
        for (const first of connect(terrain, centerline, from, matches[i + 1])) {
          const next = connect(terrain, centerline, first.to, matches[i + 2], first.direction)[0];
          if (!next || from.score + first.score + next.score >= score) continue;
          score = from.score + first.score + next.score;
          start = {first, next};
        }
      }
    }
    if (!start) {
      points.push(path[i++]);
      continue;
    }
    const span = [...start.first.span, ...start.next.span.slice(1)];
    const direction = start.first.direction;
    let at = start.next.to;
    i += 3;
    while (i < path.length - 1) {
      let gap = 1;
      let next = connect(terrain, centerline, at, matches[i], direction)[0];
      if (!next && i + 1 < path.length - 1) {
        gap = 2;
        next = connect(terrain, centerline, at, matches[i + 1], direction, gap)[0];
      }
      if (!next) break;
      span.push(...next.span.slice(1));
      at = next.to;
      i += gap;
    }
    points.push(...span);
    riverSpans.push(span);
  }
  return {points, riverSpans};
}
