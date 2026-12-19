import { makeFoamFlow } from "./foam-flow.js";
import { clearCurrent } from "./river-surface.js";
import { clamp, hash, mix, perlin } from "../math.js";
import { unprojectTerrain } from "../world/grid.js";
import { paintDetailedRock, paintRiverPebble, rockProfile } from "./rocks.js";

// The survey's points run downstream. Place broken shelves across the actual
// meander, keeping the same rocks and foam sources at every terrain zoom.
export function rapidBreakers({index, points, drop}, water) {
  const waves = [];
  const lengths = [0];
  for (let i=1; i<points.length; i++) {
    const a=points[i-1], b=points[i];
    lengths.push(lengths[i-1]+Math.hypot(b.x-a.x,b.y-a.y));
  }
  const length=lengths.at(-1);
  const intensity=clamp((drop-6)/12,0,1);
  let segment=1;
  const rows=Math.max(1,Math.round(length/(22-6*intensity)));
  for (let row=0; row<rows; row++) {
    const s=length*(row+.28+.36*hash(index,row,701))/rows;
    while (lengths[segment]<s) segment++;
    const a=points[segment-1], b=points[segment];
    const span=lengths[segment]-lengths[segment-1];
    if (!span) continue;
    const t=(s-lengths[segment-1])/span;
    const u=(b.x-a.x)/span, v=(b.y-a.y)/span;
    // A channel crossing a lake sill can have a centreline without a ribbon.
    const radius=mix(a.width??12,b.width??12,t);
    const count=Math.max(1,Math.round(radius/5.6));
    // Break up cross-channel lines with diagonal ledges and open runs.
    const skew=(hash(index,row,702)-.5)*1.14;
    for(let j=0;j<count;j++){
      const seed=index*1024+row*32+j;
      if(count>2 && j!==Math.floor(count/2) && hash(seed,0,703)<.25)continue;
      const offset=radius*1.64*((j+.16+.68*hash(seed,0,704))/count-.5);
      const ledge=perlin(offset/20,row*.77,index);
      const along=clamp(offset*skew+Math.min(25,length*.38)*(hash(seed,0,705)-.5+ledge),-s,length-s);
      const x=mix(a.x,b.x,t)+u*along-v*offset;
      const y=mix(a.y,b.y,t)+v*along+u*offset;
      const size=Math.min(.38*radius,1.38+hash(seed,0,706)**1.5*4.2,-water.waterDistance(x,y)*.38);
      if(size<.48)continue;
      let tail=size*(5.4+intensity*2.2+hash(seed,0,707)*2.7);
      // Shorten the wash on tight bends before it reaches the opposite bank.
      for(let d=size;d<tail+size;d+=size){
        if(water.waterDistance(x+u*d,y+v*d)>-2.4*size){tail=d-size;break;}
      }
      waves.push({x,y,u,v,size,tail,seed,intensity,rock:hash(seed,0,708)<.44});
    }
  }
  return waves;
}

// Distant terrain gets a still texture. At LOD 0 cache only the footprint
// and flow coordinates of each wake, leaving its colour and opacity live.
function foamTexture(waves, water, bridgeAt) {
  const pixels=bridgeAt ? [] : null;
  const scale=2;
  const pad=Math.ceil(Math.max(...waves.map(w=>Math.max(w.tail,w.size*3))))+10;
  const left=Math.floor(Math.min(...waves.map(w=>w.x)))-pad;
  const top=Math.floor(Math.min(...waves.map(w=>w.y)))-pad;
  const canvas=document.createElement("canvas");
  const width=canvas.width=Math.ceil((Math.max(...waves.map(w=>w.x))+pad-left)*scale);
  const height=canvas.height=Math.ceil((Math.max(...waves.map(w=>w.y))+pad-top)*scale);
  const ctx=canvas.getContext("2d");
  const image=ctx.createImageData(width,height);
  const energy=new Float32Array(width*height);
  // Skip empty corners and gaps when distorting the water. The padding
  // includes the maximum displacement of the noise below.
  const start=new Int32Array(height).fill(width), end=new Int32Array(height);
  for(const {x,y,u,v,size,tail,rock,intensity} of waves){
    const radius=Math.max(3*size,tail);
    const cx=(x-left)*scale, cy=(y-top)*scale;
    const margin=3*size*scale+18;
    const x0=Math.max(0,Math.floor(cx+Math.min(0,u*tail*scale)-margin));
    const x1=Math.min(width,Math.ceil(cx+Math.max(0,u*tail*scale)+margin));
    const y0=Math.max(0,Math.floor(cy+Math.min(0,v*tail*scale)-margin));
    const y1=Math.min(height,Math.ceil(cy+Math.max(0,v*tail*scale)+margin));
    for(let j=y0;j<y1;j++){
      start[j]=Math.min(start[j],x0);
      end[j]=Math.max(end[j],x1);
    }
    for(let j=Math.floor(cy-radius*scale);j<=cy+radius*scale;j++){
      for(let i=Math.floor(cx-radius*scale);i<=cx+radius*scale;i++){
        const dx=(i-cx)/scale,dy=(j-cy)/scale;
        const along=(dx*u+dy*v)/size, across=(dy*u-dx*v)/size;
        const progress=along*size/Math.max(tail,size);
        if(along< -2 || progress>1 || Math.abs(across)>3)continue;
        // A standing lip on the upstream face. Two foamy seams wrap
        // around exposed stone, leaving a darker pocket in its lee.
        const crest=along+.93-.63*across*across;
        const lip=Math.max(0,1-Math.abs(crest)*1.25)*Math.max(0,1-across*across*.22);
        const spread=1.12+.48*Math.sin(3*progress);
        const seam=Math.abs(across)-spread;
        const split=Math.max(0,1-seam*seam*1.3);
        const sheet=Math.max(0,1-across*across*.38);
        const wake=(1-Math.abs(progress))*clamp(along+.55,0,1)
          * (rock ? split+sheet*clamp(progress*1.4,0,.6) : sheet+.24*split);
        const wash=Math.max(0,1-Math.abs(progress))*Math.max(0,1-across*across/9);
        energy[j*width+i]+=(lip*.95+wake*.74+wash*.12)*(.83+.32*intensity);
      }
    }
  }
  const {u,v}=waves[Math.floor(waves.length/2)];
  for(let j=0;j<height;j++)for(let i=start[j];i<end[j];i++){
    const x=left+i/scale,y=top+j/scale;
    const along=x*u+y*v, across=y*u-x*v;
    const drift=perlin(along/15,across/4.5,730);
    const dx=Math.round(4*perlin(x/9,y/9,731)+2*perlin(x/2,y/2,732)+11*drift*u);
    const dy=Math.round(4*perlin(x/9,y/9,733)+2*perlin(x/2,y/2,734)+11*drift*v);
    if(i+dx<0 || i+dx>=width || j+dy<0 || j+dy>=height)continue;
    const power=energy[(j+dy)*width+i+dx];
    if(!power)continue;
    const edge=clamp(-water.waterDistance(x,y)*.7,0,1);
    if(!edge)continue;
    const cross=across+drift*1.5;
    const k=4*(j*width+i);
    const alpha=255*edge*clamp(power*2.1,0,1);
    if(pixels){
      if(!bridgeAt(x,y))pixels.push(k,along*2,Math.round(cross*2),Math.min(.82,power*.88),alpha);
      continue;
    }
    const grain=hash(i,j,735);
    const churn=perlin(along/9,cross/1.6,736)+.6*perlin(along/3.4,cross/.82,737)+.5*(grain-.5);
    const foam=clamp(Math.min(.87,power*.83)+churn*.92,0,1);
    image.data[k]=43+206*foam;
    image.data[k+1]=120+135*foam;
    image.data[k+2]=142+108*foam;
    image.data[k+3]=alpha*(.47+.53*foam);
  }
  const update=pixels && makeFoamFlow(pixels,waves[0].intensity);
  if(!update)ctx.putImageData(image,0,0);
  return (target,seconds)=>{
    if(update){
      update(image.data,seconds);
      ctx.putImageData(image,0,0);
    }
    target.drawImage(canvas,left,top,width/scale,height/scale);
  };
}

export function makeRapids(rapids, water) {
  const sites=rapids.map(site=>{
    const xs=site.points.map(p=>p.x), ys=site.points.map(p=>p.y);
    const pad=Math.max(...site.points.map(p=>p.width??12))+64;
    return {...site,left:Math.min(...xs)-pad,right:Math.max(...xs)+pad,
      top:Math.min(...ys)-pad,bottom:Math.max(...ys)+pad};
  });
  // The seasonal chunk cache owns the finished terrain. Keep only a small
  // working set of source textures for adjoining chunks and season changes.
  const textures=new Map();
  const flowing=new Map();
  function visible([left,top,right,bottom], visit){
    const waves=[];
    for(const site of sites){
      if(site.right<left||site.left>right||site.bottom<top||site.top>bottom)continue;
      site.waves??=rapidBreakers(site,water);
      if(site.waves.length)visit?.(site);
      waves.push(...site.waves);
    }
    return waves;
  }
  return {
    paintAtlas(ctx){
      ctx.save();
      ctx.globalAlpha=.78;
      ctx.strokeStyle="#c8eee2";
      for(const {points} of sites){
        const first=points[0], last=points.at(-1);
        const width=first.width??12;
        if(width<5)continue;
        ctx.lineWidth=Math.min(1.3,width/32);
        ctx.beginPath();
        ctx.moveTo(...unprojectTerrain(first.x,first.y));
        ctx.lineTo(...unprojectTerrain(last.x,last.y));
        ctx.stroke();
      }
      ctx.restore();
    },
    paint(ctx,bounds,tier){
      // Never stamp a fixed white layer underneath the moving foam.
      const waves=visible(bounds,tier===2 ? null : site=>{
        if(!textures.has(site)){
          textures.set(site,foamTexture(site.waves,water));
          if(textures.size>32)textures.delete(textures.keys().next().value);
        }
        textures.get(site)(ctx);
      });
      if(!waves.length)return;
      ctx.save();
      for(const {x,y,size,rock,seed} of waves){
        if(!rock)continue;
        ctx.fillStyle="#172c3494";
        ctx.beginPath();
        ctx.ellipse(x+size*.15,y,size*1.11,size*.46,0,0,Math.PI*2);
        ctx.fill();
        if(tier===2)paintDetailedRock(ctx,x,y,size*.96,seed,"slate");
        else paintRiverPebble(ctx,x,y,size,seed,true);
      }
      ctx.restore();
    },
    invalidateBridges(){ flowing.clear(); },
    prepareFoam(bounds,bridgeAt){
      const frames=[];
      visible(bounds,site=>{
        if(!flowing.has(site))flowing.set(site,foamTexture(site.waves,water,bridgeAt));
        frames.push(flowing.get(site));
      });
      // Keep the live pixel buffers only for the current close-up.
      for(const [site,draw] of flowing)if(!frames.includes(draw))flowing.delete(site);
      return frames;
    },
    addMotion(points,bounds,bridgeAt){
      const stones=[];
      for(const {x,y,u,v,size,tail,seed,intensity,rock} of visible(bounds)){
        if(rock)stones.push(rockProfile(x,y,size*.96,seed,"slate").silhouette);
        if(tail<2*size)continue;
        for(let i=0;i<4;i++){
          const sign=i%2 ? -1 : 1;
          const side=sign*size*((rock ? 1.12 : .14)+.32*hash(seed,i,715));
          const splay=sign*size*(rock ? .46 : .26);
          const length=Math.min(tail*.26,size*1.78);
          const width=length*.49;
          const travel=tail-length;
          const px=x-v*side+u*tail*.5, py=y+u*side+v*tail*.5;
          if(!clearCurrent(water,bridgeAt,px,py,u,v,travel*.5+length,width+Math.abs(splay)))continue;
          // Drops control velocity independently of the length of the wake.
          const velocity=(12+intensity*13)*(.86+.28*hash(seed,i,717));
          points.push({x:px,y:py,dx:u,dy:v,vx:u*travel,vy:v*travel,
            phase:hash(seed,i,716),speed:velocity/travel,length,width,splay,foam:true,
            tide:0,alpha:.92,depth:size,seed:hash(seed,i,718)});
        }
      }
      return stones;
    },
  };
}
