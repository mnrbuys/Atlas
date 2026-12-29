import { trunkProfile } from "./wood.js";
import { meadowCell, tuft } from "./meadow.js";
import { Biome, MAP_WIDTH, MAP_HEIGHT, TERRAIN_TILE_SPAN, WOODLAND_BIOMES } from "../config.js";
import { hash, perlin } from "../math.js";
import { project } from "../world/grid.js";
import { sampleAt, toScene } from "./terrain-data.js";

const scale=(color,factor)=>color.map(x=>Math.round(x*factor));

function tree(props,leaves,u,v,y,biome,i,j,patch,silhouettes,options) {
  const {detail,spread,accent,cluster,distant,close,fringe,lobes}=options;
  const seed=Math.floor(hash(i,j,21)*100000);
  const pine=biome===Biome.PINEWOOD||biome===Biome.UPLAND_BIRCH&&hash(i,j,67)<.30;
  const birch=!pine&&(biome===Biome.UPLAND_BIRCH||hash(i,j,68)<.12);
  const willow=biome===Biome.WET_WOODLAND&&!birch;
  const palette=pine?[47,74,64]:birch?[103,124,78]:willow?[76,102,69]:
    biome===Biome.BEECH_WOODLAND?[88,105,65]:biome===Biome.ROYAL_FOREST?[56,85,51]:[64,89,56];
  const warmth=hash(i,j,87),light=.78+.36*hash(i,j,88)+patch*.32;
  const base=palette.map((c,k)=>Math.round(c*light+[12,9,3][k]*warmth));
  const age=hash(i,j,15),h=(.14+age*.19)*(1+patch*.31)*(fringe?.53+.42*hash(i,j,463):1);
  const trunk=(.009+age*.018)*(fringe?.72:1);
  if(cluster||distant){
    // Offset the smaller shoulder towards the light or shade. Each lobe
    // uses just the visible upper fan at regional scales.
    const radius=h*(distant?.72:.61)*spread;
    if(pine)props.cone(u,v,y-.005,radius*.74,h*1.23,base,5);
    else{
      leaves.canopy(u,v,y-.004,radius,radius*.9,h*1.24,scale(base,.86),seed,5,2,.31,true);
      if(lobes){
        const a=hash(i,j,72)*Math.PI*2;
        leaves.canopy(u+radius*.59*Math.cos(a),v+radius*.59*Math.sin(a),y+h*.19,
          radius*.64,radius*.57,h*.84,scale(base,.82+.23*hash(i,j,441)),seed+1,5,2,.34,true);
      }
    }
    return;
  }
  const species=pine?"pine":birch?"birch":willow?"willow":"oak";
  const bark=birch?[177,169,149]:pine?[111,81,59]:willow?[105,91,69]:[104,79,59];
  const stem=trunkProfile(u,v,y,h,trunk*.48,seed,species,close);
  props.wood(stem.knots,bark,seed,close?9:detail?7:5,birch);
  const width=h*spread*(pine?.35:birch?.30:willow?.61:.40+hash(i,j,76)*.23);
  silhouettes?.push({u,v,y,h:h*1.23,rx:width,rz:width*.91,type:pine?76:153});
  if(pine){
    // Keep the needles out of the deciduous seasonal material.
    if(!detail){
      props.cone(u,v,y+h*.19,width,h*.69,scale(base,.78),5);
      props.cone(u,v,y+h*.65,width*.60,h*.57,scale(base,1.18),5);
      return;
    }
    // Overlapping whorls with uneven hanging tips, narrower at the leader.
    for(let tier=0;tier<5;tier++){
      const radius=width*(1-tier*.164),phase=hash(seed,tier)*6.283;
      const root=y+h*(.21+tier*.175);
      const tip=toScene(u,v,root+h*(.45-tier*.034));
      const needles=Array.from({length:12},(_,n)=>{
        const a=phase+n*Math.PI/6;
        const r=radius*((n%2?.48:.78)+hash(n,tier,seed)*.28);
        return toScene(u+r*Math.cos(a),v+r*Math.sin(a),root+(n%2?.085:-.035)*h);
      });
      for(let n=0;n<12;n++){
        const light=.73+tier*.084+hash(seed,n,tier)*.18;
        props.face([needles[n],needles[(n+1)%12],tip],
          [scale(base,light*.86),scale(base,light*.92),scale(base,light*1.21)]);
      }
    }
    return;
  }
  const angle=hash(i,j,72)*Math.PI*2;
  if(detail){
    // Tapered limbs emerge from the actual curved centreline. Three-dimensional
    // cross sections cast rounded shadows and remain solid from every bearing.
    for(let k=0;k<(close?3:2);k++){
      const a=angle+2.4*k,dx=Math.cos(a),dz=Math.sin(a);
      const t=.29+.13*hash(seed,k),hi=y+h*(.61+.13*hash(seed,k,2));
      const [x,z,lo]=stem.centre(t),r=trunk*(.28+.10*hash(seed,k,44));
      props.wood([[x,z,lo,r],
        [x+dx*width*.32,z+dz*width*.32,lo+(hi-lo)*.64,r*.67],
        [u+dx*width*.66,v+dz*width*.66,hi,r*.18]],
        bark,seed+k+311,close?6:5,birch);
    }
  }
  const dx=Math.cos(angle)*width,dz=Math.sin(angle)*width;
  if(accent){
    // Smaller sunlit tufts above the main crown vary the skyline, without
    // relocating the tree or changing the footprint used by reflections.
    for(let t=0;t<2;t++){
      const a=angle+t*2.74,r=width*(.39+.21*hash(i,j,83+t));
      const radius=width*(.34+.19*hash(i,j,89+t));
      leaves.canopy(u+r*Math.cos(a),v+r*Math.sin(a),y+h*(1.01+.08*hash(i,j,98+t)),
        radius,radius*.91,h*.20,scale(base,1.03+.10*hash(i,j,64+t)),seed+10+t,5,3,.24,false,2);
    }
  }
  const sprays=detail?(accent?10:7)+(close?5:0):lobes?3:0;
  leaves.canopy(u+dx*.1,v+dz*.1,y+h*.81,width,width*.91,h*(birch?.62:willow?.37:.36+.17*hash(seed,93)),
    base,seed,detail?8:lobes?6:5,detail?4:lobes?3:2,.26,false,sprays);
  if(willow&&detail){
    for(let k=0;k<6;k++){
      const a=k*Math.PI/3;
      leaves.canopy(u+h*.34*Math.sin(a),v+h*.34*Math.cos(a),y+h*.56,h*.14,h*.14,h*.38,base,seed+k,5,2,.21);
    }
  }else if(detail){
    // Staggered side lobes break the identical orientation of adjacent crowns.
    leaves.canopy(u+dx*.56,v+dz*.56,y+h*.73,width*.66,width*.58,h*.33,scale(base,1.09),seed+1,6,3,.27,false,3);
    if(age>.33)leaves.canopy(u-dx*.52,v-dz*.52,y+h*.67,width*.64,width*.72,h*.31,scale(base,.89),seed+2,6,3,.29,false,3);
  }
}

// Small deadfalls and shade plants share the parent tree's dry, clear
// anchor. Keep them in the same batches so clearing land removes both.
function forestFloor(props,leaves,u,v,y,i,j){
  const seed=hash(i,j,612);
  if(seed>.38)return;
  const a=hash(i,j,613)*Math.PI*2;
  const x=u+.06*Math.sin(a),z=v+.06*Math.cos(a);
  if(seed<.08){
    const dx=Math.cos(a),dz=Math.sin(a);
    props.wood([[x-dx*.055,z-dz*.055,y+.008,.012],
      [x+dx*.055,z+dz*.055,y+.009,.009]],[91,73,52],i*31+j,7,false,true);
    props.wood([[x,z,y+.013,.004],[x+.026*Math.cos(a+.71),z+.026*Math.sin(a+.71),y+.019,.002]],
      [108,86,60],i*31+j+5,5);
  }else{
    const r=.023+seed*.071;
    leaves.canopy(x,z,y+r*.54,r*1.36,r,r*.87,[80,112,52],i*31+j,5,2,.42);
    for(let k=0;k<5;k++){
      const dx=Math.cos(a+2.4*k),dz=Math.sin(a+2.4*k);
      props.face([toScene(x,z,y),toScene(x+dx*r-dz*.014,z+dz*r+dx*.014,y+r),
        toScene(x+dx*r*1.63,z+dz*r*1.63,y+r*1.65)],[[47,76,37],[97,132,59],[159,164,70]]);
    }
  }
}

// Sparse reed fans and weathered shingle use the same water classifier as
// the original map. All props live in the invalidatable decoration batch.
function bankDetail(props,u,v,y,i,j,s) {
  const stone=s.channel?Number(s.gravel):s.fresh?.18:s.rock;
  const reed=s.channel?s.reeds:s.fresh||s.marsh>.4;
  const r=hash(i,j,240);
  if(reed&&r<.76){
    for(let k=0;k<7;k++){
      const angle=k*2.4,dx=Math.cos(angle),dz=Math.sin(angle);
      const x=u+dx*.022,z=v+dz*.022,h=.04+hash(i,j,247+k)*.092;
      const tip=toScene(x+dx*.022+.013,z+dz*.021,y+h);
      props.face([toScene(x-dz*.009,z+dx*.009,y-.004),toScene(x+dz*.009,z-dx*.009,y-.004),tip],
        [[85,92,48],[95,99,56],[181,168,87]]);
    }
  }else if(r<.13+.72*stone){
    const radius=.021+(.023+.09*stone)*hash(i,j,246)**2;
    const col=scale([119,119,103],.72+hash(i,j,241)*.47);
    props.canopy(u,v,y,radius,radius*.72,radius*.65,col,i*71+j,6,3,.36);
    if(s.channel&&stone)for(let k=0;k<3;k++){
      const a=6.283*hash(i,j,532+k),r=.008+.016*hash(i,j,535+k);
      const d=radius+r+hash(i,j,538+k)*.044;
      props.canopy(u+d*Math.cos(a),v+d*Math.sin(a),y,r,r*.78,r*.54,
        scale([169,163,138],.81+.31*hash(i,j,541+k)),i+j+k,5,2,.25);
    }
  }
}

// Pick a representative of each nested block of cells. A coarser view can
// drop trees, but every retained tree has its fine-scale position and seed.
function representative(i,j,skip){
  while(skip>1){
    const choice=Math.floor(hash(i,j,103+skip)*4);
    skip/=2;
    if(choice&1)i+=skip;
    if(choice&2)j+=skip;
  }
  return [i,j];
}

// Sample a warped neighbourhood at each persistent planting site. Uniform
// jitter over one cell gives bilinear biome probabilities between centres.
// A second, shorter offset breaks up the straight ends of isolated copses.
export function coverAt(terrain,u,v,i,j,id){
  const offset=(seed)=>TERRAIN_TILE_SPAN*(hash(i,j,seed)-.5+
    .48*(hash(i,j,seed+1)-.5)+.93*perlin(u*.62,v*.62,seed+2)+.33*perlin(u*1.7,v*1.7,seed+3));
  const other=sampleAt(terrain,u+offset(416),v+offset(420));
  if(!terrain.land[other]||terrain.lake[other]||terrain.estuary[other])return terrain.biome[id];
  return terrain.biome[other];
}

export function buildHabitat(terrain,bounds,world,height,props,leaves,meadow,silhouettes,quality="balanced") {
  const {buildings,fields,waterways}=world;
  const detail=bounds.step<=.25,skip=detail?1:bounds.step<=.5?2:bounds.step<=1?4:8;
  // Samples nest across zooms. Between the retained trunks draw compact
  // crown groups, avoiding a fourfold jump in empty space at each boundary.
  const economy=quality==="performance",rich=quality==="high";
  const spacing=!detail&&!economy?skip/2:skip;
  const cell=.25,stride=cell*spacing,water={};
  const spread=detail?1:Math.min(3.7,Math.pow(skip,economy?.75:.58));
  for(let row=Math.floor(bounds.v0/stride);row*stride<bounds.v1;row++)
    for(let col=Math.floor(bounds.u0/stride);col*stride<bounds.u1;col++){
      const [i,j]=representative(col*spacing,row*spacing,spacing);
      const u=(i+.08+hash(i,j,1)*.84)*cell,v=(j+.08+hash(i,j,2)*.84)*cell;
      if(u<bounds.u0||v<bounds.v0||u>=bounds.u1||v>=bounds.v1||u<0||v<0||u>=MAP_WIDTH||v>=MAP_HEIGHT)continue;
      const id=sampleAt(terrain,u,v);
      const land=terrain.land[id]&&!terrain.lake[id]&&!terrain.estuary[id];
      if(!land&&(!detail||terrain.seaDepth?.[id]>15||terrain.lakeDistance?.[id]<-15))continue;
      const near=(terrain.streamDistance?.[id]??100)<35||(terrain.coast?.[id]??100)<35||
        (terrain.lakeDistance?.[id]??100)<35||terrain.pond?.[id];
      const biome=land?coverAt(terrain,u,v,i,j,id):terrain.biome[id];
      const wood=WOODLAND_BIOMES.has(biome),fringe=wood&&!WOODLAND_BIOMES.has(terrain.biome[id]);
      const tuftHere=meadow&&meadowCell(biome,i,j,bounds.step);
      const crag=biome===Biome.MOUNTAIN||biome===Biome.CRAG;
      const heath=biome===Biome.HEATHER_MOOR||biome===Biome.GORSE_HEATH;
      const wetland=biome===Biome.FEN||biome===Biome.MARSH||biome===Biome.SALT_MARSH||biome===Biome.BLANKET_BOG;
      const open=biome===Biome.GRASSLAND||biome===Biome.HAY_MEADOW||biome===Biome.CHALK_DOWNS;
      const copse=open&&bounds.step<=.5&&hash(i,j,369)<.15&&perlin(u*.84,v*.84,371)>.24;
      const grass=copse||tuftHere||detail&&hash(i,j,5)>(heath?.53:wetland?.65:crag?.86:.945);
      if(!(land&&(wood||grass))&&!(detail&&near&&waterways?.sampleSurface))continue;
      let cluster=false;
      if(spacing!==skip){
        const [a,b]=representative(Math.floor(i/skip)*skip,Math.floor(j/skip)*skip,skip);
        cluster=a!==i||b!==j;
        if(cluster&&!rich&&hash(i,j,15)<.18)continue;
      }
      if(near&&waterways){
        const [x,y]=project(u,v);
        if(detail&&waterways.sampleSurface){
          waterways.sampleSurface(x,y,water);
          if(water.edge<7){
            if(water.edge>.8&&!buildings.buildingAt(u,v)&&!fields.fieldAt(u,v)&&!world.nearRoad(u,v))
              bankDetail(props,u,v,height(u,v),i,j,water);
            continue;
          }
        }else if(waterways.waterDistance(x,y)<7)continue;
      }else if(near&&terrain.channel[id])continue;
      if(!land||(!wood&&!grass))continue;
      const patch=perlin(u*.48,v*.48,37);
      const gap=wood&&hash(i,j,3)<.14-patch*.65;
      if(gap&&(!detail||hash(i,j,12)>.37))continue;
      if(buildings.buildingAt(u,v)||fields.fieldAt(u,v)||world.nearRoad(u,v))continue;
      const y=height(u,v);
      if(copse){
        tree(props,leaves,u,v,y,Biome.OAK_WOODLAND,i,j,patch,silhouettes,{detail,spread:.81,close:bounds.step<=.125});
      }else if(heath){
        if(patch<-.13)continue;
        const r=.038+hash(i,j,322)*.067;
        const tint=biome===Biome.GORSE_HEATH?[115,119,54]:[123,89,100];
        props.canopy(u,v,y+r*.25,r,r*.79,r*.62,scale(tint,.77+hash(i,j,320)*.44),i+j,6,3,.42);
      }else if(wetland){
        bankDetail(props,u,v,y,i,j,{channel:true,reeds:true,gravel:false});
      }else if(tuftHere)tuft(meadow,u,v,y,i,j,patch,biome,bounds.step<=.125);
      else if(wood&&!gap){
        const full=detail&&(!economy||bounds.step<=.125);
        const accent=full&&hash(i,j,15)>(rich?.17:bounds.step<=.125?.30:.76);
        const lobes=!economy&&bounds.step<=2&&hash(i,j,464)<(rich?.92:bounds.step<=1?.63:.32);
        tree(props,leaves,u,v,y,biome,i,j,patch,silhouettes,
          {detail:full,spread,accent,cluster,distant:bounds.step>=1,close:bounds.step<=.125,fringe,lobes});
        if(bounds.step<=.125||rich&&detail&&hash(i,j,481)<.38)forestFloor(props,leaves,u,v,y,i,j);
      }
      else if(crag||(!wood&&hash(i,j,28)<.115)){
        const r=.019+hash(i,j,29)*(crag?.095:.032);
        props.canopy(u,v,y+.005,r,r*.79,r*.62,[137,132,112],i+j,6,3,.2);
      }else if(gap||hash(i,j,5)>.991){
        const r=gap?.046+.047*hash(i,j,132):.04;
        leaves.canopy(u,v,y+r*.57,r,r*.91,r*.79,[89,116,57],i+j,6,3,.35);
      }else if(biome===Biome.GRASSLAND||biome===Biome.HAY_MEADOW){
        const straw=patch>.06?[183,165,92]:[121,147,72];
        for(let k=-1;k<=1;k++){
          const x=u+k*.014,z=v+hash(i,j,30+k)*.03;
          props.face([toScene(x-.009,z,y+.004),toScene(x+.009,z,y+.004),
            toScene(x+k*.018,z+.01,y+.025+hash(i,j,51+k)*.027)],straw);
        }
      }
    }
}
