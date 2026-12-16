import { hash } from '../math.js';
import { gardenPhase } from '../systems/Gardens.js';
import { fieldCells, fieldContains } from '../systems/field-shape.js';
import { PLACEMENT_CELL_SIZE as CELL } from '../world/grid.js';

// Pure visual activity planning. Farming/construction tasks always take
// precedence in the villager renderer; this module never changes output,
// food stores, schedules, job assignments or simulation time.
export function gardenActivity(person, garden, tick, visit) {
  if (!garden || garden.house !== person.home || person.age < 7) return null;
  const phase = gardenPhase(tick);
  if (phase === 'Dormant') return null;
  const roll = hash(person.key, visit, 951);
  // Children help occasionally; employed adults still tend gardens in
  // their spare time, not during their workplace tasks.
  if (roll > (person.age < 16 ? .32 : .62)) return null;
  const action = phase === 'Harvest' ? (roll < .28 ? 'Weeding' : 'Picking')
    : phase === 'Planting' ? (roll < .3 ? 'Digging' : 'Sowing')
      : (roll < .45 ? 'Weeding' : 'Watering');
  const cells = fieldCells(garden);
  if (!cells.length) return null;
  const start = Math.floor(hash(person.key, visit, 952) * cells.length);
  // Avoid the house wall and favour cells comfortably inside the plot.
  for (let i = 0; i < cells.length; i++) {
    const [u,v] = cells[(start+i)%cells.length];
    const x=u+CELL/2,y=v+CELL/2;
    if (fieldContains(person.home,x,y)) continue;
    return {action,spot:[x,y],duration:Math.max(2,4+hash(person.key,visit,953)*7)};
  }
  return null;
}

// Overlay a subtle, eight-frame garden-working action on the existing
// peasant sprite. This avoids new oversized tools and preserves clothing,
// scale and depth sorting. It is called only at close detail LOD.
export function paintGardenAction(c, action, frame) {
  const phase = frame*Math.PI/4, swing = Math.sin(phase), reach=(swing+1)/2;
  c.save();c.lineCap='round';
  if (action === 'Digging') {
    c.strokeStyle='#715638';c.lineWidth=1.5;c.beginPath();
    c.moveTo(25,22);c.lineTo(30+reach*4,38);c.stroke();
    c.fillStyle='#77776d';c.beginPath();c.moveTo(29+reach*4,37);c.lineTo(35+reach*4,39);c.lineTo(32+reach*4,43);c.closePath();c.fill();
  } else if (action === 'Watering') {
    c.fillStyle='#82745a';c.fillRect(24,27,9,7);
    c.strokeStyle='#82745a';c.lineWidth=1.5;c.beginPath();c.arc(29,27,5,Math.PI,2*Math.PI);c.stroke();
    if (reach>.4)for(let i=0;i<3;i++){c.fillStyle='#7299a4';c.fillRect(37+i*2,35+i*2,1,2);}
  } else if (action === 'Picking' || action === 'Weeding') {
    c.strokeStyle='#b89472';c.lineWidth=2;c.beginPath();
    c.moveTo(20,26);c.lineTo(28+reach*6,34+reach*4);c.stroke();
    if(action==='Picking'){c.fillStyle='#698050';c.beginPath();c.ellipse(33,39,3,2,0,0,Math.PI*2);c.fill();}
  } else if (action === 'Sowing') {
    c.fillStyle='#8e7049';c.beginPath();c.ellipse(25,30,5,4,0,0,Math.PI*2);c.fill();
    c.strokeStyle='#b89472';c.lineWidth=2;c.beginPath();c.moveTo(20,24);c.lineTo(31+reach*5,25-reach*4);c.stroke();
  }
  c.restore();
}
