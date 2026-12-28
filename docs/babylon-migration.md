# Babylon.js migration — playable 3D branch

**Entry point: `babylon.html`.** The Babylon renderer now runs the original Atlas gameplay rather than a separate placement simulation. The existing PixiJS entry point `index.html`, original simulation modules and original save storage are preserved. This is a migration candidate, not an assertion of complete renderer parity. Keep the pull request in draft until the acceptance checks below pass on target hardware.

## Play

Serve the repository root over HTTP using an existing browser-hosted preview. No Unity, desktop application or development software is required on the player's PC.

1. Select a historic district, or zoom out and click a district after its boundaries have loaded. District survey refinement is the original Atlas algorithm and can take time on the first load.
2. Choose open land for the gravel founding square, confirm, and receive the original eight settlers and their provisions.
3. Select an adjoining location within three tiles of the square for the one free completed Builders' Workshop. Other buildings are reserved construction projects, completed by assigned workers.
4. Use Build, Road and Plot. Green/red previews invoke the original terrain, water, grid, footprints and farmhouse/barn checks. Q rotates; Enter confirms; Escape cancels; Backspace or right-click removes draft points. The camera supports drag, scroll, WASD, 45° turns and a top-down view.
5. Inspect buildings, roads, fields or villagers; assign work and school, inspect inventory and construction, pause/resume production, change crop, request plowing, redraw fields, attach house gardens and manage pasture type/feed/rotation/slaughter/transfers. Demolition asks for confirmation.
6. Pause or select 1×, 3× or 10× calendar speed. Time stops before founding and in hidden tabs. A long frame is capped at one elapsed second to avoid uncontrolled catch-up on slower browsers.
7. Open **Saved games** to save, load, delete a 3D slot, export JSON or import JSON. Autosaves occur on month changes. The original PixiJS slots can be loaded but not overwritten from the 3D renderer. Exported data uses the original version-one format with an optional 3D camera extension. Like the original loader, active worker trips may restart after loading.

The earlier no-clock placement environment remains available at `babylon.html?sandbox=1`; changes there are temporary and Undo last is intentionally confined to that mode. `?place=atlas` opens the national overview. `?speed=0` starts the clock paused. Existing location navigation remains available.

## Lighting and seasons

Under **Navigate Atlas**, select **Lighting** to switch between automatic light, dawn, daylight, dusk and night. One visual cycle takes 90 game days (4½ minutes at 1× or 27 seconds at 10×). The cycle follows the calendar tick, including pause and reload. A fixed lighting choice lasts for the current page session. Reduced motion holds automatic lighting at daylight.

Local weather affects light, wet surfaces and snow. Snow cover reflects the season and current weather. Occupied homes and houses in the original towns show warm windows at close range after dusk. These effects leave production, fuel use and work schedules unchanged.

In the [paused sandbox](../babylon.html?sandbox=1), use **Season** and **Lighting** independently. Try [autumn at dusk](../babylon.html?sandbox=1&season=autumn&lighting=dusk) or [a snowy night](../babylon.html?sandbox=1&season=winter&lighting=night). The season selector changes a preview calendar only.

## Architecture and renderer separation

| Module | Role |
| --- | --- |
| `src/world/infrastructure.js` | Shared authoritative placement/road geometry and validation (earlier milestone) |
| `src/babylon/bootstrap.js` | Real elevation/habitat, TerrainGen, original NPC towns, Calendar, FieldManager, BuildingManager, RoadManager, Footpaths, Villagers and baseline |
| `src/babylon/game-session.js` | Founding flow, clock dispatch, grant checks, original SaveGame adapter, separate storage namespace |
| `src/babylon/game-ui.js` | Player population and gameplay inspectors, original manager actions, save slots and JSON import/export |
| `src/babylon/terrain-data.js`, `water-geometry.js`, `materials.js` | DEM, bounded LOD meshes, shorelines, standing water, detail textures, lighting and animated water |
| `src/babylon/geometry.js`, `architecture.js` | Batches roads and bridge decks, field stages and livestock, vegetation, construction phases and original procedural building models |
| `src/babylon/people.js` | 3D residents anchored to real model construction/farm task positions; idle errands use the same path network |
| `src/babylon/sky.js` | Solar direction, light colours, snow shading and window light |
| `src/babylon/renderer.js` | Babylon engine, shadows, weather/season tint, historical realm/district lines, contours, navigable river classes, terrain/character picking, camera, mesh invalidation |
| `src/babylon/placement.js`, `placement-ui.js`, `placement-geometry.js` | Original manager validation and commits, founding grant, gardens/field amendment, visual draft overlays |
| `src/babylon/main.js` | Browser entry point, renderer-independent session and controls |

The island retains the 4,000 × 6,400 Atlas map and original 8 × 8 construction grid. Terrain is chunked with shared neighbour vertices and a bounded working set at each LOD. Model changes invalidate affected decoration batches; the construction and employment mechanics remain in the original systems. Simulation remains independent of Babylon and the scene has no fixed or scripted economic outcomes. The original weather model drives atmospheric effects, lighting and seasonal terrain tint. Optional map overlays show terrain-aligned realm and district frontiers, contours from mesh triangles at survey-metre intervals, and the original named river navigability classifications and vessel range limits.

## Static build

Developer/cloud command (not needed to play a deployed copy):

```sh
node tools/package-babylon.mjs dist/babylon
```

This packages the original runtime and all geographic assets, verifies the SHA-256 of the exact Babylon.js 9.40.0 engine, self-hosts it under `vendor/`, includes the upstream Apache 2.0 licence, and provides `play.html` as the 3D launcher. The developer may supply an identical downloaded copy as a second argument. Serve the output over HTTP; no CDN is needed at runtime for the packaged game. The unbuilt repository preview still uses the pinned CDN URL. Do not replace the existing deployment or merge to main until the user approves.

## Verification

- The Babylon tests cover founding, construction, housing, farming, production, trade, save compatibility, seasonal survival, building geometry and terrain.
- All 206 tests pass with `node --test`. The simulation scenarios allow for four walking steps per day, ramp-connected bridges, workshop deliveries and seasonal heating. The separate winter survival tests cover settlements with and without fuel.
- `node tools/check-babylon-world.mjs`: original shipped world builds (8 towns, 164 buildings, 56 plots and 2,371 road sections); mesh geometry is finite.
- The static package was generated and the engine checksum verified. The branch-only GitHub Actions workflow builds and uploads the preview artifact without publishing Pages. Its first run completed successfully.
- `node tools/check-babylon-browser.mjs` and `node tools/check-babylon-placement-browser.mjs` passed again in Chromium with SwiftShader: geographic navigation, inspection, shader compilation, invalid sites, rotated placement, construction reservation, plot/road placement and temporary undo. `node tools/check-babylon-game-browser.mjs` passed the initial live browser playthrough (99 original historical districts, founding in Hampshire, eight settlers, free workshop, first house constructed by the real workers, pause, local save and reload). An extended real-browser pass also completed, including isometric view, contour overlay, historical boundaries and 252 charted navigable routes, with no page errors.
- To reproduce browser testing, serve the repository at `http://localhost:8134`, run the relevant script with Playwright in a cloud/developer environment, and optionally set `PLAYWRIGHT_MODULE`, `CHROME_PATH`, `ATLAS_SOFTWARE_WEBGL=1`, `BABYLON_TEST_LIBRARY` and `ATLAS_SCREENSHOTS`.

## Promotion checklist / remaining limitations

- Preserve main and its published site; do not set Babylon as the repository default before validating parity.
- Verify a complete first-year unassisted playthrough, multiple hamlets, long-term births/migration/food/heat, detailed farming, livestock and production supply chains in both renderers. Unit tests use real managers but are not exhaustive playthroughs.
- Verify WebGL2 load time, frame time, browser memory and behavior on the user's target GPU and mobile devices. Software-browser screenshots are not hardware benchmarks.
- Water surface/shoreline visuals remain representative rather than physical hydraulic channels; bridges, harbours, buildings, livestock and characters remain simplified procedural models. Characters do not yet recreate all ambient NPC animations, garden errands or specialised worker animations from the PixiJS renderer. Full political colouring/labels, lake-specific navigation graphics, presentation polish, tides/reflections and some original specialised inspector detail remain incomplete.
- Before promoting, complete interoperability and UI regression testing on the separate browser preview.
