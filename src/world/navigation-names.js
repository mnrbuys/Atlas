import { TERRAIN_WIDTH } from "../config.js";
import { geoToTerrain, tileToGeo } from "./britain.js";
import { unproject } from "./grid.js";

// Supplement the base map's sparse labels, particularly where the simulated
// drainage diverges from historical courses. These references can only name
// an already qualified route. They never determine where boats can travel.
const references = [
  [-3.273,54.985,"River Annan"], [-1.607,55.346,"River Coquet"],
  [-3.532,54.648,"Derwent (Cumbria)"],
  [.150,52.529,"Great Ouse"], [.335,52.599,"Great Ouse (Fen branch)"],
  [-.409,52.580,"River Nene"], [1.332,52.624,"Yare and Wensum"],
  [.039,53.071,"Witham basin"], [.289,52.395,"River Cam"],
  [.469,52.492,"Little Ouse"], [-.058,52.648,"Fenland channel (south)"],
  [.065,52.741,"Fenland channel (north)"], [-1.431,54.221,"River Swale"],
  [-1.249,53.716,"River Aire"], [-2.079,52.084,"Avon (Warwickshire)"],
  [-3.441,56.393,"River Tay"], [-3.523,56.346,"River Earn"],
  [-.027,51.632,"River Lea"], [-2.876,51.098,"River Parrett"],
  [1.596,52.470,"River Waveney"], [-.575,53.231,"Witham (Lincoln)"],
  [-1.003,53.394,"River Idle"], [-1.059,53.601,"Don (Yorkshire)"],
  [-1.698,52.620,"River Tame"], [-1.187,52.780,"River Soar"],
  [-1.114,51.726,"River Thame"], [-2.953,51.052,"River Tone"],
  [-.493,51.307,"River Wey"], [-1.803,50.803,"Avon (Hampshire)"],
  [-3.616,55.080,"River Nith"], [-1.237,53.870,"River Wharfe"],
  [-4.059,51.073,"River Taw"], [-1.488,50.934,"River Test"],
  [-.553,50.887,"River Arun"], [-1.262,51.801,"River Cherwell"],
  [.458,51.366,"River Medway"], [-4.299,51.854,"River Tywi"],
  [-2.855,53.907,"River Wyre"], [.959,51.976,"Stour (Essex)"],
  [-.525,53.610,"River Ancholme"], [-1.855,50.772,"Stour (Dorset)"],
  [-1.044,51.433,"River Kennet"], [-1.372,50.937,"River Itchen"],
  [-2.885,56.363,"Eden (Fife)"], [-2.548,56.716,"South Esk"],
  [-3.483,53.283,"River Clwyd"], [-2.293,52.178,"River Teme"],
  [-.243,53.757,"River Hull"], [-2.827,54.048,"River Lune"],
  [-3.816,53.263,"River Conwy"], [-3.608,57.630,"River Findhorn"],
  [-.872,51.455,"River Loddon"], [-1.372,52.896,"Derwent (Derbyshire)"],
  [.039,50.806,"Ouse (Sussex)"], [-3.196,51.484,"River Taff"],
  [-4.570,55.467,"River Ayr"], [-2.473,56.757,"North Esk"],
  [-3.548,50.545,"River Teign"], [-2.111,50.680,"Frome (Dorset)"],
  [-3.288,57.694,"River Lossie"], [-4.021,56.154,"River Teith"],
  [-.289,52.110,"River Ivel"], [-2.683,53.294,"River Weaver"],
  [-4.192,51.046,"River Torridge"], [-4.576,55.971,"River Leven (Dunbartonshire)"],
  [-2.009,57.350,"River Ythan"], [-4.623,55.598,"River Irvine"],
  [-5.114,56.832,"River Lochy"], [-4.447,54.937,"River Cree"],
  [-3.914,52.578,"River Dyfi"], [-4.047,54.855,"River Dee (Galloway)"],
  [-1.081,53.934,"Ouse (Yorkshire)"], [-.619,54.227,"Vale of Pickering"],
];

export function coordinates(point) {
  const [lon,lat] = tileToGeo(...unproject(point.x,point.y));
  return lat.toFixed(2)+"°N "+Math.abs(lon).toFixed(2)+(lon<0?"°W":"°E");
}

// One kilometre on the native terrain grid is about three samples.
export function nearestChannel(owner,lon,lat) {
  const [x,y]=geoToTerrain(lon,lat);
  let nearest, distance=3;
  for(let i=Math.floor(x)-3;i<=x+3;i++) for(let j=Math.floor(y)-3;j<=y+3;j++){
    const candidate=owner.get(j*TERRAIN_WIDTH+i);
    const d=Math.hypot(i+.5-x,j+.5-y);
    if(candidate && d<distance){ nearest=candidate; distance=d; }
  }
  return nearest;
}

export function nameRoutes(routes) {
  const owner = new Map();
  for (const route of routes) for (const reach of route.reaches) owner.set(reach.i,route);
  for (const [lon,lat,name] of references) {
    const nearest=nearestChannel(owner,lon,lat);
    if(nearest)nearest.name=name;
  }
  // A map label can cover several branches. Keep it on the longest
  // course and identify the remaining arms by their own endpoints.
  const named = new Set();
  for(const route of [...routes].sort((a,b)=>b.km-a.km)){
    if(!route.name || named.has(route.name)) route.name="Channel at "+coordinates(route.limit);
    named.add(route.name);
  }
}
