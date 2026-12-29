import { surfaceNoise } from "./sky.js";
import { atmosphereGLSL } from "./weather-material.js";
import { buildingTexture } from "./building-kit.js";
import { MAP_WIDTH,MAP_HEIGHT,TERRAIN_WIDTH,TERRAIN_HEIGHT } from "../config.js";
import { makeAtlasPixels,makeDetailPixels,DETAIL_SIZE,DEEP_SEA_RGB } from "./terrain-data.js";

const waterVertex=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
attribute vec4 color;
uniform mat4 worldViewProjection;
varying vec3 vPosition;
varying vec2 vWater;
varying vec2 vFlow;
varying vec4 vColor;
void main(void){
  vPosition=position;vWater=uv;vFlow=uv2;vColor=color;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;
const waterFragment=`
precision highp float;
varying vec3 vPosition;
varying vec2 vWater;
varying vec2 vFlow;
varying vec4 vColor;
uniform float time;
uniform float span;
uniform vec4 atlasSky;
uniform vec4 atlasMist;
uniform vec4 atlasView;
uniform vec4 waterLight;
uniform vec2 spray;
uniform sampler2D landscapeSampler;
uniform vec4 landscape;
${atmosphereGLSL}
uniform vec3 eye;
uniform vec3 sunRay;
uniform float sunset;
${surfaceNoise}
// One expanding ring per jittered cell. Keep the ring inside its cell,
// fade before the next impact and filter it away as it becomes subpixel.
float rainRing(vec2 p){
  vec2 cell=floor(p);
  float seed=lattice(cell);
  float age=fract(time*1.43+seed*13.);
  vec2 offset=.26*(vec2(seed,lattice(cell+7.))-.5);
  float r=length(fract(p)-.5-offset);
  float d=abs(r-.34*age);
  return (1.-smoothstep(.008,.047,d))*(1.-age)*step(seed,spray.x);
}
vec3 reflection(vec3 sky,vec3 ray){
  vec2 uv=(vPosition.xz-landscape.xy)*landscape.z+.5;
  float edge=max(abs(uv.x-.5),abs(uv.y-.5));
  float weight=landscape.w*(1.-smoothstep(.36,.45,edge))*(1.-smoothstep(3.,6.,span));
  if(weight<=0.)return sky;
  for(int i=1;i<=10;i++){
    float t=float(i)*(.036+.007*float(i));
    vec4 sampleData=texture2D(landscapeSampler,uv+ray.xz*t*landscape.z);
    float top=dot(sampleData.rg,vec2(256.,1.))*(255./2048.);
    float rise=top-vPosition.y-ray.y*t;
    if(rise>0.){
      vec3 leaf=mix(vec3(.18,.32,.14),vec3(.63,.34,.09),atlasSky.z);
      vec3 pigment=sampleData.b>.8?vec3(.48,.32,.20):
        sampleData.b>.45?leaf:sampleData.b>.16?vec3(.11,.24,.18):vec3(.36,.39,.26);
      return mix(sky,pigment*sampleData.a,weight*smoothstep(0.,.037,rise));
    }
  }
  return sky;
}
float ripple(vec2 p){
  p+=vec2(.16,-.07)*(noise2d(p*4.)-.5);
  float a=p.x*24.+p.y*15.+sin(p.y*9.+p.x*3.)*2.;
  float b=p.x*55.-p.y*21.+sin(p.x*7.+p.y*3.)*2.5;
  return sin(a)*.62*(1.-smoothstep(.5,3.,fwidth(a)))+sin(b)*.38*(1.-smoothstep(.5,3.,fwidth(b)));
}

void main(void){
  vec2 p=vPosition.xz;
  float detail=1.-smoothstep(5.,35.,span);
  // Vary the direction and spacing of wind ripples across the surface.
  float wind=spray.y;
  float rain=0.;
  if(spray.x>0.&&span<4.){
    rain=(rainRing(p*4.3)+.65*rainRing(p*6.7+17.))*(1.-smoothstep(1.8,4.,span));
  }
  float swell=sin(dot(p,vec2(2.17,3.41))+time*.41)+sin(dot(p,vec2(4.9,-1.31))-time*.32);
  swell*=1.+wind*.46;
  float phase=p.x*15.+p.y*7.+sin(p.y*5.+p.x*2.+swell)*1.32+time*(.85+.67*wind);
  float fine=p.x*29.-p.y*11.+sin(p.x*7.+p.y*3.+swell)*2.1-time*(1.2+wind);
  float a=1.-smoothstep(.35,2.5,fwidth(phase));
  float b=1.-smoothstep(.35,2.5,fwidth(fine));
  float w=sin(phase)*a*.55+sin(fine)*b*.45;
  w*=1.+.23*wind;
  float glint=pow(max(0.,w),6.)*.16*detail*smoothstep(-1.5,.9,swell);
  vec3 color=vColor.rgb*(1.01+detail*(w*.052+swell*.024))+vec3(.62,.79,.80)*glint;
  vec2 drift=vec2(.036,.021)*(1.+wind*1.6);
  vec2 current=vWater.y<0.?mix(drift,vFlow,vColor.a):drift;
  float t=fract(time*.41),s=fract(t+.5);
  float wavelet=mix(ripple(p-current*t*2.44),ripple(p-current*s*2.44),abs(2.*t-1.));
  float chop=noise2d(p*vec2(5.,12.)-time*.22)-.5;
  vec3 normal=normalize(vec3(.115*wavelet+.16*chop,1.,.14*chop+.053*sin(p.x*12.+wavelet*2.+time)));
  normal=normalize(vec3(normal.xz*(1.+wind*.53)+vec2(rain*.14),1.).xzy);
  vec3 reflected=reflect(-eye,normal);
  float fresnel=.035+.6*pow(1.-max(0.,dot(eye,normal)),3.);
  vec3 sky=mix(vec3(.92,.88,.77),vec3(.44,.65,.84),clamp(reflected.y,0.,1.));
  sky=reflection(sky,normalize(mix(reflect(-eye,vec3(0.,1.,0.)),reflected,.37)));
  float mirror=(fresnel+.29*(1.-eye.y))*(1.-wind*.32);
  color=mix(color,sky,mirror*detail)+vec3(.115,.108,.085)*pow(max(0.,dot(reflected,-sunRay)),45.)*detail*(.54+chop);
  color+=vec3(.17,.078,.033)*sunset*detail*smoothstep(.14,1.04,wavelet+chop);
  float shallows=0.;
  if(vWater.y<0.){
    // Long glints follow the centreline. Bow their fronts at the banks.
    vec3 still=color;
    float crossStream=vWater.y+2.;
    float speed=length(current);
    float rapid=smoothstep(.19,.48,speed);
    shallows=smoothstep(.38,1.,abs(crossStream))*(1.-rapid*.58);
    // Diffuse reflections on slow, silty reaches. Darken the wet edge
    // unevenly where the verge shades the shallow bed.
    float margin=smoothstep(.58,1.,abs(crossStream)+.11*chop);
    color=mix(color,vColor.rgb*(.93+.09*wavelet),.39*(1.-rapid)*detail);
    color*=1.-margin*(.19+.16*chop);
    float flow=6.2831853*vWater.x+crossStream*crossStream*2.8-time*2.4;
    float lanes=sin(crossStream*19.+sin(flow)*.6+swell+phase*.12);
    float crestFlow=sin(flow+lanes+sin(phase*.22));
    float visible=1.-smoothstep(.6,2.7,fwidth(flow)+fwidth(crossStream)*12.);
    float flecks=pow(max(0.,crestFlow),5.)*smoothstep(.24,.96,lanes);
    color+=detail*visible*(vec3(.54,.77,.79)*flecks*.15+vec3(.026)*crestFlow);
    // Break the fast reaches into white tongues and trailing bubbles.
    float froth=smoothstep(.16,.94,wavelet+.32*lanes+chop)*(.62+.38*noise2d(p*37.));
    color=mix(color,vec3(.84,.93,.89),.83*rapid*visible*detail*froth);
    color=mix(still,color,vColor.a);
    shallows*=vColor.a;
  }else{
    // A broken wave front travels shoreward. Freshwater, tidal mudflats
    // and sheltered inlets receive little or no surf.
    float shore=vWater.x;
    shallows=(1.-smoothstep(.02,.44,shore))*vColor.a;
    float wave=shore*32.+time*(1.65+wind*.89)+sin(phase*.18)*.65+sin(fine*.23)*.38;
    float crest=smoothstep(.68-.27*wind,.99,sin(wave));
    float wash=noise2d(p*22.+swell*.25);
    float backwash=smoothstep(.41,.78,wash)*smoothstep(-.35,.86,sin(wave-1.12));
    float lace=smoothstep(-.45,.57,w+sin(phase*.37)*.44);
    float line=1.-smoothstep(.005,.046,shore);
    float foam=(line*.79+crest*.84+backwash*.46)*(1.-smoothstep(.035,.39+.16*wind,shore));
    float visible=1.-smoothstep(.5,2.6,fwidth(wave));
    color=mix(color,vec3(.87,.94,.88),clamp(foam*(.22+lace*.78)*vWater.y*detail*visible,0.,1.));
  }
  // Cloud cover dulls the specular streaks while wind roughens the water.
  color*=waterLight.rgb;
  color+=detail*waterLight.w*(.029*sin(fine*1.7+time*2.4)*b-.015);
  color+=waterLight.rgb*rain*vec3(.34,.38,.36);
  // Let the surveyed bed show through near banks. Deep and distant water
  // remain opaque, and storms obscure the bottom with suspended sediment.
  float alpha=1.-.34*shallows*detail*(1.-wind*.6);
  gl_FragColor=vec4(atlasAir(color,vPosition),alpha);
}`;

export function createAtlasMaterials(B,scene,terrain) {
  const texture=B.RawTexture.CreateRGBATexture(makeAtlasPixels(terrain),TERRAIN_WIDTH,TERRAIN_HEIGHT,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU=texture.wrapV=B.Texture.CLAMP_ADDRESSMODE;
  texture.anisotropicFilteringLevel=4;
  texture.hasAlpha=false;
  const earth=new B.StandardMaterial("Atlas terrain",scene);
  earth.diffuseTexture=texture;
  earth.specularColor=new B.Color3(.012,.012,.012);
  earth.backFaceCulling=false;
  const detail=B.RawTexture.CreateRGBATexture(makeDetailPixels(),DETAIL_SIZE,DETAIL_SIZE,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  detail.wrapU=detail.wrapV=B.Texture.WRAP_ADDRESSMODE;
  detail.anisotropicFilteringLevel=4;
  detail.uScale=MAP_WIDTH/1.1;detail.vScale=MAP_HEIGHT/1.1;
  if(earth.detailMap){
    earth.detailMap.texture=detail;earth.detailMap.isEnabled=true;
    earth.detailMap.diffuseBlendLevel=0;earth.detailMap.bumpLevel=0;
  }
  const props=new B.StandardMaterial("Architectural and vegetation geometry",scene);
  props.diffuseColor=new B.Color3(1,1,1);
  props.specularColor=new B.Color3(.025,.025,.025);
  props.backFaceCulling=false;props.twoSidedLighting=true;
  const architecture=createBuildingMaterial(B,scene);
  const ground=new B.StandardMaterial("Road and field geometry",scene);
  ground.diffuseColor=new B.Color3(1,1,1);ground.specularColor=new B.Color3(.008,.008,.008);
  ground.backFaceCulling=false;ground.twoSidedLighting=true;
  // Reuse the terrain grain and mip chain for worn tracks and pastures.
  if(ground.detailMap){
    ground.detailMap.texture=detail;ground.detailMap.isEnabled=true;
    ground.detailMap.diffuseBlendLevel=0;ground.detailMap.bumpLevel=0;
  }
  const ocean=new B.StandardMaterial("Outer sea",scene);
  ocean.disableLighting=true;
  ocean.diffuseColor=B.Color3.Black();
  ocean.emissiveColor=B.Color3.FromArray(DEEP_SEA_RGB.map(x=>x/255));
  ocean.specularColor=B.Color3.Black();
  const water=new B.ShaderMaterial("Atlas moving water",scene,{vertexSource:waterVertex,fragmentSource:waterFragment},{
    attributes:["position","color","uv","uv2"],uniforms:["worldViewProjection","sunRay","eye","sunset","time","span","atlasSky","atlasView","atlasMist","waterLight","landscape","spray"],
    samplers:["landscapeSampler"],needAlphaBlending:true
  });
  water.forceDepthWrite=true;
  water.backFaceCulling=false;water.setFloat("time",0);water.setFloat("span",20);
  return {earth,props,ground,ocean,water,architecture};
}

export function createBuildingMaterial(B,scene){
  const architecture=new B.StandardMaterial("English settlement surfaces",scene);
  architecture.backFaceCulling=false;
  architecture.twoSidedLighting=true;
  architecture.specularColor=B.Color3.Black();
  architecture.diffuseTexture=B.RawTexture.CreateRGBATexture(buildingTexture(),512,256,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  architecture.diffuseTexture.anisotropicFilteringLevel=4;
  return architecture;
}
