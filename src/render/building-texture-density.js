// Building painters run synchronously. Scope the density multiplier to one
// paint so scenery and unrelated surfaces keep their existing resolution.
let textureScale=1;

export function withBuildingTextureScale(scale,paint) {
  const previous=textureScale;
  textureScale=scale;
  try { return paint(); }
  finally { textureScale=previous; }
}

export function buildingTextureResolution(base) {
  return base*textureScale;
}
