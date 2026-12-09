import { ATLAS_TILE_SIZE, MAP_BOUNDS, MAP_HEIGHT, MAP_SCALE, MAP_WIDTH, MAX_ZOOM, MIN_ZOOM, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { approach, clamp, fade, mix } from "../math.js";
import { project, unproject } from "../world/grid.js";

function projectionAt(zoom) {
  const atlas = fade(clamp((.21 - zoom * MAP_SCALE) / .12, 0, 1));
  const atlasX = ATLAS_TILE_SIZE / TILE_WIDTH;
  const atlasY = ATLAS_TILE_SIZE / TILE_HEIGHT;
  return [mix(1, atlasX, atlas), -atlasX * atlas, atlasY * atlas, mix(1, atlasY, atlas)];
}

function worldOffset(x, y, zoom) {
  const [a, b, c, d] = projectionAt(zoom);
  const determinant = (a * d - b * c) * zoom;
  return [(d * x - c * y) / determinant, (a * y - b * x) / determinant];
}

function clampAxis(value, halfViewport, min, max) {
  if (halfViewport * 2 >= max - min) return (min + max) / 2;
  return clamp(value, min + halfViewport, max - halfViewport);
}

export class Camera {
  #target;
  #anchor = null;
  #narrow;
  #reducedMotion;

  constructor(narrow, reducedMotion) {
    this.#narrow = narrow;
    this.#reducedMotion = reducedMotion;
    [this.x, this.y] = project(MAP_WIDTH / 2, MAP_HEIGHT / 2);
    this.zoom = MIN_ZOOM;
    this.width = 0;
    this.height = 0;
    this.originX = 0;
    this.originY = 0;
    this.#target = {x: this.x, y: this.y, zoom: this.zoom};
  }

  get narrow() { return this.#narrow.matches; }
  get reducedMotion() { return this.#reducedMotion.matches; }
  get settlementZoom() { return this.narrow ? 1.10 : 1.52; }
  get targetZoom() { return this.#target.zoom; }
  get projection() { return projectionAt(this.zoom); }

  get atlasZoom() {
    const horizontal = (this.width - (this.narrow ? 36 : 55)) / (MAP_WIDTH * ATLAS_TILE_SIZE);
    const vertical = (this.height - 137) / (MAP_HEIGHT * ATLAS_TILE_SIZE);
    return clamp(Math.min(horizontal, vertical), MIN_ZOOM, .089 / MAP_SCALE);
  }

  #constrain(x, y, zoom) {
    const [u, v] = unproject(x, y);
    const [uA, vA] = unproject(...worldOffset(this.width / 2, this.height / 2, zoom));
    const [uB, vB] = unproject(...worldOffset(this.width / 2, -this.height / 2, zoom));
    return project(
      clampAxis(u, Math.max(Math.abs(uA), Math.abs(uB)), MAP_BOUNDS.minU, MAP_BOUNDS.maxU),
      clampAxis(v, Math.max(Math.abs(vA), Math.abs(vB)), MAP_BOUNDS.minV, MAP_BOUNDS.maxV),
    );
  }

  resize(width, height) {
    const first = this.width === 0;
    const fitted = this.targetZoom === this.atlasZoom;
    this.width = width;
    this.height = height;
    this.originX = width * .5;
    this.originY = height * .5 + 9;
    this.#anchor = null;
    if (first || fitted) {
      this.fitIsland();
      if (first) this.zoom = this.targetZoom;
    } else {
      [this.#target.x, this.#target.y] = this.#constrain(this.#target.x, this.#target.y, this.targetZoom);
    }
    [this.x, this.y] = this.#constrain(this.x, this.y, this.zoom);
  }

  worldAt(x, y) {
    const [dx, dy] = worldOffset(x - this.originX, y - this.originY, this.zoom);
    return [this.x + dx, this.y + dy];
  }

  screenAt(x, y) {
    const [a, b, c, d] = this.projection;
    const dx = x - this.x;
    const dy = y - this.y;
    return [(a * dx + c * dy) * this.zoom + this.originX, (b * dx + d * dy) * this.zoom + this.originY];
  }

  // Counterpart to the rotated overview transform. The enclosing box is conservative during the morph.
  bounds() {
    const corners = [[0, 0], [this.width, 0], [0, this.height], [this.width, this.height]]
      .map(([x, y]) => this.worldAt(x, y));
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  fitIsland() {
    this.flyTo(...project(MAP_WIDTH / 2, MAP_HEIGHT / 2), this.atlasZoom);
  }

  flyTo(x, y, zoom) {
    this.#anchor = null;
    const limited = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const [cx, cy] = this.#constrain(x, y, limited);
    Object.assign(this.#target, {x: cx, y: cy, zoom: limited});
  }

  snapToTarget() {
    this.#anchor = null;
    this.zoom = this.targetZoom;
    [this.x, this.y] = [this.#target.x, this.#target.y];
  }

  aimZoom(zoom, x = this.originX, y = this.originY) {
    const limited = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    if (limited === this.targetZoom) return;
    const [worldX, worldY] = this.worldAt(x, y);
    this.#anchor = {x, y, worldX, worldY};
    this.#target.zoom = limited;
  }

  pan(dx, dy) {
    this.#anchor = null;
    const [worldX, worldY] = worldOffset(dx, dy, this.zoom);
    [this.#target.x, this.#target.y] = this.#constrain(
      this.#target.x + worldX, this.#target.y + worldY, this.targetZoom,
    );
  }

  pinchTo(zoom, x, y, worldX, worldY) {
    const limited = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const [dx, dy] = worldOffset(x - this.originX, y - this.originY, limited);
    this.flyTo(worldX - dx, worldY - dy, limited);
  }

  step(dt, dragging) {
    const amount = this.reducedMotion ? 1 : 1 - Math.exp(-dt * (dragging ? 21 : 12));
    const previousX = this.x;
    const previousY = this.y;
    const previousZoom = this.zoom;
    this.zoom = this.reducedMotion ? this.targetZoom : approach(this.zoom, this.targetZoom, amount, .00015);

    if (this.#anchor) {
      const {x, y, worldX, worldY} = this.#anchor;
      const [dx, dy] = worldOffset(x - this.originX, y - this.originY, this.zoom);
      [this.x, this.y] = this.#constrain(worldX - dx, worldY - dy, this.zoom);
      [this.#target.x, this.#target.y] = [this.x, this.y];
      if (this.zoom === this.targetZoom) this.#anchor = null;
    } else {
      const x = this.reducedMotion ? this.#target.x : approach(this.x, this.#target.x, amount, .025);
      const y = this.reducedMotion ? this.#target.y : approach(this.y, this.#target.y, amount, .025);
      [this.x, this.y] = this.#constrain(x, y, this.zoom);
    }

    return this.x !== previousX || this.y !== previousY || this.zoom !== previousZoom;
  }
}
