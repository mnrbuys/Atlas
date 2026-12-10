import { hash } from '../math.js';
import { project } from '../world/grid.js';

// Roughens an already painted building texture so it reads as lived-in:
// an overall dull wash, mud splashed up the wall bases, dark grime, moss,
// sun-bleached patches and rain streaks. Painted 'source-atop', so it only
// touches existing pixels and never spills onto transparent ground.
export function weatherSurface(surface,{u1,v1},seed,lod){
  const {context:c,canvas,left,top,width,height}=surface;
  const sx=canvas.width/width,sy=canvas.height/height;
  c.save();
  try{
    c.setTransform(sx,0,0,sy,-left*sx,-top*sy);
    c.globalCompositeOperation='source-atop';
    c.fillStyle='rgba(66,52,38,.14)';
    c.fillRect(left,top,width,height);
    const g=[project(0,0),project(u1,0),project(u1,v1),project(0,v1)];
    for(const [a,b] of [[3,2],[2,1]]){
      for(const [h,alpha] of [[1.2,.26],[2.6,.14]]){
        c.beginPath();
        c.moveTo(...g[a]);c.lineTo(...g[b]);c.lineTo(g[b][0],g[b][1]-h);c.lineTo(g[a][0],g[a][1]-h);c.closePath();
        c.fillStyle=`rgba(58,44,30,${alpha})`;c.fill();
      }
    }
    if(lod===2)return surface;
    const n=lod===0?90:36;
    for(let i=0;i<n;i++){
      const x=left+hash(seed,i,401)*width,y=top+hash(seed,i,402)*height;
      const r=.3+hash(seed,i,403)*(lod===0?1.4:2),k=hash(seed,i,404);
      if(k<.72){
        const color=k<.38?'rgba(46,36,26,.17)':k<.58?'rgba(84,100,50,.17)':'rgba(214,198,160,.13)';
        c.beginPath();c.ellipse(x,y,r,r*(.45+hash(seed,i,405)*.4),0,0,Math.PI*2);c.fillStyle=color;c.fill();
      }else{
        c.beginPath();c.moveTo(x,y);c.lineTo(x+(hash(seed,i,406)-.5)*.3,y+1+r*1.6);
        c.strokeStyle='rgba(40,32,24,.2)';c.lineWidth=lod===0?.22:.34;c.stroke();
      }
    }
  }finally{c.restore();}
  return surface;
}
