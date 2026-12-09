import { hash } from "../math.js";
import { path, polygon } from "../render/chunk-surface.js";

export function icon(kind, extra = "") {
  const canvas = document.createElement("canvas");
  canvas.className = "icon " + extra;
  canvas.dataset.icon = kind;
  canvas.setAttribute("aria-hidden", "true");
  return canvas;
}

export function drawIcon(canvas) {
  if (!(canvas instanceof HTMLCanvasElement)) return;
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  const color = getComputedStyle(canvas).color;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.5;
  const line = (...points) => {
    path(ctx, points);
    ctx.stroke();
  };
  const box = (x, y, w, h, r = 0) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.stroke();
  };
  const circle = (x, y, radius) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  };
  switch (canvas.dataset.icon) {
    case "road":
      line([3,20],[8,4],[16,4],[21,20]);
      line([12,5],[12,8]);
      line([12,11],[12,14]);
      line([12,17],[12,20]);
      break;
    case "hammer":
      line([4,20],[13,11],[16,14],[7,23],[4,20]);
      line([9,7],[13,3],[22,12],[18,16],[9,7]);
      break;
    case "map":
      line([2.5, 5.7], [8.8, 3], [15.1, 5.7], [21.5, 3], [21.5, 18.4],
        [15.1, 21], [8.8, 18.4], [2.5, 21], [2.5, 5.7]);
      line([8.8, 3], [8.8, 18.4]);
      line([15.1, 5.7], [15.1, 21]);
      break;
    case "castle":
      line([3, 20], [3, 9], [6, 9], [6, 12], [9, 12], [9, 4], [11, 4], [11, 7],
        [13, 7], [13, 4], [15, 4], [15, 12], [18, 12], [18, 9], [21, 9], [21, 20], [3, 20]);
      line([10, 20], [10, 15], [14, 15], [14, 20]);
      break;
    case "tower":
      line([6, 20], [7.5, 10], [5, 8], [5, 4], [8, 4], [8, 7], [11, 7], [11, 4],
        [13, 4], [13, 7], [16, 7], [16, 4], [19, 4], [19, 8], [16.5, 10], [18, 20], [6, 20]);
      line([11, 20], [11, 16], [13, 16], [13, 20]);
      break;
    case "house":
      line([3, 11], [12, 4], [21, 11]);
      line([6, 9], [6, 20], [18, 20], [18, 9]);
      line([10, 20], [10, 14], [14, 14], [14, 20]);
      break;
    case "keyboard":
      box(2, 5.5, 20, 13, 2);
      for (let y = 9; y <= 12; y += 3) {
        for (let x = 6; x <= 18; x += 4) ctx.fillRect(x - .7, y - .65, 1.4, 1.3);
      }
      line([8, 15.5], [16, 15.5]);
      break;
    case "mouse":
    case "wheel":
      box(6, 2, 12, 20, 6);
      line([6.4, 10.5], [17.6, 10.5]);
      line([12, 2.5], [12, canvas.dataset.icon === "wheel" ? 7.3 : 10]);
      break;
    case "target":
      circle(12, 12, 7);
      circle(12, 12, 2.3);
      line([12, 2], [12, 5]);
      line([12, 19], [12, 22]);
      line([2, 12], [5, 12]);
      line([19, 12], [22, 12]);
      break;
    case "plus":
      line([12, 5], [12, 19]);
      line([5, 12], [19, 12]);
      break;
    case "minus":
      line([5, 12], [19, 12]);
      break;
    case "chevron":
      line([9, 5], [15, 12], [9, 19]);
      break;
    case "rose":
      ctx.lineWidth = .7;
      circle(12, 12, 7.75);
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.translate(12, 12);
        ctx.rotate(i * Math.PI / 4);
        const height = i % 2 === 0 ? 11 : 6.6;
        polygon(ctx, [[0, -height], [-1.7, -1.7], [0, 0], [1.7, -1.7]], "#20261c", color);
        polygon(ctx, [[0, -height], [-1.7, -1.7], [0, 0]], color);
        ctx.restore();
      }
      break;
  }
}

export function makeCompass() {
  const canvas = document.querySelector(".compass canvas");
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  ctx.translate(65, 65);
  const sepia = "#735131";
  for (const radius of [29, 36, 38, 45]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = radius === 29 ? "#805c3977" : "#805c39aa";
    ctx.lineWidth = radius === 36 ? 1.1 : .7;
    ctx.stroke();
  }
  for (let i = 0; i < 32; i++) {
    ctx.save();
    ctx.rotate(i / 32 * Math.PI * 2);
    path(ctx, [[0, -45], [0, i % 4 ? -41.5 : -39]]);
    ctx.stroke();
    ctx.restore();
  }
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate(i * Math.PI / 4);
    const main = i % 2 === 0;
    const tip = i === 0 ? 48 : main ? 44 : 32;
    const shoulder = main ? 8.2 : 5.7;
    ctx.lineWidth = .7;
    polygon(ctx, [[0, -tip], [-shoulder, -shoulder], [0, 1], [shoulder, -shoulder]], "#dfc693", sepia);
    polygon(ctx, [[0, -tip], [-shoulder, -shoulder], [0, 1]], i === 0 ? "#84432d" : "#735737", sepia);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#ead39d";
  ctx.fill();
  ctx.strokeStyle = sepia;
  ctx.stroke();
  ctx.font = "bold 14px Georgia";
  ctx.fillStyle = sepia;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [name, x, y] of [["N", 0, -56], ["S", 0, 56], ["E", 56, 0], ["W", -56, 0]]) {
    ctx.fillText(name, x, y);
  }
}

export function makePaperGrain() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 240;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const index = (y * canvas.width + x) * 4;
      const fiber = hash(x, y, 21);
      image.data[index] = 80;
      image.data[index + 1] = 55;
      image.data[index + 2] = 26;
      image.data[index + 3] = Math.floor(fiber ** 2.1 * 32);
    }
  }
  ctx.putImageData(image, 0, 0);
  document.body.style.setProperty("--grain", `url(${canvas.toDataURL()})`);
}
