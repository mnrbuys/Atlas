import test from "node:test";
import assert from "node:assert/strict";
import { Calendar } from "../src/systems/Calendar.js";
import { panelState,mapShortcuts } from "../src/babylon/interface.js";
import { northAngle,NORTH,wheelZoom } from "../src/babylon/map-gesture.js";

test("wide drawers open independently and narrow layouts keep the last panel",()=>{
  assert.equal(panelState("map","show-build",false),"both");
  assert.equal(panelState("both","resize",true,"map"),"map");
  assert.equal(panelState("both","toggle-build",false),"map");
  assert.equal(panelState("map","show-build",true),"build");
  assert.equal(panelState("build","toggle-build",true),"");
  assert.equal(panelState("","resize",false),"");
  assert.equal(panelState("map","close",false),"");
});

test("clock shortcuts respect founding, previous speed, held keys and browser commands",()=>{
  const calendar=new Calendar({speed:3}),session={running:false};
  const commands=[];
  const key=mapShortcuts({session,calendar,refresh:()=>commands.push(calendar.speed),
    click:id=>commands.push(id),close:()=>commands.push("close")});
  assert.equal(key({key:" "}),false);
  session.running=true;
  for(const keyName of [" "," ","1","2","3","B","T","p","?","h","Escape"])key({key:keyName});
  key({key:" ",repeat:true});
  key({key:"b",repeat:true});
  assert.equal(key({key:"p",ctrlKey:true}),false);
  assert.equal(key({key:"r",metaKey:true}),false);
  assert.equal(key({key:"q"}),false);
  assert.deepEqual(commands,[0,3,1,3,10,"building-tool","road-tool","plot-tool","help","home","close"]);
});

test("the compass follows projected north in both views",()=>{
  assert.equal(northAngle(true,1.27),0);
  assert.ok(Math.abs(northAngle(false,NORTH))<1e-10);
  assert.equal(northAngle(false,0),Math.PI/2);
  assert.ok(northAngle(false,NORTH-Math.PI/4)<0);
  assert.ok(northAngle(false,NORTH+Math.PI/4)>0);
});

test("wheel units agree and zoom stays centred on the pointer, including limits",()=>{
  const rect={left:20,top:40,width:960,height:480};
  for(const [deltaMode,deltaY] of [[0,-240],[1,-15],[2,-.5]]){
    for(const limit of [0,8,10]){
      let pan;
      const span=wheelZoom({clientX:700,clientY:150,deltaMode,deltaY},rect,10,
        n=>Math.max(limit,n),(x,y,s)=>pan=[x*s,y*s]);
      assert.ok(Math.abs(span-Math.max(limit,10*Math.exp(-.36)))<1e-9);
      assert.ok(Math.abs(pan[0]-200*(span-10))<1e-9);
      assert.ok(Math.abs(pan[1]+130*(span-10))<1e-9);
    }
  }
});
