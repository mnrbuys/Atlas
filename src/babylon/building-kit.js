import {hash,perlin} from "../math.js";
import {toScene} from "./terrain-data.js";
import {buildingModelSize,entranceEdge} from "../systems/BuildingManager.js";

// The lower edge of each panel is the bottom of its atlas tile. A gutter
// keeps neighbouring surfaces out of the first few mip levels.
export const PLAIN=0, REED=1, OAK=2, RUBBLE=3, DAUB=4, SHINGLE=5, BOARD=6, LINEN=7;
export const oak=[110,75,45],beam=[79,54,36],shade=[46,35,26],ash=[165,132,89],
  straw=[195,151,82],rock=[168,159,136],iron=[66,63,57],mud=[143,115,83],clay=[170,92,56];
export const tone=(c,f)=>c.map(n=>Math.min(255,Math.round(n*f)));
// A fixed coordinate inside the white swatch marks a glazed window.
// Keep plain trim at the centre so interpolation never crosses the marker.
export const WINDOW_PANE=-1, WINDOW_UV=[.0625,.25];
const plainUV=[.125,.25];
export function buildingUV(tile,a,b){
  if(tile===WINDOW_PANE)return WINDOW_UV;
  if(tile===PLAIN)return plainUV;
  return [((tile%4)+.04+.92*a)/4,((tile>>2)+.04+.92*b)/2];
}
const TILE=128;
export function buildingTexture(){
  const pixels=new Uint8Array(4*TILE*2*TILE*4);
  for(let tile=0;tile<8;tile++)for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
    const row=y>>3,grain=hash(x,y,13),stalk=x+Math.round(1.4*Math.sin(y*.053+x*.02));
    const block=Math.floor((x+row%2*9+2*hash(row,1,1))/18);
    let light=235;
    switch(tile){
      case PLAIN:light=255;break;
      case REED:{
        const course=(y+Math.floor(3*Math.sin(x*.16)+2*hash(stalk,0,11))+32)%32;
        light=177+hash(stalk,y>>5,7)*59+grain*19+hash(stalk>>3,1,6)*12
          +(course<3?-28:course<6?9:0);
        break;
      }
      case OAK:light=195+hash(stalk,1,3)*44+grain*19;break;
      case RUBBLE:light=(y%8===0||(x+row%2*9)%18===0?167:198+hash(block,row,9)*46)+grain*17;break;
      case DAUB:{
        const wash=perlin(x*.058,y*.054,64);
        light=225+grain*23+wash*32-32*Math.max(0,(y-105)/23);
        break;
      }
      case SHINGLE:light=(y%12<2?148:(x+6*Math.floor(y/12))%13===0?160:192+hash(Math.floor((x+6*Math.floor(y/12))/13),y/12|0,2)*49)+grain*18;break;
      case BOARD:light=x%14===0?130:194+hash(x/14|0,2,7)*30+hash(stalk,1,2)*25+grain*14;break;
      case LINEN:light=212+grain*22+(x%2+y%2)*10;
    }
    const i=4*((tile>>2)*TILE*4*TILE+y*4*TILE+(tile%4)*TILE+x);
    const porous=[RUBBLE,DAUB,BOARD,SHINGLE,REED].includes(tile);
    const damp=porous?Math.max(0,1-y/37+perlin(x*.064,y*.058,5)*.55):0;
    const moss=porous?Math.max(0,perlin(x*.053,y*.086,tile)*.84+.28*damp+grain*.13-.25):0;
    const shade=light*(1-.22*damp);
    pixels[i]=Math.min(255,shade*(1-.65*moss));
    pixels[i+1]=Math.min(255,shade*(1-.17*moss));
    pixels[i+2]=Math.min(255,shade*(1-.8*moss));
    pixels[i+3]=255;
  }
  return pixels;
}

// Plan units are fractions of the footprint, height units use its shorter
// side. Local +z always points at the simulation's entrance.
export function kit(batch,site,height,lod){
  const u=(site.u0+site.u1)/2,v=(site.v0+site.v1)/2;
  const turn=(entranceEdge(site)??2)-2,angle=turn*Math.PI/2-(site.diagonal?Math.PI/4:0);
  const [w,d]=turn%2?buildingModelSize(site).reverse():buildingModelSize(site);
  const scale=Math.min(w,d),c=Math.cos(angle),s=Math.sin(angle);
  const world=(x,z)=>[u+x*w*c-z*d*s,v+x*w*s+z*d*c];
  const heights=[[-.48,-.48],[.48,-.48],[.48,.48],[-.48,.48],[0,0]].map(p=>height(...world(...p)));
  const base=Math.max(...heights)+.009,drop=(base-Math.min(...heights)+.003)/scale;
  const point=(x,z,y)=>toScene(...world(x,z),base+y*scale);
  // Output remains compatible with plain Batch for ghost meshes and test
  // renders. Only the dedicated building pass requests texture coordinates.
  function face(points,color,tile=PLAIN,target=batch){
    target.face(points.map(p=>point(...p)),color);
    if(!target.uvs)return;
    const uv=[[0,0],[1,0],[1,1],[0,1]];
    for(let i=0;i<points.length;i++){
      const [a,b]=uv[i]??[.5,.5];
      target.uvs.push(...buildingUV(tile,a,b));
    }
  }
  function box(x,z,y,width,depth,h,color=oak,tile=OAK){
    const l=x-width/2,r=x+width/2,b=z-depth/2,f=z+depth/2,t=y+h;
    const A=[l,b,y],B=[r,b,y],C=[r,f,y],D=[l,f,y],E=[l,b,t],F=[r,b,t],G=[r,f,t],H=[l,f,t];
    face([A,B,F,E],color,tile);face([B,C,G,F],color,tile);
    face([C,D,H,G],color,tile);face([D,A,E,H],color,tile);
    face([E,F,G,H],color,tile);
  }
  function round(x,z,y,r,h,color,top=r,segments=lod===3?12:7,lid=color){
    const ring=(i,r,y)=>[x+Math.cos(i*2*Math.PI/segments)*r*scale/w,z+Math.sin(i*2*Math.PI/segments)*r*scale/d,y];
    const cap=[];
    for(let i=0;i<segments;i++){
      const a=ring(i,r,y),b=ring(i+1,r,y),p=ring(i,top,y+h),q=ring(i+1,top,y+h);
      face([a,b,q,p],color,OAK);cap.push(p);
    }
    face(cap,lid);
  }
  // A framed panel for sloping braces, fences and exposed rafters.
  function rail(a,b,h,color=oak){
    const up=([x,z,y])=>[x,z,y+h];
    face([a,b,up(b),up(a)],color,OAK);
  }
  const ground=(x,z)=>(height(...world(x,z))-base)/scale;
  return {face,box,round,rail,point,ground,w,d,scale,angle,turn,drop,lod,site,
    near:lod>=2,fine:lod===3,seed:site.appearanceSeed?.seed??site.id??Math.round(u*251+v*149)};
}
