import { TERRAIN_FADE_END } from "../config.js";
import { WORKSHOP } from "../systems/Construction.js";
import { FOUNDING_SETTLERS, SQUARE_CELLS, WORKSHOP_REACH, reachFromSquare, squareAt, squareCentre, squarePath } from "../systems/hamlet.js";
import { project, unproject } from "../world/grid.js";
import { Road } from "../world/roads.js";

const el = id => document.getElementById(id);

// New-game flow: choose a historic district on the atlas, choose a site in
// it, lay the gravel founding square and receive eight settlers, then place
// one Builders' Workshop for free.
export function createFounding({map, camera, hud, renderer, buildings, roadManager, population, buildMenu, onFounded, onSettled}) {
  const panel = el("founding"), title = el("founding-title"), status = el("founding-status");
  const back = el("founding-back"), grantButton = el("founding-workshop");
  let stage = "idle", district = null, square = null, village = null;
  let districtsReady = false, granting = false, hoverKey = "", zoomedIn = null;

  function show() {
    panel.hidden = stage === "idle" || stage === "done";
    back.hidden = stage !== "site";
    grantButton.hidden = stage !== "workshop" || granting;
    if (stage === "district") {
      title.textContent = "Choose a district";
      status.textContent = districtsReady
        ? "Click a historic district on the atlas to settle there."
        : "The historic districts are still being drawn…";
    } else if (stage === "site") {
      title.textContent = "Found a hamlet in " + district.name;
      status.textContent = camera.zoom < TERRAIN_FADE_END
        ? "Zoom in, then click open, dry ground inside the district."
        : `Click open, dry ground inside ${district.name} to lay the ${SQUARE_CELLS} × ${SQUARE_CELLS} gravel square.`;
    } else if (stage === "workshop") {
      title.textContent = village?.name ?? "Your hamlet";
      status.textContent = granting
        ? `Place the Builders’ Workshop within ${WORKSHOP_REACH} tiles of the square. It is raised at once.`
        : `${FOUNDING_SETTLERS} settlers have gathered on the square. Place your free Builders’ Workshop to begin.`;
    }
  }

  hud.onVisitSubregion(place => {
    if (stage !== "district" && stage !== "site") return;
    district = place;
    stage = "site";
    hoverKey = "";
    show();
  });

  function candidate(x, y) {
    const [u, v] = unproject(...camera.worldAt(x, y));
    const rect = squareAt(u, v);
    const here = renderer.subregionAt(...project(...squareCentre(rect)));
    if (here?.name !== district.name) return {rect, reason: `Choose a spot inside ${district.name}.`};
    // The square has the workshop's 4 × 4 footprint: reuse its dry-land and
    // obstacle rules, then make sure the gravel road itself can be laid.
    const site = buildings.validate(WORKSHOP, rect.u0, rect.v0, 0);
    if (site.reason) return {rect, reason: site.reason};
    const road = roadManager.plan(squarePath(rect), Road.GRAVEL, false, true);
    return {rect, reason: road.reason};
  }

  function offerWorkshop() {
    granting = true;
    buildMenu.grant(WORKSHOP, {
      label: "Founding grant: raised at once, no builders needed",
      check: rect => reachFromSquare(square, rect) > WORKSHOP_REACH
        ? `Keep it within ${WORKSHOP_REACH} tiles of the gravel square.` : "",
      onPlaced() {
        granting = false;
        stage = "done";
        show();
        onSettled?.();
      },
      onCancel() {
        granting = false;
        show();
      },
    });
    show();
  }

  function found(rect) {
    const road = roadManager.place(squarePath(rect), Road.GRAVEL, false, true);
    if (road.reason) {
      status.textContent = road.reason;
      return;
    }
    square = rect;
    village = population.found(district.name + " Hamlet", rect);
    stage = "workshop";
    document.body.classList.remove("pre-founding");
    camera.flyTo(...project(...squareCentre(rect)), Math.max(camera.zoom, camera.settlementZoom));
    onFounded?.(village);
    offerWorkshop();
  }

  map.addEventListener("pointermove", event => {
    if (stage !== "site" || !event.isPrimary || camera.zoom < TERRAIN_FADE_END) return;
    const {rect, reason} = candidate(event.clientX, event.clientY);
    const key = rect.u0 + "," + rect.v0;
    if (key === hoverKey) return;
    hoverKey = key;
    status.textContent = reason ? reason : "Good ground. Click to lay the gravel square here.";
    status.classList.toggle("blocked", Boolean(reason));
  });
  back.addEventListener("click", () => {
    stage = "district";
    district = null;
    camera.fitIsland();
    show();
  });
  grantButton.addEventListener("click", offerWorkshop);

  return {
    get stage() { return stage; },
    get running() { return stage === "workshop" || stage === "done"; },
    get home() { return square ? squareCentre(square) : null; },
    get village() { return village; },
    begin() {
      stage = "district";
      district = null;
      document.body.classList.add("pre-founding");
      camera.fitIsland();
      show();
    },
    districtsLoaded() {
      districtsReady = true;
      show();
    },
    // Map clicks while choosing a site. Atlas-scale clicks still pick a
    // different district, so only claim clicks once zoomed in.
    pickAt(x, y) {
      if (stage !== "site" || camera.zoom < TERRAIN_FADE_END) return false;
      const {rect, reason} = candidate(x, y);
      if (reason) {
        status.textContent = reason + " Try another spot.";
        status.classList.add("blocked");
      } else {
        status.classList.remove("blocked");
        found(rect);
      }
      return true;
    },
    save() {
      return {stage, district: district?.name ?? null, square};
    },
    restore(state, restoredVillage) {
      if (!state?.square || !["workshop", "done"].includes(state.stage)) return;
      square = state.square;
      district = {name: state.district};
      village = restoredVillage ?? null;
      stage = state.stage;
      document.body.classList.remove("pre-founding");
      if (stage === "workshop") offerWorkshop();
      else show();
    },
    // Called as the camera moves: update the advice when zooming past the
    // atlas view, without wiping a hover message on every frame.
    refresh() {
      if (stage !== "site") return;
      const zoomed = camera.zoom >= TERRAIN_FADE_END;
      if (zoomed === zoomedIn) return;
      zoomedIn = zoomed;
      hoverKey = "";
      show();
    },
  };
}
