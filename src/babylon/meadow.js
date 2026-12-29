import { Biome } from "../config.js";
import { hash } from "../math.js";
import { toScene } from "./terrain-data.js";

export function meadowCell(biome,i,j,step){
  const density=biome===Biome.HAY_MEADOW?.92:biome===Biome.GRASSLAND?.68:
    biome===Biome.CHALK_DOWNS?.38:biome===Biome.MONTANE_GRASS?.19:0;
  return step<=.25&&hash(i,j,324)<density*(step<=.125?1:.67);
}

// uv.x is the height above the root. uv.y is negative for grass, or
// the flowering threshold shared by all petals on a stem.
export function tuft(batch,u,v,y,i,j,patch,biome,close){
  const straw=patch>.08,light=straw?[179,167,111]:[152,166,97];
  const base=straw?[109,100,56]:[68,87,43],mid=straw?[145,136,76]:[107,131,62];
  const h=.023+.025*hash(i,j,325),angle=hash(i,j,326)*6.283;
  const count=close?11:4;
  for(let k=0;k<count;k++){
    const a=angle+k*2.4,x=Math.cos(a),z=Math.sin(a);
    const spread=.012+.061*hash(i,j,551+k);
    const dx=u+x*spread,dz=v+z*spread,r=h*(.54+.56*hash(i,j,571+k));
    const w=close?.002+.0018*hash(i,j,590+k):.0046;
    const point=(side,bend,rise)=>toScene(dx+x*bend-z*w*side,dz+z*bend+x*w*side,y+rise);
    const tip=point(0,r*.54,r);
    if(close){
      const knee=r*.61;
      const l=point( .62,r*.14,knee),q=point(-.62,r*.14,knee);
      batch.face([point(1,0,-.004),point(-1,0,-.004),q,l],[base,base,mid,mid]);
      batch.face([l,q,tip],[mid,mid,light]);
      batch.uvs.push(0,-1,0,-1,knee,-1,knee,-1,knee,-1,knee,-1,r,-1);
    }else{
      batch.face([point(1,0,-.004),point(-1,0,-.004),tip],[base,base,light]);
      batch.uvs.push(0,-1,0,-1,r,-1);
    }
  }
  if(hash(i,j,333)>(biome===Biome.HAY_MEADOW?.57:.34)+patch*.48)return;
  const petals=[[245,241,216],[222,184,70],[228,229,207],[172,157,180]];
  const species=Math.floor(hash(i,j,334)*petals.length),color=petals[species];
  const threshold=hash(i,j,335),pollen=[202,146,49];
  // A patch blooms together. Vary the height and rotation of each head.
  const heads=close?1+Math.floor(hash(i,j,605)*3.6):1;
  for(let n=0;n<heads;n++){
    const turn=angle+n*2.4,d=n===0?0:.024+.063*hash(i,j,620+n);
    const dx=u+d*Math.cos(turn),dz=v+d*Math.sin(turn);
    const top=h+.007+.017*hash(i,j,610+n),radius=close?.008+.005*hash(i,j,614+n):.014;
    const centre=toScene(dx,dz,y+top);
    batch.face([toScene(dx-.0018,dz,y),toScene(dx+.0018,dz,y),centre],base);
    batch.uvs.push(0,threshold,0,threshold,top,threshold);
    const rim=top+radius*.42;
    const at=(a,r,t)=>toScene(dx+Math.cos(a)*radius*r,dz+Math.sin(a)*radius*r,y+t);
    const count=close?(species===0?7:5):4,arc=2*Math.PI/count;
    for(let k=0;k<count;k++){
      const a=turn+k*arc;
      if(close){
        const l=at(a,.31,top),q=at(a+arc,.31,top);
        batch.face([centre,l,q],pollen);
        batch.face([l,at(a+.12*arc,1,rim),at(a+.88*arc,1,rim),q],color);
        batch.uvs.push(top,threshold,top,threshold,top,threshold,
          top,threshold,rim,threshold,rim,threshold,top,threshold);
      }else{
        batch.face([centre,at(a,1,rim),at(a+arc*.83,1,rim)],[pollen,color,color]);
        batch.uvs.push(top,threshold,rim,threshold,rim,threshold);
      }
    }
  }
}

export const meadowVertex=`
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute vec2 uv;
uniform mat4 worldViewProjection;
uniform vec4 season;
uniform vec3 tint;
varying vec3 pigment;
void main(){
  float snow=season.z, dry=season.w;
  vec3 p=position;
  float gust=sin(dot(p.xz,vec2(2.7,-1.4))-season.x*2.35);
  p.y-=uv.x*(.36*dry+.48*snow);
  p.xz+=vec2(.97,-.22)*uv.x*(.13+.18*gust+.09*sin(p.z*6.+season.x*3.1));
  pigment=mix(color.rgb,vec3(.67,.55,.31),dry*.59);
  pigment=mix(pigment,vec3(.85,.88,.91),snow*.88)*tint;
  gl_Position=uv.y>=season.y?vec4(2.,2.,2.,1.):worldViewProjection*vec4(p,1.);
}`;
