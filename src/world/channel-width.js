import { clamp, fade } from "../math.js";

// Flow is accumulated upstream runoff in tile units. Widen the main stem
// faster than the headwaters so small creeks still read as tributaries.
export function riverHalfWidth(flow) {
  const order = Math.max(0, Math.log2(Math.max(flow, 112) / 112));
  const broadReach = fade(clamp((flow - 360) / 650, 0, 1));
  return Math.min(40, 2.3 + 2.65 * order ** 1.27 + 5.3 * broadReach);
}
