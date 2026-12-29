import {hasInterior} from "./architecture.js";

// Only the current inspection owns a cutaway. A deliberate close restores
// the original framing, while navigating elsewhere keeps the new camera.
export function bindCutaway(button,renderer,link){
  let site=null,previous=null;
  function update(next){
    if(site!==next&&previous)close(false);
    site=next;
    button.hidden=!site||!!site.construction||!hasInterior(site.type);
    if(link)link.href="buildings.html"+(previous?"?inside=1":"")+(site?"#"+site.type:"");
    button.textContent=previous?"Replace roof":"Look inside";
    button.setAttribute("aria-pressed",String(!!previous));
  }
  function close(restore){
    renderer.setInterior(null);
    if(restore)renderer.restoreView(previous);
    previous=null;
  }
  button.onclick=()=>{
    if(!site||button.hidden)return;
    if(previous)close(true);
    else{
      previous=renderer.getView();
      renderer.setInterior(site);
      renderer.jump((site.u0+site.u1)/2,(site.v0+site.v1)/2,.56,false);
    }
    update(site);
  };
  return {
    update,
    view(span){
      if(previous&&span>2.5){close(false);update(site);}
    }
  };
}
