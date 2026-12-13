import { clamp, mix } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { roundFrontier, roundWaterFrontier } from "./frontier-path.js";
import { projectTerrain } from "./grid.js";

// Half-width, in samples, of the running mean applied to the channel offsets.
// Each cross-section is measured on its own, so without it the line zigzags
// from one bank irregularity to the next.
const OFFSET_SMOOTHING = 6;

// Follow the middle of a tidal channel. The guide is sampled every `spacing`
// degrees along its length, and each sample is moved across the channel
// (perpendicular to the guide) to halfway between the two banks, searching up
// to `range` degrees either side.
//
// The earlier version scanned due north-south from a point `range` south of the
// guide. Where that start already lay in water (the broad outer estuary), the
// main channel was never recognised as a span, so the line snapped to creeks
// and inlets on the Essex shore. North-south scans also ran along, not across,
// the reaches that turn north, which produced the sawtooth. Segments running
// westward were skipped entirely.
export function tidalCentre(shoreline, guide, range = .065, spacing = .001) {
  if (!shoreline || guide.length < 2) return [];
  const coast = {};
  const wet = point => shoreline.sampleWorld(...projectTerrain(...point), coast).distance < 0;
  const depth = point => -shoreline.sampleWorld(...projectTerrain(...point), coast).distance;

  // Sample the guide evenly in geographic space, in either direction.
  const samples = [];
  for (let i = 1; i < guide.length; i++) {
    const [a, b] = [guide[i - 1], guide[i]];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing));
    for (let k = 0; k < steps; k++) samples.push(geoToTerrain(mix(a[0], b[0], k / steps), mix(a[1], b[1], k / steps)));
  }
  samples.push(geoToTerrain(...guide.at(-1)));

  // Search distance across the channel, in terrain units.
  const g0 = guide[0];
  const [x0, y0] = geoToTerrain(g0[0], g0[1]), [x1, y1] = geoToTerrain(g0[0], g0[1] + range);
  const reach = Math.hypot(x1 - x0, y1 - y0) || 1;
  const count = Math.max(8, Math.round(2 * range / .001));
  const step = 2 * reach / count;

  const look = Math.max(2, OFFSET_SMOOTHING);
  const normals = samples.map((_, i) => {
    const a = samples[Math.max(0, i - look)], b = samples[Math.min(samples.length - 1, i + look)];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
    return [-dy / length, dx / length];
  });

  // Every water span crossed by each cross-section. Open spans run past the
  // search limit (the broad outer estuary); the guide is mid-channel there.
  const spans = samples.map((point, i) => {
    const [nx, ny] = normals[i];
    const at = t => [point[0] + nx * t, point[1] + ny * t];
    const found = [];
    let previous = depth(at(-reach)), entry = previous > 0 ? -reach : undefined, open = previous > 0;
    for (let j = 1; j <= count; j++) {
      const t = -reach + j * step, current = depth(at(t));
      if ((current > 0) !== (previous > 0)) {
        const bank = t - step + step * previous / (previous - current || 1);
        if (current > 0) { entry = bank; open = false; }
        else if (entry !== undefined) { found.push({from: entry, to: bank, open}); entry = undefined; }
      }
      previous = current;
    }
    if (entry !== undefined) found.push({from: entry, to: reach, open: true});
    return found.map(span => ({...span, centre: span.open ? clamp(0, span.from, span.to) : (span.from + span.to) / 2}));
  });

  // Follow one body of water from sample to sample. Picking each section's
  // span independently lets the line jump into a creek or inlet beside the
  // channel whenever the guide sits nearer that bank.
  const pick = (found, previous) => {
    const holding = found.find(({from, to}) => from <= previous && to >= previous);
    if (holding) return holding.centre;
    let best = null, score = Infinity;
    for (const {centre} of found) {
      if (Math.abs(centre - previous) < score) { score = Math.abs(centre - previous); best = centre; }
    }
    return best;
  };
  const seed = spans.findIndex(found => found.some(({from, to}) => from <= 0 && to >= 0));
  const offsets = new Array(samples.length).fill(0);
  if (seed >= 0) {
    offsets[seed] = pick(spans[seed], 0);
    for (let i = seed + 1; i < samples.length; i++) offsets[i] = pick(spans[i], offsets[i - 1]) ?? offsets[i - 1];
    for (let i = seed - 1; i >= 0; i--) offsets[i] = pick(spans[i], offsets[i + 1]) ?? offsets[i + 1];
  }

  // A running mean steadies the line; a smoothed point that lands on a bank
  // falls back to its own measured centre.
  const result = samples.map((point, i) => {
    let sum = 0, n = 0;
    for (let j = Math.max(0, i - OFFSET_SMOOTHING); j <= Math.min(samples.length - 1, i + OFFSET_SMOOTHING); j++) { sum += offsets[j]; n++; }
    const [nx, ny] = normals[i];
    const smooth = [point[0] + nx * sum / n, point[1] + ny * sum / n];
    if (wet(smooth)) return smooth;
    const raw = [point[0] + nx * offsets[i], point[1] + ny * offsets[i]];
    return wet(raw) ? raw : point;
  });
  return roundWaterFrontier(result, wet);
}

// Measure banks outward from the existing channel, so a creek beyond the
// first bank cannot pull the frontier off the estuary.
export function centreTidalFrontier(shoreline, guide) {
  if (!shoreline) return guide;
  const coast = {};
  const isWet = point => shoreline.sampleWorld(...projectTerrain(...point), coast).distance < 0;
  const offset = ([u, v], [a, b], amount) => [u + a * amount, v + b * amount];
  const normals = guide.map((_, i) => {
    const a = guide[Math.max(0, i - 3)], b = guide[Math.min(guide.length - 1, i + 3)];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
    return [-dy / length, dx / length];
  });
  const targets = guide.map((point, i) => {
    if (!i || i === guide.length - 1 || !isWet(point)) return [0, 0];
    const bank = direction => {
      for (let step = 1; step <= 40; step++) {
        if (!isWet(offset(point, normals[i], step * direction))) return (step - .5) * direction;
      }
      return null;
    };
    const left = bank(-1), right = bank(1);
    return [left === null || right === null ? 0 : clamp((left + right) / 2, -7, 7), 0];
  });
  const smooth = roundFrontier(targets, new Set(), 27);
  for (const strength of [1, .65, .35]) {
    const centred = guide.map((point, i) => {
      const candidate = offset(point, normals[i], smooth[i][0] * strength);
      return isWet(candidate) ? candidate : point;
    });
    const wetSpan = centred.slice(1).every((b, i) => [.25, .5, .75].every(t =>
      isWet([mix(centred[i][0], b[0], t), mix(centred[i][1], b[1], t)])));
    if (wetSpan) return centred;
  }
  return guide;
}
