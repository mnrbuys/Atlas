import { hash } from '../math.js';
import { Road } from '../world/roads.js';

const STONE = ['#85897c', '#a19f8e', '#a8a998', '#b7b19c', '#939688', '#7d8177'];
const GRAVEL = ['#8e7458', '#aa8b68', '#a78e72', '#c0a183', '#655441', '#756855'];
const MUD = ['#957756', '#a68960', '#6f5840', '#846448'];

// Phase the samples by distance along the road so details continue between
// short curve segments and across chunk boundaries.
function sample({p,q,start,roadSeed,nx,ny}, spacing, phase, salt, draw) {
  const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);
  if(!length)return;
  for(let i=Math.floor(start/spacing-phase);(i+phase-.21)*spacing<start+length;i++){
    const distance=(i+phase+(hash(roadSeed,i,salt)-.5)*.38)*spacing-start;
    if(distance<0||distance>=length)continue;
    draw(p[0]+dx*distance/length,p[1]+dy*distance/length,dx/length,dy/length,nx,ny,i,roadSeed);
  }
}

function strokeLane(ctx,segments,offset,width,color) {
  ctx.beginPath();
  for(const {p,q,nx,ny} of segments){
    ctx.moveTo(p[0]+nx*offset,p[1]+ny*offset);
    ctx.lineTo(q[0]+nx*offset,q[1]+ny*offset);
  }
  ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
}

function fill(path,points) {
  path.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)path.lineTo(...points[i]);
  path.closePath();
}

function pavers(ctx,segments,width) {
  strokeLane(ctx,segments,0,width*.86,'#555b52a8');
  const faces=STONE.map(()=>new Path2D()),light=new Path2D(),shade=new Path2D();
  for(const segment of segments)for(let row=0;row<3;row++){
    sample(segment,1.24,(row%2)*.5,171+row,(x,y,dx,dy,nx,ny,i,seed)=>{
      const across=(row-1)*width*.275+(hash(seed,i,174+row)-.5)*.28;
      const half=width*(.089+hash(seed,i,177+row)*.045);
      const length=.46+hash(seed,i,180+row)*.16;
      const bevel=.12+hash(seed,i,183+row)*.13;
      const at=(s,t)=>[x+dx*s+nx*(across+t),y+dy*s+ny*(across+t)];
      const a=at(-length+bevel,-half),b=at(-length,-half+bevel),c=at(-length+.1,half-bevel);
      const d=at(-length+bevel,half),e=at(length-.08,half-.07),f=at(length,half-bevel);
      const g=at(length-.09,-half+bevel),h=at(length-bevel,-half);
      fill(faces[Math.floor(hash(seed,i,186+row)*faces.length)],[a,b,c,d,e,f,g,h]);
      // Choose the lit rim in screen space so it stays on the north-west side
      // even when a road turns back on itself.
      for(const [u,v] of [[a,b],[b,c],[c,d],[d,e],[e,f],[f,g],[g,h],[h,a]]){
        const rim=(v[1]-u[1])*.6-(v[0]-u[0]);
        const ink=rim>0?light:shade;
        ink.moveTo(...u);ink.lineTo(...v);
      }
    });
  }
  for(const [i,path] of faces.entries()){ctx.fillStyle=STONE[i];ctx.fill(path);}
  ctx.lineWidth=.14;ctx.strokeStyle='#dbd7c0ac';ctx.stroke(light);
  ctx.lineWidth=.16;ctx.strokeStyle='#3f463bc0';ctx.stroke(shade);
}

function looseSurface(ctx,segments,width,surface) {
  const mud=surface===Road.MUD,palette=mud?MUD:GRAVEL;
  const faces=palette.map(()=>new Path2D()),shadows=new Path2D();
  for(const side of [-1,1]){
    strokeLane(ctx,segments,side*width*.22,width*(mud?.14:.24),mud?'#4e392a57':'#b49b783d');
  }
  for(const segment of segments)for(let strip=0;strip<3;strip++){
    sample(segment,mud?.83:.69,strip*.34,191+strip,(x,y,dx,dy,nx,ny,i,seed)=>{
      const r=hash(seed,i,194+strip),along=hash(seed,i,197+strip);
      const offset=((strip-1)*.295+(r-.5)*.40)*width;
      const size=(mud?.12:.13)+along*(mud?.26:.35);
      const px=x+nx*offset,py=y+ny*offset;
      if(!mud&&size>.28)shadows.rect(px-size*.36,py+size*.18,size*1.2,size*.61);
      fill(faces[Math.floor(hash(seed,i,200+strip)*faces.length)],
        [[px-size*.64,py],[px-size*.24,py-size*.47],[px+size*.69,py-size*.21],[px+size*.46,py+size*.43],[px-size*.35,py+size*.44]]);
    });
  }
  ctx.fillStyle='#46392e8a';ctx.fill(shadows);
  for(const [i,path] of faces.entries()){ctx.fillStyle=palette[i];ctx.fill(path);}
}

export function paintCloseRoadDetail(ctx,segments,surface,width) {
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  if(surface===Road.STONE)pavers(ctx,segments,width);
  else looseSurface(ctx,segments,width,surface);
  ctx.restore();
}
