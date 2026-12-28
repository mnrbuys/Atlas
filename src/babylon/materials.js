import {buildingTexture} from "./building-kit.js";
import { MAP_WIDTH,MAP_HEIGHT,TERRAIN_WIDTH,TERRAIN_HEIGHT } from "../config.js";
import { makeAtlasPixels,makeDetailPixels,DEEP_SEA_RGB } from "./terrain-data.js";

const waterVertex=`
precision highp float;
attribute vec3 position;
attribute vec4 color;
uniform mat4 worldViewProjection;
varying vec3 vPosition;
varying vec4 vColor;
void main(void){
  vPosition=position;vColor=color;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;
const waterFragment=`
precision highp float;
varying vec3 vPosition;
varying vec4 vColor;
uniform float time;
uniform float span;
void main(void){
  vec2 p=vPosition.xz;
  float detail=1.-smoothstep(5.,35.,span);
  // Irregular bands instead of an obvious repeating cross-hatched grid.
  float phase=p.x*15.+p.y*7.+sin(p.y*5.+p.x*2.)*2.+time*.85;
  float fine=p.x*33.-p.y*11.+sin(p.x*7.+p.y*3.)*2.5-time*1.2;
  float a=1.-smoothstep(.35,2.5,fwidth(phase));
  float b=1.-smoothstep(.35,2.5,fwidth(fine));
  float w=sin(phase)*a*.65+sin(fine)*b*.35;
  float glint=pow(max(0.,w),7.)*.19*detail;
  float shimmer=sin(p.x*2.-p.y*3.+time*.25)*.018;
  vec3 color=vColor.rgb*(1.01+detail*w*.055+shimmer)+vec3(.62,.79,.80)*glint;
  gl_FragColor=vec4(color,1.);
}`;

export function createAtlasMaterials(B,scene,terrain) {
  const texture=B.RawTexture.CreateRGBATexture(makeAtlasPixels(terrain),TERRAIN_WIDTH,TERRAIN_HEIGHT,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU=texture.wrapV=B.Texture.CLAMP_ADDRESSMODE;
  texture.anisotropicFilteringLevel=4;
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
    attributes:["position","color"],uniforms:["worldViewProjection","time","span"]
  });
  water.backFaceCulling=false;water.setFloat("time",0);water.setFloat("span",20);
  return {earth,props,architecture,ground,ocean,water};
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
