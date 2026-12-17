import { hash } from '../math.js';
import { unproject } from '../world/grid.js';
import { walls } from './brewing-art.js';
import { snowRoof } from './settlement.js';

const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const clamp=x=>Math.max(0,Math.min(1,x));
const palettes={
  terracotta:['#b45536','#c06443','#aa492e','#b75c40','#a74935'],
  clay:['#985b40','#a46a4c','#88533e','#ad7350','#905b48'],
  umber:['#6e4b37','#795541','#624331','#83604a','#6b4b3b'],
  charcoal:['#554a40','#5e5247','#4a4038','#675b4f','#51463d'],
  school:['#73695b','#7b7061','#675e54','#817364','#706359'],
  slate:['#666561','#6e6c65','#595b58','#747169','#62635f'],
  boards:['#756049','#685746','#80694f','#64584a','#786652'],
  grey:['#96907b','#817b67','#a49a80','#8c856e','#77715f'],
  honey:['#a38b58','#917747','#ad9663','#9a8251','#846b42'],
  dark:['#74604a','#65523f','#836d51','#79634a','#695a48'],
};
const shade=(hex,k)=>'#'+hex.slice(1).match(/../g).map(s=>Math.round(parseInt(s,16)*k).toString(16).padStart(2,'0')).join('');
function path(c,points){c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.closePath();}
function fill(c,points,col){path(c,points);c.fillStyle=col;c.fill();}
function line(c,a,b,col,w){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=col;c.lineWidth=w;c.stroke();}

// Undo the vertical rise before unprojecting the downslope vector. An
// oblique world-space light distinguishes both diagonal axes as well as
// both cardinal axes; screen X alone ties on a vertical projected slope.
export function roofFaceLit([a,b,d,f],rise){
  const eave=mix(a,b,.5),ridge=mix(f,d,.5);
  const [u,v]=unproject(eave[0]-ridge[0],eave[1]-ridge[1]-rise);
  return v-.65*u>0;
}

// Faces run from the eave [a,b] to the ridge [f,d]. A repeated ridge
// point is valid for a triangular spire face. Always lay an opaque base.
export function weatheredRoof(c,face,{material,lit,frozen,lod=0,seed=0}){
  const [a,b,d,f]=face,at=(s,t)=>mix(mix(a,b,s),mix(f,d,s),t);
  const pal=palettes[material],light=lit?1:.77;
  const thatch=material==='grey'||material==='honey'||material==='dark';
  const terracotta=material==='terracotta';
  const tiled=terracotta||material==='clay'||material==='umber'||material==='charcoal'||material==='school'||material==='slate';
  const base=frozen?(lit?'#dce4e4':'#b8c5c6'):shade(pal[0],light);
  c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';
  fill(c,face,base);
  path(c,face);c.clip();
  if(frozen){
    // Texture the final snow surface, not a second roof underneath it.
    // The face clip keeps the flecks off adjacent walls and roof slopes.
    if(lod===0&&tiled&&(d[0]!==f[0]||d[1]!==f[1]))snowRoof(c,a,b,f,d,!lit,seed);
  }else{
    const pick=i=>shade(pal[Math.floor(hash(seed,i,608)*pal.length)],light);
    if(thatch||material==='boards'){
      const n=thatch?({grey:19,honey:14,dark:11}[material]):12;
      const count=lod===0?n:lod===1?Math.ceil(n*.7):5;
      for(let i=0;i<count;i++){
        const l=i/count,r=(i+1)/count,t=.48+hash(seed,i,609)*.46;
        fill(c,[at(l,0),at(r,0),at(r,1),at(l,1)],pick(i));
        if(lod<2){
          const s=l+(r-l)*.33;
          line(c,at(s,.05),at(s+(r-l)*.18,t),thatch?'#3f332840':'#352c234c',lod===0?.19:.25);
          if(thatch&&lod===0)line(c,at(s+(r-l)*.34,.19),at(s+(r-l)*.45,.65),'#cfb78a38',.14);
        }
      }
      if(thatch&&material==='honey')for(let i=0;i<count;i++){
        const t=.79+hash(seed,i,612)*.1;
        line(c,at(i/count,t),at((i+1)/count,t+.025),'#4d3e2b50',.23);
      }
    }else if(terracotta){
      // Pronounced overlapping courses with staggered joints and a sunlit lip.
      const rows=[6,4,3][lod],cols=[9,6,4][lod];
      for(let j=0;j<rows;j++){
        const t=j/rows,h=(j+1)/rows;
        for(let i=0;i<=cols;i++){
          const offset=i-(j%2)*.5;
          const l=clamp(offset/cols),r=clamp((offset+1)/cols);
          if(l>=r)continue;
          fill(c,[at(l,t),at(r,t),at(r,h),at(l,h)],pick(j*23+i));
          if(lod<2&&l>0)line(c,at(l,t),at(l,h),'#512016ac',.15);
        }
        line(c,at(0,t),at(1,t),'#50221bd9',.25);
        if(lod<2)line(c,at(0,t+.16/rows),at(1,t+.16/rows),'#ffc08b99',.13);
      }
    }else{
      const rows=lod===0?8:lod===1?5:3,cols=lod===0?10:lod===1?6:4;
      for(let j=0;j<rows;j++)for(let i=0;i<=cols;i++){
        const n=j*23+i,shift=(j%2)*.5;
        const l=clamp((i-shift)/cols),r=clamp((i+1-shift)/cols);
        if(r<=l)continue;
        const t=j/rows,h=(j+1)/rows;
        const toe=clamp(t+(hash(seed,n,610)-.5)*.24/rows);
        fill(c,[at(l,t),at((l+r)/2,toe),at(r,t),at(r,h),at(l,h)],pick(n));
        line(c,at(l,t),at((l+r)/2,toe),'#30261e65',lod===2?.24:.16);
        line(c,at((l+r)/2,toe),at(r,t),'#30261e65',lod===2?.24:.16);
        if(lod<2&&l>0)line(c,at(l,t),at(l,h),'#30261e4a',.13);
      }
    }
    // Broad, muted patches remain legible after sprite downsampling.
    for(let i=0;i<(lod===0?8:4);i++){
      const s=hash(seed,i,614),t=hash(seed,i,615),w=.08+hash(seed,i,616)*.14;
      fill(c,[at(clamp(s-w),t),at(s,clamp(t-.13)),at(clamp(s+w),clamp(t+.02)),at(s,clamp(t+.17))],i%2?'#332a2028':'#b4a08020');
    }
  }
  c.restore();
  line(c,a,b,frozen?'#9ca8a7':'#40362c',.34);
}

// Draw one opaque silhouette before the facets so antialiasing along a
// shared edge cannot reveal the scene behind the spire.
export function solidSpire(c,eave,peak,options){
  const pts=[...eave,peak].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  const chain=points=>{const out=[];for(const p of points){while(out.length>1&&cross(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p);}return out.slice(0,-1);};
  c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';
  fill(c,[...chain(pts),...chain([...pts].reverse())],options.frozen?'#b8c5c6':'#504c44');
  c.restore();
  const rise=mix(eave[0],eave[2],.5)[1]-peak[1];
  const order=[0,1,2,3].sort((i,j)=>mix(eave[i],eave[(i+1)%4],.5)[1]-mix(eave[j],eave[(j+1)%4],.5)[1]);
  for(const i of order){const face=[eave[i],eave[(i+1)%4],peak,peak];weatheredRoof(c,face,{...options,lit:roofFaceLit(face,rise),seed:(options.seed??0)+i});}
}

function gableGeometry(L,{rect,h,rise,alongT=true}){
  const g=L.quad(...rect),e=g.map(([x,y])=>[x,y-h]);
  const up=([x,y])=>[x,y-rise];
  const ridge=alongT?[up(mix(e[0],e[1],.5)),up(mix(e[3],e[2],.5))]:[up(mix(e[0],e[3],.5)),up(mix(e[1],e[2],.5))];
  const gables=alongT?[0,2]:[1,3];
  const ridgeFor=i=>alongT?ridge[i===0?0:1]:ridge[i===1?1:0];
  const faces=alongT?[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]]:[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]];
  faces.sort((a,b)=>a[0][1]+a[1][1]-b[0][1]-b[1][1]);
  return {g,e,ridge,gables,ridgeFor,faces};
}
function paintGableRoof(c,{faces,ridge},options){
  for(const [i,face] of faces.entries())weatheredRoof(c,face,{...options,lit:roofFaceLit(face,options.rise),seed:(options.seed??0)+i});
  if(options.material==='terracotta'&&!options.frozen){
    const [a,b]=ridge;
    line(c,a,b,'#642d20',.88);
    line(c,[a[0],a[1]-.15],[b[0],b[1]-.15],'#cb7048',.53);
    if(options.lod<2)for(let i=1;i<7;i++){
      const [x,y]=mix(a,b,i/7);
      line(c,[x,y-.47],[x,y+.36],'#713325',.16);
    }
    return;
  }
  line(c,...ridge,options.frozen?'#dfe7e7':'#655b4b',.32);
}
export function weatheredGable(c,L,options){
  paintGableRoof(c,gableGeometry(L,options),options);
}
// Reuse the standard walls, but never invoke the standard roof painter.
export function weatheredGabled(c,L,options){
  const geometry=gableGeometry(L,options);
  walls(c,{...options,...geometry,turn:L.turn});
  paintGableRoof(c,geometry,options);
}
