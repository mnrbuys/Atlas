// One colour-neutral atlas for the entire settlement. Vertex colours supply
// the local timber, stone, wool dye and straw colours. Keep an unpainted
// swatch for small details and a gutter around every material for mipmaps.
import { hash, perlin, clamp } from "../math.js";

const SIZE=128, PAD=6;
export const ATLAS_WIDTH=SIZE*4, ATLAS_HEIGHT=SIZE*2;
export const Surface=Object.freeze({
  PLASTER:0, THATCH:1, STONE:2, SHINGLE:3,
  BOARD:4, LINEN:5, SLATE:6, PLAIN:7
});

// Window panes share the plain white swatch. A fixed, distinct UV lets
// the lighting shader identify them without another draw or vertex stream.
export const WINDOW_PANE=-1;
export function buildingUV(tile,u,v){
  if(tile===WINDOW_PANE)return [.8125,.75];
  const span=SIZE-2*PAD-1;
  return [((tile%4)*SIZE+PAD+.5+u*span)/ATLAS_WIDTH,
    (Math.floor(tile/4)*SIZE+PAD+.5+v*span)/ATLAS_HEIGHT];
}

function pigment(tile,x,y) {
  const grit=hash(x,y,tile)-.5;
  const wash=perlin(x*.05,y*.07,33);
  if(tile===Surface.PLASTER)return 238+wash*25+grit*18-24*Math.exp(-y/12);
  if(tile===Surface.THATCH){
    const fibre=Math.floor(x+.9*perlin(x*.09,y*.045,12));
    const bundle=perlin(x*.23,y*.023,11);
    return 219+bundle*68+(hash(fibre,Math.floor(y/31),48)-.5)*45+grit*14-28*Math.exp(-y/9);
  }
  if(tile===Surface.BOARD){
    const board=Math.floor(x/10);
    return x%10===0?128:205+hash(board,0,14)*35+perlin(x*.42,y*.035,88)*49+grit*16;
  }
  if(tile===Surface.LINEN)return 230+(x%2+y%2)*8+wash*12+grit*10;
  const stone=tile===Surface.STONE,slate=tile===Surface.SLATE;
  const length=stone?22:slate?14:10,height=stone?15:slate?9:12;
  const v=y+(stone?wash*3:0),row=Math.floor(v/height);
  const u=x+Math.floor(hash(row,1,21)*length)+(stone?wash*4:0);
  const col=Math.floor(u/length),dy=v-row*height;
  const joint=u-col*length<1;
  if(stone&&(joint||dy<1.4))return 148+grit*29;
  const light=201+hash(col,row,128)*47+wash*24+grit*14;
  if(stone)return light;
  return light-(joint?46:0)-(dy<1?61:dy<2?22:0);
}

export function makeBuildingPixels(){
  const pixels=new Uint8Array(ATLAS_WIDTH*ATLAS_HEIGHT*4).fill(255);
  for(let tile=0;tile<Surface.PLAIN;tile++){
    for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
      const local=t=>clamp(t-PAD,0,SIZE-2*PAD-1);
      const value=clamp(Math.round(pigment(tile,local(x),local(y))),0,255);
      const index=((Math.floor(tile/4)*SIZE+y)*ATLAS_WIDTH+(tile%4)*SIZE+x)*4;
      pixels[index]=pixels[index+1]=pixels[index+2]=value;
    }
  }
  return pixels;
}
