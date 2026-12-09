1| import { hash } from "../math.js";
2| import { path, polygon } from "../render/chunk-surface.js";
3| 
4| export function icon(kind, extra = "") {
5|   const canvas = document.createElement("canvas");
6|   canvas.className = "icon " + extra;
7|   canvas.dataset.icon = kind;
8|   canvas.setAttribute("aria-hidden", "true");
9|   return canvas;
10| }
11| 
12| export function drawIcon(canvas) {
13|   if (!(canvas instanceof HTMLCanvasElement)) return;
14|   canvas.width = 48;
15|   canvas.height = 48;
16|