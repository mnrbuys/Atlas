import { hash } from '../math.js';
import { Road } from '../world/roads.js';

const textures = new Map();

export function roadSurfacePattern(ctx,surface){
  const pixelScale=5,size=36;
  let canvas=textures.get(surface);
  if(!canvas){
    canvas=document.createElement('canvas');
    canvas.width=canvas.height=size*pixelScale;
    const c=canvas.getContext('2d');
    c.scale(pixelScale,pixelScale);
    const stone=surface===Road.STONE;
    const colors=stone?['#929687','#a4a28d','#a3a694','#83887a','#b2ae99','#8d9185']
      :surface===Road.GRAVEL?['#8f7558','#a68968','#b09d7e','#675747','#987d61']
        :['#937857','#9f805c','#6e5742','#765c47'];
    c.fillStyle=stone?'#696d61':surface===Road.GRAVEL?'#826b50':'#795f49';
    c.fillRect(0,0,size,size);
    const cols=stone?29:46,rows=stone?36:48,sx=size/cols,sy=size/rows;
    for(let row=-1;row<=rows;row++)for(let col=-1;col<=cols;col++){
      const u=(col+cols)%cols,v=(row+rows)%rows;
      const x=(col+(row%2!==0?.5:0)+(hash(u,v,49)-.5)*(stone?.29:.9))*sx;
      const y=(row+(hash(u,v,50)-.5)*(stone?.26:.9))*sy;
      const w=sx*(stone?.74+hash(u,v,51)*.22:.18+hash(u,v,51)*.48);
      const h=sy*(stone?.74+hash(u,v,52)*.23:.13+hash(u,v,52)*.37);
      c.fillStyle=colors[Math.floor(hash(u,v,53)*colors.length)];
      if(stone){
        const cut=.12+hash(u,v,54)*.16;
        c.beginPath();c.moveTo(x+cut,y);c.lineTo(x+w-cut*.46,y+.05);c.lineTo(x+w,y+cut);
        c.lineTo(x+w-.09,y+h-cut*.35);c.lineTo(x+cut*.5,y+h);c.lineTo(x,y+h-cut);c.lineTo(x+.01,y+cut);c.closePath();c.fill();
        c.strokeStyle='#e0dbc157';c.lineWidth=.14;
        c.beginPath();c.moveTo(x+.045,y+h-cut);c.lineTo(x+.045,y+cut);c.lineTo(x+cut,y+.04);c.lineTo(x+w-cut*.46,y+.09);c.stroke();
      }else{
        c.beginPath();c.ellipse(x,y,w*.65,h*.62,hash(u,v,54)*Math.PI,0,2*Math.PI);c.fill();
      }
    }
    textures.set(surface,canvas);
  }
  const pattern=ctx.createPattern(canvas,'repeat');
  pattern.setTransform(new DOMMatrix().scale(1/pixelScale));
  return pattern;
}
