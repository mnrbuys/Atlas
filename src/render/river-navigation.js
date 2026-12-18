import { navigationRoutes, classes } from "../world/river-navigation.js";
import { coordinates } from "../world/navigation-names.js";

function marker(ctx, x, y, size) {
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

function describe(route, reach, limit) {
  const type=classes[reach.tier];
  const size="Est. "+Math.round(reach.width)+" m wide · "+reach.depth.toFixed(1)+" m deep";
  return [
    reach.estuary ?? route.name,
    type.name+" · "+type.craft,
    reach.estuary ? "River mouth · "+size : size,
    limit ? "Upstream limit · "+coordinates(route.limit) : Math.round(route.km)+" km along "+route.name,
    ...(reach.barrier ? ["Historical estimate · "+reach.barrier] : []),
  ].join("\n");
}

export function makeRiverNavigation(map, terrain, renderer, camera) {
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
  for(const type of classes.slice(1).reverse()){
    const row=document.createElement("div");
    row.style.setProperty("--route",type.colour);
    row.textContent=type.craft;
    row.title="At least "+type.width+" m wide and "+type.depth+" m deep";
    document.getElementById("navigation-classes").append(row);
  }

  let routes, dirty=true, lastPointer, lastX, lastY, lastZoom;
  const segments=[], limits=[], lines=[];
  function load() {
    routes=navigationRoutes(terrain,renderer.waterways,renderer.riverNames);
    routes.sort((a,b)=>a.name.replace(/^River /,"").localeCompare(b.name.replace(/^River /,"")));
    for(const [i,route] of routes.entries()){
      select.add(new Option(route.name+" · "+Math.round(route.km)+" km",i));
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
  select.addEventListener("change",()=>{
    const route=routes[select.value];
    const end=route?.reaches.at(-1);
    summary.textContent=route ? [
      end.barrier && "Near "+end.barrier,
      coordinates(route.limit),
      classes[end.tier].craft+" · est. "+end.depth.toFixed(1)+" m deep",
    ].filter(Boolean).join("\n") : "";
    if(route)camera.flyTo(route.limit.x,route.limit.y,.07);
    if(camera.narrow && route)document.getElementById("biome-legend").open=false;
    dirty=true;
  });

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
    for(const {x,y,route} of limits){
      marker(ctx,x,y,route===routes[select.value]?11:Math.min(9,2.2+zoom*240));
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
      const distance=(mx-item.x)**2+(my-item.y)**2;
      if(distance<best){ best=distance; hit=item; }
    }
    if(!hit)return;
    tip.textContent=describe(hit.route,hit.reach,hit.limit);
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
