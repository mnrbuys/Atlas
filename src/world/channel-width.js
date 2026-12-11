import { RIVER_FLOW, STREAM_FLOW } from "./drainage.js";
import { clamp, fade } from "../math.js";

// Flow is accumulated upstream runoff in tile units. Widen the main stem
// faster than the headwaters so small creeks still read as tributaries.
export function riverHalfWidth(flow) {
  if (flow < RIVER_FLOW) {
    return .72 + 1.58 * clamp(Math.log(flow / STREAM_FLOW) / Math.log(RIVER_FLOW / STREAM_FLOW), 0, 1);
  }
  const order = Math.max(0, Math.log2(flow / RIVER_FLOW));
  const broadReach = fade(clamp((flow - 360) / 650, 0, 1));
  return Math.min(40, 2.3 + 2.65 * order ** 1.27 + 5.3 * broadReach);
}
