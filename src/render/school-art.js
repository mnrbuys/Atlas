import { buildingBounds, structureSurface } from "./building-art.js";
import { castShadow } from "./building-shadow.js";
import { layout, gabled, door, up, mix, poly, line, oval, box, shadow } from "./brewing-art.js";

// The teaching hall and its exposed roof trusses share the same dimensions.
export const schoolHall = {rect:[.15,.11,.85,.85], h:6.8, rise:5.7, alongT:true, plinth:1.2};

function lights(c,p,s,w,lit,lod) {
  const oak=lit ? "#795235" : "#4c3729";
  const pane=(a,b,z,h,col)=>poly(c,[p(a,z),p(b,z),p(b,h),p(a,h)],col);
  pane(s-w,s+w,2.15,5.6,oak);
  pane(s-w*.82,s+w*.82,2.45,5.3,lit ? "#453c2c" : "#28241e");
  if(lod===2) return;
  line(c,p(s,2.4),p(s,5.4),lit?"#b3915e":"#866441",.24);
  line(c,p(s-w,4.65),p(s+w,4.65),oak,.22);
  line(c,p(s-w*1.18,2.18),p(s+w*1.18,2.18),"#bd9460",.32);
  if(lod===0) for(const side of [-1,1]){
    const a=s+side*w,b=s+side*w*1.54;
    pane(a,b,2.35,5.37,lit?"#926340":"#775235");
    for(const z of [2.8,4.9]) line(c,p(a,z),p(b,z),"#483424",.18);
  }
}

export function schoolOpenings(c,lod) {
  return (i,p,lit)=>{
    const oak=lit?"#654229":"#483021";
    if(i%2){
      // Three bays light the single schoolroom from both sides.
      for(const s of [1/6,.5,5/6]) lights(c,p,s,.091,lit,lod);
      if(lod<2) for(const s of [1/3,2/3]) line(c,p(s,1),p(s,6.8),oak,.42);
    } else {
      if(i===2){
        door(c,p,.5,.12,4.25,lod);
        if(lod<2){
          // A painted open book over the lintel.
          poly(c,[p(.35,4.8),p(.65,4.8),p(.65,6.45),p(.35,6.45)],"#803d29");
          for(const side of [-1,1]){
            const x=.5+side*.114;
            poly(c,[p(.5,5.05),p(x,5.34),p(x,6.23),p(.5,5.96)],"#f3daa1");
          }
          line(c,p(.5,5.08),p(.5,6),"#9f784a",.15);
        }
      } else for(const s of [.3,.7]) lights(c,p,s,.1,lit,lod);
      if(lod<2){
        for(const s of [.04,.96]) line(c,p(s,6.7),p(.5,9.55),oak,.43);
        line(c,p(.5,6.7),p(.5,12.4),oak,.42);
        for(const s of [.03,.97]) line(c,p(s,1.25),p(.5+(s-.5)*.6,3.55),oak,.44);
      }
    }
  };
}

function bellcote(c,L,frozen,lod) {
  const z=schoolHall.h+schoolHall.rise;
  const base=L.quad(.421,.625,.579,.765).map(q=>up(q,z));
  const centre=mix(base[0],base[2],.5);
  // A boarded curb seats the frame across both slopes of the thatch.
  box(c,L.quad(.41,.615,.59,.775),z-1.44,1.54,L.turn,["#523623","#876040","#684a31"]);
  box(c,L.quad(.402,.607,.598,.783),z+.1,.32,L.turn,["#3e2a1e","#553a27",frozen?"#d5dfe0":"#a47c4e"]);
  const posts=base.sort((a,b)=>a[1]-b[1]);
  const post=q=>line(c,up(q,.38),up(q,3.65),"#503522",.52);
  posts.slice(0,2).forEach(post);
  const [x,y]=centre;
  line(c,[x,y-3.7],[x,y-.25],"#3e2c20",.34);
  poly(c,[[x-.58,y-3.1],[x+.58,y-3.1],[x+.8,y-1.65],[x+1.17,y-1],
    [x-1.17,y-1],[x-.8,y-1.65]],"#b98038");
  oval(c,[x,y-1],1.16,.31,"#604121");
  if(lod<2){
    line(c,[x-.32,y-2.95],[x-.58,y-1.6],"#f3cb71",.33);
    line(c,[x-1.1,y-1.17],[x+1.1,y-1.17],"#efbb5e",.27);
    oval(c,[x,y-.52],.28,.32,"#996329");
  }
  posts.slice(2).forEach(post);
  const rim=box(c,L.quad(.392,.6,.608,.79),z+3.45,.38,L.turn,["#493321","#65492e","#876343"]);
  const peak=up(centre,5.72);
  for(const i of [0,1,2,3].sort((a,b)=>(rim[a][1]+rim[(a+1)%4][1])-(rim[b][1]+rim[(b+1)%4][1]))){
    const a=rim[i],b=rim[(i+1)%4],lit=mix(a,b,.5)[0]<x;
    poly(c,[a,b,peak],frozen?(lit?"#e5ebeb":"#bbc7ca"):(lit?"#886445":"#574332"));
    if(!lod && !frozen) for(const t of [.3,.6]) line(c,mix(a,peak,t),mix(b,peak,t),"#463529",.15);
  }
}

export function makeSchoolSurface(building,frozen,lod=0,seed=0) {
  const L=layout(building);
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,L.quad(...schoolHall.rect),10);
    const bench=()=>{
      if(lod===2) return;
      shadow(c,L.point(.215,.91),2.7,.8);
      for(const s of [.1,.31]) box(c,L.quad(s,.89,s+.04,.95),0,.86,L.turn,["#543925","#715132","#8b6241"]);
      box(c,L.quad(.06,.88,.38,.96),.85,.28,L.turn,["#634330","#795433",frozen?"#dae2df":"#be925d"]);
    };
    const near=L.turn===0 || L.turn===3;
    if(!near) bench();
    gabled(c,L,{...schoolHall,upper:"plaster",roof:"thatch",lod,frozen,seed,openings:schoolOpenings(c,lod)});
    bellcote(c,L,frozen,lod);
    if(near) bench();
  },[4,2,1][lod]);
  return {...surface,effects:{}};
}
