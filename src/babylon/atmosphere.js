import {skyState,lightingModes} from "./sky.js";
import { clamp } from "../math.js";
import { DEEP_SEA_RGB } from "./terrain-data.js";
import { lightingAt } from "./lighting.js";
import { createPrecipitation } from "./precipitation.js";
import { installWeatherMaterials } from "./weather-material.js";

export function createAtmosphere(B,scene,{sun,sky,shadows,earth,ground,details,architecture,foliage,water,ocean}){
  const engine=scene.getEngine(),precipitation=createPrecipitation(B,scene);
  const air={sky:new B.Vector4(),view:new B.Vector4(),mist:new B.Vector4(),surface:new B.Vector4()};
  const waterLight=new B.Vector4(),spray=new B.Vector2();
  water.setVector2("spray",spray);
  installWeatherMaterials(B,[[earth,1],[ground,0],[details,0],[foliage,2],[architecture,3]],air);
  water.setVector4("atlasSky",air.sky).setVector4("atlasView",air.view)
    .setVector4("atlasMist",air.mist).setVector4("waterLight",waterLight);

  let state,time=0,animate=true,changed=false,sunMoved=false;
  let lastTick,label,lastMonth,lastProgress,lastLight,lastStrength,lastType;
  function update(calendar,local={},light="daylight",moving=calendar.speed!==0){
    animate=moving;
    // Sample the slow colour cycle four times per game day. Front strength
    // remains independent so panning works even with the clock stopped.
    const progress=Math.floor(calendar.monthProgress*120)/120;
    const strength=Math.round((local.strength??0)*256)/256;
    const tick=light==="auto"?Math.floor((calendar.tick??0)*4)/4:0;
    if(tick===lastTick&&calendar.month===lastMonth&&progress===lastProgress&&light===lastLight&&
      strength===lastStrength&&local.type===lastType)return label;
    lastTick=tick;
    lastMonth=calendar.month;lastProgress=progress;lastLight=light;
    lastStrength=strength;lastType=local.type;
    state=lightingAt(lastMonth,progress,{type:lastType,strength},light);
    label=({morning:"Morning",evening:"Golden hour",daylight:"Daylight"})[light];
    let sunset=light==="evening"?1:0;
    if(lightingModes.includes(light)){
      const orbit=skyState({month:lastMonth,monthProgress:progress,tick},local,light);
      label=orbit.label;
      sunset=orbit.twilight;
      const length=Math.hypot(...orbit.direction);
      Object.assign(state,{
        direction:orbit.direction.map(x=>x/length),direct:orbit.sun,sky:orbit.sky,
        sunPower:orbit.sunlight,skyPower:orbit.skylight,water:orbit.water,lamps:orbit.glow
      });
    }
    // Seasonal frost changes the surface without generating precipitation.
    air.surface.set(state.winter,Math.min(1,.35*state.winter+state.snow),state.wet,state.lamps);
    water.setFloat("sunset",sunset);
    changed=true;
    const [x,y,z]=state.direction;
    if(!sun.direction.equalsToFloats(x,y,z)){
      sun.direction.set(x,y,z);
      sunMoved=true;
    }
    sun.diffuse.set(...state.direct);sun.intensity=state.sunPower;
    sky.diffuse.set(...state.sky);sky.intensity=state.skyPower;
    sky.groundColor.set(.41*state.sky[0],.43*state.sky[1],.39*state.sky[2]);
    if(shadows)shadows.darkness=state.shadowLift;
    earth.diffuseColor.set(...state.earth);
    foliage.diffuseColor.set(...state.leaves);
    ground.specularColor.setAll(.008+.14*state.wet);
    architecture.specularColor.setAll(.025+.11*state.wet);
    earth.specularColor.setAll(.012+.055*state.wet);
    water.setVector3("sunRay",sun.direction);
    waterLight.set(...state.water,state.wet+state.storm*.45);
    const rain=["rain","shower","storm"].includes(lastType)?strength:0;
    spray.set(rain,Math.min(1,.48*rain+.75*state.storm+.33*state.snow));
    const oceanColor=state.water.map((c,i)=>c*DEEP_SEA_RGB[i]/255);
    ocean.emissiveColor.set(...oceanColor);
    scene.clearColor.set(...oceanColor,1);
    return label;
  }
  update({month:3,monthProgress:0});
  return {
    update,
    get time(){return time;},
    get state(){return state;},
    get changed(){return changed;},
    get sunMoved(){return sunMoved;},
    draw(camera,span,flat,dt,reduced){
      if(animate&&!reduced&&span<=100)time+=dt;
      const local=clamp((90-span)/60,0,1);
      const {alpha,target}=camera;
      air.view.set(target.x,target.z,-Math.cos(alpha)/span,-Math.sin(alpha)/span);
      air.sky.set(time*.29,local*state.cloud,state.autumn,0);
      air.mist.set(...state.haze,flat?0:local*state.mist);
      water.setFloat("time",time);
      precipitation(time,state,span,alpha,engine.getRenderWidth(),engine.getRenderHeight());
      changed=false;sunMoved=false;
    }
  };
}
