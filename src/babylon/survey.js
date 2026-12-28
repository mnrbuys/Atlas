import {deliveries,loadLabel,remainingPath} from "./logistics.js";
import {MAP_WIDTH,MAP_HEIGHT,BIOME_PALETTES,TERRAIN_TILE_SPAN,TERRAIN_WIDTH,TERRAIN_HEIGHT,TILE_HEIGHT} from "../config.js";
import {riverHalfWidth} from "../world/channel-width.js";
import {sampleAt,heightAt} from "./terrain-data.js";
import {fieldPoly} from "../systems/field-shape.js";

const el=id=>document.getElementById(id);
const green="#87e8ae",gold="#ffcf67",red="#ff8878",blue="#8dcfff";
const layers={
  deliveries:[[blue,"Collecting"],[gold,"Loaded"],[red,"Blocked"]],
  soil:[[green,"70–100%"],[gold,"40–69%"],[red,"Below 40%"]],
  stock:[[gold,"Goods ready"],[blue,"Inputs only"]],
  owner:[[green,"Home hamlet"],[blue,"Historic"],[gold,"Other sites"]],
  access:[[green,"Walk from square"],[red,"No route"]]
};
export function markFor(layer,b,v,world){
  const field=!b.type;
  if(layer==="soil"&&field&&!b.pastureType&&Number.isFinite(b.fertility)){
    return [b.fertility>=70?green:b.fertility>=40?gold:red,Math.floor(b.fertility)+"%"];
  }
  if(layer==="owner"){
    if(b.npcTown)return [blue,typeof b.npcTown==="string"?b.npcTown:"Historic"];
    const owner=field||b.construction?world.population?.near((b.u0+b.u1)/2,(b.v0+b.v1)/2):world.population?.forSite(b);
    return [owner&&owner===v?green:gold,owner?.name??"Unassigned"];
  }
  if(field||b.npcTown||b.construction)return;
  if(layer==="stock"){
    for(const bin of ["output","input"]){
      const items=Object.entries(b.inventory?.[bin]??{}).filter(([,n])=>n>0);
      if(items.length)return [bin==="output"?gold:blue,items.map(([name,n])=>Math.floor(n)+" "+name).join(" · ")];
    }
  }
  if(layer==="access"&&v?.sites.includes(b)&&world.fields.path){
    const reachable=world.fields.path([v.u,v.v],b).length>0;
    return reachable?[green,"Reachable"]:[red,"No route"];
  }
}

// Match the orthographic camera's axes and relief, in CSS pixels.
export function projection(view,w,h,ground){
  const {u,v,flat,bearing,halfHeight}=view,angle=flat?-Math.PI/2:bearing;
  const x=Math.cos(angle),z=Math.sin(angle),tilt=flat?.015:.93,scale=h/(2*halfHeight),base=ground(u,v);
  return (a,b)=>[
    w/2+scale*(-z*(a-u)-x*(b-v)),
    h/2+scale*(Math.cos(tilt)*(x*(a-u)-z*(b-v))-Math.sin(tilt)*(ground(a,b)-base))
  ];
}

export function bindSurvey(world,session,renderer){
  const {terrain,buildings,fields,towns}=world,mini=el("minimap"),layer=el("layer"),canvas=el("survey-layer");
  const ctx=mini.getContext("2d"),screen=canvas.getContext("2d");
  const w=mini.width,h=mini.height,base=document.createElement("canvas");
  base.width=w/2;base.height=h/2;
  let national=false,frame,previous="",pending=false;
  function go(u,v){
    const view=renderer.getView();
    renderer.restoreView({...view,u:Math.max(0,Math.min(MAP_WIDTH,u)),v:Math.max(0,Math.min(MAP_HEIGHT,v)),halfHeight:national?Math.min(12,view.halfHeight):view.halfHeight});
  }
  mini.onclick=e=>{
    if(!frame)return;
    const r=mini.getBoundingClientRect();
    go(frame.u+((e.clientX-r.left)/r.width-.5)*w*frame.step,frame.v+((e.clientY-r.top)/r.height-.5)*h*frame.step);
  };
  mini.onkeydown=e=>{
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!dir||!frame)return;
    e.preventDefault();const view=renderer.getView();
    go(view.u+dir[0]*frame.step*30,view.v+dir[1]*frame.step*30);
  };
  for(const id of ["region","island"])el(id).onclick=()=>{
    national=id==="island";
    for(const other of ["region","island"])el(other).setAttribute("aria-pressed",String(other===id));
    draw();
  };
  layer.onchange=()=>{
    const key=el("layer-key");key.replaceChildren();
    for(const [color,label] of layers[layer.value]??[]){
      const entry=document.createElement("span");entry.style.color=color;entry.textContent="● "+label;key.append(entry);
    }
    draw();
  };
  function map(view,village){
    const step=national?MAP_HEIGHT*1.05/h:Math.max(9,view.halfHeight*3)/h;
    const u=national?MAP_WIDTH/2:view.u,v=national?MAP_HEIGHT/2:view.v;
    frame={u,v,step};
    const key=[u,v,step].join();
    if(key!==previous){
      const c=base.getContext("2d"),data=c.createImageData(base.width,base.height);
      for(let y=0;y<base.height;y++)for(let x=0;x<base.width;x++){
        const a=u+(2*x+1-w/2)*step,b=v+(2*y+1-h/2)*step,i=sampleAt(terrain,a,b);
        const water=a<0||b<0||a>=MAP_WIDTH||b>=MAP_HEIGHT||!terrain.land[i]||terrain.lake[i]||terrain.estuary[i]||(step>=.25&&terrain.channel[i]);
        const rgb=water?[44,88,99]:BIOME_PALETTES[terrain.biome[i]].color;
        const k=(y*base.width+x)*4;
        data.data[k]=rgb[0];data.data[k+1]=rgb[1];data.data[k+2]=rgb[2];data.data[k+3]=255;
      }
      c.putImageData(data,0,0);
      // At local scale use actual channel curves instead of flooding entire cells.
      if(step<.25){
        const span=TERRAIN_TILE_SPAN;
        const startX=Math.max(0,Math.floor((u-w*step/2)/span)-2),endX=Math.min(TERRAIN_WIDTH,(u+w*step/2)/span+2);
        const startY=Math.max(0,Math.floor((v-h*step/2)/span)-2),endY=Math.min(TERRAIN_HEIGHT,(v+h*step/2)/span+2);
        c.strokeStyle="#2c5863";c.lineCap="round";
        for(let row=startY;row<endY;row++)for(let col=startX;col<endX;col++){
          const i=row*TERRAIN_WIDTH+col;
          if(!terrain.channel[i]||terrain.downstream[i]<0)continue;
          const [a,b,d,e]=terrain.channelCurve(i).map(([x,y])=>[w/4+(x-u)/(2*step),h/4+(y-v)/(2*step)]);
          c.lineWidth=Math.max(1,riverHalfWidth(terrain.flow[i])*span/TILE_HEIGHT/step);
          c.beginPath();c.moveTo(...a);c.bezierCurveTo(...b,...d,...e);c.stroke();
        }
      }
      previous=key;
    }
    ctx.drawImage(base,0,0,w,h);
    const x=a=>w/2+(a-u)/step,y=b=>h/2+(b-v)/step;
    ctx.fillStyle="#eee2b7";
    for(const t of towns)ctx.fillRect(x(t.u)-2,y(t.v)-2,4,4);
    if(step<.5)for(const site of buildings.buildings){
      if(Math.abs(site.u0-u)>w*step/2+2||Math.abs(site.v0-v)>h*step/2+2)continue;
      ctx.fillStyle=site.npcTown?"#ede1bc":"#482e19";
      ctx.fillRect(x(site.u0),y(site.v0),Math.max(2,(site.u1-site.u0)/step),Math.max(2,(site.v1-site.v0)/step));
    }
    if(village){ctx.fillStyle=gold;ctx.beginPath();ctx.arc(x(village.u),y(village.v),7,0,2*Math.PI);ctx.fill();}
    ctx.save();ctx.translate(x(view.u),y(view.v));ctx.rotate(view.flat?0:-view.bearing-Math.PI/2);
    const dx=Math.max(5,view.halfHeight/step*innerWidth/innerHeight),dy=Math.max(5,view.halfHeight/step/(view.flat?1:Math.cos(.93)));
    ctx.strokeStyle="#102721";ctx.lineWidth=5;ctx.strokeRect(-dx,-dy,2*dx,2*dy);
    ctx.strokeStyle="white";ctx.lineWidth=2;ctx.strokeRect(-dx,-dy,2*dx,2*dy);ctx.restore();
    ctx.fillStyle="#102721";ctx.fillRect(8,8,36,36);ctx.fillStyle="white";ctx.font="bold 22px serif";ctx.fillText("N",17,34);
  }
  function paint(){
    pending=false;
    const view=renderer.getView(),v=session.village??world.population?.villages[0];
    if(el("survey").open)map(view,v);
    canvas.hidden=!layer.value;
    if(canvas.hidden)el("layer-empty").hidden=true;
    if(canvas.hidden)return;
    const width=innerWidth,height=innerHeight;
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    screen.clearRect(0,0,width,height);
    const project=projection(view,width,height,(a,b)=>heightAt(terrain,a,b));
    const radius=view.halfHeight*(width/height+2),labels=[];
    let count=0;
    function plot(b){
      if(b.u1<view.u-radius||b.u0>view.u+radius||b.v1<view.v-radius||b.v0>view.v+radius)return;
      const mark=markFor(layer.value,b,v,world);if(!mark)return;
      const [color,text]=mark,[x,y]=project((b.u0+b.u1)/2,(b.v0+b.v1)/2);
      if(x>=0&&x<width&&y>=0&&y<height)count++;
      if(view.halfHeight>45){screen.fillStyle=color;screen.fillRect(x-2,y-2,4,4);return;}
      screen.beginPath();
      for(const point of fieldPoly(b))screen.lineTo(...project(...point));
      screen.closePath();screen.fillStyle=color+"66";screen.fill();
      screen.strokeStyle=color;screen.lineWidth=2;screen.stroke();
      if(view.halfHeight<10&&x>0&&x<width&&y>0&&y<height)labels.push([x,y,text,color]);
    }
    if(layer.value==="deliveries"){
      screen.save();screen.lineCap="round";screen.lineJoin="round";
      for(const job of deliveries(v)){
        const path=remainingPath(job.task);
        if(!path.length)continue;
        const color=job.task.blocked?red:job.loaded?gold:blue;
        const [x,y]=project(...path[0]);
        if(x>=0&&x<width&&y>=0&&y<height)count++;
        if(view.halfHeight<35&&!job.task.blocked){
          screen.beginPath();screen.moveTo(x,y);
          for(let i=1;i<path.length;i++)screen.lineTo(...project(...path[i]));
          screen.strokeStyle="#102721cc";screen.lineWidth=5;screen.stroke();
          screen.strokeStyle=color;screen.lineWidth=2;screen.stroke();
        }
        screen.beginPath();screen.arc(x,y,5,0,2*Math.PI);
        screen.fillStyle=color;screen.fill();screen.strokeStyle="#102721";screen.lineWidth=2;screen.stroke();
        if(view.halfHeight<10&&x>0&&x<width&&y>0&&y<height)
          labels.push([x,y-24,job.phase+" "+loadLabel(job),color]);
      }
      screen.restore();
    }else if(layer.value!=="soil")buildings.buildings.forEach(plot);
    if(["soil","owner"].includes(layer.value))fields.fields.forEach(plot);
    const empty=el("layer-empty");
    empty.hidden=Boolean(count);
    if(!count)empty.textContent=({deliveries:v?"No active deliveries in view.":"Delivery routes appear after you found a hamlet.",soil:"No arable fields in view.",stock:"No stored goods in view.",owner:"No sites in view.",access:v?"No completed home buildings in view.":"Found a hamlet to check routes."})[layer.value];
    screen.font="600 12px system-ui";screen.textAlign="center";
    const placed=[];
    for(const [x,y,text,color] of labels){
      const size=screen.measureText(text).width/2+6;
      if(placed.some(([a,b,r])=>Math.abs(x-a)<r+size&&Math.abs(y-b)<23))continue;
      placed.push([x,y,size]);screen.fillStyle="#12221eee";screen.fillRect(x-size,y-11,size*2,22);
      screen.fillStyle=color;screen.fillText(text,x,y+4);
    }
  }
  function draw(){if(!pending){pending=true;requestAnimationFrame(paint);}}
  el("survey").ontoggle=draw;
  draw();
  return {draw,refresh(){if(layer.value||el("survey").open)draw();}};
}
