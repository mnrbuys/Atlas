import {furnish} from "./interiors.js";
import {BUILDINGS,constructionPhase,buildingModelSize} from "../systems/BuildingManager.js";
import {hash} from "../math.js";
import {kit,WINDOW_PANE,OAK,oak,beam,shade,ash,straw,rock,mud,tone,REED,RUBBLE,DAUB,SHINGLE,BOARD,LINEN} from "./building-kit.js";
import {workyard,openSite,mill} from "./workyards.js";

// Approximate projected long side in render pixels. Each site in the
// same terrain chunk can have its own budget, even on a narrow screen.
export const LOD_PIXELS=[14,42,112];
export function buildingLOD(site,pixelsPerTile,previous){
  const span=Math.max(...buildingModelSize(site))*pixelsPerTile;
  // Keep a model through small wheel / pinch reversals. Large jumps can
  // still skip multiple levels. First sight uses the nominal thresholds.
  let level=0;
  for(const limit of LOD_PIXELS){
    const margin=previous==null?1:previous>level ? .90 : 1.06;
    if(span<limit*margin)break;
    level++;
  }
  return level;
}
const plans={
  // width, depth, eaves, rise, centre along the entrance axis
  "hovel-2x2":[.69,.68,.31,.34,-.04],
  "hovel-2x3":[.82,.58,.32,.32,-.075],
  "hovel-3x3":[.82,.62,.34,.36,-.08],
  "small-farmhouse":[.84,.51,.33,.31,-.14],
  farmhouse:[.78,.54,.35,.33,-.14],
  barn:[.86,.68,.46,.40,-.045],
  "small-granary":[.68,.66,.38,.34,-.08],
  granary:[.78,.62,.44,.37,-.08],
  "small-storehouse":[.72,.58,.38,.35,-.10],
  storehouse:[.84,.61,.43,.37,-.09],
  school:[.65,.65,.39,.33,-.09],
  tavern:[.79,.56,.40,.35,-.15],
  "trade-house":[.77,.69,.47,.34,-.075],
  "market-stall":[.82,.56,.47,.15,-.03],
  windmill:[.52,.43,.4,.24,-.02],
  "water-mill":[.59,.59,.40,.31,0],
  fishery:[.62,.43,.32,.25,.12],
  "hunters-lodge":[.61,.49,.3,.33,-.17],
  smokehouse:[.51,.51,.47,.32,-.16],
  malthouse:[.71,.57,.38,.31,-.16],
  "brew-house":[.63,.52,.38,.32,-.18],
  "logging-camp":[.52,.34,.26,.20,-.24],
  "firewood-yard":[.79,.30,.31,.20,-.26],
  "sawyer-yard":[.68,.35,.36,.22,-.245],
  tannery:[.72,.35,.31,.22,-.23],
  mason:[.59,.34,.32,.2,-.245],
  "potters-workshop":[.64,.39,.32,.25,-.21],
  "salt-house":[.82,.366,.304,.205,-.253],
  "joiners-workshop":[.585,.513,.412,.32,-.165],
  "woodworker":[.562,.478,.351,.287,-.205],
  "carpenters-workshop":[.824,.414,.31,.25,-.217],
  "builders-workshop":[.72,.45,.38,.302,-.197],
  bakery:[.641,.406,.32,.26,-.247],
  dairy:[.578,.453,.315,.295,-.206],
  butcher:[.774,.418,.336,.271,-.226],
  blacksmith:[.763,.405,.334,.233,-.216],
  bloomery:[.55,.34,.34,.20,-.24]
};
export function hasInterior(type){
  return !!BUILDINGS[type]&&(BUILDINGS[type].architecture==="church"||Object.hasOwn(plans,type.replace("-stone","")));
}

// Split each of the three simulation phases into two visual milestones.
// Open sites retain their own earthwork and decking sequences.
export const milestones=["Setting out","Footings","Posts","Rafters","Roofing","Finishing"];
export function buildStage(site){
  const phase=constructionPhase(site);
  if(!phase)return 0;
  return 2*phase-1+Number(hasInterior(site.type)&&site.completion>=(phase-.5)*100/3);
}

const sheds=new Set(["market-stall","trade-house","logging-camp","firewood-yard","sawyer-yard","builders-workshop","mason","bloomery","blacksmith","tannery","carpenters-workshop"]);
const canopy={madder:[173,73,51],woad:[63,99,139],moss:[103,126,67],ochre:[194,135,55]};
function roof(k,x,z,y,w,d,rise,col,wall,tile,partial=false){
  const {face,box,rail,near,fine}=k;
  const across=w*k.w>d*k.d;
  const a=(across?d:w)/2,b=(across?w:d)/2;
  const p=(s,t,h)=>across?[x+t,z-s,y+h]:[x+s,z+t,y+h];
  const e=a+.044,end=b+.034,peak=rise+.025;
  const start=-end,finish=partial?end*(k.stage===6?.61:-.25):end;
  for(const side of [-1,1]){
    const panel=(s,t,h)=>p(side*s,t,h);
    const emit=(pts,color,texture)=>face(side===1?pts:pts.reverse(),color,texture);
    // Keep the grain running from eave to ridge on both sides.
    const q=[panel(e,start,0),panel(e,finish,0),panel(0,finish,peak),panel(0,start,peak)];
    if(side<0)q.splice(0,4,q[1],q[0],q[3],q[2]);
    // A weathered eave and a sun-bleached ridge read even when the
    // individual courses have dropped below a pixel.
    const low=tone(col,tile===REED?.80:.88),high=tone(col,1.09);
    face(q,[low,low,high,high],tile);
    if(k.lod>0){
      emit([panel(e,start,-.038),panel(e,finish,-.038),panel(e,finish,0),panel(e,start,0)],tone(col,.68),tile);
      if(near)for(const t of [start,finish]){
        const edge=[panel(e,t,-.038),panel(0,t,peak-.038),panel(0,t,peak),panel(e,t,0)];
        face(side*t>0?edge:edge.reverse(),tone(col,.79),tile);
      }
    }
    if(fine&&tile===REED){
      // Irregular thatch tails break up the two ruler-straight eaves.
      const count=Math.ceil((finish-start)*25);
      for(let i=0;i<count;i++){
        const t=start+(finish-start)*i/count,next=t+(finish-start)/count;
        const h=-.036-.019*hash(k.seed,i,3);
        emit([panel(e+.003,t,h),panel(e+.003,next,h+.004),panel(e+.003,next,-.009),panel(e+.003,t,-.009)],tone(col,.52+.31*hash(i,k.seed,13)),REED);
      }
    }
    if(fine&&tile===REED)for(const f of [.22,.72]){
      const s=e*(1-f)+.004,h=peak*f;
      rail(panel(s,start,h),panel(s,finish,h),.009,tone(col,.76));
    }
    if(partial)for(const t of [0,b*.29,b*.56,b*.8,b]){
      if(t<=finish)continue;
      // Exposed rafters sit under the eventual roof surface.
      rail(panel(e,t,-.023),panel(0,t,peak-.023),.023,ash);
      rail(panel(0,t,0),panel(e,t,0),.018,oak);
    }
  }
  if(tile!==LINEN){
    for(const side of [-1,1]){
      const t=side*b,q=[p(-a,t,-.015),p(a,t,-.015),p(0,t,rise)];
      face(side===1?q.reverse():q,wall,BOARD);
      if(near)rail(p(-a,t*1.01,-.03),p(a,t*1.01,-.03),.035,beam);
    }
  }
  if(fine&&tile===REED&&!partial){
    // Short hazel spars hold the thatch saddle across the ridge.
    const count=Math.max(3,Math.round(2*end/.102));
    for(let i=0;i<count;i++){
      const t=start+(i+.5)*(finish-start)/count,skew=.012*hash(k.seed,i,23);
      for(const side of [-1,1]){
        const s=side*e*.24;
        rail(p(s,t+side*skew,peak*.76+.004),p(0,t,peak+.021),.009,ash);
      }
    }
  }
  if(near&&!partial){
    const [cx,cz,cy]=p(0,(start+finish)/2,peak-.018);
    box(cx,cz,cy,across?finish-start:.046,across?.046:finish-start,.035,tone(col,.82),tile);
  }
}

// Anchor each light to its actual shutter, including rotated and diagonal halls.
function windowLight(k,x,z,y,side=0){
  if(!k.lamps)return;
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const tint=[255,158+Math.round(41*hash(k.seed,3,1)),69];
  k.lamps.face(corners.map(([a,b])=>k.point(x+(side?0:a*.101),z+(side?a*.116:0),y+b*.119)),tint);
  for(const [a,b] of corners)k.lamps.uvs.push(a,b);
}

function hall(k,x,z,w,d,y,h,rise,options={}){
  const {box,face,rail,near,fine,phase,site,wall,thatch,stone}=k;
  const {open=false,door=true,cover=thatch,tile=REED,wide=false,chapel=false}=options;
  const front=z+d/2,back=z-d/2,left=x-w/2,right=x+w/2,top=y+h;
  const finish=options.finish??wall,material=options.material??(stone?RUBBLE:DAUB);
  const trim=stone?[195,186,158]:beam;
  if(!open&&phase!==2)box(x,z,y,w,d,h,finish,material);
  if(!phase&&!open&&!near&&!stone){
    // A pair of flat timber bands per wall keeps the frame readable
    // at village scale without drawing entire posts and their end caps.
    for(const side of [-1,1]){
      const a=x+side*(w/2+.004),b=z+side*(d/2+.004);
      rail([left,b,top-.052],[right,b,top-.052],.048,beam);
      rail([a,back,top-.052],[a,front,top-.052],.048,beam);
      for(const end of [-1,1]){
        const post=x+end*(w/2-.019),corner=z+end*(d/2-.019);
        face([[post-.019,b,y],[post+.019,b,y],[post+.019,b,top-.052],[post-.019,b,top-.052]],beam);
        face([[a,corner-.019,y],[a,corner+.019,y],[a,corner+.019,top-.052],[a,corner-.019,top-.052]],beam);
      }
    }
  }
  if(phase===2||open||near){
    for(const a of [left,right])for(const b of [back,front])
      box(a,b,y,.032,.032,h,trim);
    for(const b of [front,back]){
      box(x,b,top-.051,w+.025,.036,.046,trim);
      if(!open&&!stone)box(x,b,y,w,.029,.035,beam);
    }
    for(const a of [left,right]){
      box(a,z,top-.048,.034,d,.044,trim);
      if(!stone&&near)box(a,z,y,.026,.028,h,oak);
    }
  }
  if(phase===2){
    for(const a of [left,right])rail([a,back,y],[a,front,top-.03],.03,ash);
    if(k.stage===3)return;
    if(w*k.w>d*k.d)for(const a of [left,x,right]){
      for(const b of [back,front])rail([a,b,top],[a,z,top+rise],.024,oak);
    }else for(const b of [back,z,front])for(const a of [left,right])
      rail([a,b,top],[x,b,top+rise],.024,oak);
    return;
  }
  if(near&&open&&site.type!=="market-stall"){
    for(const s of [-1,1]){
      const a=x+s*w/2;
      rail([a,front,top-.18],[a-s*.134,front,top-.05],.034,oak);
      rail([a,back,top-.18],[a-s*.134,back,top-.05],.034,oak);
    }
    if(site.type!=="trade-house")box(x,back,y,w,.025,h*.82,ash,BOARD);
  }
  if(!open&&k.lod>0){
    if(near&&!stone&&material===DAUB)for(const sign of [-1,1]){
      const a=x+sign*w*.207;
      box(a,front,y,.022,.033,h,oak);
      if(fine)box(a,back,y,.022,.033,h,oak);
    }
    const width=wide?w*.43:Math.min(.18,w*.33),dh=h*.78;
    if(door){
      box(x,front+.008,y,width+.044,.03,dh+.022,beam);
      box(x,front+.026,y,width,.014,dh,phase?shade:[85,57,36],BOARD);
      if(fine&&!phase){
        for(const f of [.18,.76])box(x,front+.036,y+dh*f,width,.01,.014,ash);
        if(wide)box(x,front+.038,y,.014,.011,dh,beam);
        else box(x+width*.29,front+.043,y+dh*.47,.017,.01,.021,[191,147,81]);
        box(x,front+.064,y,width+.054,.105,.02,rock,RUBBLE);
      }
    }
    if(near){
      if(fine&&!phase&&!stone&&material===DAUB&&w>.49&&!wide){
        // Braces on the blind rear wall, clear of doors and side shutters.
        for(const s of [-1,1]){
          const a=x+s*(w*.5-.021),b=x+s*w*.214;
          rail([a,back-.008,y+.042],[b,back-.008,top-.083],.038,oak);
        }
      }
      const home=site.type.startsWith("hovel-")||site.type.endsWith("farmhouse");
      const pane=home&&!phase&&!k.lamps&&!k.vacant?WINDOW_PANE:OAK;
      for(const side of [-1,1]){
        if(!wide&&w>.49&&!chapel){
          const a=x+side*w*.325;
          box(a,front+.01,y+h*.43,.085,.019,.099,oak);
          box(a,front+.022,y+h*.46,.063,.01,.073,shade,pane);
          windowLight(k,a,front+.031,y+h*.497);
          if(fine){
            box(a+side*.059,front+.019,y+h*.43,.044,.018,.093,ash,BOARD);
            box(a,front+.035,y+h*.425,.112,.045,.013,beam);
            box(a,front+.03,y+h*.455,.008,.008,.078,oak);
            for(const f of [.446,.50])box(a+side*.059,front+.031,y+h*f,.043,.009,.008,beam);
          }
        }
        for(const f of chapel?[.25,.5,.75]:w<.4?[]:[.31,.69]){
          const a=x+side*(w/2+.006),b=back+d*f;
          box(a,b,y+h*.45,.018,chapel?.053:.073,h*.3,shade,pane);
          windowLight(k,a+side*.013,b,y+h*.6,side);
          if(chapel)face([[a+side*.009,b-.026,y+h*.75],[a+side*.009,b+.026,y+h*.75],[a+side*.009,b,y+h*.81]],shade);
        }
      }
    }
  }
  if(!phase&&fine&&!open&&!stone){
    for(const s of [-1,1]){
      const a=x+s*w*.47;
      for(const b of [front+.015,back-.015])
        rail([a,b,y+h*.61],[x+s*w*.267,b,top-.052],.017,beam);
    }
  }
  roof(k,x,z,top,w,d,rise,cover,finish,tile,phase===3);
}
function church(k){
  const {box,near,stone,phase}=k;
  const tiles={cover:stone?[117,111,97]:[143,112,77],tile:SHINGLE,chapel:true,door:false};
  hall(k,0,-.333,.44,.22,0,.34,.23,tiles);
  hall(k,0,-.034,.67,.456,0,.47,.335,tiles);
  hall(k,0,.316,.35,.246,0,stone?.96:.77,.207,{...tiles,door:false,chapel:false});
  if(phase)return;
  const h=stone?.96:.77;
  // A simple timber cross, paired belfry lights and Saxon stripwork.
  box(0,.316,h+.20,.023,.023,.164,beam);
  box(0,.316,h+.293,.124,.024,.022,beam);
  if(k.lod>0){
    for(const f of [.44,.72,.94])box(0,.316,h*f,.384,.279,.029,stone?rock:oak);
    for(const s of [-1,1]){
      box(s*.055,.447,h*.765,.058,.018,h*.14,shade);
      for(const t of [-1,1])box(s*.18,.316+t*.044,h*.765,.018,.048,h*.14,shade);
    }
    if(stone)for(const a of [-.129,.129])box(a,.443,.02,.022,.023,.64,rock,RUBBLE);
    box(0,.456,.016,.176,.02,.35,beam);
    box(0,.475,.04,.128,.02,.298,shade,BOARD);
  }
}
function works(k){
  const {box,phase,near,stone}=k;
  if(phase===1){
    for(const sign of [-1,1]){
      box(0,sign*.404,.01,.83,.035,.039,oak);
      box(sign*.4,0,.01,.035,.8,.039,oak);
      for(const other of [-1,1])box(sign*.4,other*.4,0,.03,.03,.145,beam);
    }
  }
  if(k.stage===2){
    const [w,d,,,z]=plans[k.site.type.replace("-stone","")]??[.67,.85,0,0,0];
    for(const s of [-1,1]){
      box(s*w/2,z,.007,.043,d,.054,rock,RUBBLE);
      box(0,z+s*d/2,.007,w,.044,.055,rock,RUBBLE);
      for(const n of [-1,1])box(s*w/2,z+n*d/2,.061,.053,.056,.08,oak);
    }
  }
  if(near)for(let i=0;i<4;i++)
    box(-.28,.31+i*.04,.01,.31,.035,.045,stone?rock:ash,stone?RUBBLE:BOARD);
  if(phase===3&&near){
    for(const s of [-1,1]){
      const x=.179+s*.047;
      for(const dx of [-.009,.009])
        k.rail([x+dx,.438,.005],[x+dx,.25,.526],.022,beam);
      k.face([[x-.009,.438,.027],[x+.009,.438,.027],[x+.009,.25,.548],[x-.009,.25,.548]],ash);
    }
    for(let i=1;i<=7;i++)box(.179,.438-i*.0235,.065*i,.124,.024,.018,ash);
    for(const a of [-.42,.42]){
      for(const z of [-.33,.26])box(a,z,0,.022,.022,.51,ash);
      box(a,0,.305,.102,.75,.023,oak,BOARD);
      box(a,0,.46,.018,.75,.024,ash);
      k.rail([a,-.33,.028],[a,.26,.29],.022,beam);
      k.rail([a,.26,.028],[a,-.33,.29],.022,beam);
    }
  }
}
export function buildArchitecture(batch,site,height,step,rotor=null,lod=step<=.125?3:step<=.25?2:step<=.5?1:0){
  const def=BUILDINGS[site.type];if(!def)return;
  const k=kit(batch,site,height,lod),{box,seed,drop}=k;
  const type=site.type,stone=k.stone=type.includes("stone"),phase=k.phase=constructionPhase(site);
  k.stage=buildStage(site);
  const inside=batch.interior===site&&!phase&&lod>=2&&hasInterior(type);
  if(!phase&&def.role==="Housing"&&batch.occupied){
    k.vacant=!batch.occupied(site);
    if(!k.vacant)k.lamps=batch.lamps;
  }
  k.wall=tone(stone?[191,184,162]:[228,204,157],.92+hash(seed,7,4)*.12);
  k.thatch=tone([186,146,88],.81+hash(seed,5,3)*.28);
  // Sub-14px silhouettes need neither loose equipment nor animated meshes.
  if(!lod){
    if(phase){
      box(0,0,-drop,.81,.81,drop+.063*phase,phase===1?mud:oak);
      if(phase===3)roof(k,0,0,.19,.68,.62,.21,k.thatch,ash,REED,true);
      return;
    }
    if(def.category==="harbour"){box(0,0,-drop,.92,1,drop+.1,ash,BOARD);return;}
    if(["pond","pasture","quarry"].includes(def.appearance)||type==="charcoal-burner"){
      const col=type==="saltern"?rock:def.appearance==="pond"?[78,122,129]:def.appearance==="pasture"?[128,143,91]:type==="clay-pit"?[165,99,62]:[101,91,76];
      box(0,0,-drop,.91,.91,drop+.062,col);
      if(type==="deep-mine")box(0,0,0,.36,.32,.48,beam);
      return;
    }
    const [w,d,h,r,z]=plans[type.replace("-stone","")]??[.71,.63,.36,.31,-.07];
    const top=h+(type==="windmill"?.28:type.endsWith("granary")?.14:0);
    box(0,z,-drop,w,d,drop+top,k.wall);
    roof(k,0,z,top,w,d,r,type==="market-stall"?canopy[site.stallCanopy]??canopy.madder:k.thatch,ash,REED);
    if(def.architecture==="church"){
      box(0,.316,0,.35,.246,.87,k.wall);
      roof(k,0,.316,.87,.35,.246,.207,ash,oak,SHINGLE);
    }
    return;
  }
  if(def.category!=="harbour"){
    // Hold a level core under the sill. The skirt follows the ground on
    // each side, so a downhill door never sits on a vertical earth wall.
    const apron=def.appearance==="pasture"?[127,145,83]:tone(mud,.93+hash(seed,3,5)*.14);
    const n=k.near?16:8;
    const edge=Array.from({length:n},(_,i)=>{
      const angle=i*2*Math.PI/n,x=Math.cos(angle),z=Math.sin(angle);
      const radius=Math.pow(x**6+z**6,-1/6);
      const r=(.464+.052*hash(seed,i,12))*radius;
      const a=x*r,b=z*r;
      return {inner:[x*radius*.422,z*radius*.422,0],outer:[a,b,k.ground(a,b)-.004],
        verge:tone([116,127,73],.83+.29*hash(seed,i,17))};
    });
    k.face(edge.map(p=>p.inner),apron);
    for(let i=0;i<n;i++){
      const a=edge[i],b=edge[(i+1)%n];
      k.face([a.inner,a.outer,b.outer,b.inner],[apron,a.verge,b.verge,apron]);
    }
    if(k.near&&!phase&&def.appearance!=="pasture"){
      const path=tone(mud,.88);
      k.face([[-.063,.21,.006],[.072,.21,.006],[.081,.418,.006],[-.089,.418,.006]],path);
      k.face([[-.089,.418,.006],[.081,.418,.006],[.092,.54,k.ground(.092,.54)+.014],[-.075,.54,k.ground(-.075,.54)+.014]],path);
    }
  }
  if(phase)works(k);
  if(phase===1)return;
  if(openSite(k))return;
  if(def.architecture==="church"){
    if(inside)furnish(k,0,0,.67,.875,.006);
    else church(k);
    return;
  }
  const [w,d,h,rise,z]=plans[type.replace("-stone","")]??[.72,.47,.35,.27,-.18];
  const grain=type.endsWith("granary"),wind=type==="windmill",stall=type==="market-stall";
  const y=grain?.137:wind?.288:.028;
  const wheel=type==="water-mill",edge=site.waterEdge>=0&&site.waterEdge<4&&Number.isInteger(site.waterEdge)?(site.waterEdge-k.turn+4)%4:1;
  const x=wheel?[0,-.099,0,.099][edge]:0,centre=wheel?[.099,0,-.099,0][edge]:z;
  if(grain)for(const a of [-1,1])for(const b of [-1,1]){
    box(a*w*.39,z+b*d*.38,0,.073,.07,y,beam);
    box(a*w*.39,z+b*d*.38,y-.047,.125,.115,.036,rock,RUBBLE);
  }
  if(wind){
    box(0,z,0,.12,.12,y,beam);
    for(const b of [-1,1]){
      box(0,z+b*.24,0,.66,.061,.041,beam);
      for(const a of [-1,1])k.rail([a*.29,z+b*.24,.028],[0,z,y-.026],.047,oak);
    }
    if(!phase){
      for(const a of [-.086,.086])k.rail([a,.464,0],[a,.221,y-.029],.033,beam);
      for(let i=0;i<6;i++)box(0,.442-i*.042,.029+i*.046,.197,.043,.021,ash);
    }
  }
  if(!phase&&!grain&&!wind&&!stall){
    // Feather the sill into the yard. This contact shade stays grounded
    // under overcast light and at distances beyond the shadow map.
    const inner=tone(mud,.47),outer=tone(mud,.94);
    const corners=f=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+a*(w/2+f),centre+b*(d/2+f),.003]);
    const foot=corners(.009),rim=corners(.052);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      k.face([foot[i],rim[i],rim[j],foot[j]],[inner,outer,outer,inner]);
    }
  }
  box(x,centre,y-.028,w+.021,d+.02,.034,grain||wind||stall?oak:rock,grain||wind||stall?BOARD:RUBBLE);
  if(inside){
    furnish(k,x,centre,w,d,y+.009,sheds.has(type));
    if(wind||wheel)mill(k,rotor,batch,edge);
    // Retain exterior equipment and stairs. The trading counters and
    // wood piles of these three plans already occupy the furnished area.
    if(!["trade-house","logging-camp","firewood-yard"].includes(type))workyard(k,()=>{});
    return;
  }
  const planked=grain||wind||def.appearance==="barn"||type==="smokehouse";
  hall(k,x,centre,w,d,y,h,rise,{
    open:sheds.has(type),wide:def.appearance==="barn",material:planked?BOARD:undefined,
    finish:planked?ash:undefined,cover:stall?canopy[site.stallCanopy]??canopy.madder:wind||stone?[142,120,91]:undefined,
    tile:stall?LINEN:wind||stone?SHINGLE:REED
  });
  if(phase)return;
  if(batch.hearth){
    const source=(a,b,c)=>batch.hearth(site,k.point(a,b,c),k.scale);
    if(def.category==="housing"){
      const across=w*k.w>d*k.d;
      source(across?x-.11:x,across?centre:centre-.11,y+h+rise+.016);
    }
    if(["tavern","brew-house","smokehouse"].includes(type))source(0,z,y+h+rise+.092);
    k.oven=source;
  }
  if(lod>0){
    // The roof opening sits above the hearth or drying floor. No tall
    // domestic brick chimney stacks or glazed Tudor dormers.
    if(["tavern","brew-house","smokehouse","malthouse","blacksmith"].includes(type)){
      const vent=type==="malthouse"?.315:.176,top=y+h+rise;
      box(0,z,top-.079,vent,.124,.129,beam,BOARD);
      box(0,z,top+.051,vent-.022,.097,.054,shade);
      roof(k,0,z,top+.105,vent,.107,.067,ash,oak,SHINGLE);
    }
    if(type==="farmhouse"||type==="barn"){
      const a=type==="barn"?-.28:.265;
      box(a,.154,0,.204,.266,.231,ash,BOARD);
      roof(k,a,.154,.23,.21,.27,.112,k.thatch,oak,REED);
    }
    if(type==="hunters-lodge"||type==="fishery"){
      const bx=type==="fishery"?0:.254,bz=type==="fishery"?-.206:.133;
      for(const sign of [-1,1])box(bx+sign*.113,bz,0,.023,.025,.242,beam);
      roof(k,bx,bz,.236,.245,.14,.089,k.thatch,oak,REED);
    }
  }
  if(wind||wheel)mill(k,rotor,batch,edge);
  workyard(k,roof);
}

// Use the hall plan for both the roof and the source of hearth smoke.
export function hearth(type){
  const plan=plans[type.replace("-stone","")];
  if(!plan)return null;
  const vent=["tavern","brew-house","smokehouse","malthouse","blacksmith"].includes(type);
  return [0,plan[4],plan[2]+plan[3]+(vent?.19:.028)];
}
