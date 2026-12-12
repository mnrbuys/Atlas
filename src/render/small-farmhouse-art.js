import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { line, mix, up, poly, layout, oval, shadow, basket, roofFace } from './brewing-art.js';
import { roughBoards } from './rough-timber.js';

export function makeSmallFarmhouseSurface(building,frozen,lod=0,seed=0){
  const {point,quad,turn}=layout(building);
  const h=4.65+hash(seed,0,19)*.42,rise=2.1+hash(seed,1,19)*.62;
  const ground=quad(.13,.10,.80,.84);
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,ground,h+rise);
    const eaves=quad(.06,.055,.87,.89).map(p=>up(p,h));
    const ridge=[up(point(.465,.055),h+rise),up(point(.465,.89),h+rise)];
    for(let i=0;i<4;i++){
      const face=(i+turn)&3;
      if(face!==1&&face!==2)continue;
      const lit=face===2,gable=i%2===0;
      const a=ground[i],b=ground[(i+1)&3];
      const sill=.35;
      const p=(s,z)=>up(mix(a,b,s),z),top=s=>h+(gable?2*rise*Math.min(s,1-s):0);
      poly(c,[a,b,p(1,sill),p(0,sill)],lit?'#7e7662':'#565247');
      roughBoards(c,(z,s)=>p(s,sill+z*(top(s)-sill)),{lod,seed:seed+i,lit,count:gable?8:12});
      for(const s of [.025,.975])line(c,p(s,sill),p(s,h),lit?'#5b4934':'#463827',.42);
      if(i===1||i===3){
        const center=i===1?.42:.58,w=.115,z=3.34;
        poly(c,[p(center-w-.023,0),p(center+w+.023,0),p(center+w+.023,z+.18),p(center-w-.023,z+.18)],'#403227');
        roughBoards(c,(d,s)=>p(center+(s*2-1)*w,d*z),{lod,seed:seed+42,lit,count:4});
        if(lod<2)line(c,p(center-w,.66),p(center+w,2.48),lit?'#655039':'#513f2f',.30);
      }else{
        poly(c,[p(.42,2.85),p(.58,2.85),p(.58,3.7),p(.42,3.7)],'#342d23');
        if(lod<2)line(c,p(.40,2.8),p(.60,2.8),lit?'#92795a':'#6a5441',.21);
      }
    }
    const roofs=[[eaves[0],eaves[3],ridge[1],ridge[0]],[eaves[1],eaves[2],ridge[1],ridge[0]]];
    roofs.sort((a,b)=>a[0][1]+a[1][1]-b[0][1]-b[1][1]);
    for(const [i,roof] of roofs.entries()){
      const lit=roof[0][0]+roof[1][0]<ridge[0][0]+ridge[1][0];
      roofFace(c,roof,lit,frozen,lod,seed+i*17,'thatch');
    }
    line(c,...ridge,frozen?'#e8eded':'#b29b6c',.55);
    if(lod<2){
      const p=point(.66,.94);
      if(hash(seed,2,19)<.55){c.save();c.translate(...p);c.scale(.65,.65);basket(c,[0,0]);c.restore();}
      else{
        shadow(c,p,.9,.32);
        line(c,[p[0]-.64,p[1]],[p[0]+.49,p[1]-.45],'#725337',.54);
        line(c,[p[0]-.26,p[1]-.40],[p[0]+.76,p[1]-.83],'#8b6745',.59);
        oval(c,[p[0]-.26,p[1]-.40],.23,.20,'#b88f64');
      }
    }
  },[4,2,1][lod]);
  return {...surface,effects:{}};
}
