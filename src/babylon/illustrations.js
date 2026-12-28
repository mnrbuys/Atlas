import {Batch} from "./geometry.js";
import {buildArchitecture} from "./architecture.js";
import {buildingFootprint} from "../systems/BuildingManager.js";
import {MAP_WIDTH,MAP_HEIGHT} from "../config.js";

// Render the same model as the world, once per type. A tiny depth buffer
// keeps doors, roof trim and yard equipment visible without another WebGL scene.
export function illustration(type,width=224,height=128){
  const batch=new Batch();
  buildArchitecture(batch,{id:99,type,rotation:0,completion:100,...buildingFootprint(type,0,0,0)},()=>0,.125,null,2);
  const {positions,indices,colors}=batch,points=[];
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i]+MAP_WIDTH/2,y=positions[i+1],z=positions[i+2]-MAP_HEIGHT/2;
    const u=.8*x+.6*z,v=.3*x-.866*y-.4*z;
    points.push([u,v,.52*x+.5*y-.693*z]);
    left=Math.min(left,u);right=Math.max(right,u);top=Math.min(top,v);bottom=Math.max(bottom,v);
  }
  const scale=.91*Math.min(width/(right-left),height/(bottom-top));
  for(const p of points){
    p[0]=width/2+scale*(p[0]-(left+right)/2);
    p[1]=height/2+scale*(p[1]-(top+bottom)/2);
  }
  const pixels=new Uint8ClampedArray(width*height*4),depth=new Float32Array(width*height).fill(-Infinity);
  for(let i=0;i<indices.length;i+=3){
    const index=indices[i],a=points[index],b=points[indices[i+1]],c=points[indices[i+2]];
    const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],area=dx*ey-dy*ex;
    if(Math.abs(area)<.001)continue;
    const x0=Math.ceil(Math.min(a[0],b[0],c[0])),x1=Math.max(a[0],b[0],c[0]);
    const y0=Math.ceil(Math.min(a[1],b[1],c[1])),y1=Math.max(a[1],b[1],c[1]);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const s=((x-a[0])*ey-(y-a[1])*ex)/area,t=((y-a[1])*dx-(x-a[0])*dy)/area;
      if(s<0||t<0||s+t>1)continue;
      const z=a[2]+s*(b[2]-a[2])+t*(c[2]-a[2]),k=y*width+x;
      if(z<depth[k])continue;
      depth[k]=z;
      for(let j=0;j<3;j++)pixels[4*k+j]=colors[4*index+j]*278;
      pixels[4*k+3]=255;
    }
  }
  return pixels;
}

const cache=new Map();
export function thumbnail(type){
  const canvas=document.createElement("canvas");
  canvas.width=224;canvas.height=128;canvas.setAttribute("aria-hidden","true");
  if(!cache.has(type))cache.set(type,new ImageData(illustration(type),224,128));
  canvas.getContext("2d").putImageData(cache.get(type),0,0);
  return canvas;
}
