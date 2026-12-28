import {hash} from "../math.js";
import {toScene} from "./terrain-data.js";

// One mipmapped atlas for the dense interior (left) and the translucent
// outline of each leaf spray (right). Alpha testing also cuts the shadows.
export const LEAF_SIZE=256;
export function leafPixels(){
  const size=LEAF_SIZE,pixels=new Uint8Array(size*size*8);
  for(let y=0;y<size;y++)for(let x=0;x<2*size;x++){
    const i=(2*y*size+x)*4;
    pixels.set([118,124,110,x<size?255:0],i);
  }
  // A pointed leaf with a light-facing half and a darker folded half.
  function leaf(x,y,a,r,light,cutout){
    const dx=Math.cos(a),dy=Math.sin(a);
    for(let j=-Math.ceil(r);j<=r;j++)for(let k=-Math.ceil(r);k<=r;k++){
      const along=(k*dx+j*dy)/r,across=(j*dx-k*dy)/r;
      if(Math.abs(across)>.51*(1-along*along))continue;
      const u=x+k,v=y+j;
      if(u<0||u>=size||v<0||v>=size)continue;
      const p=4*(v*2*size+u+(cutout?size:0));
      const value=Math.min(250,light+(across>0?18:-16)+along*13);
      pixels[p]=value;pixels[p+1]=value;pixels[p+2]=value*.96;pixels[p+3]=255;
    }
  }
  for(let n=0;n<950;n++){
    const edge=n>=864;
    const phase=n*2.39996,radius=93*Math.sqrt(hash(n,8));
    const x=edge?128+Math.cos(phase)*radius:256*hash(n,1);
    const y=edge?128+Math.sin(phase)*radius:256*hash(n,2);
    const light=133+hash(n,3)*85+(edge?radius*.11:0);
    for(let j=0;j<10;j++){
      const a=hash(n,j,55)*6.283,d=hash(n,j,56)*(edge?23:13);
      leaf(Math.round(x+d*Math.cos(a)),Math.round(y+d*Math.sin(a)),a,
        (edge?7:3)+hash(n,j,57)*5,light+hash(n,j,58)*36-18,edge);
    }
  }
  return pixels;
}

// Interpolate normals across duplicated face vertices. This leaves stone
// and timber meshes flat shaded and avoids a per-chunk vertex weld.
export function shadeCrown(batch,first,u,v,y,rx,rz,ry,col,seed,segments,rings){
  const centre=toScene(u,v,y);
  const angle=hash(seed,12)*6.283,c=Math.cos(angle),s=Math.sin(angle);
  // Project the top and bottom caps from above. Unwrap the sides along
  // each ring so that leaf detail doesn't smear down vertical faces.
  let n=first;
  for(let ring=0;n<batch.vertex;ring++){
    const cap=ring===0||ring===rings-1;
    for(let i=0;i<segments;i++){
      const a=(i+.5)*Math.PI*2/segments;
      const tx=-Math.sin(a),tz=Math.cos(a);
      for(let j=0;j<(cap?3:4);j++,n++){
        const x=(batch.positions[3*n]-centre[0])/rx;
        const z=(centre[2]-batch.positions[3*n+2])/rz;
        const h=(batch.positions[3*n+1]-y)/ry;
        const ny=h+.23,inv=1/(Math.hypot(x,ny,z)||1);
        batch.normals[n*3]=x*inv;batch.normals[n*3+1]=ny*inv;batch.normals[n*3+2]=-z*inv;
        const localX=x*c+z*s,localZ=z*c-x*s;
        batch.uvs[n*2]=.25+.19*(cap?localX:localX*tx+localZ*tz);
        batch.uvs[n*2+1]=.5+.38*(cap?localZ:h);
      }
    }
  }
}

// Tangent leaf clusters face outwards at staggered heights. They share
// the solid crown's draw call and are omitted at landscape distances.
export function leafSprays(batch,count,u,v,y,rx,rz,ry,col,seed){
  for(let k=0;k<count;k++){
    const a=hash(seed,19)*6.283+2.39996*k,c=Math.cos(a),s=Math.sin(a);
    const h=hash(seed,k,11)*1.45-.55,r=Math.sqrt(1-h*h);
    const w=.38+hash(seed,k,12)*.19;
    const point=(i,j)=>toScene(u+rx*((r-j*h)*c-i*s),v+rz*((r-j*h)*s+i*c),y+ry*(h+j*r));
    const first=batch.vertex;
    batch.face([point(-w,-w),point(w,-w),point(w,w),point(-w,w)],
      col.map(t=>t*(1.02+.19*h)));
    for(let n=first;n<first+4;n++){
      batch.normals[n*3]=r*c;batch.normals[n*3+1]=h;batch.normals[n*3+2]=-r*s;
    }
    batch.uvs.set([.51,.02,.99,.02,.99,.98,.51,.98],first*2);
  }
}
