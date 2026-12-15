import { makeSchoolSurface } from "../render/school-art.js";
import { makeConstructionSurface, makeBuildersWorkshopSurface } from "../render/construction-art.js";
import { DIAGONAL_FRAME, PLACEMENT_CELL_SIZE, project, terrainDetailTier, withGroundFrame } from "../world/grid.js";
import { fieldCorners } from "./FieldManager.js";
import { constructionPhase, buildingModelSize, buildingOrigin, entranceSegment } from "./BuildingManager.js";
import { makeBuildingSurface, makeScenerySurface, sceneryBounds } from "../render/building-art.js";
import { isChurch, paintPlacedBuilding, placedArtBounds } from "../render/building-scale.js";
import { makeHovelSurface, hovelAppearance } from "../render/hovel-art.js";
import { makeChurchSurface } from "../render/parish-church-art.js";
import { makeFarmhouseSurface } from "../render/farmhouse-art.js";
import { makeSmallFarmhouseSurface } from "../render/small-farmhouse-art.js";
import { makeGranarySurface } from "../render/granary-art.js";
import { makeBarnSurface } from "../render/barn-art.js";
import { makeWatermillSurface, paintMillWheel } from "../render/watermill-art.js";
import { makeWindmillSurface, paintSails } from "../render/windmill-art.js";
import { makeBakerySurface } from "../render/bakery-art.js";
import { makeMalthouseSurface, makeBrewhouseSurface } from "../render/brewing-art.js";
import { makeTradeSurface, TRADE_TYPES } from "../render/trade-art.js";
import { makeSaltHouseSurface } from "../render/salt-house-art.js";
import { makeStorehouseSurface, makeSmallStorehouseSurface } from "../render/storehouse-art.js";
import { makeMasonSurface } from "../render/mason-art.js";
import { makeBloomerySurface, makePottersSurface } from "../render/kiln-works-art.js";
import { makeBlacksmithSurface } from "../render/smithy-art.js";
import { makeTavernSurface } from "../render/tavern-art.js";
import { makeMarketHallSurface } from "../render/market-hall-art.js";
import { makeHuntersLodgeSurface } from "../render/hunters-lodge-art.js";
import { makeFisherySurface } from "../render/fishery-art.js";
import { makeHarbourSurface } from "../render/harbour-art.js";
import { HARBOUR_TYPES, isHarbourStructure } from "./harbour.js";
import { addBuildingGreenery } from "../render/building-greenery.js";
import { isPasture, makePastureSurface, pastureGates, pastureRoadRevision } from "../render/pasture-art.js";
import { addEntrancePath } from "../render/entrance-path.js";
const intersects=([l,t,r,b],[left,top,right,bottom])=>r>=left&&l<=right&&b>=top&&t<=bottom;
export const siteSeed=({u0,v0})=>Math.imul(Math.round(u0/PLACEMENT_CELL_SIZE),73856093)^Math.imul(Math.round(v0/PLACEMENT_CELL_SIZE),19349663);
const seeded=type=>['school','farmhouse','small-farmhouse','granary','small-granary','barn','water-mill','windmill','bakery','malthouse','brew-house','storehouse','small-storehouse','mason','bloomery','potters-workshop','blacksmith','tavern',...TRADE_TYPES,...HARBOUR_TYPES].includes(type)||isChurch(type);
const plantingSeed=site=>{const seed=siteSeed(site);return (seed^(seed>>>16))&31;};
// The salt house, storehouses, mason, bloomery, potter, blacksmith, tavern,
// market hall, hunter's lodge and fishery have their own painters; they
// override the generic painters, so they must come after the TRADE_TYPES spread.
const painters={school:makeSchoolSurface,"builders-workshop":makeBuildersWorkshopSurface,farmhouse:makeFarmhouseSurface,'small-farmhouse':makeSmallFarmhouseSurface,granary:makeGranarySurface,'small-granary':makeGranarySurface,barn:makeBarnSurface,'water-mill':makeWatermillSurface,windmill:makeWindmillSurface,bakery:makeBakerySurface,malthouse:makeMalthouseSurface,'brew-house':makeBrewhouseSurface,
  ...Object.fromEntries(TRADE_TYPES.map(type=>[type,makeTradeSurface])),'salt-house':makeSaltHouseSurface,
  storehouse:makeStorehouseSurface,'small-storehouse':makeSmallStorehouseSurface,mason:makeMasonSurface,
  bloomery:makeBloomerySurface,'potters-workshop':makePottersSurface,blacksmith:makeBlacksmithSurface,tavern:makeTavernSurface,
  'trade-house':makeMarketHallSurface,'hunters-lodge':makeHuntersLodgeSurface,fishery:makeFisherySurface,
  ...Object.fromEntries(HARBOUR_TYPES.map(type=>[type,makeHarbourSurface]))};
const previewSensitive=type=>type==='water-mill'||type==='windmill';
// Open sites with no door of their own. Waterfront decks meet roads at their
// landward edge directly, so they get no gravel entrance path either.
const NO_PATH=new Set(['fish-pond','cow-pasture','sheep-pasture','horse-pasture',...HARBOUR_TYPES]);
// Diagonal sites sort by their front-most corner, not their bounding box.
const depth=site=>site.poly?Math.max(...site.poly.map(([u,v])=>u+v)):site.u1+site.v1;
// Wood smoke: a thin, soft column that leaves the chimney dark and sooty,
// thins and greys as it rises, and leans and wavers on the breeze. Each puff
// is a loose cluster of faint overlapping blobs rather than one solid ball.
const SMOKE_PUFFS=10,SMOKE_LOBES=[[0,0,1],[.55,-.25,.72],[-.45,-.4,.66],[.15,.5,.58]];
const mixColor=(a,b,t)=>{const ch=s=>Math.round(((a>>s)&255)+(((b>>s)&255)-((a>>s)&255))*t);return (ch(16)<<16)|(ch(8)<<8)|ch(0);};
function drawSmoke(ink,[x,y],seconds,phase){
  const breeze=.75+.25*Math.sin(seconds*.11+phase*9);
  for(let i=SMOKE_PUFFS-1;i>=0;i--){
    const p=(seconds*.16+phase+i/SMOKE_PUFFS)%1;
    const rise=p*24,lean=breeze*p**1.5*13+Math.sin(seconds*.7+i*2.3+phase*5)*p*1.8;
    const size=.45+p*3.4,fade=Math.min(1,p*7)*(1-p)**1.6;
    const color=mixColor(0x4a4641,0xc4c2ba,Math.min(1,p*1.7));
    const spin=i*1.9+p*1.3;
    for(const [ox,oy,scale] of SMOKE_LOBES){
      const c=Math.cos(spin),s=Math.sin(spin),dx=(ox*c-oy*s)*size,dy=(ox*s+oy*c)*size*.8;
      ink.circle(x+lean+dx,y-rise+dy,size*scale).fill({color,alpha:.2*fade*scale});
    }
  }
}
export function buildingLOD(zoom,previous=2){return 2-terrainDetailTier(zoom,2-previous);}
function drawEffects({active,wheel,light,ink,effects,phase},seconds){
  if(wheel&&effects.windSails){
    wheel.clear();
    paintSails(effects.windSails,seconds*.42+phase*6.28,0,
      (a,b,color,width)=>wheel.moveTo(...a).lineTo(...b).stroke({color,width}),
      (points,color)=>wheel.poly(points.flat()).fill({color}));
  }else if(wheel&&effects.millWheel){
    wheel.clear();
    paintMillWheel(effects.millWheel,seconds*1.1+phase,0,
      (a,b,color,width)=>wheel.moveTo(...a).lineTo(...b).stroke({color,width}),
      (points,color)=>wheel.poly(points.flat()).fill({color}));
  }else if(wheel){
    wheel.clear().circle(0,0,4.5).fill({color:0x5f4831}).stroke({color:0xb69a6a,width:.65});
    for(let i=0;i<8;i++){const angle=i*Math.PI/4+seconds*1.75,x=Math.cos(angle),y=Math.sin(angle);
      wheel.moveTo(0,0).lineTo(x*4.25,y*4.25).stroke({color:0xc4a16a,width:.52});
      wheel.moveTo(x*3.25,y*3.25).lineTo(x*4.75,y*4.75).stroke({color:0x8e6d45,width:1.1});}
    wheel.circle(0,0,.72).fill({color:0xdbc192});
  }
  ink.clear();
  if(effects.smoke)drawSmoke(ink,effects.smoke,seconds,phase);
  if(light){light.alpha=.82+Math.sin(seconds*13+phase*7)*.14;const [x,y]=effects.forge,spark=(seconds*.8+phase)%1;
    ink.circle(x+spark*1.7,y-spark*3.8,.3).fill({color:0xffc46e,alpha:(1-spark)*.8});}
  active.last=seconds;
}
export function createBuildingRenderer(pixi,world,manager,settlements){
  const selection=new pixi.Graphics(),layer=new pixi.Container({sortableChildren:true}),preview=new pixi.Container(),outline=new pixi.Graphics(),entranceMarker=new pixi.Graphics();
  preview.addChild(outline,entranceMarker);world.addChild(selection,layer,preview);
  const entries=new Map(),textures=new Map(),sites=settlements.sites.map((site,i)=>({site,key:i,bounds:sceneryBounds(site)}));
  const pasturePlans=new WeakMap();
  let ghost=null,ghostKey="",previousPlacement=null,dirty=true,currentLOD=2,roadRevision=pastureRoadRevision;
  manager.addEventListener("selection",()=>{dirty=true;});manager.addEventListener("footprintchange",()=>{dirty=true;});
  manager.addEventListener("appearancechange",()=>{dirty=true;});
  function gatePlan(rect){
    let plan=pasturePlans.get(rect);
    if(plan?.revision!==pastureRoadRevision){
      const gates=pastureGates({...rect,id:siteSeed(rect)});
      plan={revision:pastureRoadRevision,gates,key:gates.map(({edge,t})=>`${edge}:${t}`).join(',')};
      pasturePlans.set(rect,plan);
    }
    return plan;
  }
  function add(asset,parent){const {surface,texture}=asset,sprite=new pixi.Sprite(texture);
    sprite.position.set(surface.left,surface.top);sprite.width=surface.width;sprite.height=surface.height;parent.addChild(sprite);asset.users++;return sprite;}
  function cached(key,draw){let asset=textures.get(key);if(!asset){const surface=draw();asset={surface,texture:pixi.Texture.from(surface.canvas,true),users:0};}
    textures.delete(key);textures.set(key,asset);return asset;}
  function discard(sprite,asset){sprite.destroy();asset.users--;}
  function remove(entry){entry.asset.users--;if(entry.snow)entry.snow.asset.users--;entry.group.destroy({children:true});}
  function buildingAsset(site,lod,frozen,plan,previewing=false){
    const {type,rotation,waterEdge,waterDepth,stallCanopy,stallSeed}=site;
    const phase=constructionPhase(site);
    const diagonal=Boolean(site.poly);
    const [width,depthSpan]=buildingModelSize(site);
    const hovel=type.startsWith('hovel-');
    const church=isChurch(type);
    // Waterfront works paint their own construction stages (piles, part-laid
    // deck) and take no shrubs, which would otherwise land in the water.
    const harbour=isHarbourStructure(type);
    const seed=stallSeed??(seeded(type)?siteSeed(site):undefined);
    const greenery=isPasture(type)||harbour?null:plantingSeed(site)^((stallSeed??0)&31);
    // The preview and the placed hovel share one site-based appearance, so
    // what you see while rotating is exactly what gets built.
    const appearanceSeed=hovel?(site.appearanceSeed??hovelAppearance(siteSeed(site))):undefined;
    const local={type,rotation,waterEdge,u0:0,v0:0,u1:width,v1:depthSpan,appearanceSeed,stallCanopy,
      ...(harbour?{waterDepth,stage:phase}:{})};
    const variant=hovel?`${appearanceSeed.seed}/${appearanceSeed.variant}/${appearanceSeed.roof}/${appearanceSeed.wall}/${appearanceSeed.timber}/${appearanceSeed.detail}/v3`:seed??plan?.key??'';
    const paint=hovel?makeHovelSurface:church?makeChurchSurface:painters[type]??(plan?makePastureSurface:makeBuildingSurface);
    return cached([type,phase,rotation,waterEdge,waterDepth,local.u1,local.v1,lod,frozen,variant,greenery,stallCanopy,previewSensitive(type)&&previewing,diagonal?'diagonal':'','path'].join('/'),()=>
      // Diagonal sites paint the same model through a 45° ground frame.
      withGroundFrame(diagonal?DIAGONAL_FRAME:null,()=>{
        if(phase&&!harbour)return paintPlacedBuilding(makeConstructionSurface,local,frozen,lod,phase);
        const surface=paintPlacedBuilding(paint,local,frozen,lod,seed??plan?.gates,previewing);
        // Muddy gravel from the door to the footprint edge, ready to meet a road.
        if(!plan&&!NO_PATH.has(type))addEntrancePath(surface,local,siteSeed(site),frozen,lod);
        return greenery===null?surface:addBuildingGreenery(surface,local,greenery,frozen,lod);
      }));
  }
  function addEffects(group,effects,phase){
    if(!effects.smoke&&!effects.forge&&!effects.wheel)return null;
    const ink=new pixi.Graphics(),wheel=effects.wheel?new pixi.Graphics():null,light=effects.forge?new pixi.Graphics():null;
    if(wheel){
      wheel.position.set(...effects.wheel);
      if(effects.millWheel)wheel.scale.set(effects.millWheel.scale);
      else if(!effects.windSails){wheel.rotation=effects.wheelLean;wheel.scale.x=.74;}
      if(effects.wheelBehind)group.addChildAt(wheel,0);else group.addChild(wheel);
    }
    if(light){light.circle(...effects.forge,3.2).fill({color:0xf46931,alpha:.22});light.ellipse(...effects.forge,2.1,1.28).fill({color:0xff842c,alpha:.88});
      light.ellipse(...effects.forge,1,.64).fill({color:0xffdb8b});group.addChild(light);}
    group.addChild(ink);return {active:{last:-Infinity},wheel,light,ink,effects,phase};
  }
  function sync(site,snow,lod,sceneryKey){
    const scenery=sceneryKey!==undefined,phase=constructionPhase(site);
    const plan=!scenery&&isPasture(site.type)?gatePlan(site):undefined;
    const assetFor=frozen=>scenery?cached('town/'+[sceneryKey,lod,frozen].join('/'),()=>makeScenerySurface(site,frozen,lod)):buildingAsset(site,lod,frozen,plan);
    let entry=entries.get(site);
    if(entry?.lod!==lod||entry.phase!==phase||entry?.gateKey!==plan?.key||entry.stallCanopy!==site.stallCanopy){if(entry)remove(entry);const asset=assetFor(false),group=new pixi.Container();
      group.zIndex=scenery?(site.y+site.size*.58)/16*100:depth(site)*100;
      if(!scenery)group.position.set(...project(...buildingOrigin(site)));layer.addChild(group);
      entry={asset,group,phase,sprite:add(asset,group),lod,scenery,gateKey:plan?.key,stallCanopy:site.stallCanopy};entries.set(site,entry);}
    if(snow>0){if(!entry.snow){const asset=assetFor(true),sprite=add(asset,entry.group);
      if(entry.effect)entry.group.setChildIndex(sprite,entry.group.getChildIndex(entry.sprite)+1);entry.snow={asset,sprite};}
      entry.snow.sprite.alpha=snow;
    }else if(entry.snow){discard(entry.snow.sprite,entry.snow.asset);entry.snow=null;}
    if(!scenery&&lod===0&&entry.effect===undefined){entry.effect=addEffects(entry.group,entry.asset.surface.effects,(site.id*.618)%1);
      if(entry.effect)drawEffects(entry.effect,0);}
  }
  function drawFootprint(graphic,rect,color,fillAlpha,width){graphic.clear();if(!rect)return;
    graphic.poly(fieldCorners(rect).flat()).fill({color,alpha:fillAlpha}).stroke({color,width,alpha:.95});}
  function drawPreviewGrid(rect,color,zoom){if(!rect||zoom<1.5)return;
    if(rect.poly){
      // Diagonal cells: lines parallel to the two 45° sides, one grid step apart.
      const [p0,p1,,p3]=rect.poly,a=Math.round((p1[0]-p0[0])/PLACEMENT_CELL_SIZE),b=Math.round((p3[0]-p0[0])/PLACEMENT_CELL_SIZE);
      const along=[PLACEMENT_CELL_SIZE,-PLACEMENT_CELL_SIZE],across=[PLACEMENT_CELL_SIZE,PLACEMENT_CELL_SIZE];
      const at=(i,j)=>project(p0[0]+along[0]*i+across[0]*j,p0[1]+along[1]*i+across[1]*j);
      for(let i=1;i<a;i++)outline.moveTo(...at(i,0)).lineTo(...at(i,b));
      for(let j=1;j<b;j++)outline.moveTo(...at(0,j)).lineTo(...at(a,j));
    }else{
      for(let u=rect.u0+PLACEMENT_CELL_SIZE;u<rect.u1;u+=PLACEMENT_CELL_SIZE)outline.moveTo(...project(u,rect.v0)).lineTo(...project(u,rect.v1));
      for(let v=rect.v0+PLACEMENT_CELL_SIZE;v<rect.v1;v+=PLACEMENT_CELL_SIZE)outline.moveTo(...project(rect.u0,v)).lineTo(...project(rect.u1,v));
    }
    outline.stroke({color,width:1/zoom,alpha:.35});}
  // Berths on the selected (or previewed) waterfront: a short mooring bar
  // alongside each water edge, blue when free and amber when a ship holds it.
  function drawBerths(graphic,site,zoom){
    for(const berth of site?.berths??[]){
      const corners=site.poly??[[site.u0,site.v0],[site.u1,site.v0],[site.u1,site.v1],[site.u0,site.v1]];
      const a=corners[berth.edge],b=corners[(berth.edge+1)&3],[ou,ov]=berth.at,[mu,mv]=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      const shift=[ou-mu,ov-mv],color=berth.occupant?0xe0a33a:0x6fb7d6;
      graphic.moveTo(...project(a[0]+shift[0]*.6,a[1]+shift[1]*.6)).lineTo(...project(b[0]+shift[0]*.6,b[1]+shift[1]*.6))
        .stroke({color,width:3/zoom,alpha:.9});
    }
  }
  // Entrance marker: the door wall picked out in a bright band, with an arrow
  // on the ground outside it pointing in. Drawn above the ghost so walls and
  // roofs never hide it, and sized in map cells so it scales with the site.
  function drawEntrance(placement,zoom){
    entranceMarker.clear();
    const rect=placement?.rect,entrance=rect&&entranceSegment({...rect,...placement});
    if(!entrance)return;
    const {a,b,mid,out}=entrance,length=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
    const along=[(b[0]-a[0])/length,(b[1]-a[1])/length],cell=PLACEMENT_CELL_SIZE;
    const at=(o,s)=>project(mid[0]+out[0]*o*cell+along[0]*s*cell,mid[1]+out[1]*o*cell+along[1]*s*cell);
    const ink=placement.reason?0xffd0c8:0xfff1a8,edge=placement.reason?0xb4382d:0x2f2a1d;
    entranceMarker.moveTo(...project(...a)).lineTo(...project(...b)).stroke({color:edge,width:6/zoom,alpha:.85});
    entranceMarker.moveTo(...project(...a)).lineTo(...project(...b)).stroke({color:ink,width:3.2/zoom,alpha:1});
    // About half the original size: roughly 1.6 cells long and 1.1 cells across.
    const arrow=[at(.25,0),at(.9,-.55),at(.9,-.2),at(1.65,-.2),at(1.65,.2),at(.9,.2),at(.9,.55)];
    entranceMarker.poly(arrow.flat()).fill({color:ink,alpha:.95}).stroke({color:edge,width:1.1/zoom,alpha:.9});
    if(!placement.reason)drawBerths(entranceMarker,{...rect,berths:placement.berths},zoom);
  }
  return {
    changed(placement){const changed=dirty||previousPlacement!==placement||roadRevision!==pastureRoadRevision;dirty=false;previousPlacement=placement;roadRevision=pastureRoadRevision;return changed;},
    draw(camera,snow,placement){
      const lod=buildingLOD(camera.zoom,currentLOD);currentLOD=lod;
      const bounds=camera.bounds(),visible=new Set();
      for(const {site,key,bounds:area} of sites){if(!intersects(area,bounds))continue;visible.add(site);sync(site,snow,lod,key);}
      for(const building of manager.buildings){if(!intersects(placedArtBounds(building),bounds))continue;visible.add(building);sync(building,snow,lod);}
      for(const [site,entry] of entries){if(visible.has(site))continue;remove(entry);entries.delete(site);}
      const chosen=visible.has(manager.selected)?manager.selected:null;
      drawFootprint(selection,chosen,0xffd263,.15,2/camera.zoom);
      drawBerths(selection,chosen,camera.zoom);
      const frozen=snow>.60,rect=placement?.rect;
      const plan=rect&&isPasture(placement.type)?gatePlan(rect):undefined;
      const key=rect?[placement.type,placement.rotation,Boolean(rect.poly),placement.waterEdge,placement.waterDepth,lod,frozen,plan?.key,siteSeed(rect),isPasture(placement.type)?null:plantingSeed(rect),placement.stallCanopy,placement.stallSeed].join('/'):'';
      if(ghostKey!==key){if(ghost)discard(ghost.sprite,ghost.asset);ghostKey=key;ghost=null;
        if(rect){const asset=buildingAsset({...rect,...placement},lod,frozen,plan,true);ghost={asset,sprite:add(asset,preview)};
          preview.setChildIndex(entranceMarker,preview.children.length-1);}}
      if(ghost){const [x,y]=project(...buildingOrigin(rect)),{left,top}=ghost.asset.surface;
        ghost.sprite.position.set(x+left,y+top);ghost.sprite.alpha=.66;ghost.sprite.tint=placement.reason?0xff9e92:0xb3f0b3;}
      for(const [key,asset] of textures){if(textures.size<=192)break;if(asset.users>0)continue;textures.delete(key);asset.texture.destroy(true);}
      const color=placement?.reason?0xff7669:0xace182;
      drawFootprint(outline,rect,color,.32,2/camera.zoom);drawPreviewGrid(rect,color,camera.zoom);
      drawEntrance(placement,camera.zoom);return lod;
    },
    animate(now){if(!entries.size)return false;const seconds=now/1000;let updated=0;
      for(const {effect} of entries.values()){if(!effect||seconds-effect.active.last<1/30)continue;drawEffects(effect,seconds);if(++updated>=72)break;}
      return updated>0;},
    occludeMotion(context) {
      if (!entries.size) return;
      // Ambient animation uses a separate canvas above the map. Punch out the
      // same painted silhouettes as Pixi, including roofs above the footprint.
      context.save();
      context.globalCompositeOperation = "destination-out";
      for (const [site, {asset, snow, group}] of entries) {
        if (isPasture(site.type)) continue;
        const {surface} = snow?.sprite.alpha > .5 ? snow.asset : asset;
        context.drawImage(surface.canvas, group.x + surface.left, group.y + surface.top, surface.width, surface.height);
      }
      context.restore();
    },
    pick(x,y,u,v){const frontFirst=[...entries].sort(([,a],[,b])=>b.group.zIndex-a.group.zIndex||layer.getChildIndex(b.group)-layer.getChildIndex(a.group));
      for(const [site,{scenery,asset:{surface},group}] of frontFirst){const px=Math.floor((x-group.x-surface.left)*surface.canvas.width/surface.width),py=Math.floor((y-group.y-surface.top)*surface.canvas.height/surface.height);
        if(px<0||py<0||px>=surface.canvas.width||py>=surface.canvas.height)continue;
        if(surface.context.getImageData(px,py,1,1).data[3]>=175)return scenery?null:site;}
      const building=manager.buildingAt(u,v);return entries.has(building)?building:null;},
  };
}
