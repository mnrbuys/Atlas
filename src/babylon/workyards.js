import {oak,beam,shade,ash,straw,rock,iron,mud,clay,tone,BOARD,RUBBLE,DAUB,LINEN,REED} from "./building-kit.js";
const water=[70,122,127],salt=[232,222,191],hide=[164,100,54];
function fence(k,x,z,w,d,h=.18){
  const {box,near}=k;
  for(const s of [-1,1]){
    for(const f of near?[.35,.77]:[.6]){
      box(x+s*w/2,z,h*f,.015,d,.025,oak);
      if(s<0)box(x,z-d/2,h*f,w,.015,.023,oak);
      box(x+s*w*.31,z+d/2,h*f,w*.38,.015,.023,oak);
    }
    for(const b of [-1,1])box(x+s*w/2,z+b*d/2,0,.032,.032,h,beam);
    if(near)box(x+s*w*.12,z+d/2,0,.027,.027,h,beam);
  }
}
function bench(k,x,z,w=.35,y=.131){
  for(const s of [-1,1])k.box(x+s*w*.38,z,0,.027,.105,y,beam);
  k.box(x,z,y,w,.126,.025,ash,BOARD);
}
function cask(k,x,z,r=.071,y=0,fill=ash){
  const {round,fine}=k;
  round(x,z,y,r,1.56*r,ash,r,8,fill);
  if(fine)for(const f of [.2,1.17])round(x,z,y+r*f,r*1.04,.013,beam,r*1.04,8);
}
function rack(k,x,z,w,h,goods){
  const {box,face}=k;
  for(const s of [-1,1])box(x+s*w/2,z,0,.022,.025,h,beam);
  box(x,z,h-.04,w+.06,.029,.025,oak);
  for(let i=0;i<goods.length;i++){
    const a=x+w*((i+.5)/goods.length-.5),r=w*.39/goods.length;
    face([[a+r,z,h*.81],[a-r,z,h*.81],[a-r*.65,z,h*.27],[a+r*.66,z,h*.19]],goods[i],LINEN);
  }
}
function pile(k,x,z,w,col,n=3){
  for(let i=0;i<n;i++)k.box(x,z,i*.044,w-i*.025,.134,.041,tone(col,i%2?.84:1),BOARD);
}
function furnace(k,x,z,r,h,col){
  k.oven?.(x,z,h);
  const {round,box,scale,d}=k;
  round(x,z,0,r,h*.55,col,r*.91);
  round(x,z,h*.55,r*.92,h*.45,tone(col,.86),r*.45,10,shade);
  box(x,z+r*scale/d*.94,.006,r,.025,h*.41,shade);
  if(k.near)box(x,z+r*scale/d*.94+.016,.013,r*.64,.014,h*.18,[211,104,43]);
}

// Decks, earthworks and enclosures use their own construction sequences.
export function openSite(k){
  const {box,round,site,near,fine,drop,phase}=k,t=site.type;
  const half=phase===2,unfinished=Boolean(phase);
  switch(t){
    case "wooden-jetty":case "timber-quay":{
      const quay=t==="timber-quay",w=quay?.998:.68;
      const y=.083;
      for(const a of [-1,1])for(const b of [-.41,.41]){
        round(a*w*.414,b,-drop-.12,.053,drop+.36,beam);
        if(fine&&!unfinished)round(a*w*.414,b,.182,.058,.026,ash);
      }
      for(const s of [-1,1])box(s*w*.34,0,.022,.071,1,.062,beam);
      if(half)return true;
      const n=near?quay?7:15:3;
      for(let i=0;i<(unfinished?Math.ceil(n*.58):n);i++)
        box(0,(i+.5)/n-.5,y,w,.983/n,.05,tone(ash,.85+.13*(i%2)),BOARD);
      if(near&&!unfinished){
        if(quay)cask(k,-.24,0,.133,.135);
        else for(let i=0;i<4;i++)box(.35,.12,-.14+.081*i,.075,.156,.018,oak);
      }
      return true;
    }
    case "cow-pasture":case "sheep-pasture":{
      const cow=t==="cow-pasture";
      fence(k,0,0,.91,.91,half?.065:cow?.16:.11);
      if(!half){
        box(.25,-.29,0,.275,.133,.07,oak);
        if(!unfinished)box(.25,-.29,.071,.237,.097,.008,cow?water:straw);
      }
      if(near&&!unfinished)for(const s of [-1,1]){
        box(-.25+s*.09,-.3,0,.025,.044,.17,oak);
        k.rail([-.25+s*.09,-.3,.162],[-.25,-.3,.08],.04,straw);
      }
      return true;
    }
    case "fish-pond":case "saltern":{
      const brine=t==="saltern",n=brine?3:1;
      for(let i=0;i<n;i++){
        const x=((i+.5)/n-.5)*.89;
        box(x,0,0,.87/n,.86,.027,ash);
        box(x,0,.027,.81/n,.8,.008,half?mud:brine&&i===2?salt:water,DAUB);
      }
      if(!half){
        if(brine){
          for(let i=0;i<(fine?4:2);i++)round(.298,-.29+i*.18,.035,.073,.059,salt,.021);
        }else{
          box(.05,.318,.038,.19,.32,.029,oak,BOARD);
          for(const s of [-1,1])box(.05+s*.083,.18,.03,.028,.028,.116,beam);
          if(near)for(let i=0;i<12;i++)box(-.39+(i%3)*.022,-.34+i*.048,.03,.011,.013,.056+i%4*.02,[121,133,68]);
        }
      }
      return true;
    }
    case "deep-mine":case "surface-mine":case "clay-pit":case "quarry":{
      const deep=t==="deep-mine",cut=t==="quarry",earth=t==="clay-pit";
      const col=cut?rock:earth?clay:[111,99,86];
      for(let i=0;i<(half?1:3);i++)box(0,-.29+i*.145,0,.825-i*.11,.15,.06+(2-i)*(cut?.103:.052),tone(col,1-i*.12),cut?RUBBLE:DAUB);
      if(deep){
        box(0,0,.134,.33,.29,.02,shade);
        for(const s of [-1,1])box(s*.211,0,.063,.055,.07,half?.175:.54,beam);
        if(!half){
          box(0,0,.572,.52,.077,.064,oak);
          box(0,.048,.422,.495,.075,.077,ash);
          if(near)box(0,.085,.167,.012,.012,.274,shade);
        }
      }else if(!half){
        if(cut)for(let i=0;i<3;i++)box(-.29+i*.239,.234,0,.214,.166,.099+i*.022,rock,RUBBLE);
        else for(let i=0;i<5;i++)round(-.26+i*.12,.21+i%2*.113,0,.109,.094+i%3*.03,col,.04,6);
        if(near&&!unfinished)bench(k,.28,-.028,.26,.205);
      }
      return true;
    }
    case "charcoal-burner":
      round(0,0,0,.357,half?.087:.216,half?oak:iron,.25);
      if(!half)round(0,0,.216,.25,.109,shade,.067);
      if(near&&!unfinished)for(const s of [-1,1])pile(k,s*.21,.35,.32,oak,2);
      return true;
    default:return false;
  }
}

export function mill(k,rotor,batch,edge){
  const {point,angle,near,box,site,w,d,scale}=k;
  const wind=site.type==="windmill";
  const a=wind?0:(edge-1)*Math.PI/2,ca=Math.cos(a),sa=Math.sin(a);
  const hub=wind?.647:.32;
  const pos=(x,z,y)=>wind?point(x,-.351-z,hub+y):point((.366*ca+x*ca-z*sa)*scale/w,(.366*sa+x*sa+z*ca)*scale/d,hub+y);
  const axis=wind?[Math.sin(angle),0,Math.cos(angle)]:[Math.cos(angle+a),0,-Math.sin(angle+a)];
  const target=rotor?.(site,pos(0,0,0),axis)??batch;
  const panel=(points,color)=>{
    target.face(points,color);
    // Static inspection and placement may bake the rotor into the house.
    if(target.uvs)for(const p of points)target.uvs.push(.125,.25);
  };
  if(wind){
    box(0,-.278,hub-.036,.072,.19,.072,beam);
    for(let i=0;i<4;i++){
      const theta=Math.PI/4+i*Math.PI/2,c=Math.cos(theta),s=Math.sin(theta);
      const p=(r,t,z)=>pos(r*c-t*s,z,r*s+t*c);
      const sail=(r,R,l,L,z,col)=>panel([p(r,l,z),p(R,l,z),p(R,L,z),p(r,L,z)],col);
      sail(0,.446,-.015,.015,.024,beam);
      sail(.132,.434,.012,.102,.014,[229,201,150]);
      if(near)for(let j=0;j<6;j++)sail(.13+j*.059,.14+j*.059,-.012,.109,.025,oak);
    }
    return;
  }
  const n=near?16:8;
  for(let i=0;i<n;i++){
    const p=(j,r,f)=>pos(f,Math.cos(j*2*Math.PI/n)*r,Math.sin(j*2*Math.PI/n)*r);
    for(const s of [-.077,.077]){
      panel([p(i,.292,s),p(i+1,.292,s),p(i+1,.242,s),p(i,.242,s)],beam);
      if(i%(n/8)===0)panel([p(i,.26,s),p(i+n*.018,.26,s),p(i+n*.1,.032,s),p(i,.032,s)],oak);
    }
    panel([p(i,.304,-.09),p(i,.304,.09),p(i,.218,.09),p(i,.218,-.09)],ash);
  }
  box(.27*ca,.27*sa,hub-.038,Math.abs(ca)>.5?.399:.076,Math.abs(sa)>.5?.399:.076,.076,beam);
}

// Equipment is grouped by occupation. The main device survives to town
// scale; loose tools and supplies appear as the camera moves closer.
export function workyard(k,roof){
  const {site,box,round,near,fine,face,rail}=k;
  const t=site.type;
  switch(t.replace("-stone","")){
    case "hovel-2x2":if(near)pile(k,-.266,.383,.21,oak,2);break;
    case "hovel-2x3":case "hovel-3x3":
      for(const s of [-1,1])box(s*.138,.395,0,.025,.025,.26,beam);
      roof(k,0,.298,.246,.266,.17,.097,k.thatch,ash,REED);
      if(near&&t.startsWith("hovel-3x3"))fence(k,-.31,.344,.232,.196,.116);
      break;
    case "small-farmhouse":case "farmhouse":
      fence(k,0,.32,.86,.272,.124);
      for(const a of [-.28,.28])round(a,.294,.01,.09,.161,straw,.042);
      if(near&&t==="farmhouse")pile(k,.27,.185,.23,oak,2);break;
    case "barn":case "granary":case "small-granary":
      if(t!=="barn")for(let j=0;j<3;j++)box(0,.284+j*.059,0,.24,.062,.134-j*.04,ash);
      for(const a of [-.287,.287])round(a,.341,0,.089,.137,straw,.055,7);
      break;
    case "small-storehouse":case "storehouse":
      pile(k,-.252,.328,.28,ash,t==="storehouse"?4:2);cask(k,.26,.331,.093);
      if(near&&t==="storehouse")cask(k,.392,.344,.061);break;
    case "market-stall":case "trade-house":{
      const hall=t==="trade-house";
      bench(k,0,.278,.743,.178);
      if(hall){
        for(const s of [-1,1])bench(k,s*.253,-.167,.19);
        for(let i=0;i<5;i++)face([[-.375+i*.15,.284,.391],[-.225+i*.15,.284,.391],[-.225+i*.15,.461,.306],[-.375+i*.15,.461,.306]],i%2?salt:[143,61,42],LINEN);
      }
      if(near)for(let i=0;i<6;i++)round(-.293+i*.116,.285,.203,.051,.054,[straw,clay,[118,139,64]][i%3],.034,fine?10:6);
      break;
    }
    case "school":bench(k,0,.345,.45,.086);if(near){box(-.19,.251,.01,.101,.071,.194,oak);box(-.19,.251,.205,.139,.08,.016,salt);}break;
    case "tavern":bench(k,-.117,.308,.39);cask(k,.265,.291,.101);
      if(near){box(-.116,.427,0,.42,.055,.076,oak);box(.31,.166,0,.02,.024,.376,beam);box(.31,.166,.308,.135,.035,.11,[132,63,39]);}break;
    case "bakery":furnace(k,-.245,.226,.171,.266,clay);bench(k,.209,.276);
      if(near)for(let j=0;j<3;j++)round(.111+j*.096,.276,.157,.043,.041,straw,.028);break;
    case "malthouse":furnace(k,.22,.256,.163,.443,rock);box(-.191,.279,0,.335,.189,.062,straw,REED);break;
    case "brew-house":cask(k,-.186,.224,.173,0,[123,77,36]);cask(k,.214,.236,.12);if(near)cask(k,.371,.322,.064);break;
    case "dairy":bench(k,0,.223,.37);cask(k,-.279,.253,.079,0,salt);box(-.279,.253,.106,.018,.018,.173,oak);
      if(near)for(const a of [-.094,.094])round(a,.22,.16,.073,.042,[228,187,96]);break;
    case "butcher":rack(k,-.201,.23,.382,.357,[[138,60,45],[161,77,61]]);round(.253,.268,0,.127,.145,oak,.127,9,ash);break;
    case "tannery":rack(k,-.206,.284,.387,.347,[hide,ash]);for(const z of [.111,.324])cask(k,.214,z,.12,0,[90,61,35]);break;
    case "logging-camp":
      for(let j=0;j<7;j++){
        const r=.041,y=j<4?r:.112,z=.095+(j%4)*.087+(j<4?0:.043);
        const end=.324+(j%3)*.018;
        const p=(x,i)=>[x,z+r*Math.sin(i*Math.PI/4),y+r*Math.cos(i*Math.PI/4)];
        for(let i=0;i<8;i++)face([p(-end,i),p(end,i),p(end,i+1),p(-end,i+1)],i%2?oak:beam);
        for(const x of [-end,end])face(Array.from({length:8},(_,i)=>p(x,i)),ash);
      }
      if(near)round(.346,-.272,0,.105,.119,beam,.096,9,ash);break;
    case "firewood-yard":for(const a of [-.26,0,.26])pile(k,a,-.218,.23,ash,5);
      round(-.171,.224,0,.122,.132,oak);if(near)pile(k,.23,.322,.36,oak);break;
    case "sawyer-yard":box(0,.196,.003,.633,.22,.01,shade);bench(k,0,.192,.744,.182);rail([.01,.19,.19],[.18,.19,.477],.036,iron);break;
    case "builders-workshop":case "carpenters-workshop":
      bench(k,-.08,.196,.533);pile(k,.286,.35,.29,oak,3);
      if(t==="builders-workshop")for(const a of [-.31,.13])rail([a,.195,.151],[-.09,.195,.388],.03,ash);
      else box(-.11,.19,.161,.545,.043,.044,oak);break;
    case "woodworker":bench(k,.16,.266);round(-.247,.222,0,.124,.113,ash,.077);if(near)round(.12,.266,.16,.063,.061,oak,.077,8,shade);break;
    case "joiners-workshop":bench(k,-.177,.241);box(.235,.24,0,.25,.167,.134,ash,BOARD);box(.235,.24,.134,.277,.18,.026,beam);break;
    case "hunters-lodge":rack(k,-.12,.238,.464,.346,[hide,[101,75,46]]);if(near)pile(k,.254,.138,.19,beam,2);break;
    case "fishery":box(0,-.284,0,.286,.426,.049,ash,BOARD);
      rack(k,.312,-.239,.236,.214,[water,rock,water,rock]);
      if(fine)for(let i=0;i<4;i++){
        const a=-.36+i*.069;
        face([[a,-.245,.241],[a-.026,-.245,.168],[a,-.245,.11],[a+.022,-.245,.157]],rock);
        face([[a,-.245,.131],[a-.022,-.245,.094],[a+.022,-.245,.094]],iron);
      }if(near)cask(k,-.289,-.219,.094,0,water);break;
    case "salt-house":box(0,.267,.013,.677,.234,.057,iron);box(0,.267,.071,.615,.203,.017,salt);if(near)round(.23,.27,.089,.089,.073,salt,.014);break;
    case "smokehouse":rack(k,.03,.255,.474,.246,[hide,clay,hide]);break;
    case "mason":for(let i=0;i<3;i++)box(-.247+i*.244,.187,0,.223,.239,.132+i*.033,rock,RUBBLE);break;
    case "potters-workshop":furnace(k,.211,.218,.18,.282,clay);bench(k,-.229,.235,.32);
      if(near)for(let j=0;j<3;j++)round(-.334+j*.103,.23,.157,.046,.093,clay,.029,8,shade);break;
    case "bloomery":furnace(k,-.159,.145,.162,.498,[148,92,60]);round(.244,.224,0,.167,.126,iron,.042);break;
    case "blacksmith":furnace(k,-.216,.128,.163,.22,iron);round(.213,.258,0,.087,.141,oak);box(.213,.258,.141,.206,.087,.057,iron);if(near)cask(k,.367,.111,.069,0,water);break;
  }
}
