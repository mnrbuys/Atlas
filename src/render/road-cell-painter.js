import { makeRoadPainter } from './roads.js';

// Use the established, working road renderer for map initialization.
// This preserves its existing road, bridge, selection and demolition APIs.
// The experimental per-cell renderer is disabled until it can be validated
// without preventing the entire map from opening.
export function makeCellRoadPainter(roads, waterways, landAt) {
  return makeRoadPainter(roads, waterways, landAt);
}
