import { hash, mix } from "../math.js";
import { polygon } from "./chunk-surface.js";

// `points` is the plot outline (any number of corners). Plough rows are laid
// between the a–d and b–c sides of `rowQuad`, which defaults to the outline.
export function paintFieldRows(context, field, season) {
  const {points, soil, seed, x, y} = field;
  const winter = season === "winter";
  const [background, sun, shadow] = winter ? ["#d6e1e5", "#ecf2f1", "#aebfc5"]
    : season === "summer" ? ["#a39359", "#bfab65", "#7d6c44"]
    : season === "dormant" ? ["#655548", "#81705a", "#4f473b"] : soil;
  const [a, b, c, d] = field.rowQuad ?? points;
  context.lineWidth = 3.3;
  context.lineJoin = "round";
  polygon(context, points, background, "#38472c");
  context.save();
  context.clip();
  const rows = field.rows ?? 29;
  for (let i = 0; i < rows; i++) {
    const t = field.rows ? (i+.5) / rows : (i+1) / 30;
    const row = field.rows ? i : i+1;
    const ax = mix(a[0], d[0], t);
    const ay = mix(a[1], d[1], t);
    const bx = mix(b[0], c[0], t);
    const by = mix(b[1], c[1], t);
    const curve = (hash(seed, row, 44) - .5) * 2.6;
    context.beginPath();
    context.moveTo(ax, ay);
    context.quadraticCurveTo((ax + bx) * .5, (ay + by) * .5 + curve, bx, by);
    context.strokeStyle = row % 4 ? shadow + "9b" : sun + "ac";
    context.lineWidth = .6 + hash(seed, row, 55) * .7;
    context.stroke();
  }
  const [left, top, right, bottom] = field.bounds;
  for (let iy = Math.floor(top); iy < bottom; iy += 2) {
    for (let ix = Math.floor(left); ix < right; ix += 2) {
      const h = hash(ix, iy, seed);
      if (h < .48) continue;
      context.fillStyle = h > .83 ? sun + "b3" : shadow + "74";
      context.fillRect(ix + h, iy - h, .9 + h, .65 + h * .52);
    }
  }
  context.restore();

  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 3.8);
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const chance = hash(j, i, seed);
      if (chance > .94) continue;
      const px = mix(ax, bx, t);
      const py = mix(ay, by, t);
      const size = 1 + chance * 2.5;
      context.beginPath();
      context.ellipse(px, py - size * .28, size, size * .68, chance, 0, Math.PI * 2);
      context.fillStyle = winter ? "#626d61" : chance > .5 ? "#536039" : "#3d4c2e";
      context.fill();
      context.fillStyle = winter ? chance > .48 ? "#e5edf1" : "#b8c7ca" : chance > .5 ? "#8b9160" : "#61714a";
      context.fillRect(px - size * .5, py - size * .9, size * .75, .7 + size * .22);
    }
  }
  context.fillStyle = "#695940";
  context.fillRect(x - .4, y - .3, .8, .65);
}
