import {oak,ash,beam,iron,straw,rock,shade,clay,tone,BOARD,DAUB,RUBBLE,LINEN,PLAIN} from "./building-kit.js";

const flax=[233,218,178],red=[157,55,40],blue=[50,96,112],brass=[213,159,67];
const fire=[252,125,43],green=[99,126,61];

// Plan coordinates run from -.5 to .5, with the entrance at +z. The
// building kit handles sloped land, diagonal plots and model orientation.
export function furnish(k,x,z,w,d,y,open=false){
  const t=k.site.type,church=t.endsWith("church");
  const wall=k.stone?RUBBLE:DAUB;
  const unit=Math.min(w*k.w,d*k.d)/k.scale;
  const box=(a,b,h,width,depth,rise,col,tile=BOARD)=>
    k.box(x+a*w,z+b*d,y+h*unit,width*w,depth*d,rise*unit,col,tile);
  const pot=(a,b,h,r,height,col,top=r,lid=col)=>
    k.round(x+a*w,z+b*d,y+h*unit,r*unit,height*unit,col,top*unit,10,lid);

  // The front wall is cut below the furniture. A real gap in the sill
  // aligns with the outside doorstep. Leave open-sided sheds open.
  box(0,0,-.018,1,1,.038,shade);
  for(let i=0;i<12;i++)box((i-5.5)/12,0,.02,.081,.99,.008,
    church?tone(rock,.9+.04*(i%3)):tone(ash,.81+.049*(i%4)),church?RUBBLE:BOARD);
  const floor=.028;
  if(!open){
    for(const side of [-1,1]){
      box(.483*side,0,floor,.04,1,.215,k.wall,wall);
      box(.483*side,0,.243,.05,1,.02,beam);
      box(.315*side,.48,floor,.37,.04,.075,k.wall,wall);
      box(.315*side,.48,.103,.375,.043,.018,oak);
      for(const b of [-.45,-.16,.16,.45])box(.459*side,b,floor,.03,.036,.237,beam);
    }
    box(0,-.48,floor,.97,.04,.325,k.wall,wall);
    box(0,-.48,.353,1,.05,.022,beam);
    for(const a of [-.31,.31]){
      box(a,-.454,.14,.131,.016,.15,shade,PLAIN);
      box(a,-.439,.137,.156,.046,.014,ash);
      for(const p of [-.039,0,.039])box(a+p,-.442,.15,.011,.011,.144,oak);
    }
  }else{
    for(const s of [-1,1])for(const n of [-1,1])box(s*.48,n*.48,floor,.033,.033,.21,beam);
    if(t!=="market-stall")box(0,-.48,floor,.99,.027,.23,ash);
  }

  function table(a,b,width,depth,h=.18){
    box(a,b,floor,width+.022,depth+.02,.004,tone(beam,.87));
    for(const s of [-1,1])box(a+s*width*.39,b,floor,.028,depth*.81,h-.021,beam);
    box(a,b,floor+h-.021,width,depth,.022,ash);
    return floor+h+.001;
  }
  function barrel(a,b,fill=oak){
    pot(a,b,floor,.082,.206,ash,.094,fill);
    for(const h of [.044,.162])pot(a,b,floor+h,.097,.019,iron);
  }
  function runner(b,len){
    box(0,b,.029,.223,len,.006,red,LINEN);
    for(const s of [-1,1]){
      box(s*.09,b,.035,.009,len,.002,brass,PLAIN);
      box(0,b+s*(len/2-.021),.035,.2,.012,.002,flax,PLAIN);
    }
  }
  function hearth(a,b){
    pot(a,b,floor,.13,.034,iron);
    for(let i=0;i<9;i++){
      const angle=i*Math.PI*2/9;
      pot(a+.121*Math.cos(angle)*unit*k.scale/(w*k.w),b+.121*Math.sin(angle)*unit*k.scale/(d*k.d),floor,
        .042,.062,tone(rock,.74+i%3*.12),.036);
    }
    pot(a,b,.063,.083,.018,red,.081,fire);
    for(const s of [-1,1])pot(a+s*.025,b,.081,.037,s===1?.074:.122,fire,.006,brass);
  }
  if(church){
    runner(.052,.76);
    box(0,-.352,floor,.81,.183,.048,rock,RUBBLE);
    box(0,-.342,.076,.33,.092,.126,flax,DAUB);
    box(0,-.342,.202,.39,.12,.018,flax,LINEN);
    box(0,-.391,.22,.022,.019,.222,brass);
    box(0,-.391,.351,.15,.019,.026,brass);
    for(const s of [-1,1]){
      pot(s*.135,-.32,.22,.018,.072,flax);
      pot(s*.135,-.32,.292,.012,.029,fire,.002);
      for(const b of [-.127,.044,.215])table(s*.285,b,.25,.058,.092);
    }
    pot(-.316,.36,floor,.041,.125,rock);
    pot(-.316,.36,.153,.045,.058,rock,.08,blue);
  }else if(t.startsWith("hovel")||t.endsWith("farmhouse")||t==="hunters-lodge"){
    const quilt=t.includes("stone")?blue:red;
    box(-.289,-.136,floor,.25,.53,.102,beam);
    box(-.289,-.136,.13,.233,.51,.044,straw);
    box(-.289,-.07,.174,.239,.36,.021,quilt,LINEN);
    for(const b of [-.21,.072])box(-.289,b,.195,.242,.017,.004,brass,PLAIN);
    box(-.289,-.322,.174,.18,.095,.044,flax,LINEN);
    runner(.309,.266);
    hearth(.008,-.149);
    const top=table(.29,.084,.248,.32);
    pot(.298,.15,top,.056,.041,clay,.071,straw);
    pot(.267,.021,top,.034,.062,green,.024,shade);
    table(.294,.321,.217,.067,.09);
    barrel(.327,-.271);
    box(-.304,.293,floor,.217,.143,.13,oak);
    for(const a of [-.36,-.249])box(a,.293,.158,.018,.15,.01,iron);
  }else if(t==="school"||t==="tavern"){
    const study=t==="school";
    for(const b of [-.1,.263]){
      const top=table(0,b,.62,.144);
      table(0,b+.124,.56,.06,.092);
      for(const a of [-.186,.02,.213]){
        if(study){
          box(a,b,top,.134,.093,.011,flax,LINEN);
          for(let i=-1;i<=1;i++)box(a,b+i*.019,top+.011,.087,.006,.002,iron,PLAIN);
        }else pot(a,b,top,.045,.052,clay,.05,shade);
      }
    }
    if(study){
      table(0,-.35,.353,.118,.226);
      box(0,-.35,.255,.213,.1,.013,red,LINEN);
    }else for(let i=-1;i<=1;i++)barrel(i*.26,-.331);
  }else if(t.endsWith("granary")||t.endsWith("storehouse")||t==="barn"){
    for(const s of [-1,1]){
      box(s*.304,0,floor,.268,.789,.043,beam);
      for(const b of [-.305,0,.305]){
        if(t.endsWith("storehouse")){
          box(s*.304,b,.071,.22,.244,.176,ash);
          for(const n of [-1,1])box(s*.304+n*.067,b,.247,.019,.251,.012,iron);
        }else{
          pot(s*.304,b,.071,.113,.18,straw,.081,brass);
          pot(s*.304,b,.251,.044,.029,oak,.036);
        }
      }
    }
  }else if(t==="windmill"||t==="water-mill"){
    for(const h of [floor,.132])pot(-.139,0,h,.21,.098,rock);
    pot(-.139,0,.23,.041,.128,beam);
    box(-.139,0,.358,.279,.048,.026,oak);
    barrel(.301,-.27,straw);barrel(.301,.19,straw);
  }else if(["tannery","brew-house","malthouse","dairy","salt-house"].includes(t)){
    for(const a of [-.226,.226]){
      const fill=t==="dairy"||t==="salt-house"?flax:t==="tannery"?shade:brass;
      pot(a,-.16,floor,.151,.193,oak,.183,fill);
      pot(a,-.16,.11,.177,.023,iron);
      box(a,-.16,.221,.026,.203,.076,ash);
      barrel(a,.243,fill);
    }
  }else{
    const smith=["blacksmith","bloomery","potters-workshop","bakery","smokehouse"].includes(t);
    const market=t==="trade-house"||t==="market-stall";
    const wood=["logging-camp","firewood-yard","sawyer-yard","woodworker","carpenters-workshop","builders-workshop","joiners-workshop"].includes(t);
    if(smith){
      box(-.235,-.215,floor,.315,.301,.102,rock,RUBBLE);
      box(-.235,-.321,.13,.315,.086,.16,clay,RUBBLE);
      hearth(-.235,.044);
    }else if(wood||t==="mason"){
      for(let i=0;i<4;i++)box(-.254,-.098,floor+i*.047,.244,.562,.044,wood?ash:rock,wood?BOARD:RUBBLE);
    }else{
      barrel(-.266,-.257);barrel(-.266,.062);
    }
    const top=table(.211,-.094,.386,.312);
    if(market||t==="potters-workshop"||t==="bakery"){
      for(let i=0;i<3;i++)pot(.093+.116*i,-.094,top,.059,t==="bakery"?.061:.127,
        t==="bakery"?straw:[clay,green,blue][i],.046,t==="bakery"?brass:shade);
    }else if(t==="fishery"||t==="butcher"||t==="smokehouse"){
      for(let i=0;i<3;i++)box(.097+.112*i,-.1,top,.061,.204,.032,t==="fishery"?blue:red);
    }else{
      box(.173,-.119,top,.033,.201,.026,oak);
      box(.173,-.209,top+.026,.112,.047,.045,iron);
      box(.318,-.069,top,.056,.181,.019,iron);
    }
    table(.246,.23,.22,.087,.086);
  }
}
