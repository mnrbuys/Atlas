// Track canvas contacts independently of PointerEvent.isPrimary. The remaining
// finger after a pinch may be secondary until every finger has lifted.
export function mapGesture() {
  const points=new Map();
  let travel=0, type;
  function pair() {
    const [a,b]=points.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  return {
    get active(){return points.size>0;},
    start(e){
      if(e.button!==0)return false;
      if(points.size){
        if(type!=="touch"||e.pointerType!==type)return false;
        travel=Infinity; // No contact in a multi-touch gesture can become a tap.
      }else{
        if(!e.isPrimary)return false;
        travel=0;
        type=e.pointerType;
      }
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      return true;
    },
    move(e,pan,pinch){
      const point=points.get(e.pointerId);
      if(!point)return;
      const before=points.size===2?pair():null;
      const dx=e.clientX-point.x,dy=e.clientY-point.y;
      point.x=e.clientX;
      point.y=e.clientY;
      if(before)pinch(before,pair());
      else if(points.size===1){
        travel+=Math.abs(dx)+Math.abs(dy);
        pan(dx,dy);
      }
    },
    end(e){
      const point=points.get(e.pointerId);
      if(!point)return null;
      points.delete(e.pointerId);
      return travel+Math.abs(e.clientX-point.x)+Math.abs(e.clientY-point.y)<5;
    },
    cancel(e){return points.delete(e.pointerId);}
  };
}

// Move the old midpoint to the centre, zoom, then pan it to the new midpoint.
// Reuse the camera's screen-to-ground projection at both scales.
export function pinchView(before,after,rect,span,limit,pan){
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const next=limit(span*before.d/after.d);
  pan(after.x-x+(x-before.x)*span/next,after.y-y+(y-before.y)*span/next,next);
  return next;
}
