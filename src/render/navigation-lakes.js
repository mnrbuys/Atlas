import { TERRAIN_WIDTH as W } from "../config.js";
import { projectTerrain, unprojectTerrain } from "../world/grid.js";
import { classes } from "../world/river-navigation.js";

// Cache a small texture per connected lake in terrain coordinates. Sample
// the same freshwater shoreline as the map to keep the tint off the banks.
const SCALE = 16;
function texture(chart, water) {
  const {basin,left,top,right,bottom} = chart;
  const canvas = document.createElement("canvas");
  canvas.width = (right-left)*SCALE;
  canvas.height = (bottom-top)*SCALE;
  const ctx = canvas.getContext("2d");
  for (const {i,tier} of basin.cells.values()) {
    const u = i%W, v = Math.floor(i/W);
    ctx.fillStyle = classes[tier]?.colour ?? "#d76647";
    for (let y=0; y<SCALE; y++) {
      for (let x=0; x<SCALE; x++) {
        const point = projectTerrain(u+(x+.5)/SCALE,v+(y+.5)/SCALE);
        if (water.freshwaterDistance(...point)<0) {
          ctx.fillRect((u-left)*SCALE+x,(v-top)*SCALE+y,1,1);
        }
      }
    }
  }
  return canvas;
}

export function lakeOverlay(routes,water) {
  const cells = new Map(), charts = [];
  for (const basin of new Set(routes.flatMap(route=>route.lakes))) {
    const chart = {basin,left:Infinity,top:Infinity,right:0,bottom:0};
    for (const [i,cell] of basin.cells) {
      const u=i%W, v=Math.floor(i/W);
      chart.left=Math.min(chart.left,u);
      chart.right=Math.max(chart.right,u+1);
      chart.top=Math.min(chart.top,v);
      chart.bottom=Math.max(chart.bottom,v+1);
      cells.set(i,cell);
    }
    charts.push(chart);
  }
  return {
    draw(ctx,camera) {
      if (camera.zoom<.02) return;
      const screen = (u,v)=>camera.screenAt(...projectTerrain(u,v));
      for (const chart of charts) {
        const {left,top,right,bottom}=chart;
        const [x,y]=screen(left,top);
        const [a,b]=screen(right,top);
        const [c,d]=screen(left,bottom);
        if (Math.max(x,a,c,a+c-x)<0 || Math.min(x,a,c,a+c-x)>camera.width ||
            Math.max(y,b,d,b+d-y)<0 || Math.min(y,b,d,b+d-y)>camera.height) continue;
        chart.image ??= texture(chart,water);
        ctx.save();
        ctx.globalAlpha=.45;
        ctx.transform(a-x,b-y,c-x,d-y,x,y);
        ctx.drawImage(chart.image,0,0,1,1);
        ctx.restore();
      }
    },
    describe(camera,pointer) {
      if (camera.zoom<.02) return;
      const world=camera.worldAt(...pointer);
      const [u,v]=unprojectTerrain(...world);
      const cell=cells.get(Math.floor(v)*W+Math.floor(u));
      if (!cell || water.freshwaterDistance(...world)>=0) return;
      const access=classes[cell.tier]?.craft ?? (cell.depth<classes[1].depth ? "Too shallow" : "No navigable access");
      return [cell.river ? "Lake · "+cell.river : "Lake",access,"Est. "+cell.depth.toFixed(2)+" m deep"].join("\n");
    },
  };
}
