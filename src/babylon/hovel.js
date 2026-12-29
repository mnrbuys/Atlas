import {hash} from "../math.js";
import {oak,shade,ash,mud,tone,PLAIN,OAK,DAUB,BOARD,LINEN} from "./building-kit.js";

// Tier 1 hovels: earth-fast roundwood frame, wattle panels daubed with clay
// and dung, a low earth-banked sill, a plank door on wooden ledges, an
// unglazed shuttered opening and a smoke hole in the thatch. No squared
// timber framing, dressed stone, iron fittings, glazing or chimney.
export const daub=[196,168,121],wattle=[104,78,48],withy=[140,108,66],bark=[92,70,49];
const leaf=[[78,98,52],[95,117,60],[66,86,47]];

// A leaning, slightly crooked pole between two plan points [x,z,y].
// The prism follows the winding of kit.box so every side faces outward.
export function pole(k,a,b,r,col=bark){
  const [ax,az,ay]=a,[bx,bz,by]=b;
  const dx=bx-ax,dz=bz-az,flat=Math.hypot(dx,dz);
  let u,v;
  if(Math.abs(by-ay)>=flat){u=[r,0,0];v=[0,r,0];}
  else{u=[-dz/flat*r,dx/flat*r,0];v=[0,0,r];}
  const at=([x,z,y],i,j)=>[x+i*u[0]+j*v[0],z+i*u[1]+j*v[1],y+i*u[2]+j*v[2]];
  const A=at(a,-1,-1),B=at(a,1,-1),C=at(a,1,1),D=at(a,-1,1);
  const E=at(b,-1,-1),F=at(b,1,-1),G=at(b,1,1),H=at(b,-1,1);
  k.face([A,B,F,E],col,OAK);k.face([B,C,G,F],col,OAK);
  k.face([C,D,H,G],col,OAK);k.face([D,A,E,H],col,OAK);
}
// Two segments with a seeded kink read as hand-cut roundwood.
function crooked(k,a,b,r,salt,col=bark,bend=.009){
  const m=a.map((n,i)=>(n+b[i])/2);
  const kx=(hash(k.seed,salt,41)-.5)*2*bend,kz=(hash(k.seed,salt,42)-.5)*2*bend;
  const vertical=Math.abs(b[2]-a[2])>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const mid=vertical?[m[0]+kx,m[1]+kz,m[2]]:[m[0],m[1],m[2]-Math.abs(kz)*1.4];
  pole(k,a,mid,r,col);pole(k,mid,b,r*.92,col);
}

// Walls in the winding order of kit.box: s runs along the face, o pushes
// the patch just proud of the daub so it never z-fights.
function walls(x,z,w,d,y){
  const l=x-w/2,r=x+w/2,b=z-d/2,f=z+d/2;
  return [
    {key:"front",len:w,at:(s,h,o)=>[r-s*w,f+o,y+h]},
    {key:"back",len:w,at:(s,h,o)=>[l+s*w,b-o,y+h]},
    {key:"right",len:d,at:(s,h,o)=>[r+o,b+s*d,y+h]},
    {key:"left",len:d,at:(s,h,o)=>[l-o,f-s*d,y+h]}
  ];
}
// Daub fallen away to show the woven hazel behind it.
function breach(k,wall,sc,yc,hw,hh,salt){
  const j=n=>.72+.4*hash(k.seed,salt,n);
  const pts=[[sc-hw*j(1),yc-hh],[sc+hw*j(2),yc-hh*j(3)],[sc+hw,yc+hh*.15],
    [sc+hw*j(4),yc+hh],[sc-hw*j(5),yc+hh*j(6)],[sc-hw,yc-hh*.1]];
  // A pale broken rim of daub, then the darker wattle in the hole.
  k.face(pts.map(([s,h])=>wall.at(sc+(s-sc)*1.18,yc+(h-yc)*1.18,.003)),tone(daub,1.07),DAUB);
  k.face(pts.map(([s,h])=>wall.at(s,h,.005)),wattle,OAK);
  if(!k.fine)return;
  // Horizontal withies weave over and under three upright sails.
  const rows=Math.max(3,Math.round(hh*2/.024));
  for(let i=0;i<rows;i++){
    const h=yc-hh*.82+i*hh*1.64/(rows-1),span=hw*(.78+.16*hash(k.seed,salt+i,7));
    for(let n=0;n<4;n++){
      const s0=sc-span+n*span/2,s1=s0+span/2;
      if((n+i)%2)continue;
      k.face([wall.at(s0,h-.006,.008),wall.at(s1,h-.006,.008),wall.at(s1,h+.006,.008),wall.at(s0,h+.006,.008)],tone(withy,.86+.22*hash(i,n,salt)),OAK);
    }
  }
  for(const f of [-.5,0,.5]){
    const s=sc+f*hw;
    k.face([wall.at(s-.007*1.4/wall.len,yc-hh*.9,.007),wall.at(s+.007*1.4/wall.len,yc-hh*.9,.007),
      wall.at(s+.007*1.4/wall.len,yc+hh*.9,.007),wall.at(s-.007*1.4/wall.len,yc+hh*.9,.007)],bark,OAK);
  }
}

// The house body. Construction stages still use the shared hall frame.
export function crudeHovel(k,x,z,w,d,y,h){
  const {box,near,fine,seed}=k;
  const front=z+d/2,back=z-d/2,left=x-w/2,right=x+w/2,top=y+h;
  const wallCol=tone(daub,.9+hash(seed,7,4)*.14);
  box(x,z,y,w,d,h,wallCol,DAUB);
  // Rain splash and rising damp darken the foot of the daub.
  if(near)box(x,z,y,w+.006,d+.006,h*.16,tone(wallCol,.74),DAUB);
  // Earth-fast corner posts.
  const corners=[[left,back],[right,back],[right,front],[left,front]];
  corners.forEach(([a,b],i)=>{
    const lo=[a,b,y-.012],hi=[a,b,top+.006];
    if(near)crooked(k,lo,hi,.017,i);else pole(k,lo,hi,.02);
  });
  // Door: hand-split planks held by wooden ledges and a wooden bar.
  const dw=Math.min(.17,w*.3),dh=h*.74;
  box(x,front+.011,y,dw,.012,dh,[86,62,40],BOARD);
  if(near){
    for(const s of [-1,1])crooked(k,[x+s*(dw/2+.013),front+.012,y],[x+s*(dw/2+.013),front+.012,y+dh+.012],.012,10+s,bark,.004);
    crooked(k,[x-dw/2-.04,front+.014,y+dh+.016],[x+dw/2+.04,front+.014,y+dh+.016],.013,12);
    // A trodden earth threshold, not a dressed step.
    box(x,front+.05,y-.012,dw+.05,.07,.014,tone(mud,.72),DAUB);
  }
  if(fine){
    for(const f of [.2,.72])box(x,front+.02,y+dh*f,dw*.92,.008,.016,tone(ash,.86));
    box(x+dw*.08,front+.024,y+dh*.47,dw*.64,.008,.013,ash);
  }
  // Openings: unglazed, closed by a board shutter hung open beside them.
  const side=hash(seed,1,9)<.5?-1:1,narrow=w<.65;
  if(k.lod>0){
    if(!narrow){
      const a=x+side*w*.3;
      box(a,front+.004,y+h*.44,.074,.012,.074,shade,PLAIN);
      windowLight(k,a,front+.02,y+h*.48);
      if(near)box(a+side*.06,front+.012,y+h*.42,.044,.01,.08,[104,78,52],BOARD);
      if(fine)crooked(k,[a-.05,front+.012,y+h*.44+.078],[a+.05,front+.012,y+h*.44+.078],.008,14);
    }else{
      box(right+.004,z,y+h*.46,.012,.06,.064,shade,PLAIN);
      windowLight(k,right+.012,z,y+h*.5,1);
      if(near)box(right+.012,z+.052,y+h*.44,.01,.04,.072,[104,78,52],BOARD);
    }
  }
  if(near){
    // Eave plates and tie-beams of unsquared poles.
    const across=w*k.w>d*k.d;
    const eaves=across?[[[left-.02,back,top],[right+.02,back,top]],[[left-.02,front,top],[right+.02,front,top]]]
      :[[[left,back-.02,top],[left,front+.02,top]],[[right,back-.02,top],[right,front+.02,top]]];
    eaves.forEach(([a,b],i)=>crooked(k,a,b,.014,20+i));
    // Where the daub has fallen away. Kept clear of the door and shutter.
    const ws=walls(x,z,w,d,y);
    const opening=narrow?.5:.5-side*.3;
    const frontSpot=narrow?(hash(seed,2,9)<.5?.17:.83):(opening<.5?.82:.18);
    const spots=[[ws[0],frontSpot,h*.36,.075/w,h*.17],[ws[1],.38,h*.5,.09/w,h*.2],
      [ws[2],narrow?.24:.3,h*.4,.08/d,h*.18],[ws[3],.62,h*.56,.085/d,h*.19]];
    spots.forEach(([wall,s,yc,hw,hh],i)=>{
      if(hash(seed,i,31)<(fine?.86:.7))breach(k,wall,s,yc,hw,hh,40+i*11);
    });
    // Lashings where the plates meet the posts.
    if(fine)for(const [a,b] of corners)box(a,b,top-.012,.04,.04,.022,tone(withy,.7),OAK);
  }
}

// Anchor each light to its actual opening (matches architecture.js).
function windowLight(k,x,z,y,side=0){
  if(!k.lamps)return;
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const tint=[255,158+Math.round(41*hash(k.seed,3,1)),69];
  k.lamps.face(corners.map(([a,b])=>k.point(x+(side?0:a*.101),z+(side?a*.116:0),y+b*.119)),tint);
  for(const [a,b] of corners)k.lamps.uvs.push(a,b);
}

// A soot-ringed hole in the thatch over the hearth. No chimney.
export function smokeHole(k,ax,az,ridge){
  const {box,near,fine}=k;
  if(near)box(ax,az,ridge-.03,.13,.13,.035,[70,58,44],PLAIN);
  box(ax,az,ridge-.004,.074,.074,.03,[34,28,23],PLAIN);
  if(fine)box(ax,az,ridge+.024,.05,.05,.006,[18,15,13],PLAIN);
}

function logs(k,x,z,cols,rows){
  const {box,near}=k;
  for(let r=0;r<rows;r++){
    const n=cols-r;
    for(let c=0;c<n;c++){
      const a=x+(c-(n-1)/2)*.05,y=r*.037,col=tone(oak,.84+.3*hash(k.seed,r*7+c,51));
      box(a,z,y,.045,.12,.035,col);
      if(near)box(a,z+.061,y+.004,.033,.004,.027,tone([198,165,112],.9+.15*hash(c,r,52)),PLAIN);
    }
  }
}
function block(k,x,z){
  const {round,fine}=k;
  round(x,z,0,.045,.062,tone(oak,.85),.042,8,[178,145,98]);
  if(fine){
    // A wooden-hafted axe left bitten into the block.
    pole(k,[x+.008,z,.068],[x+.05,z+.03,.15],.006,[150,118,78]);
    k.box(x+.004,z-.004,.058,.03,.012,.024,[86,84,78]);
  }
}
function tub(k,x,z){
  const {round,fine}=k;
  round(x,z,0,.055,.075,tone(ash,.82),.06,9,[58,52,44]);
  if(fine)for(const f of [.15,.8])round(x,z,.075*f,.058,.009,tone(oak,.7),.059,9);
}
function sacks(k,x,z,n){
  for(let i=0;i<n;i++){
    const a=x+(i-(n-1)/2)*.06,col=tone([176,154,114],.88+.18*hash(k.seed,i,61));
    k.round(a,z+(i%2)*.02,0,.042,.066,col,.026,7,tone(col,.9));
  }
}
function basket(k,x,z){
  k.round(x,z,0,.034,.04,[150,112,62],.044,9,[118,86,46]);
}
function ivy(k,x,z,y,h,side){
  const n=k.fine?9:5;
  for(let i=0;i<n;i++){
    const t=i/(n-1),dz=(hash(k.seed,i,71)-.5)*.05;
    k.box(x+side*.008,z+dz-.03*t,y+h*.78*t,.012,.03+.02*hash(i,k.seed,72),.032,leaf[i%3],PLAIN);
  }
}

// Yard props sit in the footprint's front strip, clear of the path.
export function hovelYard(k,type,x,z,w,d,y,h){
  const {near,fine,seed}=k,front=z+d/2,small=type.startsWith("hovel-2x2");
  const big=type.startsWith("hovel-3x3"),mirror=hash(seed,1,9)<.5?-1:1;
  if(small){
    logs(k,-.27*mirror,front+.075,3,2);
    if(near){block(k,.25*mirror,front+.09);ivy(k,(x+w/2)*mirror,front-.03,y,h,mirror);}
    if(fine)basket(k,.36*mirror,front+.06);
    return;
  }
  if(big){
    // The small pen sits on the left of a 3x3 plot.
    logs(k,.31,front+.07,4,3);
    if(near){block(k,.17,front+.16);tub(k,.41,front+.17);ivy(k,x+w/2,front-.05,y,h,1);}
    if(fine)basket(k,.43,front+.05);
    return;
  }
  logs(k,-.3*mirror,front+.075,4,3);
  if(near){
    block(k,.2*mirror,front+.11);tub(k,.36*mirror,front+.08);
    sacks(k,-.17*mirror,front+.19,2);
    ivy(k,(x+w/2)*mirror,front-.05,y,h,mirror);
  }
  if(fine)basket(k,.33*mirror,front+.2);
}
