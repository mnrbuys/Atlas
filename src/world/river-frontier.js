import { clamp, mix } from "../math.js";
import { TERRAIN_WIDTH } from "../config.js";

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
        const score = (u-bx)**2 + (v-by)**2 + (1-parallel) * 1.65 + (terrain.channel[index] === 1 ? 1.6 : 0);
        if (score >= best) continue;
        best = score;
        match = {index, position: j-1+f, point: [bx,by], score};
      }
      if (match) matches.push(match);
    }
  }
  return matches.sort((a, b) => a.score - b.score).slice(0, 7);
}

function downstreamSpan(terrain, centerline, a, b, maxHops, throughLakes = false) {
  let index = a.index, position = a.position;
  const result = [a.point];
  for (let hop = 0; hop < maxHops; hop++) {
    const points = centerline(index);
    if (!points) {
      if (!throughLakes || !terrain.lake[index]) return null;
      // A lake can replace the painted river ribbon without interrupting
      // the drainage route. Check the connecting geometry against water below.
      result.push([index % TERRAIN_WIDTH + .5, Math.floor(index / TERRAIN_WIDTH) + .5]);
    } else if (index === b.index) {
      if (position > b.position) return null;
      for (let i = Math.floor(position)+1; i < b.position; i++) result.push(points[i]);
      result.push(b.point);
      return result;
    } else {
      result.push(...points.slice(Math.floor(position) + 1));
    }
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
    const hops = 5 + 2 * gap;
    const forward = direction !== -1 ? downstreamSpan(terrain, centerline, from, to, hops) : null;
    const backward = !forward && direction !== 1 ? downstreamSpan(terrain, centerline, to, from, hops) : null;
    const span = forward ?? backward?.reverse();
    if (!span) return [];
    const length = spanLength(span);
    return length <= 1.75 + 3.5 * gap ? [{span, to, direction: forward ? 1 : -1, score: to.score + .22 * length}] : [];
  }).sort((a, b) => a.score - b.score);
}

function nearGuide([x, y], guide, reach) {
  return guide.slice(1).some(([u, v], i) => {
    const [a, b] = guide[i], dx = u - a, dy = v - b;
    const t = clamp(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return (x - a - dx * t) ** 2 + (y - b - dy * t) ** 2 <= reach ** 2;
  });
}

function stitchMeanders(terrain, centerline, guide, points, runs, tidal, radius, isWet) {
  const joined = [], riverSpans = [];
  let cursor = 0;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i], next = runs[i + 1];
    riverSpans.push(run.span);
    if (!next || run.direction !== next.direction) continue;
    const gap = guide.slice(run.guideEnd, next.guideStart + 1);
    if (gap.length > 18 || gap.some(point => tidal.has(point))) continue;
    const [start, end] = run.direction === 1 ? [run.end, next.start] : [next.start, run.end];
    const route = downstreamSpan(terrain, centerline, start, end, 42, true);
    if (!route || route.length < 3 || spanLength(route) > spanLength(gap) * 2.75 + 3) continue;
    if (!route.every((point, j) => {
      if (!nearGuide(point, gap, radius * 2.25) || !isWet(point)) return false;
      if (!j) return true;
      const a = route[j - 1];
      return [.25, .5, .75].every(t => isWet([mix(a[0], point[0], t), mix(a[1], point[1], t)]));
    })) continue;
    if (run.direction === -1) route.reverse();
    const link = route.slice(1, -1);
    joined.push(...points.slice(cursor, run.endIndex + 1), ...link);
    riverSpans.push(link);
    cursor = next.startIndex;
  }
  joined.push(...points.slice(cursor));
  return {points: joined, riverSpans};
}

export function alignRiverFrontier(terrain, centerline, path, radius, tidal, isWet) {
  const matches = path.map((point, i) => {
    // Shared junctions stay fixed so adjacent political rings meet cleanly.
    if (i === 0 || i === path.length - 1 || tidal.has(point)) return [];
    const a = path[Math.max(0, i - 2)], b = path[Math.min(path.length - 1, i + 2)];
    return riverCandidates(terrain, centerline, point, [b[0] - a[0], b[1] - a[1]], radius);
  });
  const points = [path[0]], runs = [];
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
          start = {from, first, next};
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
    const begin = i;
    i += 3;
    while (i < path.length - 1) {
      let gap = 1;
      let next = connect(terrain, centerline, at, matches[i], direction)[0];
      // A tight bend or a confluence can hide one or two samples from the
      // directional search. Retain the exact course if it resumes nearby.
      while (!next && gap < 4 && i + gap < path.length - 1 && !tidal.has(path[i + gap - 1])) {
        gap++;
        next = connect(terrain, centerline, at, matches[i + gap - 1], direction, gap)[0];
      }
      if (!next) break;
      span.push(...next.span.slice(1));
      at = next.to;
      i += gap;
    }
    const displacement = Math.hypot(at.point[0] - span[0][0], at.point[1] - span[0][1]);
    const guideDistance = Math.hypot(path[i - 1][0] - path[begin][0], path[i - 1][1] - path[begin][1]);
    if (displacement < 1.4 || displacement < guideDistance * .32) {
      // Repeated projections onto one bend can score well while making no
      // progress along the river. Leave that short crossing on the land guide.
      points.push(path[begin]);
      i = begin + 1;
      continue;
    }
    const startIndex = points.length;
    points.push(...span);
    runs.push({span, direction, start: start.from, end: at, startIndex, endIndex: points.length - 1,
      guideStart: begin, guideEnd: i - 1});
  }
  return isWet ? stitchMeanders(terrain, centerline, path, points, runs, tidal, radius, isWet)
    : {points, riverSpans: runs.map(run => run.span)};
}
