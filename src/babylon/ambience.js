import { clamp } from "../math.js";
import { project } from "../world/grid.js";
import { sampleAt } from "./terrain-data.js";

export function soundLevels(span,state,land,riverDistance){
  const near=clamp((32-span)/24,0,1);
  const {wet,winter,snow,lamps,storm}=state;
  const birds=land?(1-lamps)*(1-.76*winter)*(1-snow)*(1-.82*wet)*(1-storm):0;
  const water=clamp(1-Math.max(0,riverDistance)/135,0,1);
  return [near*birds*.44,near*water*.56,near*wet*(.68+.22*storm)];
}

// Decode once, on a user gesture. The three loops have different lengths
// and share a master gain. No audio resources are needed in a silent game.
export function bindAmbience(button,volume,world){
  const Context=globalThis.AudioContext??globalThis.webkitAudioContext;
  const controller=new AbortController(),options={signal:controller.signal};
  let context,master,tracks,enabled=false,disposed=false;
  let view,previous;
  const surface={};
  function mix(){
    if(!tracks||!enabled||!view)return;
    const {u,v,span,state}=view;
    const {terrain,waterways}=world;
    const id=sampleAt(terrain,u,v);
    const land=terrain.land[id]&&!terrain.estuary[id]&&!terrain.lake[id];
    surface.river=Infinity;
    if(span<32)waterways?.sampleSurface?.(...project(u,v),surface);
    const levels=soundLevels(span,state,land,surface.river);
    tracks.forEach((node,i)=>{
      if(!previous||previous[i]!==levels[i])node.gain.setTargetAtTime(levels[i],context.currentTime,.36);
    });
    previous=levels;
  }
  function update(u,v,span,state){
    if(view&&view.u===u&&view.v===v&&view.span===span&&view.state===state)return;
    view={u,v,span,state};
    mix();
  }
  function level(){
    if(master)master.gain.setTargetAtTime(Number(volume.value)/100,context.currentTime,.05);
  }
  function label(){
    button.textContent=enabled?"Sound on":"Sound off";
    button.setAttribute("aria-pressed",String(enabled));
    volume.disabled=!enabled;
  }
  async function visibility(){
    if(!context||disposed)return;
    try{
      if(enabled&&!document.hidden)await context.resume();
      else await context.suspend();
    }catch{
      if(!disposed){enabled=false;label();}
    }
  }
  async function load(){
    const ctx=context=new Context();
    master=ctx.createGain();master.gain.value=Number(volume.value)/100;master.connect(ctx.destination);
    const resumed=ctx.resume();
    const buffers=Promise.all(["birds","stream","rain"].map(async name=>{
      const response=await fetch(new URL("../../assets/ambience/"+name+".mp3",import.meta.url),options);
      if(!response.ok)throw new Error("Could not load "+name);
      return ctx.decodeAudioData(await response.arrayBuffer());
    }));
    const [,decoded]=await Promise.all([resumed,buffers]);
    if(disposed)return;
    tracks=decoded.map(buffer=>{
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      source.buffer=buffer;source.loop=true;gain.gain.value=0;
      source.connect(gain);gain.connect(master);source.start();
      return gain;
    });
  }
  async function toggle(){
    enabled=!enabled;
    try{
      if(!context){
        button.disabled=true;button.textContent="Loading…";
        await load();
      }
      if(disposed)return;
      label();mix();await visibility();
    }catch{
      if(disposed)return;
      enabled=false;label();
      button.textContent="Retry sound";
      await context?.close().catch(()=>{});
      context=master=tracks=null;
    }finally{if(!disposed)button.disabled=false;}
  }
  label();
  if(!Context){
    button.disabled=true;button.textContent="No audio support";
  }else{
    button.addEventListener("click",toggle,options);
    volume.addEventListener("input",level,options);
    document.addEventListener("visibilitychange",visibility,options);
  }
  return {update,dispose(){
    disposed=true;controller.abort();context?.close().catch(()=>{});
  }};
}
