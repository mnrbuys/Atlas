import { hash } from "../math.js";
import { structureSurface } from "./building-art.js";

// At town scale adjacent sheaves merge into a few clumps. From the
// countryside the entire stack is only a few screen pixels across.
export function harvestCount(units,lod) {
  return Math.min([9,3,1][lod],Math.ceil(units/[2,5,1][lod]));
}

const straw = {
  wheat:  ["#785027","#b7833d","#dca753","#f0cd7b"],
  barley: ["#77502a","#aa763b","#d9a758","#efd089"],
  rye:    ["#68502e","#98733b","#cda35b","#e3ca87"],
  flax:   ["#674b32","#957b4c","#c2a66d","#ddc894"],
};

export function harvestSurface(field,count,lod) {
  const [dark,shade,body,light] = straw[field.crop];
  return structureSurface([-9,-9,9,6],c=>{
    function oval(x,y,w,h,color) {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x,y,w,h,0,0,Math.PI*2);
      c.fill();
    }
    function line(color,width,...points) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      for (const p of points) c.lineTo(...p);
      c.stroke();
    }
    c.lineCap = c.lineJoin = "round";
    if (lod === 2) {
      oval(.8,.3,4.7,1.9,"#412a1ac9");
      oval(0,-1,4,2.4,dark);
      oval(-.3,-2,3.6,1.9,body);
      oval(-1,-2.8,2.4,.9,light);
      return;
    }

    const columns = Math.min(3,count);
    for (let i=0;i<count;i++) {
      const row = Math.floor(i/columns);
      const across = i%columns-(Math.min(columns,count-row*columns)-1)/2;
      const jitter = n=>hash(field.id,i,n)-.5;
      c.save();
      c.translate(across*2.55-row*.5, row*1.52+across*.47+jitter(1)*.36);
      oval(.8,.1,2.15,.78,"#39281166");
      oval(0,0,1.42,.5,"#38231091");
      c.rotate(-across*.15+jitter(2)*.19);
      const scale = 1+jitter(3)*.16;
      c.scale(lod===1 ? 1.25 : 1,scale);
      // Splayed cut stalks, a narrow waist and a fan of grain heads.
      line(dark,1.9,[0,-.54],[0,-3.35]);
      line(shade,1.45,[.45,-.45],[0,-1.9],[.5,-3.65]);
      line(body,1.42,[-.6,-.48],[-.1,-1.9],[-.58,-3.75]);
      line(light,.47,[-.9,-.38],[-.38,-1.9],[-.7,-3.8]);
      if (lod===0) {
        for (let j=-5;j<=5;j++) {
          const x = j*.245, y = -4.12+Math.abs(x)*.42+jitter(j+14)*.54;
          const color = [light,body,shade][(j+6)%3];
          line(color,.16,[x,-.16+jitter(j+28)*.31],[x*.47,-1.92],[x,y]);
          const flax = field.crop==="flax";
          oval(x,y,.17,flax ? .18 : .39,x>.65 ? shade : color);
          if (!flax) line(color,.11,[x,y],[x*1.2,y-(field.crop==="barley" ? .91 : .57)]);
        }
      }
      line(dark,.57,[-.78,-1.98],[0,-1.8],[.78,-1.96]);
      if (lod===0) {
        line("#ddbb78",.17,[-.73,-2.06],[0,-1.94],[.63,-2.08]);
        line(dark,.17,[-.5,-1.76],[-.94,-1.18]);
      }
      c.restore();
    }
  },[5,2,1][lod]);
}
