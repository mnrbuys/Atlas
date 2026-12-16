import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { layout, up, mix, poly, line, oval, shadow } from './brewing-art.js';
import { weatheredRoof, roofFaceLit } from './roof-weathering.js';

// Compact enclosed wood store and open splitting court, deliberately unlike
// the long open-sided sawyer shed. All props remain within the 5x5 footprint.
export function makeFirewoodYardSurface(building, frozen, lod=0, seed=0) {
  const {point, quad} = layout(building);
  const surface = structureSurface(buildingBounds(building), c => {
    const footprint=quad(.37,.09,.89,.45), height=3.55, rise=2.15;
    const e=footprint.map(p=>up(p,height));
    const ridge=[up(mix(e[0],e[3],.5),rise),up(mix(e[1],e[2],.5),rise)];
    const roof=quad(.34,.065,.92,.49).map(p=>up(p,height-.12));
    const rr=[up(mix(roof[0],roof[3],.5),rise+.12),up(mix(roof[1],roof[2],.5),rise+.12)];
    const jobs=[];
    const at=(s,t,draw)=>jobs.push({y:point(s,t)[1],draw});
    const stroke=(a,b,col,w)=>line(c,a,b,col,w);
    const timber=(a,b,w=.32)=>{
      stroke(a,b,'#514131',w);
      if(lod<2)stroke(up(a,.09),up(b,.09),'#a08a67',w*.28);
    };
    const piece=(a,b,r,split=false,n=0)=>{
      const end=a[1]>b[1]?a:b,back=end===a?b:a;
      stroke(back,end,split?'#846d4f':'#5d4d3b',r*1.8);
      stroke(up(back,r*.34),up(end,r*.34),split?'#ac9269':'#847259',r*.37);
      if(split){
        poly(c,[[end[0]-r*.82,end[1]],[end[0]+r*.78,end[1]+r*.16],[end[0]+r*.17,end[1]-r*.76]],'#b49a72');
        if(lod===0){stroke([end[0]-r*.42,end[1]-.08],[end[0]+r*.22,end[1]-r*.48],'#7c6448',.10);}
      }else{
        oval(c,end,r*.8,r*.59,'#9d805b');
        if(lod<2)oval(c,end,r*.51,r*.35,'#806849');
        if(lod===0){
          oval(c,end,r*.25,r*.18,'#a88b62');
          for(let i=0;i<3;i++){
            const t=hash(seed,n*7+i,78)*Math.PI*2;
            stroke([end[0]+Math.cos(t)*r*.62,end[1]+Math.sin(t)*r*.41],
              [end[0]+Math.cos(t+.28)*r*.63,end[1]+Math.sin(t+.28)*r*.42],'#5c4835',.08);
          }
          for(let i=0;i<3;i++){
            const t=.16+i*.28;
            stroke(mix(back,end,t),up(mix(back,end,t+.13),.09),'#3e352c88',.10);
          }
        }
      }
    };
    const post=(p,z)=>{
      timber(p,up(p,z),.46);
      if(lod===0)stroke(up(p,.5),up(p,z-.2),'#a28c66',.10);
    };
    castShadow(c,footprint,height+rise);
    at(.64,.28,()=>{
      // Low stone footings and close-boarded walls, with an open loading door.
      for(const i of [0,1,2,3]){
        const j=(i+1)&3;
        if(![1,2].includes(i))continue;
        const a=footprint[i],b=footprint[j],topA=e[i],topB=e[j];
        poly(c,[a,b,topB,topA],i===2?'#817763':'#696354');
        poly(c,[a,b,up(b,.68),up(a,.68)],i===2?'#8e8878':'#716e62');
        if(lod<2){
          for(let k=1;k<8;k++){
            const t=k/8;
            stroke(up(mix(a,b,t),.75),up(mix(a,b,t),height-.15),'#4a453c80',lod===0?.13:.20);
          }
          for(let k=0;k<5;k++){
            const t=(k+.5)/5;
            stroke(up(mix(a,b,t),.17),up(mix(a,b,t+.045),.17),'#b3aa9360',.10);
          }
        }
      }
      // A broad, dark doorway faces the splitting court.
      const frontA=footprint[2],frontB=footprint[3];
      const door=(t,z)=>up(mix(frontA,frontB,t),z);
      poly(c,[door(.25,0),door(.75,0),door(.75,2.85),door(.25,2.85)],'#332e27');
      timber(door(.25,0),door(.25,2.95),.34);
      timber(door(.75,0),door(.75,2.95),.34);
      timber(door(.25,2.95),door(.75,2.95),.30);
      for(let row=0;row<3;row++)for(let i=0;i<3;i++){
        const s=.46+i*.075,z=.33+row*.48;
        piece(up(point(s,.37),z),up(point(s,.43),z),.24,true,row*3+i);
      }
      // Symmetric pitched roof uses the same weathering and light model as other buildings.
      const faces=[[roof[0],roof[1],rr[1],rr[0]],[roof[3],roof[2],rr[1],rr[0]]];
      faces.sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
      for(const [i,face] of faces.entries())weatheredRoof(c,face,{material:'boards',lit:roofFaceLit(face,rise+.12),frozen,lod,seed:seed+i*13});
      timber(rr[0],rr[1],.25);
      if(lod===0&&!frozen){
        for(let k=0;k<8;k++){
          const t=(k+.4)/8;
          const a=mix(roof[0],roof[1],t),b=mix(rr[0],rr[1],t);
          stroke(mix(a,b,.32),mix(a,b,.67),'#c2ab8050',.10);
        }
      }
    });
    at(.18,.36,()=>{
      shadow(c,point(.18,.36),1.75,.48);
      // Incoming roundwood in a low timber cradle.
      for(const s of [.085,.29]){
        timber(point(s,.16),up(point(s,.16),1.1),.30);
        timber(point(s,.54),up(point(s,.54),1.1),.30);
      }
      for(let row=0;row<3;row++)for(let i=0;i<3-row;i++){
        const s=.105+i*.064+row*.025,z=.35+row*.57;
        piece(up(point(s,.19),z),up(point(s,.50),z),.36,false,row*3+i);
      }
    });
    at(.79,.75,()=>{
      shadow(c,point(.79,.75),1.65,.49);
      for(const s of [.67,.90]){
        timber(point(s,.67),up(point(s,.67),1.45),.27);
        timber(point(s,.88),up(point(s,.88),1.45),.27);
      }
      for(let row=0;row<3;row++)for(let i=0;i<4-row;i++){
        const s=.69+i*.058+row*.026,z=.28+row*.44;
        piece(up(point(s,.71),z),up(point(s,.84),z),.24,true,row*4+i);
      }
    });
    at(.48,.72,()=>{
      const p=point(.48,.72),[x,y]=p;
      shadow(c,p,.85,.28);
      stroke([x,y],[x,y-1.0],'#624c37',1.05);
      oval(c,[x,y-1.04],.52,.22,'#a28762');
      if(lod===0){
        oval(c,[x,y-1.04],.30,.13,'#8b7050');
        for(let i=0;i<4;i++){
          const t=hash(seed,i,37)*Math.PI*2;
          stroke([x+Math.cos(t)*.34,y-1.04+Math.sin(t)*.12],[x+Math.cos(t+.4)*.42,y-1.04+Math.sin(t+.4)*.15],'#594630',.10);
        }
      }
      timber([x-.05,y-1.1],[x+.76,y-2.02],.19);
      poly(c,[[x-.26,y-1.11],[x-.31,y-1.49],[x-.06,y-1.60],[x+.14,y-1.23]],'#74766e');
      if(lod<2)for(let i=0;i<(lod===0?20:7);i++){
        const s=.37+hash(seed,i,41)*.24,t=.61+hash(seed,i,42)*.23;
        const a=point(s,t),b=[a[0]+.12+hash(seed,i,43)*.21,a[1]-.06];
        stroke(a,b,i%3?'#947955':'#b59b70',lod===0?.10:.16);
      }
    });
    jobs.sort((a,b)=>a.y-b.y).forEach(job=>job.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
