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


import {BUILDINGS} from "../src/systems/BuildingManager.js";
import {projectsFor} from "../src/babylon/ledger.js";
import {illustration} from "../src/babylon/illustrations.js";
import {markFor,projection} from "../src/babylon/survey.js";

test("every catalogue illustration contains a model with transparent margins",()=>{
  for(const type of Object.keys(BUILDINGS)){
    const pixels=illustration(type);
    assert.equal(pixels.length,224*128*4);
    assert.ok(pixels.some((c,i)=>i%4===3&&c===255),type);
    assert.equal(pixels[3],0);
  }
  assert.notDeepEqual(illustration("bakery"),illustration("hovel-2x2"));
});

test("map labels follow the camera centre, bearing and ground height",()=>{
  const view={u:3,v:4,halfHeight:5,bearing:0};
  const top=projection({...view,flat:true},200,100,()=>0);
  assert.deepEqual(top(3,4),[100,50]);
  assert.equal(top(4,4)[0],110);
  assert.ok(top(3,5)[1]>50);
  const side=projection(view,200,100,()=>0);
  assert.equal(side(3,5)[0],90);
  assert.ok(side(4,4)[1]>50);
  assert.ok(projection(view,200,100,x=>x)(4,4)[1]<side(4,4)[1]);
});

test("soil and stock marks use current crop fertility and actual buffers",()=>{
  const plot={fertility:70};
  const [color,label]=markFor("soil",plot);
  assert.equal(label,"70%");
  assert.notEqual(markFor("soil",{fertility:39})[0],color);
  assert.equal(markFor("soil",{...plot,pastureType:"pasture"}),undefined);
  const shop={type:"bakery",inventory:{input:{Flour:2},output:{Bread:0}}};
  assert.equal(markFor("stock",shop)[1],"2 Flour");
  shop.inventory.output.Bread=4;
  assert.equal(markFor("stock",shop)[1],"4 Bread");
  assert.equal(markFor("stock",{...shop,npcTown:"York"}),undefined);
});

test("access uses the hamlet's real path query and excludes unrelated sites",()=>{
  const site={type:"bakery"},v={name:"Test",u:2,v:3,sites:[site]};
  let route=[];
  const world={population:{forSite:()=>v},fields:{path(from,to){
    assert.deepEqual(from,[2,3]);assert.equal(to,site);return route;
  }}};
  assert.equal(markFor("access",site,v,world)[1],"No route");
  route=[[2,3],[3,3]];
  assert.equal(markFor("access",site,v,world)[1],"Reachable");
  assert.equal(markFor("access",{...site},v,world),undefined);
  assert.equal(markFor("owner",site,v,world)[1],v.name);
  assert.equal(markFor("owner",{npcTown:"York"},v,world)[1],"York");
});

test("construction queue keeps dispatch order and excludes other settlements",()=>{
  const home={},other={};
  const lot=(id,u0)=>({id,u0,u1:u0+1,v0:1,v1:2});
  const projects=new Set([lot(5,1),lot(7,40),lot(2,3)]);
  const world={buildings:{projects},population:{near:u=>u<16?home:other}};
  assert.deepEqual(projectsFor(world,home).map(b=>b.id),[5,2]);
  assert.deepEqual(projectsFor(world,other).map(b=>b.id),[7]);
});
