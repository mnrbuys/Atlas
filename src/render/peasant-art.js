// Small side-view figures. Coordinates are in a 32 by 48 frame, facing right.
const wool = ["#a64c32","#507682","#879052","#b28142","#745548","#71658a"];
export function paintPeasant(female, colour, frame = 0, lod = 3) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 96;
  const c = canvas.getContext("2d");
  c.scale(2,2);
  c.lineJoin = c.lineCap = "round";
  const ink = "#35281f", linen = "#f5e8c6", cloth = wool[colour % wool.length];
  const step = Math.sin(frame*Math.PI/4);
  function shape(fill, points, stroke = ink, width = 1.1) {
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
  }
  function oval(fill,x,y,w,h) {
    c.beginPath(); c.ellipse(x,y,w,h,0,0,2*Math.PI); c.fillStyle=fill; c.fill();
  }
  if (lod < 2) {
    // At a few pixels tall only preserve the mass of the clothing and hood.
    if (lod) oval("#211b1666",16,44,12,2.6);
    oval("#514135",16,39,6,5);
    shape(cloth,[[10,13],[22,13],[25,37],[7,37]],"#493b30",2);
    oval(female ? "#ddceaf" : "#8a6d50",16,10,7,8);
    if (lod) oval("#c79268",20,11,4,5);
    return canvas;
  }
  oval("#211b1680",16,44,13,2.6);
  // Hose, turnshoes and a belted tunic or full-length kirtle.
  for (const side of [1,-1]) {
    const x = 16 + side*(2+step*5), y = 43 - Math.max(0,side*Math.sin(frame*Math.PI/4+1.57))*2;
    shape(side>0 ? "#564130" : "#8b7456",[[13,28],[18,28],[x+1.7,y],[x-1.6,y]]);
    shape("#422d22",[[x-2,y-2],[x+1,y-2],[x+4,y],[x+4,y+1],[x-2,y+1]]);
  }
  c.translate(0,Math.abs(step)*.9);
  const hem = female ? 39 : 32;
  shape(cloth,[[11,13],[20,13],[23,17],[21,24],[25,hem-1],[16,hem+1],[7,hem-1],[11,23],[9,17]]);
  shape("#291a185d",[[10,16],[14,22],[12,hem],[7,hem-1],[11,23]],null);
  shape(female ? "#e6d8b3" : "#feeebe45",[[16,24],[20,23],[23,hem-2],[15,hem-1]],null);
  if (lod === 3) shape("#523321",[[11,22],[21,22],[21,24],[10,24]]);
  if (lod === 3) oval("#dbb762",20,23,1.3,1);
  const wrist = 13-step*5;
  oval("#eac096",wrist,28,2.1,2.6);
  shape(cloth,[[10,15],[14,16],[13,21],[wrist+2,26],[wrist-2,27],[8,21]]);
  // Linen veil or a woollen hood with a short shoulder cape.
  shape(female ? linen : "#745039",[[8,9],[13,4],[20,6],[21,13],[23,16],[15,17],[6,14]]);
  oval(ink,17,9,5.8,6.4);
  oval("#e9b184",17.7,9.5,5,5.2);
  oval("#f6c59c",22,10.5,1.6,1.2);
  if (lod === 3) oval(ink,20,9,.8,1);
  shape(female ? linen : cloth,[[9,12],[9,6],[13,2],[19,2],[23,5],[22,7],[16,6],[13,12],[12,15],[6,14]]);
  if (lod === 3) shape("#ffffff52",[[10,7],[14,3],[19,3],[21,5],[15,4]],null);
  return canvas;
}

// The painted figure fills 42 of the 48 rows, from hood to soles. At 2.8
// world units it clears even the smallest hovel's 2.95-unit lintel.
export const PEASANT_HEIGHT = 3.2;
const textureHeights = [3, 6, 9, 12];

export function peasantLOD(screenHeight) {
  return screenHeight >= 11 ? 3 : screenHeight >= 7 ? 2 : screenHeight >= 4 ? 1 : 0;
}

// Render the portrait separately from the map textures. At inspection zoom,
// the texture density is close to the hovels' four samples per world unit.
// Reduce once when caching to keep thin strokes from flickering in motion.
export function paintWalker(female, colour, frame, lod) {
  const source = paintPeasant(female, colour, frame, lod);
  const canvas = document.createElement("canvas");
  canvas.height = textureHeights[lod];
  canvas.width = canvas.height * 2/3;
  const c = canvas.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
