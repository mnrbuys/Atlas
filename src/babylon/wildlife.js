import { hash } from "../math.js";
import { MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { sampleAt, toScene, heightAt } from "./terrain-data.js";

export const FLIGHT_CELL=12;
// The centres stay in world space when the player pans or turns. Generate
// one small flock per cell and share one draw call across the whole view.
export function flightPaths(terrain,col,row){
  const birds=[];
  for(let x=col-1;x<=col+1;x++)for(let z=row-1;z<=row+1;z++){
    const u=(x+.28+.44*hash(x,z,611))*FLIGHT_CELL;
    const v=(z+.28+.44*hash(x,z,612))*FLIGHT_CELL;
    if(u<0||v<0||u>=MAP_WIDTH||v>=MAP_HEIGHT)continue;
    const id=sampleAt(terrain,u,v);
    const shore=terrain.land[id]?terrain.coast:terrain.seaDepth;
    const gull=terrain.estuary[id]||terrain.lake[id]||(shore?.[id]??100)<30;
    if(!terrain.land[id]&&!gull)continue;
    const height=heightAt(terrain,u,v)+1.24+.56*hash(x,z,613);
    const phase=hash(x,z,614)*6.28;
    for(let i=0;i<2+Math.floor(hash(x,z,615)*3);i++){
      birds.push({origin:toScene(u,v,height+i*.072),gull:Boolean(gull),
        phase:phase-.13*i,radius:3.6+.45*(i%2)-.1*i,seed:hash(x,z,617+i)});
    }
  }
  return birds;
}

export function flock(batch,paths){
  for(const {origin,gull,phase,radius,seed} of paths){
    const white=gull?[229,229,211]:[40,43,47],dark=gull?[69,76,81]:[23,26,30];
    // uv stores coordinates along/across the body in its flight plane.
    const face=(points,col)=>{
      batch.face(points.map(()=>origin),col);
      for(const [forward,side] of points){
        batch.uvs.push(forward,side);
        batch.uvs2.push(phase,radius);
        // The opaque shader uses the fourth colour channel for wing timing.
        const vertex=batch.uvs.length/2-1;
        batch.colors[vertex*4+3]=seed;
      }
    };
    face([[.079,0],[-.017,.02],[-.042,0],[-.017,-.02]],white);
    face([[0,0],[-.081,.023],[-.081,-.023]],dark);
    for(const s of [-1,1]){
      const joint=[.035,s*.075],elbow=[-.017,s*.074];
      face([[.029,0],joint,elbow,[-.036,0]],white);
      face([joint,[-.02,s*.155],elbow],dark);
    }
  }
}

export const birdVertex=`
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute vec2 uv;
attribute vec2 uv2;
uniform mat4 worldViewProjection;
uniform float time;
uniform vec3 tint;
varying vec3 pigment;
void main(){
  float a=uv2.x+time*.31;
  vec2 axis=vec2(cos(a),sin(a)), tangent=vec2(-axis.y,axis.x);
  float flap=smoothstep(-.42,.36,sin(1.65*time+color.a*4.));
  float beat=sin(24.*time+color.a*6.)*flap;
  float tip=abs(uv.y);
  float lift=tip*(.15+.53*beat)+max(tip-.075,0.)*(beat*.54-.31);
  vec3 p=position;
  p.xz+=axis*(uv2.y+uv.y*(1.-.27*beat*beat))+tangent*uv.x;
  p.y+=.19*sin(2.*a)+lift+uv.y*.24;
  pigment=color.rgb*tint;
  gl_Position=worldViewProjection*vec4(p,1.);
}`;
