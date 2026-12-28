import { clamp,hash } from "../math.js";

// One seeded batch in clip space. The visible prefix changes with viewport
// area, weather intensity and zoom. All movement happens in the vertex shader.
const MAX_DROPS=768;
export const rainVertex=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform vec4 weather;
uniform vec2 viewport;
uniform float drift;
varying vec2 vLocal;
varying float vOpacity;
void main(){
  float time=weather.x, snow=weather.y, wind=weather.z;
  float depth=position.z;
  float speed=mix(470.+depth*370.,22.+depth*46.,snow);
  float gust=wind*(1.+.18*sin(1.7*time+position.y*9.));
  vec2 extent=viewport+vec2(64.);
  vec2 offset=vec2(drift,speed*time);
  offset.x+=snow*sin(time*1.25+position.y*31.)*(6.+depth*11.);
  vec2 centre=fract(position.xy+offset/extent)*extent-32.;
  float radius=mix(.42+depth*.4,.86+depth*1.75,snow);
  vec2 local=uv*vec2(radius,mix(5.+depth*9.,radius,snow));
  local.x+=local.y*gust/speed*(1.-snow);
  vec2 clip=(centre+local)/viewport*2.-1.;
  gl_Position=vec4(clip.x,-clip.y,0.,1.);
  vLocal=uv;
  vOpacity=(.34+.66*depth)*weather.w;
}`;
export const rainFragment=`
precision highp float;
uniform vec4 weather;
varying vec2 vLocal;
varying float vOpacity;
void main(){
  float edge=mix(abs(vLocal.x),length(vLocal),weather.y);
  float fade=(1.-smoothstep(.22,1.,edge))*(1.-.42*abs(vLocal.y));
  gl_FragColor=vec4(mix(vec3(.73,.84,.96),vec3(.96,.98,1.),weather.y),fade*vOpacity);
}`;

export function dropCount(width,height,strength,span){
  return Math.round(Math.min(MAX_DROPS,width*height/2300)*strength*clamp((65-span)/42,0,1));
}

export function createPrecipitation(B,scene){
  let mesh,material,lastTime=0,drift=0;
  const weather=new B.Vector4(),viewport=new B.Vector2();
  function prepare(){
    const data=new B.VertexData();
    data.positions=new Float32Array(MAX_DROPS*12);
    data.uvs=new Float32Array(MAX_DROPS*8);
    data.indices=new Uint16Array(MAX_DROPS*6);
    for(let i=0;i<MAX_DROPS;i++){
      const n=i*4,seed=[hash(i,1,788),hash(i,1,789),hash(i,1,790)];
      for(let k=0;k<4;k++)data.positions.set(seed,(n+k)*3);
      data.uvs.set([-1,-1,1,-1,1,1,-1,1],i*8);
      data.indices.set([n,n+1,n+2,n,n+2,n+3],i*6);
    }
    mesh=new B.Mesh("Local precipitation",scene);
    data.applyToMesh(mesh);
    material=new B.ShaderMaterial("Rain and snow",scene,{vertexSource:rainVertex,fragmentSource:rainFragment},
      {attributes:["position","uv"],uniforms:["weather","viewport","drift"],needAlphaBlending:true});
    material.disableDepthWrite=true;material.backFaceCulling=false;
    mesh.material=material;mesh.renderingGroupId=2;mesh.alwaysSelectAsActiveMesh=true;
    mesh.isPickable=false;mesh.freezeWorldMatrix();
  }
  return (time,state,span,alpha,width,height)=>{
    const {snow,wet,storm}=state;
    const elapsed=time-lastTime;lastTime=time;
    const count=dropCount(width,height,snow+wet,span);
    if(!count){if(mesh?.isEnabled())mesh.setEnabled(false);return;}
    if(!mesh)prepare();
    if(!mesh.isEnabled())mesh.setEnabled(true);
    mesh.subMeshes[0].indexCount=count*6;
    const wind=(-.97437*Math.sin(alpha)-.22495*Math.cos(alpha))*(snow?20:124+100*storm);
    drift=(drift+elapsed*wind)%(width+64);
    material.setFloat("drift",drift);
    material.setVector4("weather",weather.set(time,snow?1:0,wind,(snow?.92:.48+.12*storm)*(.55+.45*(snow+wet))));
    material.setVector2("viewport",viewport.set(width,height));
  };
}
