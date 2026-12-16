import { fieldPoly } from '../systems/field-shape.js';
import { PLACEMENT_CELL_SIZE as CELL } from '../world/grid.js';

export function gardenAxes(plot) {
  const poly=fieldPoly(plot);let best=[1,0],longest=0;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    if(length>longest+1e-8){longest=length;best=[dx/length,dy/length];}
  }
  if(best[0]<-1e-8||(Math.abs(best[0])<1e-8&&best[1]<0))best=best.map(x=>-x);
  return {along:best,across:[-best[1],best[0]],polygon:poly};
}
export function insidePolygon(poly,x,y){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
export function edgeDistance(poly,x,y){
  let closest=Infinity;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b[0]-a[0],dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
    closest=Math.min(closest,Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy));
  }
  return closest;
}

// The old version stopped a bed at the last whole plant-spacing sample.
// On diagonal edges that produced a staircase of rectangular row ends.
// Refine every transition to the actual inset boundary by bisection, while
// retaining a separate, evenly spaced set of planting positions.
export function gardenRows(plot,reserved=[],margin=CELL*.34){
  const {along,across,polygon}=gardenAxes(plot);
  const dot=(p,axis)=>p[0]*axis[0]+p[1]*axis[1];
  const lo=Math.min(...polygon.map(p=>dot(p,along))),hi=Math.max(...polygon.map(p=>dot(p,along)));
  const min=Math.min(...polygon.map(p=>dot(p,across))),max=Math.max(...polygon.map(p=>dot(p,across)));
  const point=(s,t)=>[along[0]*s+across[0]*t,along[1]*s+across[1]*t];
  const valid=(s,t)=>{
    const [x,y]=point(s,t);
    return insidePolygon(polygon,x,y)&&edgeDistance(polygon,x,y)>=margin
      &&!reserved.some(([u,v])=>x>=u&&x<u+CELL&&y>=v&&y<v+CELL);
  };
  const refine=(bad,good,t)=>{
    // bad and good bracket one transition. Return the valid side, inset
    // by a hair so antialiasing cannot spill past the margin.
    for(let i=0;i<14;i++){
      const mid=(bad+good)/2;
      if(valid(mid,t))good=mid;else bad=mid;
    }
    return good;
  };
  const rows=[],rowSpacing=CELL*.36,plantSpacing=CELL*.25;
  const sampleStep=CELL*.08;
  for(let r=0,t=min+margin+rowSpacing/2;t<max-margin&&r<120;r++,t+=rowSpacing){
    let start=null,previous=lo-margin,wasValid=false;
    const count=Math.min(4000,Math.ceil((hi-lo+2*margin)/sampleStep));
    for(let i=0;i<=count;i++){
      const s=i===count?hi+margin:lo-margin+i*sampleStep;
      const now=valid(s,t);
      if(now&&!wasValid)start=refine(previous,s,t);
      if(!now&&wasValid&&start!==null){
        const end=refine(s,previous,t);
        if(end-start>=plantSpacing*.75){
          const points=[];
          for(let p=start+plantSpacing*.5;p<end-plantSpacing*.25;p+=plantSpacing)points.push(point(p,t));
          if(points.length>=1)rows.push({index:r,points,start:point(start,t),end:point(end,t)});
        }
        start=null;
      }
      previous=s;wasValid=now;
    }
  }
  return {rows,polygon,along,across,margin};
}
