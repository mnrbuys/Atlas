import { MAP_HEIGHT, MAP_SCALE, MAP_WIDTH } from "../config.js";

const OFFSETS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

class FloodQueue {
  #indices = [];
  #heights;

  constructor(heights) {
    this.#heights = heights;
  }

  get size() {
    return this.#indices.length;
  }

  push(index) {
    const indices = this.#indices;
    const levels = this.#heights;
    let position = indices.length;
    indices.push(index);
    while (position > 0) {
      const parent = (position - 1) >> 1;
      if (levels[indices[parent]] <= levels[index]) break;
      indices[position] = indices[parent];
      position = parent;
    }
    indices[position] = index;
  }

  pop() {
    const indices = this.#indices;
    const levels = this.#heights;
    const first = indices[0];
    const last = indices.pop();
    if (!indices.length) return first;
    let position = 0;
    while (position * 2 + 1 < indices.length) {
      let child = position * 2 + 1;
      if (child + 1 < indices.length && levels[indices[child + 1]] < levels[indices[child]]) child++;
      if (levels[last] <= levels[indices[child]]) break;
      indices[position] = indices[child];
      position = child;
    }
    indices[position] = last;
    return first;
  }
}

export function routeWater(land, elevation, moisture, coast) {
  const width = MAP_WIDTH;
  const total = land.length;
  const filled = new Float32Array(elevation);
  const downstream = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const queue = new FloodQueue(filled);
  const order = new Int32Array(total);
  let count = 0;

  // Seed the priority flood at sea outlets; land is always padded by water at the world edge.
  for (let index = 0; index < total; index++) {
    if (!land[index] || coast[index] > 15) continue;
    let outlet = -1;
    for (const [dx, dy] of OFFSETS) {
      const neighbour = index + dx + dy * width;
      if (land[neighbour]) continue;
      outlet = neighbour;
      break;
    }
    if (outlet < 0) continue;
    visited[index] = 1;
    downstream[index] = outlet;
    queue.push(index);
  }

  while (queue.size) {
    const index = queue.pop();
    order[count++] = index;
    for (const [dx, dy] of OFFSETS) {
      const neighbour = index + dx + dy * width;
      if (!land[neighbour] || visited[neighbour]) continue;
      visited[neighbour] = 1;
      // A small spill gradient drains flats and eliminates cycles through filled basins.
      filled[neighbour] = Math.max(filled[neighbour], filled[index] + .012 / MAP_SCALE);
      downstream[neighbour] = index;
      queue.push(neighbour);
    }
  }

  const flow = new Float32Array(total);
  for (let i = 0; i < count; i++) {
    const index = order[i];
    // Four finer tiles contribute the same runoff as one original tile.
    flow[index] = (.35 + moisture[index] * .9) / (MAP_SCALE * MAP_SCALE);
    if (!land[downstream[index]]) continue;
    let bestGrade = 0;
    for (const [dx, dy] of OFFSETS) {
      const neighbour = index + dx + dy * width;
      const grade = (filled[index] - filled[neighbour]) / (dx && dy ? Math.SQRT2 : 1);
      if (!(grade > bestGrade)) continue;
      downstream[index] = neighbour;
      bestGrade = grade;
    }
  }

  const channel = new Uint8Array(total);
  const estuary = new Uint8Array(total);
  for (let i = count - 1; i >= 0; i--) {
    const index = order[i];
    const next = downstream[index];
    flow[next] += flow[index];
    if (flow[index] < 112) continue;
    channel[index] = 1;
    if (!land[next] && flow[index] >= 360) {
      const radius = (flow[index] >= 2200 ? 4 : 2) * MAP_SCALE;
      const mouthU = next % width;
      const mouthV = Math.floor(next / width);
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const u = mouthU + dx;
          const v = mouthV + dy;
          if (u < 0 || u >= width || v < 0 || v >= MAP_HEIGHT || dx * dx + dy * dy > radius ** 2) continue;
          const tidal = v * width + u;
          if (!land[tidal]) estuary[tidal] = 1;
        }
      }
    }
  }

  // Mark the low reaches nearest each outlet, tracing back up the drainage tree.
  const tidalDistance = new Uint8Array(total).fill(255);
  for (let i = 0; i < count; i++) {
    const index = order[i];
    const next = downstream[index];
    if (!land[next] && estuary[next]) tidalDistance[index] = 1;
    else if (tidalDistance[next] < 10 * MAP_SCALE) tidalDistance[index] = tidalDistance[next] + 1;
    if (tidalDistance[index] <= 7 * MAP_SCALE && flow[index] >= 450 && elevation[index] < 22) estuary[index] = 1;
  }

  return { downstream, flow, channel, estuary };
}

// Shared tile-space curves keep the overview and the detailed channels aligned.
export function makeChannelCurves(channel, downstream, flow, land) {
  const upstream = new Int32Array(channel.length).fill(-1);
  for (let i = 0; i < channel.length; i++) {
    if (!channel[i]) continue;
    const next = downstream[i];
    if (upstream[next] === -1 || flow[i] > flow[upstream[next]]) upstream[next] = i;
  }

  function point(index) {
    const u = index % MAP_WIDTH;
    const v = Math.floor(index / MAP_WIDTH);
    const sway = land[index] ? .24 : .10;
    const a = Math.sin(u * 7.751 + v * 4.317);
    const b = Math.sin(v * 9.177 + u * 2.413);
    return [u + .5 + a * sway, v + .5 + b * sway];
  }

  return index => {
    const next = downstream[index];
    const start = point(index);
    const end = point(next);
    const before = upstream[index] === -1 ? start : point(upstream[index]);
    const after = land[next] ? point(downstream[next]) : end;
    return [
      start,
      [start[0] + (end[0] - before[0]) * .18, start[1] + (end[1] - before[1]) * .18],
      [end[0] - (after[0] - start[0]) * .18, end[1] - (after[1] - start[1]) * .18],
      end,
    ];
  };
}
