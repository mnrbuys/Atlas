// Step 6: a single colour grade over the whole map view. It softens the
// strong contrasts between dark woodland ground, bright thatch and white
// snow by pulling saturation down a little, lifting the darkest tones,
// easing the brightest ones and warming the overall cast slightly.
//
// All of it lives in one place so the look can be tuned without touching
// the individual painters. Every value here is a gentle nudge; 0 = no change.
export const PALETTE_GRADE = {
  saturation: -.22,   // -1 grey .. 0 unchanged
  contrast: -.1,      // negative = flatter; lifts blacks and eases highlights
  warmth: [1.02, 1, .97], // red, green, blue multipliers
};

// Builds a Pixi ColorMatrixFilter for the grade. Uses the filter's own
// saturate/contrast helpers so offsets follow Pixi's conventions.
export function makePaletteGrade(pixi, grade = PALETTE_GRADE) {
  if (!pixi.ColorMatrixFilter) return null;
  try {
    const filter = new pixi.ColorMatrixFilter();
    const [r, g, b] = grade.warmth;
    filter.matrix = [r, 0, 0, 0, 0, 0, g, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0];
    filter.saturate(grade.saturation, true);
    filter.contrast(grade.contrast, true);
    return filter;
  } catch (error) {
    console.warn("Palette grade unavailable.", error);
    return null;
  }
}

// Attach the grade to a container, limited to the visible screen so the
// filter never renders the whole world. Returns a toggle for comparison;
// from the browser console: atlasPalette(false) / atlasPalette(true).
export function applyPaletteGrade(pixi, app, container) {
  const filter = makePaletteGrade(pixi);
  if (!filter) return () => false;
  container.filterArea = app.screen;
  container.filters = [filter];
  const toggle = (on = true) => {
    container.filters = on ? [filter] : null;
    app.render();
    return on;
  };
  globalThis.atlasPalette = toggle;
  return toggle;
}
