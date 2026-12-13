export const STALL_CANOPIES = Object.freeze({
  madder: "Madder stripes",
  woad: "Woad blue band",
  moss: "Moss checks",
  ochre: "Ochre with indigo trim",
});

export const DEFAULT_STALL_CANOPY = "madder";
const canopyIds = Object.keys(STALL_CANOPIES);

export function randomStallAppearance() {
  return {
    stallCanopy: canopyIds[Math.floor(Math.random() * canopyIds.length)],
    stallSeed: Math.floor(Math.random() * 0x80000000),
  };
}
