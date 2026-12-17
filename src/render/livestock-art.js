import { hash } from "../math.js";
import { structureSurface } from "./building-art.js";
import { edgeDistance, fieldCells, fieldContains, fieldPoly } from "../systems/field-shape.js";
import { feedingSpot, livestockOf } from "../systems/Livestock.js";
import { project, unproject, PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";

// Cattle and sheep standing in a pasture. Each animal is its own small
// sprite so it depth-sorts with the hedges and buildings around it, the same
// way the hedge pieces and harvest sheaves do.
//
// Scale follows the villagers (about 4.2 world units tall): a cow stands
// about 2.7 at the withers and 4.6 long, a sheep about 1.5 and 2.6. Young
// start at under half size and grow with age. Coats are muted, weathered
// field colours with no outlines, lit from above.

// Far views draw fewer animals; the inspector still reports the full herd.
const SHOWN = [Infinity, 40, 16];
const RESOLUTION = [6, 3, 1.5];
const STAGES = [.45, .6, .72, .86, 1];

// Growth stage 0-4 from the animal's age; 4 is fully grown.
function stage(animal, kind, tick) {
  const age = Math.max(0, tick - animal.born);
  return age >= kind.mature ? 4 : Math.min(3, Math.floor(4 * age / kind.mature));
}

// Changes whenever an animal is born or moves up a growth stage, so the
// renderer can rebuild the herd only then.
export function herdKey(field, tick, lod) {
  const kind = livestockOf(field), herd = field.herd ?? [];
  if (!kind || !herd.length) return "";
  return herd.slice(0, SHOWN[lod] ?? 16).map(animal => stage(animal, kind, tick)).join("");
}

// Stable grazing spots. Animals keep loosely together in a few groups, stay
// clear of the hedge and do not stand on top of each other. Spot i depends
// only on the animals before it, so a growing herd never reshuffles.
function spots(field, count, spacing) {
  const poly = fieldPoly(field), seed = field.id | 0;
  const cells = fieldCells(field).map(([u, v]) => [u + CELL / 2, v + CELL / 2]);
  if (!cells.length) return [];
  const margin = Math.min(.2,(field.u1-field.u0)*.24,(field.v1-field.v0)*.24);
  const inner = cells.filter(([u, v]) => edgeDistance(poly, u, v) >= margin);
  const pool = inner.length ? inner : cells;
  const groups = Math.max(1, Math.min(4, Math.ceil(count / 7)));
  const centres = Array.from({length: groups}, (_, g) => pool[Math.floor(hash(seed, g, 951) * pool.length)]);
  const placed = [];
  const fits = ([u, v], gap) => fieldContains(field, u, v) && edgeDistance(poly, u, v) >= margin * .8
    && placed.every(p => Math.hypot(p[0] - u, p[1] - v) >= gap);
  for (let i = 0; i < count; i++) {
    const centre = centres[i % groups];
    let spot = null;
    for (let attempt = 0; attempt < 14 && !spot; attempt++) {
      const angle = hash(seed, i * 16 + attempt, 952) * Math.PI * 2;
      const reach = (.06 + hash(seed, i * 16 + attempt, 953) * .5) * (1 + attempt * .12);
      const p = [centre[0] + Math.cos(angle) * reach, centre[1] + Math.sin(angle) * reach];
      if (fits(p, spacing)) spot = p;
    }
    // A crowded or narrow pasture: any free cell, then any cell at all.
    if (!spot) {
      const start = Math.floor(hash(seed, i, 954) * pool.length);
      for (let k = 0; k < Math.min(24,pool.length) && !spot; k++) {
        const p = pool[(start + k * 7) % pool.length];
        if (fits(p, spacing * .7)) spot = p;
      }
    }
    spot ??= pool[Math.floor(hash(seed, i, 955) * pool.length)];
    placed.push([...spot]);
  }
  return placed;
}

const COAT = {
  cow: [["#6e4b33", "#583b29", "#8a6646"], ["#7b5739", "#62442d", "#987252"], ["#4d3a2e", "#3a2c23", "#665041"],
    ["#3a322c", "#2b2521", "#514840"], ["#8a6a4a", "#6d5239", "#a3825e"]],
  sheep: [["#cfc5ad", "#aa9f87", "#ddd5c0"], ["#c6b99c", "#a2957a", "#d6cbb2"], ["#bdb197", "#998d74", "#cfc4ab"],
    ["#5e5248", "#4a3f37", "#74675b"]],
};

function ellipse(c, x, y, rx, ry, color, rotation = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); c.fillStyle = color; c.fill();
}
function shape(c, points, color) {
  c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
  c.fillStyle = color; c.fill();
}
function stroke(c, a, b, color, width) {
  c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
// Soft ground shadow, cast down-right like the buildings'.
function shadow(c, rx, ry) {
  ellipse(c, rx * .18, ry * .35, rx, ry, "#1b231a33");
  ellipse(c, rx * .12, ry * .2, rx * .7, ry * .7, "#1b231a26");
}

// Origin is the middle of the animal's feet; +x is the way it faces.
function cowBody(c) {
  c.beginPath();
  c.moveTo(-2.2, -2.35);
  c.quadraticCurveTo(-2.15, -2.8, -1.7, -2.82);
  c.quadraticCurveTo(-.2, -2.62, 1.3, -2.86);
  c.quadraticCurveTo(1.85, -2.85, 2.0, -2.35);
  c.quadraticCurveTo(2.1, -1.6, 1.6, -1.3);
  c.quadraticCurveTo(0, -.95, -1.45, -1.25);
  c.quadraticCurveTo(-2.2, -1.45, -2.2, -2.35);
  c.closePath();
}
function paintCow(c, coat, pose, lod, seed, young, step) {
  const [body, dark, light] = coat;
  const patched = !young && hash(seed, 1, 961) > .78;
  if (pose === "lying") {
    c.beginPath();
    c.moveTo(-1.9, 0); c.quadraticCurveTo(-2.15, -1.25, -.9, -1.4);
    c.quadraticCurveTo(.8, -1.55, 1.7, -1.05); c.quadraticCurveTo(2.0, -.3, 1.5, 0); c.closePath();
    c.fillStyle = body; c.fill();
    ellipse(c, -.25, -1.2, 1.3, .2, light);
    ellipse(c, 0, -.2, 1.6, .2, dark + "99");
    shape(c, [[1.25, -1.15], [1.75, -1.95], [2.35, -1.9], [2.5, -1.45], [1.95, -1.15]], dark);
    if (lod === 0) { ellipse(c, 1.8, -1.98, .2, .09, dark, -.5); ellipse(c, 2.42, -1.52, .13, .1, "#2e2620"); }
    return;
  }
  const grazing = pose === "grazing";
  if (lod === 2) {
    ellipse(c, 0, -2, 2.15, .9, body);
    ellipse(c, grazing ? 2.4 : 2.6, grazing ? -.9 : -2.3, .55, .45, dark);
    stroke(c, [-1.3, -1.4], [-1.3, 0], dark, .6); stroke(c, [1.3, -1.4], [1.3, 0], dark, .6);
    return;
  }
  // Far legs, in shade.
  for (const [x0, x1] of [[-1.6, -1.5], [1.2, 1.32]]) stroke(c, [x0, -1.45], [x1 - Math.sign(x0)*step, -.05], dark, .4);
  // Tail with a tuft.
  stroke(c, [-2.15, -2.45], [-2.3, -1.0], dark, .15);
  if (lod === 0) ellipse(c, -2.3, -.92, .13, .22, "#2f2721");
  // Body: one soft silhouette, shaded underneath and lit along the back.
  cowBody(c); c.fillStyle = body; c.fill();
  c.save(); cowBody(c); c.clip();
  ellipse(c, 0, -1.1, 2.4, .5, dark + "cc");
  ellipse(c, -.2, -2.78, 1.9, .26, light + "cc");
  if (patched) {
    // An irregular pale marking, broken at the edges.
    const x = -.6 + hash(seed, 2, 961) * .9;
    ellipse(c, x, -1.95, .55, .38, "#cdc2a9", .25);
    ellipse(c, x + .35, -2.2, .32, .26, "#cdc2a9", -.3);
    ellipse(c, x - .3, -1.7, .25, .2, "#c6bba1");
    if (lod === 0) for (let i = 0; i < 6; i++)
      ellipse(c, x + (hash(seed, i, 965) - .5) * 1.1, -1.95 + (hash(seed, i, 966) - .5) * .7, .09, .07, body);
  }
  if (lod === 0) {
    // Hip bone and a few rough coat strokes.
    ellipse(c, -1.6, -2.66, .22, .1, light);
    for (let i = 0; i < 9; i++) {
      const x = -1.9 + hash(seed, i, 962) * 3.6, y = -2.6 + hash(seed, i, 963) * 1.2;
      stroke(c, [x, y], [x + .2, y + .12], hash(seed, i, 964) > .5 ? light + "66" : dark + "55", .07);
    }
  }
  c.restore();
  // Near legs: thicker above the hock, dark hooves.
  for (const [x0, foot] of [[-1.2, -1.08], [1.5, 1.62]]) {
    const x1 = foot + Math.sign(x0)*step;
    shape(c, [[x0 - .3, -1.5], [x0 + .28, -1.5], [x1 + .16, -.08], [x1 - .14, -.08]], body);
    if (lod === 0) stroke(c, [x0 + .14, -1.35], [x1 + .1, -.3], dark + "77", .12);
    ellipse(c, x1 + .02, -.05, .22, .09, "#2a221c");
  }
  // Neck and head: down in the grass, or up and looking about.
  if (grazing) {
    shape(c, [[1.45, -2.75], [2.05, -2.5], [2.75, -1.0], [2.35, -.85], [1.6, -1.75]], body);
    shape(c, [[2.3, -1.35], [2.78, -1.45], [3.1, -.4], [2.95, -.12], [2.6, -.15], [2.35, -.7]], dark);
    if (lod === 0) {
      ellipse(c, 2.95, -.22, .19, .14, "#2e2620");
      ellipse(c, 2.25, -1.35, .24, .1, dark, -.9);
    }
  } else {
    shape(c, [[1.5, -2.8], [2.35, -2.9], [2.7, -2.3], [2.25, -1.6], [1.65, -1.8]], body);
    shape(c, [[2.3, -2.98], [3.1, -2.8], [3.42, -2.2], [3.22, -1.9], [2.65, -1.98], [2.35, -2.4]], dark);
    if (lod === 0) {
      ellipse(c, 3.28, -2.05, .19, .14, "#2e2620");
      ellipse(c, 2.88, -2.58, .07, .06, "#1d1915");
      ellipse(c, 2.25, -2.85, .26, .11, dark, .4);
      // Short, worn horns.
      stroke(c, [2.6, -2.95], [2.5, -3.25], "#b2a383", .11);
      stroke(c, [2.8, -2.95], [2.86, -3.22], "#a39476", .1);
    }
  }
}

function paintSheep(c, coat, pose, lod, seed, young, step) {
  const [wool, shade, light] = young ? ["#ddd5c2", "#b8ad97", "#e8e1d0"] : coat;
  const face = hash(seed, 2, 971) > .55 ? "#3f362f" : "#9c8e78";
  if (pose === "lying") {
    ellipse(c, 0, -.55, 1.25, .55, wool);
    ellipse(c, -.1, -.8, .95, .25, light);
    ellipse(c, .1, -.25, 1.05, .2, shade);
    ellipse(c, 1.25, -.9, .3, .22, face);
    return;
  }
  const grazing = pose === "grazing";
  if (lod === 2) {
    ellipse(c, 0, -1.1, 1.3, .6, wool);
    ellipse(c, grazing ? 1.35 : 1.45, grazing ? -.45 : -1.25, .3, .25, face);
    return;
  }
  // Thin dark legs; the far pair in shade.
  for (const x of [-.8, .6]) stroke(c, [x, -.55], [x + .04 - Math.sign(x)*step*.58, -.03], "#3a322b", .17);
  for (const x of [-.55, .85]) stroke(c, [x, -.55], [x + .04 + Math.sign(x)*step*.58, -.03], "#4a4037", .2);
  // Fleece: a body of overlapping tufts, shaded underneath and lit on top.
  ellipse(c, 0, -.98, 1.22, .58, wool);
  if (lod === 0) {
    for (let i = 0; i < 7; i++) ellipse(c, -1 + i * .33, -1.33 - (i % 2) * .06, .3, .24, i % 2 ? wool : light);
    ellipse(c, -1.1, -.95, .32, .38, wool);
    for (let i = 0; i < 12; i++) {
      const x = -1.05 + hash(seed, i, 972) * 2.1, y = -1.45 + hash(seed, i, 973) * .75;
      ellipse(c, x, y, .1, .08, hash(seed, i, 974) > .5 ? light : shade);
    }
  } else ellipse(c, -.05, -1.3, 1, .22, light);
  ellipse(c, .05, -.58, 1.05, .2, shade);
  // Head: down at the grass or raised.
  if (grazing) {
    ellipse(c, 1.05, -1.0, .3, .32, wool);
    shape(c, [[1.1, -1.05], [1.45, -1.0], [1.6, -.3], [1.4, -.18], [1.2, -.45]], face);
    if (lod === 0) ellipse(c, 1.1, -.95, .16, .07, face, -.8);
  } else {
    ellipse(c, 1.1, -1.25, .32, .34, wool);
    shape(c, [[1.2, -1.75], [1.6, -1.6], [1.8, -1.2], [1.6, -1.05], [1.3, -1.2]], face);
    if (lod === 0) { ellipse(c, 1.2, -1.7, .17, .07, face, .5); ellipse(c, 1.52, -1.45, .05, .05, "#191512"); }
  }
}

// Sprites for one pasture's herd: [{surface, at:[u, v]}] in map coordinates.
export function herdSprites(field, tick, lod, frozen) {
  const kind = livestockOf(field), herd = field.herd ?? [];
  if (!kind || !herd.length) return [];
  const cow = field.pastureType === "cow-pasture";
  const shown = herd.slice(0, SHOWN[lod] ?? 16);
  const places = spots(field, shown.length, cow ? .17 : .1);
  const seed = field.id | 0;
  return shown.map((animal, i) => {
    const s = STAGES[stage(animal, kind, tick)], young = s < 1;

    const coats = COAT[cow ? "cow" : "sheep"];
    // Cattle are mixed browns and the odd black; most sheep are pale, a few dark.
    const coat = cow ? coats[Math.floor(hash(seed, i, 983) * coats.length)]
      : coats[hash(seed, i, 985) > .9 ? 3 : Math.floor(hash(seed, i, 986) * 3)];
    const reach = (cow ? 4 : 2.4) * s;
    const paint = step => structureSurface([-reach - .8, -reach - .4, reach + .8, .9], c => {
      const pose = step ? "standing" : "grazing";
      c.lineCap = c.lineJoin = "round";
      shadow(c, (cow ? 2.4 : 1.4) * s, (cow ? .6 : .38) * s);
      c.scale(s, s);
      (cow ? paintCow : paintSheep)(c, coat, pose, lod, seed * 131 + i, young, step);
      // Frost settles on backs in hard weather.
      if (frozen && lod === 0) ellipse(c, cow ? -.2 : 0, cow ? -2.7 : -1.5, cow ? 1.4 : .8, cow ? .14 : .1, "#e9eef0aa");
    }, RESOLUTION[lod] ?? 1.5);
    const at = places[i];
    return {at, surface:paint(0), walk:lod < 2 ? [paint(-.32),paint(.32)] : [],
      move:grazingWalk(field,at,i,tick,(cow ? 3 : 1.5)*s)};
  });
}

export function haySurface(field, frozen, lod) {
  return structureSurface([-5,-8,5,2], c => {
    const seed=field.id;
    ellipse(c,.55,.2,4,1.4,"#231e1559");
    ellipse(c,0,0,3.5,1.2,"#917039");
    // Loose straw at the foot, then overlapping skirts around a central pole.
    if (lod===0) for (let i=0;i<58;i++) {
      const t=hash(seed,i,810)*Math.PI*2, r=2+hash(seed,i,811)*2;
      const x=Math.cos(t)*r, y=Math.sin(t)*r*.39;
      stroke(c,[x,y],[x+.75*Math.cos(t+.5),y+.25*Math.sin(t+.5)],i%2?"#b59650":"#d5b76e",.13);
    }
    stroke(c,[0,-4],[0,-7],"#61432b",.31);
    for (let j=0;j<3;j++) {
      const y=-j*1.45, r=3.3-j*.51;
      ellipse(c,0,y-.3,r,1.12,j===0?"#997239":"#b8934e");
      shape(c,[[-r,y-.3],[-r*.53,y-2.2],[-.2,y-3.25],[r*.59,y-2.2],[r,y-.3]],"#c6a058");
      if (lod===2) continue;
      for (let i=0;i<48;i++) {
        const u=i/24-1, x=r*u;
        const base=y+Math.sqrt(1-u*u)*.95-hash(seed,i+j*48,812)*.47;
        const top=y-2.6+Math.abs(u)*.72;
        const color=u+hash(seed,i+j*48,813)*.8;
        stroke(c,[x*.47,top],[x,base],color<.15?"#e3c477":color<.85?"#cda352":"#957039",.21);
      }
    }
    if (frozen) shape(c,[[-2,-4.5],[-.2,-6.3],[1.8,-4.6],[.5,-5],[-.3,-4.6]],"#e5e9de");
  }, RESOLUTION[lod]);
}

// Only walk a segment with clearance along its whole length. Testing just
// its ends lets animals cut through a hedge on L-shaped plots.
function safeWalk(field, poly, a, b) {
  const n = Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1]) / .04) || 1;
  for (let i=1; i<=n; i++) {
    const u = a[0]+(b[0]-a[0])*i/n, v = a[1]+(b[1]-a[1])*i/n;
    if (!fieldContains(field,u,v) || edgeDistance(poly,u,v)<.04) return false;
  }
  return true;
}

export function grazingWalk(field, at, index, tick, muzzle) {
  const poly = fieldPoly(field), seed = field.id*131+index;
  const stack = feedingSpot(field), [sx,sy] = project(...stack);
  const side = index%2 ? 1 : -1;
  // Alternate sides of the rick, leaving room for the head and shoulders.
  const offsets = [index%4 < 2 ? .65 : -1.8, 2, -2];
  const slot = offsets.flatMap(dy=>[side,-side].map(sign=>unproject(sx+sign*(muzzle+2),sy+dy)))
    .find(point=>safeWalk(field,poly,at,point));
  const feeder = !!slot;
  const groups = Math.max(1,Math.ceil(field.herd.length/4));
  const towardHay = feeder && project(...slot)[0]<sx ? 1 : -1;
  let target, last=tick, pause=hash(seed,1,982)*2, steps=0, trip=0;
  let facing=side, hay=false;
  return (now, still=false) => {
    const elapsed = Math.max(0,Math.min(.5,now-last));
    last = now;
    // Leave the stack for short grazing bouts while grass is available.
    const turn = Math.floor((still ? 0 : now)/14)%groups===Math.floor(index/4);
    const feeding = feeder && field.hay>0 && turn && (still || !field.grass || (now+index*6)%14<10);
    if (feeding !== hay) {
      hay = feeding;
      target = feeding ? slot : null;
      pause = 0;
    }
    if (still) {
      if (feeding) { at[0]=slot[0]; at[1]=slot[1]; facing=towardHay; }
      return {facing,frame:0};
    }
    if (!target && !feeding && (pause-=elapsed)<=0) {
      const [x,y] = project(...at);
      for (let attempt=0; attempt<16; attempt++) {
        const angle = hash(seed,++trip,990)*2*Math.PI;
        const distance = 3+hash(seed,trip,991)*7;
        const next = unproject(x+Math.cos(angle)*distance,y+Math.sin(angle)*distance*.6);
        if (safeWalk(field,poly,at,next) && (!feeder || safeWalk(field,poly,next,slot))) {
          target=next;
          break;
        }
      }
      pause = 1+hash(seed,trip,992)*2;
    }
    if (!target) return {facing,frame:0};
    const du=target[0]-at[0], dv=target[1]-at[1];
    const [dx,dy]=project(du,dv), distance=Math.hypot(dx,dy);
    const move=Math.min(distance,elapsed*3.2);
    if (distance>0) {
      at[0]+=du*move/distance;
      at[1]+=dv*move/distance;
      facing = dx<0 ? -1 : 1;
      steps+=move;
    }
    if (move>=distance) {
      target=null;
      if (feeding) facing=towardHay;
    }
    return {facing,frame:target ? 1+Math.floor(steps*1.6)%2 : 0};
  };
}
