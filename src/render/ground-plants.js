import { hash } from "../math.js";

const cache = new Map();
const palettes = {
  reeds: ["#35482e", "#53623d", "#707d4d", "#90985d"],
  grass: ["#3b502e", "#566a40", "#6e8050", "#879465"],
};

function tuftSprite(kind, variant, pose, fringe) {
  const key = [kind, variant, pose, fringe].join("/");
  if (cache.has(key)) return cache.get(key);
  const sprite = document.createElement("canvas");
  sprite.width = 64;
  sprite.height = 48;
  const ink = sprite.getContext("2d");
  ink.translate(32, 37);
  const colors = palettes[kind];
  const wet = kind === "reeds";
  const density = fringe ? 29 : 45;
  for (let i = 0; i < density; i++) {
    const shape = hash(i, variant, 712);
    const position = hash(i, variant, 714) - .5;
    const pocket = (i % 3 - 1) * (wet ? 8 : 9);
    const root = pocket + position * 20;
    const y = (hash(i, variant, 717) - .5) * 10 + Math.abs(pocket) * .18;
    const length = (3.4 + shape ** 1.75 * (wet ? 14 : 8.4)) * (fringe ? 1 : .91);
    const spread = position * length * .54 + (hash(i, variant, 716) - .5) * 5;
    const bend = spread + pose * length * .14;
    const base = .39 + shape * .88;
    ink.globalAlpha = .68 + shape * .29;
    ink.fillStyle = colors[Math.floor(hash(i, variant, 718) ** .85 * colors.length)];
    ink.beginPath();
    ink.moveTo(root - base, y);
    ink.quadraticCurveTo(root + bend * .18 - base, y - length * .62, root + bend, y - length);
    ink.quadraticCurveTo(root + bend * .65 + base * .35, y - length * .56, root + base, y);
    ink.fill();
    if (shape > .35) {
      ink.globalAlpha = .12 + shape * .2;
      ink.strokeStyle = shape > .63 ? colors[3] : colors[1];
      ink.lineWidth = .52;
      ink.beginPath();
      ink.moveTo(root - base * .24, y - length * .11);
      ink.quadraticCurveTo(root + bend * .23, y - length * .58,
        root + bend * .82, y - length * .9);
      ink.stroke();
    }
    if (wet && shape > .98) {
      ink.globalAlpha = .76;
      ink.fillStyle = "#978657";
      ink.beginPath();
      ink.ellipse(root + bend, y - length, .77, 1.6, bend / length, 0, Math.PI * 2);
      ink.fill();
    }
  }
  cache.set(key, sprite);
  return sprite;
}

export function paintTuft(context, {x, y, seed, size, kind}, pose = 0, fringe = false) {
  const variant = Math.floor(hash(Math.floor(x), Math.floor(y), Math.floor(seed * 17)) * 6);
  const sprite = tuftSprite(kind, variant, pose, fringe);
  context.drawImage(sprite, x - size * .5, y - size * 37 / 64, size, size * .75);
}
