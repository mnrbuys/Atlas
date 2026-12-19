import { clamp, hash, mix, perlin } from "../math.js";
import { unprojectTerrain } from "../world/grid.js";
import { paintDetailedRock, paintRiverPebble } from "./rocks.js";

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
  const intensity=clamp(drop/12,.5,1);
  let segment=1;
  const rows=Math.max(1,Math.round(length/(18-5*intensity)));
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
    const count=Math.max(1,Math.round(radius/4.8));
    const skew=(hash(index,row,702)-.5)*.48;
    for(let j=0;j<count;j++){
      const seed=index*1024+row*32+j;
      if(count>2 && j!==Math.floor(count/2) && hash(seed,0,703)<.24)continue;
      const offset=radius*1.64*((j+.16+.68*hash(seed,0,704))/count-.5);
      const along=offset*skew+Math.min(17,length*.35)*(hash(seed,0,705)-.5);
      const x=mix(a.x,b.x,t)+u*along-v*offset;
      const y=mix(a.y,b.y,t)+v*along+u*offset;
      const size=Math.min(.38*radius,1.35+hash(seed,0,706)*3.2,-water.waterDistance(x,y)*.38);
      if(size<.48)continue;
      let tail=size*(4.5+hash(seed,0,707)*2.5);
      // Shorten the wash on tight bends before it reaches the opposite bank.
      for(let d=size;d<tail+size;d+=size){
        if(water.waterDistance(x+u*d,y+v*d)>-2.4*size){tail=d-size;break;}
      }
      waves.push({x,y,u,v,size,tail,seed,rock:hash(seed,0,708)<.36});
    }
  }
  return waves;
}

// Bake a translucent foam texture only when a reach comes into view. Merge
// the wakes before colouring them so overlapping shelves share a broken froth.
function foamTexture(waves, water) {
  const scale=2;
  const pad=44;
  const left=Math.floor(Math.min(...waves.map(w=>w.x)))-pad;
  const top=Math.floor(Math.min(...waves.map(w=>w.y)))-pad;
  const canvas=document.createElement("canvas");
  const width=canvas.width=Math.ceil((Math.max(...waves.map(w=>w.x))+pad-left)*scale);
  const height=canvas.height=Math.ceil((Math.max(...waves.map(w=>w.y))+pad-top)*scale);
  const ctx=canvas.getContext("2d");
  const image=ctx.createImageData(width,height);
  const energy=new Float32Array(width*height);
  for(const {x,y,u,v,size,tail,rock} of waves){
    const radius=Math.max(3*size,tail);
    const cx=(x-left)*scale, cy=(y-top)*scale;
    for(let j=Math.floor(cy-radius*scale);j<=cy+radius*scale;j++){
      for(let i=Math.floor(cx-radius*scale);i<=cx+radius*scale;i++){
        const dx=(i-cx)/scale,dy=(j-cy)/scale;
        const along=(dx*u+dy*v)/size, across=(dy*u-dx*v)/size;
        const progress=along*size/Math.max(tail,size);
        if(along< -2 || progress>1 || Math.abs(across)>3)continue;
        const crest=along+.65-.48*across*across;
        const lip=Math.max(0,1-Math.abs(crest)*.84)*Math.max(0,1-across*across*.24);
        const wake=Math.max(0,1-Math.abs(progress)) * Math.max(0,1-across*across*.13)
          * clamp(along+1,0,1);
        energy[j*width+i]+=(lip*.76+wake*.78)*(rock?1.1:.86);
      }
    }
  }
  const {u,v}=waves[Math.floor(waves.length/2)];
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=left+i/scale,y=top+j/scale;
    const along=x*u+y*v, across=y*u-x*v;
    const drift=perlin(along/14,across/5,730);
    const dx=Math.round(8*perlin(x/7,y/7,731)+3*perlin(x/2,y/2,732)+17*drift*u);
    const dy=Math.round(8*perlin(x/7,y/7,733)+3*perlin(x/2,y/2,734)+17*drift*v);
    if(i+dx<0 || i+dx>=width)continue;
    const power=energy[(j+dy)*width+i+dx];
    if(!power)continue;
    const edge=clamp(-water.waterDistance(x,y)*.7,0,1);
    if(!edge)continue;
    const grain=hash(i,j,735);
    const cross=across+drift*3;
    const churn=perlin(along/8,cross/2,736)+.65*perlin(along/3,cross/.85,737)+.6*(grain-.5);
    const foam=clamp(Math.min(.76,power*.65)+churn*.96,0,1);
    const k=4*(j*width+i);
    image.data[k]=74+175*foam;
    image.data[k+1]=139+116*foam;
    image.data[k+2]=142+108*foam;
    image.data[k+3]=255*edge*clamp(power*1.9,0,1)*(.37+.63*foam);
  }
  ctx.putImageData(image,0,0);
  return {canvas,left,top,width:width/scale,height:height/scale};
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
  function visible([left,top,right,bottom], ctx){
    const waves=[];
    for(const site of sites){
      if(site.right<left||site.left>right||site.bottom<top||site.top>bottom)continue;
      site.waves??=rapidBreakers(site,water);
      if(ctx && site.waves.length){
        let foam=textures.get(site);
        if(!foam){
          foam=foamTexture(site.waves,water);
          textures.set(site,foam);
          if(textures.size>32)textures.delete(textures.keys().next().value);
        }
        ctx.drawImage(foam.canvas,foam.left,foam.top,foam.width,foam.height);
      }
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
      const waves=visible(bounds,ctx);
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
    addMotion(points,bounds,bridgeAt){
      for(const {x,y,u,v,size,tail,seed} of visible(bounds)){
        if(tail<2*size)continue;
        for(let i=0;i<4;i++){
          const side=(i%2?-1:1)*size*(.7+.62*hash(seed,i,715));
          const px=x-v*side,py=y+u*side;
          let clear=true;
          const half=size*.48;
          for(let d=0;d<tail+1;d++){
            const a=px+u*d,b=py+v*d;
            if(bridgeAt(a,b) || bridgeAt(a-v*half,b+u*half) || bridgeAt(a+v*half,b-u*half)){
              clear=false;
              break;
            }
          }
          if(!clear)continue;
          // Move short cross-current crests downstream along both flanks.
          points.push({x:px+u*tail*.5,y:py+v*tail*.5,dx:-v,dy:u,vx:u*tail,vy:v*tail,
            phase:hash(seed,i,716),speed:.82+.6*hash(seed,i,717),length:half,
            tide:0,alpha:.98,depth:size,seed:hash(seed,i,718)});
        }
      }
    },
  };
}
