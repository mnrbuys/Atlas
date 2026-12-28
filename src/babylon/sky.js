// A visual sun orbit spans one season. Even at 10x the shortest cycle
// lasts 27 seconds. The saved calendar tick alone determines its position.
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "../systems/Calendar.js";
import { clamp, fade, mix } from "../math.js";

const orbit=3*DAYS_PER_MONTH;
const smooth=(a,b,x)=>fade(clamp((x-a)/(b-a),0,1));
export const lightingModes=["auto","dawn","day","dusk","night"];

export function skyState(calendar,local={},mode="auto",reduced=false){
  const seasonAngle=2*Math.PI*(calendar.month-1+calendar.monthProgress-.5)/MONTHS_PER_YEAR;
  const cold=Math.cos(seasonAngle);
  const winter=Math.max(0,cold)**3,autumn=Math.max(0,-Math.sin(seasonAngle))**4;
  const spring=Math.max(0,Math.sin(seasonAngle))**4,summer=Math.max(0,-cold)**3;
  const auto=mode==="auto"&&!reduced;
  const horizon=.34*cold;
  const sunrise=Math.acos(horizon);
  const angle=auto?2*Math.PI*((calendar.tick-2*DAYS_PER_MONTH)%orbit)/orbit:
    mode==="dawn"?-sunrise:mode==="dusk"?sunrise:mode==="night"?Math.PI:0;
  const height=Math.cos(angle)-horizon;
  const day=smooth(-.24,.29,height);
  const twilight=1-smooth(.02,.47,Math.abs(height));
  const elevation=.37+.84*smooth(0,1.34,height);
  const strength=clamp(local.strength??0,0,1);
  const snow=clamp(winter*.35+(local.type==="snow"?strength*.82:0),0,1);
  const rain=["rain","shower","storm"].includes(local.type)?strength:0;
  const glow=1-smooth(-.2,.21,height);
  const label=height<-.24?"Night":height>.31?"Daylight":Math.sin(angle)<0?"Dawn":"Dusk";
  // East is +X. Keep the light above the horizon for a legible moonlit map.
  const direction=[Math.sin(angle)*.97,-elevation,-.52];
  const sun=[mix(.52,1,day),mix(.68,.96-.09*autumn,day)-twilight*.24,
    mix(.91,.88-.18*autumn+.09*winter,day)-twilight*.51];
  const sky=[mix(.49,.86,day)+twilight*.22,mix(.66,.94,day)-twilight*.04,.91+.09*day-.16*twilight];
  const water=[mix(.34,1,day)+twilight*.47,mix(.48,1,day)-twilight*.09,mix(.68,1,day)-twilight*.27]
    .map(c=>c*(1-.23*strength));
  return {winter,spring,summer,autumn,day,twilight,glow,snow,rain,label,direction,sun,sky,water,
    sunlight:(.29+day*.59+twilight*.29)*(1-.55*strength)*(1-.14*winter),
    skylight:(.54+.22*day)*(1-.16*strength)};
}

export const surfaceNoise=`float lattice(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float noise2d(vec2 p){
  vec2 a=floor(p),s=fract(p);
  s=s*s*(3.-2.*s);
  return mix(mix(lattice(a),lattice(a+vec2(1,0)),s.x),
             mix(lattice(a+vec2(0,1)),lattice(a+vec2(1,1)),s.x),s.y);
}
`;

// Mix frost into the lit albedo, so the same snow receives shadows and
// moonlight. World coordinates keep the pattern stable across chunk LODs.
export function addSnow(B,material,coverage){
  class Snow extends B.MaterialPluginBase {
    constructor(){
      super(material,"AtlasSnow",210,{});
      this.amount=0;
      this._enable(true);
    }
    getUniforms(){
      return {ubo:[{name:"atlasSnow",size:1,type:"float"}],fragment:"uniform float atlasSnow;"};
    }
    bindForSubMesh(buffer){buffer.updateFloat("atlasSnow",this.amount*coverage);}
    getCustomCode(kind){
      if(kind!=="fragment")return null;
      return {CUSTOM_FRAGMENT_DEFINITIONS:surfaceNoise,CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
        if(atlasSnow>0.001){
          vec2 loc=vPositionW.xz;
          float drift=noise2d(loc*1.7);
          float grain=noise2d(loc*13.7+drift);
          float patchiness=(drift-.5)*.58+(grain-.5)*.33;
          float dust=clamp(atlasSnow*(.87+patchiness),0.,.92);
          float exposure=smoothstep(.12,.77,abs(normalW.y));
          baseColor.rgb=mix(baseColor.rgb,vec3(.82,.865,.9),dust*exposure);
        }`};
    }
  }
  return new Snow();
}

// One additive pass per visible residential chunk, independent of house count.
// A small opaque-looking core sits inside a soft amber falloff on the wall.
export function createLamplight(B,scene){
  const mat=new B.ShaderMaterial("Hearth light",scene,{
    vertexSource:`precision highp float;
      attribute vec3 position;attribute vec2 uv;attribute vec4 color;
      uniform mat4 worldViewProjection;
      varying vec2 at;varying vec3 tint;
      void main(){at=uv;tint=color.rgb;gl_Position=worldViewProjection*vec4(position,1.);}`,
    fragmentSource:`precision highp float;
      varying vec2 at;varying vec3 tint;
      uniform float amount;
      void main(){
        float core=1.-smoothstep(.28,.35,max(abs(at.x),abs(at.y)));
        float halo=pow(max(0.,1.-length(at)),2.);
        gl_FragColor=vec4(tint*(core+.58*halo)*amount,1.);
      }`
  },{attributes:["position","uv","color"],uniforms:["worldViewProjection","amount"],needAlphaBlending:true});
  mat.alphaMode=B.Engine.ALPHA_ONEONE;
  mat.backFaceCulling=false;
  mat.disableDepthWrite=true;
  mat.setFloat("amount",0);
  return mat;
}
