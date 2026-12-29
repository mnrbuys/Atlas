import { clamp } from "../math.js";

export const LIGHTS=Object.freeze({
  auto:"Automatic",dawn:"Dawn",morning:"Morning",daylight:"Seasonal daylight",
  evening:"Golden hour",dusk:"Dusk",night:"Moonlight"
});

// A day lasts just three seconds at 1x. Keep a stable time of day and
// vary the sun's height over the year, with a low winter sun over Britain.
export function lightingAt(month,progress,weather={},light="daylight"){
  const phase=Math.PI*((month-1+progress)-.5)/6;
  const cold=Math.cos(phase);
  const winter=Math.max(0,cold)**3,autumn=Math.max(0,-Math.sin(phase))**4;
  const spring=Math.max(0,Math.sin(phase))**4;
  const night=light==="night",evening=light==="evening",morning=light==="morning";
  const strength=weather.type==="clear"?0:clamp(weather.strength??0,0,1);
  const snow=weather.type==="snow"?strength:0;
  const wet=strength-snow,storm=weather.type==="storm"?strength:0;
  const cover=clamp(.78*strength+.20*storm,0,1);

  // Angle buckets let static scenes reuse the shadow map between changes.
  const elevation=night?36:evening?18-4*cold:morning?26-7*cold:34-10*cold;
  const pitch=Math.round(elevation*2)*Math.PI/360;
  const bearing=(night?-53:evening?72:morning?-64:33)*Math.PI/180;
  const warmth=evening?1:morning?.5:.06+.22*autumn+.1*winter;
  const direct=night?[.53,.69,1]:[1,.99-.29*warmth,.95-.53*warmth];
  const sky=night?[.48,.62,.94]:[.83-.09*cover,.92-.08*cover,1-.06*warmth];
  const haze=night?[.22,.32,.49]:evening?[.94,.68,.48]:[.68+.12*snow,.78+.09*snow,.86+.08*snow];
  const exposure=(1-.24*cover-.14*storm);
  const water=night?[.34,.49,.76]:[1+.05*warmth,1-.13*warmth,1-.29*warmth];
  return {
    direction:[Math.sin(bearing)*Math.cos(pitch),-Math.sin(pitch),Math.cos(bearing)*Math.cos(pitch)],
    direct,sky,haze,water:water.map(c=>c*exposure),
    sunPower:(night?.51:evening?1.16:1.17)*(1-.87*cover),
    skyPower:(night?.58:evening?.63:.69)*(1-.19*cover-.12*storm)+.14*snow,
    shadowLift:clamp((night?.38:.095)+.74*cover,0,1),
    mist:(morning?.16:evening?.11:.055)+.17*strength+.13*snow+.08*storm,
    cloud:(night?.035:.064)+.14*strength,
    lamps:night?1:evening?.63:0,
    leaves:[1+.12*spring+.23*autumn,1+.09*spring-.085*autumn,1-.17*spring-.22*autumn],
    earth:[1+.05*spring-.07*winter,1-.14*autumn,1-.22*autumn-.09*spring],
    bloom:clamp(1.2-1.55*cold-autumn,0,1)*(1-snow),
    winter,autumn,snow,wet,storm
  };
}

// Snap the orthographic light centre to texels in its own image plane.
// Sub-pixel camera moves then keep the same part of a roof in each texel.
export function shadowPosition(B,target,direction,frustum,resolution){
  const right=B.Vector3.Cross(B.Vector3.Up(),direction).normalize();
  const up=B.Vector3.Cross(direction,right);
  const unit=frustum/resolution;
  const centre=target.subtract(direction.scale(60));
  for(const axis of [right,up]){
    const distance=B.Vector3.Dot(target,axis);
    centre.addInPlace(axis.scale(Math.round(distance/unit)*unit-distance));
  }
  return centre;
}

// Project the visible area onto the light's image plane on a stable texel
// grid. Reposition only on camera or sun changes, never for passing clouds.
export function positionShadows(B,sun,shadows,target,span,aspect){
  if(!shadows)return;
  sun.shadowEnabled=span<=20;
  if(!sun.shadowEnabled)return;
  sun.shadowFrustumSize=Math.max(8,span*2.6*Math.max(1,aspect));
  sun.position=shadowPosition(B,target,sun.direction,sun.shadowFrustumSize,shadows.getShadowMap().getSize().width);
}
