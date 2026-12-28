// Rig coordinates are in thousandths of a map tile. Forward is +Z, and
// each mesh's origin is its joint. A single vertex-colour material serves
// every part, with one source mesh per silhouette/palette combination.
class Shape {
  positions=[];indices=[];colors=[];
  face(points,color){
    const n=this.positions.length/3;
    const rgb=[color>>16,(color>>8)&255,color&255].map(v=>v/255);
    for(const p of points){this.positions.push(...p);this.colors.push(...rgb,1);}
    for(let i=1;i<points.length-1;i++)this.indices.push(n,n+i+1,n+i);
  }
  // A stack of elliptical sections [height, half width, half depth, x, z].
  loft(rows,color,sides=7){
    let prev;
    for(const [y,w,d,x=0,z=0] of rows){
      const ring=[];
      for(let i=0;i<sides;i++){
        const a=(i+.5)*2*Math.PI/sides,k=sides===4?Math.SQRT2:1;
        ring.push([x+Math.sin(a)*w*k,y,z+Math.cos(a)*d*k]);
      }
      if(!prev)this.face([...ring].reverse(),color);
      else for(let i=0;i<sides;i++){
        const j=(i+1)%sides;
        this.face([prev[i],prev[j],ring[j],ring[i]],color);
      }
      prev=ring;
    }
    this.face(prev,color);
  }
  box(x,y,z,w,h,d,c){
    this.loft([[y-h/2,w/2,d/2,x,z],[y+h/2,w/2,d/2,x,z]],c,4);
  }
  oval(x,y,z,w,h,d,c,n=7){
    this.loft([[-.94,.47],[-.4,.92],[.28,1],[.94,.55]].map(([t,r])=>[y+t*h,r*w,r*d,x,z]),c,n);
  }
}

export function figurePool(B,scene){
  const sources=new Map();
  let material;
  return function instance(parent,key,name,metadata,build,x=0,y=0,z=0){
    let source=sources.get(key);
    if(!source){
      if(!material){
        material=new B.StandardMaterial("Wool, linen and hide",scene);
        material.specularColor=new B.Color3(.02,.02,.02);
      }
      const data=new Shape();
      build(data);
      source=new B.Mesh("Model "+key,scene);
      const vertices=new B.VertexData();
      vertices.positions=data.positions;vertices.indices=data.indices;
      vertices.colors=data.colors;vertices.normals=[];
      B.VertexData.ComputeNormals(data.positions,data.indices,vertices.normals);
      vertices.applyToMesh(source);
      source.material=material;source.isVisible=false;source.isPickable=false;
      sources.set(key,source);
    }
    const part=source.createInstance(name);
    part.parent=parent;part.position.set(x,y,z);
    part.metadata=metadata;part.isPickable=!!metadata?.person;
    return part;
  };
}

const leather=0x593822,skin=0xcf966a,linen=0xdec692,iron=0x626966;
const coats=[0x496887,0x8d4336,0x687845,0xc08839,0x6a555f];
export function tunic(m,index){
  const wool=coats[index];
  m.loft([[-9,16,12],[6,11,8],[22,14,10],[28,8,6]],wool,8);
  m.loft([[-9.4,16.3,12.3],[-7,15.6,11.8]],linen,8);
  m.loft([[3,12.6,9.5],[7,12,9]],leather,8);
  m.box(0,5,9,5,3.5,2,0xce9b48);
  m.loft([[24,11,9],[29,7,6]],linen,8);
  m.box(0,30,0,9,7,9,skin);
}
export function head(m,style){
  const hair=[0x5b3b2a,0x955930,0x433128][style];
  m.oval(0,8,0,10,11,10,skin,8);
  m.box(0,7,10,3,4,3,skin);
  for(const s of [-1,1]){
    m.box(4*s,10,9.4,1.9,2.1,1.4,0x30241c);
    m.box(9*s,8,0,2.6,4,4,skin);
    m.box(8*s,12,-2,4,8,9,hair);
  }
  m.oval(0,11,-4,10.4,10,8,hair);
  if(style===0){
    m.loft([[13,11,11],[16,12,11],[21,7,8,1,-1]],0x824634);
    m.loft([[13,12,12],[15,12,12]],0x553528);
  }else if(style===1){
    m.loft([[13,18,18],[15,12,12],[21,8,8]],0xd1a359,10);
    m.loft([[15,12.3,12.3],[17,11,11]],leather,10);
  }else{
    m.loft([[13,11.6,11.6],[19,10,10,0,-1],[22,6,6,0,-3]],0xe1d4ad);
    m.loft([[-4,12,8,0,-9],[15,11,8,0,-6]],0xcbbb92);
  }
}
export function sleeve(m){m.loft([[-15,4,4],[-2,5.5,5.5],[2,4,4]],linen,6);}
export function forearm(m){
  m.loft([[-11,3.4,3.5],[1,4.3,4.3]],0xb37c59,6);
  m.loft([[-4,4.6,4.6],[1.5,4.7,4.7]],linen,6);
  m.box(0,-13,0,7,7,7,skin);
}
export function thigh(m){m.loft([[-17,4.6,5],[2,6,6]],0x514840,6);}
export function boot(m){
  m.loft([[-16,4.2,4.2],[-5,5,5],[1,4.5,4.5]],0x493124,6);
  m.box(0,-16,2.3,9.6,6,14,0x39291f);
}
export const equipment={
  hammer(m){
    m.box(0,11,0,4,34,4,0x93592d);
    m.box(0,28,0,10,10,19,iron);
    m.box(0,28,10,11,11,3,0x9e9b88);
  },
  hoe(m){
    m.box(0,12,0,3.8,69,3.8,0x945f37);
    m.box(0,45,5,18,4,14,iron);
  },
  sickle(m){
    m.box(0,5,0,4,20,4,leather);
    // Hooked blade in the forward swing plane.
    for(let j=0;j<7;j++){
      const edge=(i,r,x)=>[x,15+r*Math.sin(i*.4),13-r*Math.cos(i*.4)];
      const a=edge(j,15,-1),b=edge(j+1,15,-1),c=edge(j+1,11,-1),d=edge(j,11,-1);
      m.face([a,b,c,d],iron);
      m.face([d,c,b,a].map(([,y,z])=>[1,y,z]),iron);
      m.face([a,edge(j,15,1),edge(j+1,15,1),b],0xc1c1ad);
    }
  },
  sack(m){
    m.oval(0,0,0,15,18,12,0xc09b60);
    m.loft([[14,8,7],[18,5,4],[23,8,7]],0xd5b577);
    m.box(0,17,0,13,3,11,leather);
  },
  seedbag(m){
    m.loft([[-9,7,7],[7,11,10]],0x956738);
    m.loft([[6,11.5,10.5],[9,11.5,10.5]],0xce9c51);
    m.oval(0,8,0,9,2.5,8,0xd7b869);
  }
};
