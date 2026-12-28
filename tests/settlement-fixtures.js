import { heatingDemand } from "../src/systems/heating.js";

// Give non-survival scenarios a finite fuel budget. The usual daily heat
// charges still apply, with one hearth per household or shared campfire.
export function provisionHeat(village, startDay, endDay, hearths) {
  let reserve = 0;
  for (let day=startDay; day<endDay; day++) reserve += hearths * heatingDemand(day);
  village.heatReserve = reserve;
}
