import { clamp } from "../math.js";

export function makeRealmBorders(map, borders, subregions) {
  const canvas = document.createElement("canvas");
  canvas.className = "realm-borders";
  canvas.setAttribute("aria-hidden", "true");
  map.appendChild(canvas);
  const ink = canvas.getContext("2d");
  return (camera, showSubregions) => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.ceil(camera.width * ratio), height = Math.ceil(camera.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.clearRect(0, 0, camera.width, camera.height);
    ink.lineCap = "round";
    ink.lineJoin = "round";
    const thickness = clamp(1.22 + Math.log2(camera.zoom / .01) * .34, 1, 4.4);
    const [left, top, right, bottom] = camera.bounds();
    const gutter = 8 / camera.zoom;
    function trace(paths) {
      ink.beginPath();
      for (const points of paths) {
        let drawing = false;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i];
          if (Math.max(a[0], b[0]) < left - gutter || Math.min(a[0], b[0]) > right + gutter
            || Math.max(a[1], b[1]) < top - gutter || Math.min(a[1], b[1]) > bottom + gutter) {
            drawing = false;
            continue;
          }
          if (!drawing) ink.moveTo(...camera.screenAt(...a));
          ink.lineTo(...camera.screenAt(...b));
          drawing = true;
        }
      }
    }
    if (showSubregions && camera.zoom > .009) {
      trace(subregions);
      ink.lineWidth = thickness * .54;
      ink.strokeStyle = "#594a39";
      ink.globalAlpha = clamp((camera.zoom - .009) / .016, 0, .9);
      ink.stroke();
      ink.globalAlpha = 1;
    }
    trace(borders);
    ink.lineWidth = thickness;
    ink.strokeStyle = "#353535";
    ink.stroke();
  };
}
