export class ChunkLayer {
  constructor(pixi, parent, makeSurface, unusedLimit) {
    this.pixi = pixi;
    this.container = new pixi.Container();
    this.makeSurface = makeSurface;
    this.unusedLimit = unusedLimit;
    this.active = new Map();
    this.inactive = new Map();
    parent.addChild(this.container);
  }

  invalidate(keys) {
    for (const key of keys) {
      const active = this.active.get(key);
      const sprite = active ?? this.inactive.get(key);
      if (!sprite) continue;
      if (active) this.container.removeChild(sprite);
      this.active.delete(key);
      this.inactive.delete(key);
      sprite.destroy({texture: true, textureSource: true});
    }
  }

  sync(wanted, buildLimit = 3, fallbackKey) {
    this.container.visible = Boolean(wanted);
    const deadline = performance.now() + 14;
    const fallbacks = new Set();
    if (wanted && fallbackKey) {
      for (const key of wanted.keys()) {
        if (!this.active.has(key)) fallbacks.add(fallbackKey(key));
      }
    }
    let built = 0;
    for (const [key, sprite] of this.active) {
      if (wanted?.has(key) || fallbacks.has(key)) continue;
      this.container.removeChild(sprite);
      this.active.delete(key);
      this.inactive.set(key, sprite);
    }
    for (const [key, location] of wanted ?? []) {
      if (this.active.has(key)) continue;
      let sprite = this.inactive.get(key);
      if (sprite) {
        this.inactive.delete(key);
      } else {
        if (built >= buildLimit || (built && performance.now() >= deadline)) continue;
        const surface = this.makeSurface(...location);
        built++;
        const texture = this.pixi.Texture.from(surface.canvas, true);
        sprite = new this.pixi.Sprite(texture);
        if (surface.plants) sprite.plants = surface.plants;
        if (surface.grass) sprite.grass = surface.grass;
        sprite.position.set(surface.left, surface.top);
        sprite.width = surface.width;
        sprite.height = surface.height;
      }
      const alternate = fallbackKey?.(key);
      const previous = this.active.get(alternate);
      if (previous) {
        this.container.removeChild(previous);
        this.active.delete(alternate);
        this.inactive.set(alternate, previous);
        fallbacks.delete(alternate);
      }
      this.container.addChild(sprite);
      this.active.set(key, sprite);
    }
    while (this.inactive.size > this.unusedLimit) {
      const [key, sprite] = this.inactive.entries().next().value;
      this.inactive.delete(key);
      sprite.destroy({texture: true, textureSource: true});
    }
    return this.active.size - [...fallbacks].filter(key => this.active.has(key)).length;
  }
}
