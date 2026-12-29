import { MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { WINDOW_UV } from "./building-kit.js";
import { RELIEF_PER_METRE } from "./terrain-data.js";

// Shared by solid surfaces and the unlit river/sea shader. World coordinates
// keep the same band of shade on adjacent chunks when the camera rotates.
export const atmosphereGLSL=`
vec3 atlasAir(vec3 rgb,vec3 world){
  vec2 p=world.xz-vec2(.97437,-.22495)*atlasSky.x;
  float clouds=sin(.49*p.x+.26*p.y)+.59*sin(.75*p.y-.32*p.x)+.22*sin(p.x*1.7+p.y*.95);
  float shade=atlasSky.y*smoothstep(-.35,1.3,clouds);
  float distanceAhead=dot(world.xz-atlasView.xy,atlasView.zw);
  float mist=atlasMist.w*smoothstep(-1.8,1.85,distanceAhead);
  return mix(rgb*(1.-shade),atlasMist.rgb,mist);
}`;

export const surfaceGLSL=`
  float winter=atlasSurface.x, snow=atlasSurface.y, rain=atlasSurface.z;
  float top=smoothstep(.12,.9,normalW.y);
  float dryLand=1.;
  // Only the terrain atlas stores a land mask in its unused alpha.
  if(atlasSky.w==1.)dryLand=baseColor.a;
  #ifdef DETAIL
    // World-space sampling keeps patches in place through chunk and LOD
    // changes. The existing detail map supplies the finest octave.
    vec2 soilUV=vPositionW.xz;
    vec4 broad=texture2D(detailSampler,soilUV/46.);
    // Rotate a second broad sample so dry islands do not recur in rows.
    vec4 driftMap=texture2D(detailSampler,mat2(.6,-.8,.8,.6)*soilUV/23.3);
    vec2 bend=(vec2(broad.g,driftMap.g)-.5)*.46;
    vec4 middle=texture2D(detailSampler,mat2(.8,.6,-.6,.8)*soilUV/7.3+bend);
    vec4 fine=detailColor;
    // Interleave fine, differently oriented fibres with the larger cover patches.
    vec4 litter=texture2D(detailSampler,mat2(.6,.8,-.8,.6)*soilUV/2.65+bend*.12);
    float groundCover=(broad.g-.5)*.68+(driftMap.g-.5)*.57+(middle.g-.5)*.46+(fine.g-.5)*.34;
    float grit=(fine.a-.5)*.47+(middle.a-.5)*.24;
    float heightSignal=.002*grit;
    vec3 soil=baseColor.rgb;
    if(atlasSky.w==1.){
      #ifdef DIFFUSE
        // Break up the atlas grid while preserving vertex shading and the
        // exact shoreline mask. Never borrow a colour from the sea.
        vec2 shift=((middle.gb-.5)*2.4+(driftMap.rg-.5)*1.6+(litter.ga-.5)*.66)
          /vec2(${MAP_WIDTH}.,${MAP_HEIGHT}.);
        vec4 nearby=texture2D(diffuseSampler,vDiffuseUV+shift);
        vec4 original=texture2D(diffuseSampler,vDiffuseUV);
        soil+=.80*(nearby.rgb-original.rgb)*smoothstep(.92,1.,min(nearby.a,original.a));
      #endif
      vec4 blades=texture2D(detailSampler,mat2(.96,-.28,.28,.96)*soilUV/.48+bend*.05);
      float fibre=(blades.r-.5)*(.68+.46*middle.g);
      float elevation=vPositionW.y/${RELIEF_PER_METRE.toFixed(9)};
      float upland=smoothstep(270.,720.,elevation);
      float exposure=1.-normalW.y+upland*.048;
      float rock=smoothstep(.044,.19,exposure+groundCover*.15+(middle.b-.5)*.085);
      float meadow=smoothstep(.01,.10,soil.g-soil.r);
      float thatch=smoothstep(.08,.35,groundCover+.19*(litter.g-.5));
      float bare=smoothstep(.20,.44,groundCover+.48*(fine.a-.5));
      vec3 turf=soil*(1.+groundCover*.39+fibre+.75*(fine.r-.5)+.46*(litter.r-.5)+.18*(middle.r-.5));
      turf=mix(turf,vec3(.59,.54,.35),thatch*(.32-.17*meadow));
      float moss=smoothstep(.09,.32,-groundCover+.23*(litter.g-.5));
      turf=mix(turf,vec3(.16,.25,.16),moss*meadow*.29);
      turf=mix(turf,vec3(.42,.34,.24)*(1.+grit),bare*.58);
      // Oblique projection on steep ground, with broken seams in the rock.
      vec2 outcrop=soilUV+vPositionW.y*vec2(.58,-.41);
      vec4 mineral=texture2D(detailSampler,outcrop/12.7+bend*.36);
      float joint=min(mineral.b,middle.b);
      float relief=(joint-.43)*.83+(fine.b-.5)*.57+grit*.78;
      vec3 cliff=mix(vec3(.35,.34,.29),vec3(.56,.55,.52),mineral.g);
      soil=mix(turf,cliff*(1.+relief),rock);
      heightSignal=mix(.00092*fibre+.0019*(fine.r-.5)+.0024*(litter.r-.5)+.004*(middle.g-.5),.032*relief,rock);
    }else{
      soil*=1.+.29*groundCover+grit+.38*(litter.a-.5);
    }
    baseColor.rgb=mix(baseColor.rgb,soil,dryLand);
    // Perturb only the lighting normal. Screen derivatives naturally
    // reduce this effect as the surface recedes and mip levels increase.
    vec3 dx=dFdx(vPositionW),dy=dFdy(vPositionW);
    vec3 rx=cross(dy,normalW),ry=cross(normalW,dx);
    float det=dot(dx,rx);
    vec3 grad=(rx*dFdx(heightSignal)+ry*dFdy(heightSignal))*sign(det)/max(abs(det),1.e-9);
    normalW=normalize(normalW-dryLand*grad/max(1.,length(grad)*2.));
  #endif
  if(atlasSky.w==2.){
    // Stagger colours between neighbouring crowns as they turn.
    float patchTone=sin(vPositionW.x*7.1+vPositionW.z*3.8)*.5+.5;
    // The crown atlas provides filtered leaf detail and cutout edges.
    baseColor.rgb*=1.31+.17*normalW.y;
    float amber=atlasSky.z*(.29+.63*patchTone);
    baseColor.rgb=mix(baseColor.rgb,vec3(.88,.35+.31*patchTone,.075),amber);
    baseColor.rgb=mix(baseColor.rgb,vec3(.38,.32,.25),.78*winter);
  }
  baseColor.rgb*=1.-rain*(.085+.13*top)*dryLand;
  if(winter+snow>.001){
    vec2 p=vPositionW.xz;
    #ifdef DETAIL
      float drift=clamp(.5+groundCover*1.35+grit*.45,0.,1.);
    #else
      float drift=.50+.28*sin(p.x*4.6+p.y*2.9)+.22*sin(p.y*12.3-p.x*6.7);
    #endif
    float high=smoothstep(220.,670.,vPositionW.y/${RELIEF_PER_METRE.toFixed(9)});
    float cover=max(snow,winter*(.14+.79*high));
    float settled=smoothstep(.13,.83,cover+.38*(drift-.5));
    // Paths and worked fields retain a little more of their colour.
    float dust=top*dryLand*(.18*cover+.74*settled)*(atlasSky.w==0. ? .83 : 1.);
    baseColor.rgb=mix(baseColor.rgb,vec3(.91,.95,1.)*(.91+.09*drift),dust);
  }
`;

// StandardMaterial retains Babylon's texture, light and shadow code. There
// is one program across seasons, with no geometry or texture re-uploads.
export function installWeatherMaterials(B,materials,uniforms){
  const names=["atlasSky","atlasView","atlasMist","atlasSurface"];
  class WeatherPlugin extends B.MaterialPluginBase{
    constructor(material,layer){
      super(material,"Atlas weather",210,{},true,true);
      this.layer=layer;
    }
    getClassName(){return "AtlasWeatherPlugin";}
    getUniforms(){
      return {ubo:names.map(name=>({name,type:"vec4",size:4})),
        fragment:names.map(name=>"uniform vec4 "+name+";").join("\n")};
    }
    bindForSubMesh(buffer){
      const {sky,view,mist,surface}=uniforms;
      buffer.updateFloat4("atlasSky",sky.x,sky.y,sky.z,this.layer);
      buffer.updateVector4("atlasView",view);
      buffer.updateVector4("atlasMist",mist);
      buffer.updateVector4("atlasSurface",surface);
    }
    getCustomCode(type){
      if(type!=="fragment")return null;
      return {
        CUSTOM_FRAGMENT_DEFINITIONS:atmosphereGLSL,
        CUSTOM_FRAGMENT_BEFORE_LIGHTS:surfaceGLSL,
        CUSTOM_FRAGMENT_BEFORE_FOG:`
          #ifdef DIFFUSE
          // A single reserved coordinate in the plain texture swatch marks
          // glazed windows. Leave barns, doors and timber frames unlit.
          if(atlasSky.w==3. && distance(vDiffuseUV,vec2(${WINDOW_UV.join(",")}))<.001)
            color.rgb+=atlasSurface.w*vec3(.98,.56,.18);
          #endif
          color.rgb=atlasAir(color.rgb,vPositionW);
        `
      };
    }
  }
  for(const [material,layer] of materials)new WeatherPlugin(material,layer);
}
