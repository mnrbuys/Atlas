import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { layout, up, mix, poly, line, oval, shadow, box } from './brewing-art.js';

export function makeFirewoodYardSurface(building, frozen, lod=0, seed=0) {
  const {point, quad, turn} = layout(building);
  const surface = structureSurface(buildingBounds(building), c => {
    const ground = quad(.40,.12,.89,.53), height=3.9;
    const roof = quad(.36,.08,.93,.58);
    const eave = roof.map((p,i) => up(p,i<2 ? height+1.25 : height));
    const jobs = [];
    const at = (s,t,draw) => jobs.push({y:point(s,t)[1],draw});
    const beam = (a,b,w=.38) => {
      line(c,a,b,'#554333',w);
      if(lod<2) line(c,up(a,.10),up(b,.10),'#8e7351',w*.26);
    };
    const log = (a,b,r,split=false) => {
      const end=a[1]>b[1]?a:b, back=end===a?b:a;
      line(c,back,end,split?'#846447':'#62513c',r*1.9);
      if(lod<2)line(c,up(back,r*.48),up(end,r*.48),split?'#b18d5c':'#8b7453',r*.28);
      if(split)poly(c,[[end[0]-r,end[1]],[end[0]+r*.82,end[1]+r*.25],[end[0]+r*.28,end[1]-r*.82]],'#bc9b6b');
      else {
        oval(c,end,r*.84,r*.64,'#ac8a5c');
        if(lod===0)oval(c,end,r*.42,r*.30,'#8f714c');
      }
    };
    castShadow(c,ground,height);
    at(.20,.36,()=>{
      shadow(c,point(.20,.36),2.1,.55);
      for(let row=0;row<3;row++)for(let i=0;i<3-row;i++) {
        const s=.11+i*.068+row*.031,z=.40+row*.70;
        log(up(point(s,.15),z),up(point(s,.54),z),.43);
      }
    });
    at(.65,.32,()=>{
      const posts=ground.map((p,i)=>({p,i})).sort((a,b)=>a.p[1]-b.p[1]);
      const post=({p,i})=>beam(p,up(p,i<2?height+1.05:height-.05),.52);
      posts.slice(0,2).forEach(post);
      for(let row=0;row<3;row++)for(let i=0;i<5-row;i++){
        const s=.46+i*.075+row*.032,z=.27+row*.51;
        log(up(point(s,.25),z),up(point(s,.47),z),.31,true);
      }
      posts.slice(2).forEach(post);
      beam(up(ground[2],height-.14),up(ground[3],height-.14));
      poly(c,eave,frozen?'#d1d9d7':'#74634c');
      const boards=lod===0?13:lod===1?8:4;
      for(let i=0;i<boards;i++){
        const a=i/boards,b=(i+1)/boards;
        const p=mix(eave[0],eave[1],a),q=mix(eave[3],eave[2],a);
        if(!frozen)poly(c,[p,mix(eave[0],eave[1],b),mix(eave[3],eave[2],b),q],['#77654d','#857257','#6b5b46','#8d7859'][Math.floor(hash(seed,i,82)*4)]);
        line(c,p,q,frozen?'#aab5b3':'#534638',.13);
        if(lod===0&&!frozen)line(c,mix(p,q,.18),mix(p,q,.83),'#b19b745c',.09);
      }
      beam(eave[3],eave[2],.30);
    });
    at(.26,.72,()=>{
      for(const s of [.15,.34]){
        const a=point(s,.64),b=point(s,.80);
        beam(a,up(b,1.64),.33);beam(b,up(a,1.64),.33);
      }
      log(up(point(.09,.72),1.31),up(point(.41,.72),1.31),.37);
    });
    at(.52,.74,()=>{
      const [x,y]=point(.52,.74);
      shadow(c,[x,y],.96,.34);
      line(c,[x,y],[x,y-1.10],'#71563b',1.18);
      oval(c,[x,y-1.12],.61,.26,'#b19161');
      beam([x-.20,y-1.24],[x+1.04,y-2.22],.19);
      poly(c,[[x-.46,y-1.15],[x-.48,y-1.61],[x-.12,y-1.72],[x+.08,y-1.33]],'#777970');
      if(lod<2)for(let i=0;i<8;i++){
        const p=point(.43+hash(seed,i,12)*.19,.67+hash(seed,i,13)*.19);
        line(c,p,[p[0]+.31,p[1]-.12],i%2?'#a6885b':'#c0a376',.14);
      }
    });
    at(.80,.80,()=>{
      const base=quad(.70,.71,.88,.86);
      shadow(c,point(.80,.80),1.5,.48);
      box(c,base,.54,.42,turn,['#5e4936','#8c6b48','#755839']);
      for(const s of [.70,.88]){
        const p=up(point(s,.79),.48);
        oval(c,p,.52,.57,'#544130');
        if(lod<2)oval(c,p,.27,.29,'#9b7952');
        beam(up(point(s,.83),.73),up(point(s,.96),.41),.19);
      }
      log(up(point(.73,.76),1),up(point(.86,.81),1),.23,true);
    });
    jobs.sort((a,b)=>a.y-b.y).forEach(job=>job.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
