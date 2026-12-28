import {toScene} from "./terrain-data.js";

// A local top-down height field lets a single shader trace short reflections
// on rivers at different elevations. No second camera or per-frame scene pass.
export const SIZE=256;
const density=16, extent=SIZE/density;
export function paintReflections(pixels,entries,cx,cz){
  pixels.fill(0);
  function put(x,z,height,type,tone){
    if(x<0||z<0||x>=SIZE||z>=SIZE||height<=0)return;
    const k=(z*SIZE+x)*4;
    const code=Math.min(65535,Math.round(height*2048));
    if(pixels[k]*256+pixels[k+1]>code)return;
    pixels[k]=code>>8;pixels[k+1]=code&255;
    pixels[k+2]=type;pixels[k+3]=tone;
  }
  const col=x=>Math.round((x-cx)*density)+SIZE/2;
  const row=z=>Math.round((z-cz)*density)+SIZE/2;
  for(const entry of entries){
    const width=Math.round(entry.step*density);
    const positions=entry.base[0].getVerticesData("position");
    for(let i=0;i<positions.length;i+=3){
      const x=col(positions[i]),z=row(positions[i+2]);
      if(x< -width||z< -width||x>=SIZE+width||z>=SIZE+width)continue;
      for(let a=0;a<width;a++)for(let b=0;b<width;b++)
        put(x+a-width/2,z+b-width/2,positions[i+1],0,190);
    }
    for(const {u,v,y,rx,rz,h,type} of entry.silhouettes){
      const [sx,,sz]=toScene(u,v);
      const x=col(sx),z=row(sz),w=Math.max(1,rx*density),d=Math.max(1,rz*density);
      if(x+w<0||z+d<0||x-w>=SIZE||z-d>=SIZE)continue;
      for(let a=-Math.floor(w);a<=w;a++)for(let b=-Math.floor(d);b<=d;b++){
        const r=type===255?Math.min(Math.abs(a/w),Math.abs(b/d)):(a/w)**2+(b/d)**2;
        if(r<=1)put(x+a,z+b,y+h*(1-.36*r),type,Math.round(235-70*r));
      }
    }
  }
}

export function createReflections(B,scene,water){
  const pixels=new Uint8Array(SIZE*SIZE*4);
  const map=B.RawTexture.CreateRGBATexture(pixels,SIZE,SIZE,scene,false,false,B.Texture.BILINEAR_SAMPLINGMODE);
  map.wrapU=map.wrapV=B.Texture.CLAMP_ADDRESSMODE;
  const region=new B.Vector4();
  water.setTexture("landscapeSampler",map).setVector4("landscape",region);
  let dirty=true;
  return {
    invalidate(){dirty=true;},
    draw(chunks,target,span,flat,streaming){
      const x=Math.round(target.x/4)*4,z=Math.round(target.z/4)*4;
      if(flat||span>=6){region.w=0;dirty=true;return;}
      if(x!==region.x||z!==region.y)dirty=true;
      if(!dirty)return;
      if(streaming)return;
      const entries=[];
      let wet=false;
      for(const entry of chunks.values()){
        if(entry.step>.25||!entry.base[0].isEnabled())continue;
        const {u0,u1,v0,v1}=entry.bounds;
        const [a,,b]=toScene((u0+u1)/2,(v0+v1)/2);
        if(Math.max(Math.abs(a-x),Math.abs(b-z))>extent/2+(u1-u0)/2+1)continue;
        entries.push(entry);
        wet||=entry.hasWater;
      }
      if(wet){paintReflections(pixels,entries,x,z);map.update(pixels);}
      region.set(x,z,1/extent,wet?1:0);
      dirty=false;
    }
  };
}
