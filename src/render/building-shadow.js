// Shared ground shadow, cast down and to the east to match the established
// building lighting. `ground` is the projected footprint quad (world units).
export function castShadow(c,ground,height){
  const xs=ground.map(p=>p[0]),ys=ground.map(p=>p[1]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const w=(x1-x0)*.64;
  if(!(w>0))return;
  c.save();
  c.translate((x0+x1)/2+height*.67,(y0+y1)/2+height*.24);c.rotate(.19);c.scale(w,w*.36);
  const g=c.createRadialGradient(0,0,.3,0,0,1);
  g.addColorStop(0,'#17211a86');g.addColorStop(.57,'#17211a59');g.addColorStop(1,'#17211a00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);
  c.restore();
}

// Paint a cast shadow beneath an already rendered surface.
export function addShadowBeneath(surface,ground,height){
  const {context:c,canvas,left,top,width,height:h}=surface;
  const sx=canvas.width/width,sy=canvas.height/h;
  c.save();
  try{
    c.setTransform(sx,0,0,sy,-left*sx,-top*sy);
    c.globalCompositeOperation='destination-over';
    castShadow(c,ground,height);
  }finally{c.restore();}
  return surface;
}
