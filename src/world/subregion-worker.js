import { closeSubregionAreas } from "./subregion-areas.js";

self.onmessage = ({data: {surveys, realmAreas, realmCoast}}) => {
  self.postMessage(closeSubregionAreas(surveys, realmAreas, realmCoast));
};
