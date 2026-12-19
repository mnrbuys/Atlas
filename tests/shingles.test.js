import test from 'node:test';
import assert from 'node:assert/strict';
import { paintShingles, shingleStyle } from '../src/render/shingles.js';
import { weatheredRoof } from '../src/render/roof-weathering.js';

const slope = [[0,12],[18,12],[18,0],[0,0]];
const hip = [[0,12],[18,12],[9,0],[9,0]];

function draw(options, face=slope, painter=paintShingles) {
  const fills=[], strokes=[];
  let points=[];
  const pen={
    save(){},restore(){},clip(){},closePath(){},
    beginPath(){points=[];},
    moveTo(x,y){points.push([x,y]);},
    lineTo(x,y){points.push([x,y]);},
    fill(){fills.push({colour:this.fillStyle,points});},
    stroke(){strokes.push({colour:this.strokeStyle,points});},
  };
  painter(pen,face,{finish:'oak',lit:true,seed:36,...options});
  return {fills,strokes};
}

test('site controls timber tone, cut and wear while the two slopes share a finish',()=>{
  const style=shingleStyle('oak',36);
  assert.notDeepEqual(style.wood,shingleStyle('oak',37).wood);
  assert.notEqual(style.width,shingleStyle('oak',37).width);
  assert.notEqual(style.wear,shingleStyle('oak',37).wear);
  const a=draw({roofSeed:36}), b=draw({roofSeed:36,seed:37});
  assert.deepEqual(a,draw({roofSeed:36}));
  assert.equal(a.fills[0].colour,b.fills[0].colour);
  assert.notDeepEqual(a.strokes,b.strokes);
  assert.notEqual(a.fills[0].colour,draw({finish:'ash'}).fills[0].colour);
});

test('shingle courses simplify at distance on gables and spires',()=>{
  for(const face of [slope,hip]){
    const [near,mid,far]=[0,1,2].map(lod=>draw({lod},face));
    assert.ok(near.strokes.length>mid.strokes.length && mid.strokes.length>far.strokes.length);
    assert.equal(near.fills[0].colour,far.fills[0].colour);
    assert.ok(new Set(near.fills.map(f=>f.colour)).size>10);
    for(const {points} of near.fills)assert.ok(points.flat().every(Number.isFinite));
  }
});

test('the snow surface covers shingles and the shaded slope stays darker',()=>{
  const face=lit=>draw({material:'shingles',lit,frozen:true},hip,weatheredRoof);
  assert.deepEqual(face(true).fills.map(f=>f.colour),['#dce4e4']);
  assert.deepEqual(face(false).fills.map(f=>f.colour),['#b8c5c6']);
});
