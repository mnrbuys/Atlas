import { closeSubregionAreas } from "./subregion-areas.js";

self.onmessage = ({data: {surveys, realmRings}}) => {
  self.postMessage(closeSubregionAreas(surveys, realmRings));
};
