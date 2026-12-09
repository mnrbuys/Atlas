import { paintRoadSample, roadWidth } from "../render/roads.js";
import { drawIcon } from "./decoration.js";
import { MAP_HEIGHT, MAP_WIDTH, TERRAIN_FADE_END } from "../config.js";
import { clamp } from "../math.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { PLACEMENT_CELL_SIZE, project, snapPlacementCell, unproject } from "../world/grid.js";

export function bindRoadTool(map, camera, roads, {focus,onStart}) {
  const button=document.getElementById("road-toggle");
  const demolish=document.getElementById("road-demolish");
  const panel=document.getElementById("road-options");
  const surface=document.getElementById("road-surface");
  const style=document.getElementById("road-corners");
  const cornerOptions=document.getElementById("road-corner-options");
  const placement=document.getElementById("road-mode");
  const finish=document.getElementById("road-finish");
  const status=document.getElementById("road-status");
  const hammerStatus=document.getElementById("road-demolish-status");
  const canvas=document.createElement("canvas");
  canvas.className="road-preview";
  canvas.setAttribute("aria-hidden","true");
  map.appendChild(canvas);
  const ink=canvas.getContext("2d");
  let mode="", pis=[], pointer=null, point=null, preview=null, target=null, anchored=false, ratio=1, dirty=true;
  const tier=()=>Number(surface.querySelector("input:checked").value);
  const grid=()=>placement.value==="grid";
  const rounded=()=>!grid() && style.value==="curved";
  const plan=points=>roads.plan(points,tier(),rounded(),grid());
  const screen=pi=>camera.screenAt(...project(...pi));
  function tileAt(x,y) {
    const position=unproject(...camera.worldAt(x,y));
    if (!grid()) return position;
    const next=position.map(n=>snapPlacementCell(n+PLACEMENT_CELL_SIZE/2));
    const last=pis.at(-1);
    if (last) {
      const [u,v]=position.map((value,i)=>Math.abs(value-last[i]));
      const fixed=u>=v ? 1 : 0;
      next[fixed]=last[fixed];
    }
    return next;
  }
  const nearLast=(x,y)=>{
    if (!pis.length) return false;
    const [px,py]=screen(pis.at(-1));
    return Math.hypot(x-px,y-py)<=13;
  };

  for (const [value,entry] of Object.entries(ROAD_SURFACES)) {
    const label=document.createElement("label");
    const radio=document.createElement("input");
    radio.type="radio";
    radio.name="road-surface";
    radio.value=value;
    radio.checked=value==="1";
    const sample=document.createElement("canvas");
    sample.setAttribute("aria-hidden","true");
    paintRoadSample(sample,Number(value));
    const name=document.createElement("span");
    name.textContent=entry.label;
    label.append(radio,sample,name);
    surface.append(label);
  }
  for (const tool of [button,demolish]) drawIcon(tool.querySelector("canvas"));
  function syncCorners() {
    style.disabled=grid();
    cornerOptions.hidden=grid();
  }
  syncCorners();

  function setMode(next) {
    mode=next;
    pis=[];
    pointer=point=preview=target=null;
    anchored=false;
    dirty=true;
    panel.hidden=mode!=="road";
    hammerStatus.hidden=mode!=="demolish";
    button.setAttribute("aria-expanded",String(mode==="road"));
    demolish.setAttribute("aria-pressed",String(mode==="demolish"));
    map.classList.toggle("placing-road",mode==="road");
    map.classList.toggle("demolishing-road",mode==="demolish");
    finish.disabled=true;
    status.textContent="Click or tap to place the first PI.";
    hammerStatus.textContent="Click a road to remove the segment between PIs.";
    if (mode) {
      onStart();
      focus();
    }
  }

  function findSection(x,y) {
    return camera.zoom>=TERRAIN_FADE_END
      ? roads.pick(...camera.worldAt(x,y),Math.min(12,5/camera.zoom))
      : null;
  }

  function update(x,y,force=false) {
    if (mode==="demolish") {
      const next=findSection(x,y);
      if (next!==target) { target=next; dirty=true; }
      return;
    }
    if (mode!=="road") return;
    const next=tileAt(x,y);
    const near=nearLast(x,y);
    if (!force && point?.[0]===next[0] && point?.[1]===next[1] && anchored===near) return;
    point=next;
    anchored=near;
    if (camera.zoom<TERRAIN_FADE_END) {
      point=preview=null;
      status.textContent="Zoom in to place road points.";
    } else if (pis.length) {
      const route=anchored ? pis : [...pis,point];
      preview=route.length>=2 ? plan(route) : null;
      status.textContent=preview?.reason || (pis.length>1
        ? "Click to add a PI. Double-click near the last PI to build."
        : "Choose the next PI.");
    } else {
      status.textContent=roads.startReason(point) || "Click or tap to place the first PI.";
    }
    dirty=true;
  }

  function commit() {
    if (mode!=="road" || pis.length<2 || camera.zoom<TERRAIN_FADE_END) return;
    const result=roads.place(pis,tier(),rounded(),grid());
    if (result.reason) {
      preview=result;
      status.textContent=result.reason;
      dirty=true;
      return;
    }
    pis=[];
    preview=point=null;
    finish.disabled=true;
    dirty=true;
    status.textContent="Road built. Click to start another.";
  }

  button.addEventListener("click",()=>setMode(mode==="road" ? "" : "road"));
  demolish.addEventListener("click",()=>setMode(mode==="demolish" ? "" : "demolish"));
  finish.addEventListener("click",commit);
  const replan=()=>{
    if (pointer) update(...pointer,true);
    else if (pis.length>=2) {
      preview=plan(pis);
      dirty=true;
    }
  };
  surface.addEventListener("change",replan);
  style.addEventListener("change",replan);
  placement.addEventListener("change",()=>{ syncCorners(); replan(); });
  map.addEventListener("pointermove",event=>{
    if (!mode || !event.isPrimary) return;
    pointer=[event.clientX,event.clientY];
    if (mode==="road") dirty=true;
    update(...pointer);
  });
  map.addEventListener("pointerleave",()=>{
    if (!mode) return;
    pointer=point=target=null;
    preview=pis.length>=2 ? plan(pis) : null;
    dirty=true;
  });
  map.addEventListener("contextmenu",event=>{
    if (!mode) return;
    event.preventDefault();
    if (mode==="demolish") { setMode(""); return; }
    pis.pop();
    point=null;
    finish.disabled=pis.length<2;
    preview=pis.length>=2 ? plan(pis) : null;
    status.textContent=pis.length ? "Last PI removed. Click to add another." : "Click or tap to place the first PI.";
    dirty=true;
  });
  map.addEventListener("dblclick",event=>{
    if (mode!=="road" || !nearLast(event.clientX,event.clientY)) return;
    event.preventDefault();
    commit();
  });
  window.addEventListener("keydown",event=>{
    if (!mode || event.key!=="Escape") return;
    const focusButton=mode==="road" ? button : demolish;
    setMode("");
    focusButton.focus();
  });

  function trace(points,color,width) {
    if (!points || points.length<2) return;
    ink.beginPath();
    ink.moveTo(...camera.screenAt(...points[0]));
    for (const p of points.slice(1)) ink.lineTo(...camera.screenAt(...p));
    ink.lineWidth=width;
    ink.strokeStyle=color;
    ink.lineCap="round";
    ink.stroke();
  }

  function guide() {
    const focus=pointer ? unproject(...camera.worldAt(...pointer)) : pis.at(-1);
    if (!focus) return;
    const [u,v]=focus.map(snapPlacementCell);
    const step=PLACEMENT_CELL_SIZE;
    const west=Math.max(0,u-4*step), east=Math.min(MAP_WIDTH,u+5*step);
    const north=Math.max(0,v-4*step), south=Math.min(MAP_HEIGHT,v+5*step);
    if (east<=west || south<=north) return;
    ink.beginPath();
    for (let col=west;col<=east;col+=step) {
      ink.moveTo(...screen([col,north]));
      ink.lineTo(...screen([col,south]));
    }
    for (let row=north;row<=south;row+=step) {
      ink.moveTo(...screen([west,row]));
      ink.lineTo(...screen([east,row]));
    }
    ink.lineWidth=.8;
    ink.strokeStyle="#f6ecc966";
    ink.stroke();
  }

  function drawAlignment(color) {
    if (!preview?.points || preview.points.length<2) return;
    const segments=preview.prepared?.segments;
    ink.save();
    const [a,b,c,d]=camera.projection;
    const [x,y]=camera.screenAt(0,0);
    ink.transform(a*camera.zoom,b*camera.zoom,c*camera.zoom,d*camera.zoom,x,y);
    if (segments) {
      ink.beginPath();
      for (const {corners} of preview.cells) {
        ink.moveTo(...corners[0]);
        for (const corner of corners.slice(1)) ink.lineTo(...corner);
        ink.closePath();
      }
      ink.fillStyle=color+"35";
      ink.fill();
    }

    // Use the renderer's world widths under the same camera transform as the map.
    ink.strokeStyle=color+"88";
    ink.lineCap="round";
    const width=roadWidth(tier());
    ink.lineWidth=width;
    ink.beginPath();
    if (segments) {
      for (const {p,q,clearance} of segments) {
        if (clearance!==undefined) continue;
        ink.moveTo(...p);
        ink.lineTo(...q);
      }
    } else {
      ink.moveTo(...preview.points[0]);
      for (const point of preview.points.slice(1)) ink.lineTo(...point);
    }
    ink.stroke();
    for (const {p,q,clearance,lift=0} of segments ?? []) {
      if (clearance===undefined) continue;
      ink.beginPath();
      ink.moveTo(p[0],p[1]-lift);
      ink.lineTo(q[0],q[1]-lift);
      ink.lineWidth=2*clearance;
      ink.stroke();
    }
    ink.restore();
    trace(preview.points,color,1.1);
  }

  return {
    cancel() { if (mode) setMode(""); },

    placeAt(x,y) {
      if (!mode) return false;
      if (mode==="demolish") {
        const section=findSection(x,y);
        if (roads.demolish(section)) {
          target=null;
          dirty=true;
          hammerStatus.textContent="Road segment removed.";
        } else hammerStatus.textContent="Click a road to remove the segment between PIs.";
        return true;
      }
      pointer=[x,y];
      update(x,y,true);
      if (!point || nearLast(x,y)) return true;
      const reason=roads.startReason(point);
      if (reason) {
        status.textContent=reason;
        return true;
      }
      pis.push(point);
      finish.disabled=pis.length<2;
      status.textContent=preview?.reason || (pis.length>1
        ? "Double-click near the last PI to build, or add another PI."
        : "Choose the next PI.");
      dirty=true;
      return true;
    },

    resize(width,height) {
      ratio=Math.min(2,window.devicePixelRatio||1);
      canvas.width=Math.ceil(width*ratio);
      canvas.height=Math.ceil(height*ratio);
      dirty=true;
    },

    draw(moved) {
      if (mode && moved && pointer) update(...pointer,true);
      if (!dirty && !(mode && moved)) return;
      dirty=false;
      ink.setTransform(ratio,0,0,ratio,0,0);
      ink.clearRect(0,0,canvas.width/ratio,canvas.height/ratio);
      if (!mode || camera.zoom<TERRAIN_FADE_END) return;
      if (mode==="demolish") {
        if (target) trace(target.points,"#ffa091a8",clamp(7*camera.zoom,4,26));
        return;
      }
      const color=preview?.reason || (!pis.length && point && roads.startReason(point)) ? "#ffa091" : "#c4e69a";
      guide();
      drawAlignment(color);
      for (const anchor of [...pis,point]) {
        if (!anchor) continue;
        const [x,y]=screen(anchor);
        ink.beginPath();
        ink.arc(x,y,anchor===point && !pis.includes(anchor) ? 3 : 4.5,0,2*Math.PI);
        ink.fillStyle="#283524";
        ink.fill();
        ink.strokeStyle=color;
        ink.lineWidth=1.4;
        ink.stroke();
      }
    },
  };
}
