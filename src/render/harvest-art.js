import { hash } from "../math.js";
import { structureSurface } from "./building-art.js";

// At town scale adjacent sheaves merge into a few clumps. From the
// countryside the entire stack is only a few screen pixels across.
export function harvestCount(units,lod) {
  return Math.min([9,3,1][lod],Math.ceil(units/[2,5,1][lod]));
}

// Muted cut-straw colours, close to the stubble and exposed soil.
const straw = {
  wheat:  ["#69543a","#8a6e48","#a38756","#bba16e"],
  barley: ["#68543b","#87704b","#9f8658","#b49d6e"],
  rye:    ["#62513a","#7f6846","#967c50","#ad9566"],
  flax:   ["#60513d","#7c6b4d","#94835d","#a99a74"],
};

export function harvestSurface(field,count,lod) {
  const [dark,shade,body,light] = straw[field.crop] ?? straw.wheat;
  return structureSurface([-9,-9,9,6],c=>{
    function oval(x,y,rx,ry,color) {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x,y,rx,ry,0,0,Math.PI*2);
      c.fill();
    }
    function shape(color,points) {
      c.fillStyle = color;
      c.beginPath();
      points.forEach(([x,y],i)=>i ? c.lineTo(x,y) : c.moveTo(x,y));
      c.closePath();
      c.fill();
    }
    function line(color,width,...points) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      points.forEach(([x,y],i)=>i ? c.lineTo(x,y) : c.moveTo(x,y));
      c.stroke();
    }
    c.lineCap = c.lineJoin = "round";
    if (lod === 2) {
      if (!count) return;
      oval(.3,.1,2.25,.64,"#3e302333");
      shape(shade,[[-2,0],[-1.45,-.75],[-.65,-1.62],[.15,-1.48],[.54,-1.02],[1.18,-1.17],[1.91,-.43],[2.12,.03],[.52,.23],[-.84,.17]]);
      shape(body,[[-1.51,-.55],[-.65,-1.62],[.15,-1.48],[.54,-1.02],[1.18,-1.17],[1.66,-.63],[.42,-.57],[-.36,-.79]]);
      return;
    }

    const columns = Math.min(3,count);
    const bundles = Array.from({length:count},(_,i)=>{
      const row = Math.floor(i/columns);
      const across = i%columns-(Math.min(columns,count-row*columns)-1)/2;
      const jitter = n=>hash(field.id,i,n)-.5;
      return {x:across*1.78-row*.32+jitter(1)*.52,
        y:row*.89+across*.32+jitter(2)*.42,jitter};
    }).sort((a,b)=>a.y-b.y);

    // Paint shadows first so overlapping bundles do not darken each other.
    for (const {x,y} of bundles) oval(x+.26,y+.08,1.12,.39,"#40312238");
    for (const {x,y,jitter} of bundles) {
      c.save();
      c.translate(x,y);
      c.rotate(jitter(3)*.52);
      c.scale(.72+jitter(4)*.16,.65+jitter(5)*.16);
      const crown = -3.72+jitter(6)*.52;
      const waist = -.05+jitter(7)*.44;
      shape(shade,[[-1.33,-.03],[-.84,-.74],[waist-.37,-1.83],[-.91,crown+.43],[-.56,crown+.08],[-.24,crown+.24],[.14,crown],[.51,crown+.23],[.79,crown+.14],[waist+.42,-1.82],[.86,-.65],[1.28,-.09],[.39,.11],[-.45,.06]]);
      shape(body,[[-1.1,-.12],[waist-.32,-1.83],[-.75,crown+.39],[-.53,crown+.11],[-.24,crown+.24],[.14,crown],[.44,crown+.28],[waist+.12,-1.77],[.29,-.06],[-.45,.03]]);
      const strands = lod===0 ? 13 : 5;
      for (let j=0;j<strands;j++) {
        const s = j/(strands-1)*2-1;
        const foot = s*1.22+jitter(20+j)*.24;
        const tip = s*.82+jitter(40+j)*.31;
        const tipY = crown+Math.abs(s)*.36+jitter(60+j)*.53;
        const color = [shade,light,body,dark,body][j%5];
        line(color,lod===0 ? .12 : .21,[foot,-.1+jitter(80+j)*.22],[waist+s*.35,-1.83],[tip,tipY]);
        if (lod===0 && j%2===0 && field.crop!=="flax") {
          line(color,.09,[tip,tipY],[tip+s*.13,tipY-(field.crop==="barley" ? .37 : .22)]);
        }
      }
      line(dark,.23,[waist-.43,-1.85],[waist+.03,-1.75],[waist+.42,-1.87]);
      if (lod===0) line(shade,.13,[waist+.02,-1.76],[waist+.22,-1.44]);
      c.restore();
    }
  },[5,2,1][lod]);
}
