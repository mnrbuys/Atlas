import { lakeOverlay } from "./navigation-lakes.js";
import { classes } from "../world/river-navigation.js";
import { coordinates } from "../world/navigation-names.js";

function marker(ctx, x, y, size, rapids) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(size/9,size/9);
  ctx.beginPath();
  ctx.arc(0,0,9,0,Math.PI*2);
  ctx.fillStyle="#fff2cf";
  ctx.fill();
  ctx.strokeStyle="#142e52";
  ctx.lineWidth=1.5;
  ctx.stroke();
  ctx.beginPath();
  if(size<5){
    ctx.arc(0,0,3.5,0,Math.PI*2);
    ctx.fillStyle=ctx.strokeStyle;
    ctx.fill();
  } else if(rapids){
    ctx.strokeStyle="#146373";
    ctx.lineWidth=1.6;
    ctx.lineCap="round";
    for(const h of [-3,0.5,4]){
      ctx.moveTo(-5,h);
      ctx.bezierCurveTo(-2,h-4,2,h+3,5,h-1);
    }
    ctx.stroke();
  } else {
    ctx.arc(0,-4,1.6,0,Math.PI*2);
    ctx.moveTo(0,-2.4); ctx.lineTo(0,5.5);
    ctx.moveTo(-3,-1); ctx.lineTo(3,-1);
    ctx.moveTo(-5,1); ctx.quadraticCurveTo(-4,5,0,5.5);
    ctx.quadraticCurveTo(4,5,5,1);
    ctx.stroke();
  }
  ctx.restore();
}

function stopReason(reach) {
  if (reach.blockedGrade == null) return reach.stop;
  const max=classes[1].maxGrade;
  const grade=reach.blockedGrade.toFixed(2);
  // Avoid displaying a rounded reading equal to the limit as a failure.
  return Number(grade)>max ? "Next stretch · "+grade+" m/km (max "+max+")"
    : "Next stretch · just over "+max+" m/km";
}

function describe(route, reach, limit) {
  const type=classes[reach.tier];
  const size="Est. "+Math.round(reach.width)+" m wide · "+reach.depth.toFixed(1)+" m deep";
  return [
    reach.estuary ?? (reach.basin ? "Lake · "+route.name : route.name),
    type.name+" · "+type.craft,
    reach.estuary ? "River mouth · "+size : size,
    ...(reach.estuary ? [] : [(limit ? "Last passable gradient · " : "Gradient · ")+reach.grade.toFixed(2)+" m/km"]),
    ...(limit ? ["Upstream limit · "+coordinates(route.limit),stopReason(reach)]
      : ["Range · "+route.limits[reach.tier].km.toFixed(1)+" km along "+route.name]),
  ].join("\n");
}

export function makeRiverNavigation(map, renderer, camera) {
  const toggle=document.getElementById("navigation-toggle");
  const key=document.getElementById("navigation-key");
  const select=document.getElementById("navigation-river");
  const summary=document.getElementById("navigation-summary");
  const canvas=document.createElement("canvas");
  canvas.className="river-navigation";
  canvas.hidden=true;
  map.append(canvas);
  const tip=document.createElement("div");
  tip.className="navigation-tip";
  tip.hidden=true;
  document.body.append(tip);
  const ranges=[];
  for(let tier=3;tier>=1;tier--){
    const type=classes[tier];
    const row=document.createElement("div");
    row.style.setProperty("--route",type.colour);
    row.textContent=type.craft;
    row.title="At least "+type.width+" m wide and "+type.depth+" m deep, up to "+type.maxGrade+" m/km";
    const range=document.createElement("button");
    range.type="button";
    range.hidden=true;
    range.addEventListener("click",()=>focusLimit(tier));
    row.append(range);
    ranges[tier]=range;
    document.getElementById("navigation-classes").append(row);
  }

  let routes, lakes, dirty=true, lastPointer, lastX, lastY, lastZoom;
  const segments=[], limits=[], lines=[];
  function load() {
    routes=renderer.navigationRoutes.slice();
    lakes=lakeOverlay(routes,renderer.waterways);
    routes.sort((a,b)=>a.name.replace(/^River /,"").localeCompare(b.name.replace(/^River /,"")));
    // Keep the named rivers together as more minor channels qualify.
    const named=document.createElement("optgroup");
    const channels=document.createElement("optgroup");
    named.label="Named rivers";
    channels.label="Channels by location";
    select.append(named,channels);
    for(const [i,route] of routes.entries()){
      const group=route.name.startsWith("Channel at ") ? channels : named;
      group.append(new Option(route.name+" · "+route.km.toFixed(1)+" km",i));
      const reaches=route.approach ? [route.approach,...route.reaches] : route.reaches;
      lines.push({route,reaches});
      for(const reach of reaches){
        const xs=reach.points.map(p=>p.x), ys=reach.points.map(p=>p.y);
        reach.bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
      }
    }
  }
  toggle.checked=false;
  toggle.addEventListener("change",()=>{
    if(toggle.checked && !routes)load();
    key.hidden=canvas.hidden=!toggle.checked;
    tip.hidden=true;
    dirty=true;
  });
  let selectedTier=1;
  function focusLimit(tier){
    const route=routes[select.value];
    const limit=route?.limits[tier];
    selectedTier=tier;
    for(let i=1;i<classes.length;i++){
      const range=ranges[i], entry=route?.limits[i];
      range.hidden=!route;
      range.disabled=!entry;
      range.textContent=entry ? entry.km.toFixed(1)+" km" : "—";
      range.title=entry ? "Jump to limit for "+classes[i].craft.toLowerCase() : "No passage";
      range.setAttribute("aria-label",classes[i].craft+" · "+(entry?range.textContent:"No passage"));
      range.setAttribute("aria-pressed",String(!!entry && i===tier));
    }
    summary.textContent="";
    if(limit){
      const end=route.reaches.at(-1);
      const reason=limit.point===route.limit ? stopReason(end) :
        limit.reach.restriction ?? "Smaller craft continue upstream";
      summary.textContent=coordinates(limit.point)+"\n"+reason;
      // Short final stretches can be only a few pixels at regional scale.
      const next=route.limits[tier+1];
      const zoom=limit.reach.rapidIndex!=null ? .55 : next && limit.km>next.km && limit.km-next.km<3 ? .15 : .07;
      camera.flyTo(limit.point.x,limit.point.y,zoom);
      if(camera.narrow)document.getElementById("biome-legend").open=false;
    }
    dirty=true;
  }
  select.addEventListener("change",()=>focusLimit(1));

  function paint(){
    const {width,height,zoom}=camera;
    const ratio=Math.min(2,window.devicePixelRatio || 1);
    if(canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)){
      canvas.width=Math.round(width*ratio);
      canvas.height=Math.round(height*ratio);
    }
    const ctx=canvas.getContext("2d");
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    lakes.draw(ctx,camera);
    ctx.lineCap=ctx.lineJoin="round";
    const paths=classes.map(()=>new Path2D());
    const [left,top,right,bottom]=camera.bounds();
    segments.length=limits.length=0;
    for(const {route,reaches} of lines){
      for(const reach of reaches){
        const [l,t,r,b]=reach.bounds;
        if(r<left || b<top || l>right || t>bottom)continue;
        const path=paths[reach.tier];
        const pts=reach.points;
        let [x,y]=camera.screenAt(pts[0].x,pts[0].y);
        path.moveTo(x,y);
        for(let i=1;i<pts.length;i++){
          if(zoom<.015 && !reach.estuary && i<pts.length-1)continue;
          const [u,v]=camera.screenAt(pts[i].x,pts[i].y);
          path.lineTo(u,v);
          segments.push({x,y,dx:u-x,dy:v-y,route,reach});
          x=u; y=v;
        }
      }
      const [x,y]=camera.screenAt(route.limit.x,route.limit.y);
      if(x<-12 || x>width+12 || y<-12 || y>height+12)continue;
      limits.push({x,y,route,reach:route.reaches.at(-1),limit:true});
    }
    for(const outline of [true,false])for(let i=1;i<paths.length;i++){
      ctx.strokeStyle=outline?"#fff5dbe8":classes[i].colour;
      ctx.lineWidth=(1+i)*Math.min(1.4,.55+zoom*20)+(outline?1.8:0);
      ctx.stroke(paths[i]);
    }
    for(const item of limits){
      const {x,y,route,reach}=item;
      const selected=route===routes[select.value] && route.limits[selectedTier].point===route.limit;
      const size=selected?11:Math.min(9,2.2+zoom*240);
      // Place the anchor just beyond the last segment. A centred badge
      // can conceal the entire shallow reach on a short river.
      if(zoom>=.02){
        const last=reach.points.at(-1);
        const [u,v]=camera.screenAt(last.x,last.y);
        const scale=(size+6)/(Math.hypot(x-u,y-v)||1);
        // Leave the whitewater upstream of the limit unobscured.
        const rapid=reach.rapidIndex!=null;
        item.anchorX=x+(rapid ? v-y : x-u)*scale;
        item.anchorY=y+(rapid ? x-u : y-v)*scale;
        ctx.beginPath();
        ctx.moveTo(x,y);
        ctx.lineTo(item.anchorX,item.anchorY);
        ctx.strokeStyle="#142e52";
        ctx.lineWidth=1.5;
        ctx.stroke();
      }
      marker(ctx,item.anchorX??x,item.anchorY??y,size,reach.rapidIndex!=null);
    }
    const route=routes[select.value];
    const point=route?.limits[selectedTier].point;
    if(point && point!==route.limit){
      const [x,y]=camera.screenAt(point.x,point.y);
      limits.push({x,y,route,reach:route.limits[selectedTier].reach});
      ctx.beginPath();
      ctx.arc(x,y,6,0,2*Math.PI);
      ctx.fillStyle=classes[selectedTier].colour;
      ctx.fill();
      ctx.lineWidth=2;
      ctx.strokeStyle="#fff2cf";
      ctx.stroke();
    }
  }

  function hover(pointer){
    tip.hidden=true;
    if(!pointer)return;
    const [mx,my]=pointer;
    let hit, best=64;
    for(const item of segments){
      const {x,y,dx,dy}=item;
      const t=Math.max(0,Math.min(1,((mx-x)*dx+(my-y)*dy)/(dx*dx+dy*dy||1)));
      const distance=(mx-x-t*dx)**2+(my-y-t*dy)**2;
      if(distance<best){ best=distance; hit=item; }
    }
    best=Math.min(100,(3+camera.zoom*240)**2);
    for(const item of limits){
      const tipDistance=(mx-item.x)**2+(my-item.y)**2;
      const distance=item.anchorX===undefined ? tipDistance :
        Math.min((mx-item.anchorX)**2+(my-item.anchorY)**2,tipDistance<=16?tipDistance:Infinity);
      if(distance<=best){ best=distance; hit=item; }
    }
    const lake=hit?.limit ? null : lakes.describe(camera,pointer);
    if(!hit && !lake)return;
    tip.textContent=lake ?? describe(hit.route,hit.reach,hit.limit);
    tip.hidden=false;
    tip.style.left=Math.max(6,Math.min(mx+15,camera.width-tip.offsetWidth-8))+"px";
    tip.style.top=(my+tip.offsetHeight+24>camera.height?my-tip.offsetHeight-12:my+12)+"px";
  }

  return {
    resize(){ dirty=true; },
    draw(pointer){
      if(!toggle.checked || !routes)return;
      // Loading a save can snap the camera without a movement frame.
      const moved=lastX!==camera.x || lastY!==camera.y || lastZoom!==camera.zoom;
      lastX=camera.x;
      lastY=camera.y;
      lastZoom=camera.zoom;
      if(moved || dirty)paint();
      if(moved || dirty || pointer!==lastPointer)hover(pointer);
      lastPointer=pointer;
      dirty=false;
    },
  };
}
