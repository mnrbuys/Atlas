// Thin renderer-independent adapter. The original calendar, population,
// construction, infrastructure, and persistence remain authoritative.
import { WORKSHOP } from "../systems/Construction.js";
import { squareAt,squareCentre,squarePath,reachFromSquare,WORKSHOP_REACH } from "../systems/hamlet.js";
import { fieldCells,fieldPoly } from "../systems/field-shape.js";
import { Road } from "../world/roads.js";
import { project } from "../world/grid.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { applyGame,serializeGame,SAVE_VERSION } from "../systems/SaveGame.js";

export function createGameSession(world,{sandbox=false}={}){
  const {calendar,population,buildings,roadManager}=world;
  let stage=sandbox?"sandbox":"district",district=null,square=null,village=null,districts=null;
  function candidate(point){
    if(stage!=="site"||!point)return null;
    const rect=squareAt(...point),here=districts?.find(...project(...squareCentre(rect)));
    const reason=here?.name!==district.name?"Choose a spot inside "+district.name+"."
      :buildings.validate(WORKSHOP,rect.u0,rect.v0,0).reason||roadManager.plan(squarePath(rect),Road.GRAVEL,false,true).reason;
    return {kind:"plot",shape:rect,cells:fieldCells(rect),points:fieldPoly(rect),closed:true,reason,focus:point};
  }
  function grantCheck(draft){
    if(stage!=="workshop"||draft?.type!==WORKSHOP)return "Found the hamlet first.";
    return draft.reason||(!draft.shape?"Select a workshop site.":reachFromSquare(square,draft.shape)>WORKSHOP_REACH
      ? "Keep the workshop within "+WORKSHOP_REACH+" tiles of the gravel square.":"");
  }
  return {
    get stage(){return stage;},get running(){return stage==="workshop"||stage==="done";},
    get district(){return district;},get square(){return square;},get village(){return village;},
    districts(data){districts=data;},
    selectDistrict(name){
      if(!["district","site"].includes(stage))return false;
      const label=districts?.labels.find(r=>r.name===name);if(!label)return false;
      district=label;stage="site";return true;
    },
    back(){if(stage==="site"){stage="district";district=null;}},
    candidate,
    found(draft){
      const checked=candidate(draft?.focus);if(!checked||checked.reason)return {reason:checked?.reason||"Select a founding square."};
      const result=roadManager.place(squarePath(checked.shape),Road.GRAVEL,false,true);
      if(result.reason)return {reason:result.reason};
      square=checked.shape;village=population.found(district.name+" Hamlet",square);stage="workshop";
      return {reason:"",village};
    },
    grantCheck,
    grant(draft){
      const reason=grantCheck(draft);if(reason)return {reason};
      const {type,u,v,rotation,appearance,diagonal}=draft;
      const check=buildings.validate(type,u,v,rotation,diagonal);if(check.reason)return {reason:check.reason};
      const site=buildings.create(type,u,v,rotation,appearance,diagonal);
      if(!site)return {reason:"The site is no longer available."};
      stage="done";return {kind:"building",site,reason:""};
    },
    advance(seconds,visible=true){
      if(!this.running||!visible)return;
      calendar.advance(seconds);population.advance(calendar.tick);
    },
    save(camera,babylonCamera){
      if(!this.running)throw new Error("Found a hamlet before saving.");
      return {...serializeGame({...world,founding:{stage,district:district?.name??null,square},camera}),babylonCamera};
    },
    restore(data){
      if(stage!=="district")throw new Error("Load games into a fresh world.");
      validateSave(data);
      const issues=applyGame(data,world);
      const found=data.founding;
      square=found.square;district={name:found.district};stage=found.stage;
      village=population.near(...squareCentre(square))??population.villages[0]??null;
      return issues;
    }
  };
}

export function validateSave(data){
  if(data?.version!==SAVE_VERSION||!Number.isFinite(data.calendar?.tick)||data.calendar.tick<0||
    ![0,1,3,10].includes(data.calendar?.speed)||!["workshop","done"].includes(data.founding?.stage)||
    !["u0","v0","u1","v1"].every(k=>Number.isFinite(data.founding?.square?.[k]))||
    !["roads","buildings","fields","villages"].every(k=>Array.isArray(data[k]))||
    !["sections","buildings","fields"].every(k=>Array.isArray(data.npc?.[k])))
    throw new Error("This is not a supported founded Atlas save.");
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const indices=list=>list.every(i=>Number.isSafeInteger(i)&&i>=0);
  const damaged=!Object.values(data.npc).every(list=>Array.isArray(list)&&indices(list))||
    data.roads.some(r=>!Array.isArray(r?.points)||r.points.length<2||!r.points.every(point)||!Array.isArray(r.removed)||!indices(r.removed))||
    data.buildings.some(b=>!Object.hasOwn(BUILDINGS,b?.type)||![b.u,b.v,b.rotation,b.completion].every(Number.isFinite))||
    data.fields.some(f=>!Array.isArray(f?.poly)||f.poly.length<3||!f.poly.every(point))||
    data.villages.some(v=>!v||!Array.isArray(v.records)||!Array.isArray(v.sites)||!Array.isArray(v.residents)||
      ![v.u,v.v,v.seed,v.elapsed].every(Number.isFinite)||v.records.some(p=>!p||!Array.isArray(p.parents)||!Array.isArray(p.children)));
  if(damaged)throw new Error("The save contains an invalid road, building, field or population record.");
  return data;
}
// Keep original PixiJS save slots read-only. Both renderers serialize v1.
export function babylonStorage(storage=globalThis.localStorage){
  return {getItem:()=>storage.getItem("marches-atlas.babylon.saves"),setItem:(_,value)=>storage.setItem("marches-atlas.babylon.saves",value)};
}
