import { surfaceNoise } from "./sky.js";
import {buildingTexture} from "./building-kit.js";
import { MAP_WIDTH,MAP_HEIGHT,TERRAIN_WIDTH,TERRAIN_HEIGHT } from "../config.js";
import { makeAtlasPixels,makeDetailPixels,DEEP_SEA_RGB } from "./terrain-data.js";

const waterVertex=`
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec3 vPosition;
varying vec4 vColor;
varying vec2 vFlow;
void main(void){
  vFlow=uv;vPosition=position;vColor=color;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;
const waterFragment=`
precision highp float;
varying vec3 vPosition;
varying vec4 vColor;
varying vec2 vFlow;
uniform float time;
uniform float span;
uniform vec3 eye;
uniform vec3 sunRay;
uniform vec3 lightTint;
uniform float sunset;
${surfaceNoise}
float ripple(vec2 p){
  p+=vec2(.16,-.07)*(noise2d(p*4.)-.5);
  float a=p.x*24.+p.y*15.+sin(p.y*9.+p.x*3.)*2.;
  float b=p.x*55.-p.y*21.+sin(p.x*7.+p.y*3.)*2.5;
  return sin(a)*.62*(1.-smoothstep(.5,3.,fwidth(a)))+sin(b)*.38*(1.-smoothstep(.5,3.,fwidth(b)));
}
void main(void){
  vec2 p=vPosition.xz;
  float detail=1.-smoothstep(5.,35.,span);
  // Channel UVs store downstream velocity. Standing water stores the
  // signed-distance magnitude and a separate sea/lake discriminator.
  bool channel=vFlow.y>-2.;
  vec2 current=channel?vFlow:vec2(.036,.021);
  float rapid=channel?smoothstep(.14,.39,length(current)):0.;
  // Cross-fade two advected samples before their coordinates stretch.
  float t=fract(time*.41),s=fract(t+.5);
  float w=mix(ripple(p-current*t*2.44),ripple(p-current*s*2.44),abs(2.*t-1.));
  float chop=noise2d(p*vec2(5.,12.)-time*.22)-.5;
  vec3 normal=normalize(vec3(.115*w+.16*chop,1.,.14*chop+.053*sin(p.x*12.+w*2.+time)));
  vec3 reflected=reflect(-eye,normal);
  float fresnel=.035+.6*pow(1.-max(0.,dot(eye,normal)),3.);
  vec3 sky=mix(vec3(.92,.88,.77),vec3(.44,.65,.84),clamp(reflected.y,0.,1.));
  float glint=pow(max(0.,dot(reflected,-sunRay)),45.);
  vec3 color=mix(vColor.rgb*(1.+.095*w*detail),sky,fresnel*detail)+vec3(.115,.108,.085)*glint*detail*(.54+chop);
  float foam=rapid*smoothstep(.24,.84,w);
  if(!channel&&vFlow.y< -3.5){
    float crest=sin(26.*vFlow.x+time*2.35+w*1.2+chop*2.);
    foam=(1.-smoothstep(.025,.41,vFlow.x))*smoothstep(.39,.93,crest);
  }
  color=mix(color,vec3(.85,.91,.86),.77*foam*detail)*lightTint;
  color+=vec3(.17,.078,.033)*sunset*detail*smoothstep(.14,1.04,w+chop);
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
  props.backFaceCulling=false;props.twoSidedLighting=true;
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
    attributes:["position","color","uv"],uniforms:["worldViewProjection","time","span","eye","lightTint","sunRay","sunset"]
  });
  water.backFaceCulling=false;water.setFloat("time",0);water.setFloat("span",20);
  water.setVector3("lightTint",new B.Vector3(1,1,1));
  water.setVector3("sunRay",new B.Vector3(.68,-1,-.55).normalize());
  water.setFloat("sunset",0);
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
