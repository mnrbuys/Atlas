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
  const straw=patch>.08,light=straw?[174,155,93]:[142,155,86];
  const base=straw?[112,106,49]:[74,100,40];
  const h=.026+.031*hash(i,j,325),angle=hash(i,j,326)*6.283;
  const count=close?5:3;
  for(let k=0;k<count;k++){
    const a=angle+k*2.4,x=Math.cos(a),z=Math.sin(a);
    const dx=u+x*.018,dz=v+z*.018,r=h*(.55+.45*hash(i,j,327+k));
    batch.face([toScene(dx-z*.007,dz+x*.007,y-.005),toScene(dx+z*.007,dz-x*.007,y-.005),
      toScene(dx+.024*x,dz+.024*z,y+r)],[base,base,light]);
    batch.uvs.push(0,-1,0,-1,r,-1);
  }
  if(hash(i,j,333)>(biome===Biome.HAY_MEADOW?.57:.34)+patch*.48)return;
  const petals=[[245,241,216],[210,175,70],[228,229,207],[172,157,180]];
  const color=petals[Math.floor(hash(i,j,334)*petals.length)],threshold=hash(i,j,335);
  const top=h+.012;
  batch.face([toScene(u-.006,v,y),toScene(u+.006,v,y),toScene(u,v,y+top)],base);
  batch.uvs.push(0,threshold,0,threshold,top,threshold);
  // Upturned petals keep a visible profile at oblique and overhead angles.
  const at=(a)=>toScene(u+Math.cos(a)*.017,v+Math.sin(a)*.017,y+top+.006);
  for(let k=0;k<4;k++){
    const a=angle+k*Math.PI/2;
    batch.face([toScene(u,v,y+top),at(a),at(a+1.25)],[[176,136,62],color,color]);
    batch.uvs.push(top,threshold,top+.006,threshold,top+.006,threshold);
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
