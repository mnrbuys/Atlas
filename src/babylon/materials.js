import { atmosphereGLSL } from "./weather-material.js";
import { buildingTexture } from "./building-kit.js";
import { MAP_WIDTH,MAP_HEIGHT,TERRAIN_WIDTH,TERRAIN_HEIGHT } from "../config.js";
import { makeAtlasPixels,makeDetailPixels,DEEP_SEA_RGB } from "./terrain-data.js";

const waterVertex=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 worldViewProjection;
varying vec3 vPosition;
varying vec2 vWater;
varying vec4 vColor;
void main(void){
  vPosition=position;vWater=uv;vColor=color;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;
const waterFragment=`
precision highp float;
varying vec3 vPosition;
varying vec2 vWater;
varying vec4 vColor;
uniform float time;
uniform float span;
uniform vec4 atlasSky;
uniform vec4 atlasMist;
uniform vec4 atlasView;
uniform vec4 waterLight;
${atmosphereGLSL}
void main(void){
  vec2 p=vPosition.xz;
  float detail=1.-smoothstep(5.,35.,span);
  // Vary the direction and spacing of wind ripples across the surface.
  float swell=sin(dot(p,vec2(2.17,3.41))+time*.41)+sin(dot(p,vec2(4.9,-1.31))-time*.32);
  float phase=p.x*15.+p.y*7.+sin(p.y*5.+p.x*2.+swell)*1.32+time*.85;
  float fine=p.x*29.-p.y*11.+sin(p.x*7.+p.y*3.+swell)*2.1-time*1.2;
  float a=1.-smoothstep(.35,2.5,fwidth(phase));
  float b=1.-smoothstep(.35,2.5,fwidth(fine));
  float w=sin(phase)*a*.55+sin(fine)*b*.45;
  float glint=pow(max(0.,w),6.)*.16*detail*smoothstep(-1.5,.9,swell);
  vec3 color=vColor.rgb*(1.01+detail*(w*.052+swell*.024))+vec3(.62,.79,.80)*glint;
  if(vWater.y<0.){
    // Long glints follow the centreline. Bow their fronts at the banks.
    float crossStream=vWater.y+2.;
    float flow=6.2831853*vWater.x+crossStream*crossStream*2.8-time*2.4;
    float lanes=sin(crossStream*19.+sin(flow)*.6+swell+phase*.12);
    float current=sin(flow+lanes+sin(phase*.22));
    float visible=1.-smoothstep(.6,2.7,fwidth(flow)+fwidth(crossStream)*12.);
    float flecks=pow(max(0.,current),5.)*smoothstep(.24,.96,lanes);
    color+=detail*visible*(vec3(.54,.77,.79)*flecks*.24+vec3(.026)*current);
  }else{
    // A broken wave front travels shoreward. Freshwater, tidal mudflats
    // and sheltered inlets receive little or no surf.
    float shore=vWater.x;
    float wave=shore*32.+time*1.65+sin(phase*.18)*.65+sin(fine*.23)*.38;
    float crest=smoothstep(.68,.99,sin(wave));
    float lace=smoothstep(-.45,.57,w+sin(phase*.37)*.44);
    float line=1.-smoothstep(.005,.046,shore);
    float foam=(line*.65+crest*.66)*(1.-smoothstep(.035,.33,shore));
    float visible=1.-smoothstep(.5,2.6,fwidth(wave));
    color=mix(color,vec3(.87,.94,.88),clamp(foam*(.22+lace*.78)*vWater.y*detail*visible,0.,1.));
  }
  // Cloud cover dulls the specular streaks while wind roughens the water.
  color*=waterLight.rgb;
  color+=detail*waterLight.w*(.029*sin(fine*1.7+time*2.4)*b-.015);
  gl_FragColor=vec4(atlasAir(color,vPosition),1.);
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
  const detail=B.RawTexture.CreateRGBATexture(makeDetailPixels(),128,128,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  detail.wrapU=detail.wrapV=B.Texture.WRAP_ADDRESSMODE;
  detail.uScale=MAP_WIDTH/1.1;detail.vScale=MAP_HEIGHT/1.1;
  if(earth.detailMap){
    earth.detailMap.texture=detail;earth.detailMap.isEnabled=true;
    earth.detailMap.diffuseBlendLevel=.54;earth.detailMap.bumpLevel=0;
  }
  const props=new B.StandardMaterial("Architectural and vegetation geometry",scene);
  props.diffuseColor=new B.Color3(1,1,1);
  props.specularColor=new B.Color3(.025,.025,.025);
  props.backFaceCulling=false;
  const architecture=createBuildingMaterial(B,scene);
  const ground=new B.StandardMaterial("Road and field geometry",scene);
  ground.diffuseColor=new B.Color3(1,1,1);ground.specularColor=new B.Color3(.008,.008,.008);
  ground.backFaceCulling=false;
  const ocean=new B.StandardMaterial("Outer sea",scene);
  ocean.disableLighting=true;
  ocean.diffuseColor=B.Color3.Black();
  ocean.emissiveColor=B.Color3.FromArray(DEEP_SEA_RGB.map(x=>x/255));
  ocean.specularColor=B.Color3.Black();
  const water=new B.ShaderMaterial("Atlas moving water",scene,{vertexSource:waterVertex,fragmentSource:waterFragment},{
    attributes:["position","color","uv"],uniforms:["worldViewProjection","time","span","atlasSky","atlasView","atlasMist","waterLight"]
  });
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
