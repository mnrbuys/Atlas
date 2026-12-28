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
  if(atlasSky.w==1.){
    dryLand=baseColor.a;
    // Bedding follows elevation and fractures cut across the contours.
    float stone=(1.-smoothstep(.71,.975,normalW.y))*dryLand;
    float band=dot(vPositionW,vec3(2.4,61.,3.1));
    float strata=sin(band+sin(vPositionW.z*5.)*.61);
    float grain=sin(2.41*band+vPositionW.x*8.)*.037;
    float contrast=1.-smoothstep(.3,2.1,fwidth(band));
    vec3 cliff=vec3(.48,.46,.415)+contrast*(strata*.047+grain);
    baseColor.rgb=mix(baseColor.rgb,cliff,.85*stone);
  }
  if(atlasSky.w==2.){
    // Stagger colours between neighbouring crowns as they turn.
    float patchTone=sin(vPositionW.x*7.1+vPositionW.z*3.8)*.5+.5;
    // Mottled leaf clusters are anchored in world space. Filter each
    // octave separately so tiny crowns resolve to a stable solid tone.
    vec2 p=vPositionW.xz+vPositionW.y*vec2(.38,-.71);
    float footprint=length(fwidth(p));
    float fleck=sin(95.*p.x+29.*p.y)*sin(83.*p.y-35.*p.x);
    float vein=sin(215.*p.x-101.*p.y)*sin(167.*p.y+49.*p.x);
    float leafLight=.17*fleck*(1.-smoothstep(.008,.032,footprint))
      +.115*vein*(1.-smoothstep(.003,.014,footprint));
    float amber=atlasSky.z*(.29+.63*patchTone);
    baseColor.rgb=mix(baseColor.rgb,vec3(.88,.35+.31*patchTone,.075),amber);
    baseColor.rgb=mix(baseColor.rgb,vec3(.38,.32,.25),.78*winter);
    baseColor.rgb*=1.+leafLight;
  }
  baseColor.rgb*=1.-rain*(.085+.13*top)*dryLand;
  if(winter+snow>.001){
    vec2 p=vPositionW.xz;
    float drift=.50+.28*sin(p.x*4.6+p.y*2.9)+.22*sin(p.y*12.3-p.x*6.7);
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
