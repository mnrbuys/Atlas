# Babylon.js migration — milestone 3: interactive placement

This branch includes a **parallel, session-only 3D placement preview**. It does not replace the playable PixiJS entry point, modify saves, or fork game rules. The original simulation clock is not yet connected. All runtime browser files remain static; no installation, Node toolchain or Unity editor is needed on the player's PC.

## Open the preview

Serve the repository root over HTTP (the existing Atlas server works). Open **`babylon.html`**, or follow **Explore 3D preview** on the original title screen. In a hosted/cloud Codex environment, preview that URL on the provided static server. The original playable game remains at `index.html`.

- Default view: Winchester. To start with the full map use `babylon.html?place=atlas`.
- Choose a location from the Places menu, drag the map or use WASD, scroll to zoom, rotate in 45° steps or choose top-down/isometric view.
- Click terrain in **Inspect** mode to inspect its location, elevation, building, road or plot.
- **Build:** choose a category and building, move over the map for the green/red 3D blueprint, click a site to lock it, rotate the building with Q or the rotation button, and confirm **Queue build**. Quays and jetties retain the model's 90° rotation restriction; other buildings use 45° steps.
- **Road:** choose stone or gravel, then grid (axis/45°), free straight or free rounded alignment. Click two or more points and **Lay road**. Grid endpoints snap to the original cell centres. The placement preview limits a single road draft to 64 tiles / 64 points; longer roads can be built in sections.
- **Plot:** choose field or pasture, then click opposite corners for a rectangle or multiple constrained corners for a polygon. Confirm **Assign plot**. Field, pasture, shoreline, woodland, footprint and prerequisite checks use FieldManager as supplied by the model.
- Press Enter on the canvas to confirm, Escape to leave the active tool, Backspace or right-click to remove a draft point, or use the on-screen buttons. Drag still pans. **Undo last** only removes a placement made during this session, not historic/generated objects. Changes are temporary and disappear when you reload.
- The preview downloads the fixed Babylon.js 9.40.0 build from the Babylon CDN, and uses the geographic assets from the same repository. WebGL and network access to the CDN are necessary. Before public production deployment, self-host the pinned library and its licence (the upstream CDN is intended for experiments).

## Architecture

| Module | Role |
| --- | --- |
| `src/world/infrastructure.js` | Original road geometry and placement validation, extracted unchanged from ChunkManager in milestone 1 and shared by the two renderers |
| `src/babylon/bootstrap.js` | Loads the real elevation and habitat assets; builds existing TerrainGen, field, building, road, shoreline and waterway managers and original NPC settlements |
| `src/babylon/terrain-data.js` | World-to-3D coordinates, DEM interpolation, level-of-detail chunk bounds, mesh geometry, shaded biome texture and seamless detail texture |
| `src/babylon/water-geometry.js` | Read-only signed shoreline clipping, visual standing-water levels and local ground bed adjustment |
| `src/babylon/geometry.js` | Batches continuous terrain-draped rivers, roads, planted/fenced fields and habitat-aware vegetation |
| `src/babylon/architecture.js` | Deterministic original procedural buildings, foundations, roof variation, timber bracing, doors, windows, church towers, market canopies |
| `src/babylon/materials.js` | Terrain detail, architecture, fields, surrounding sea and animated water materials |
| `src/babylon/renderer.js` | Babylon engine, warm sun/cool sky light, close-view shadows, ray picking, placement overlays, staged LOD and localized decoration invalidation |
| `src/babylon/placement.js` | Pure candidate adapters, original construction grid/orientation, manager validation, commit and session undo |
| `src/babylon/placement-geometry.js` | Terrain-draped footprint/grid, alignment, boundary and translucent building blueprint |
| `src/babylon/placement-ui.js` | Placement tools, explicit confirmation, validation feedback, and temporary session history |
| `src/babylon/main.js` | Browser preview controls and terrain inspection |

The world stays 4,000 × 6,400 Atlas tiles, with its original 8 × 8 construction subgrid. One scene unit is one Atlas tile, and the height is scaled using surveyed metres and the existing relief exaggeration. At most 81 chunks are active at a single LOD; during a transition the outgoing level stays visible while incoming chunks are staged (four built per frame). Neighbours at a level share terrain vertices, and overlay elevations are sampled on the actual rendered triangles. Meshes outside the desired view are disposed. Wide, static views only redraw when the view changes; at close scales moving water is rendered continuously.

## Visual pass (milestone 2)

The browser baseline showed dark/inverted roof/field faces, visible gaps in river strips, flat grass and a distinct rectangular sea boundary. Milestone 2 corrected winding, produces shared river-strip corners and bank geometry from the original channel centerlines, clips close-range water against the original shoreline, gives connected standing water consistent visual levels, adds detail and biome shading, and blends the surrounding ocean with the atlas. Buildings retain the original footprints and entrance edges; visible crop rows, fencing, tree canopies and shadows make local settlements more legible. These are original procedural approximations, not imported models.

Both renderers reconstruct the same eight towns, 164 buildings, 56 plots and 2,371 original road sections at startup. Rivers remain terrain-draped visuals rather than excavated hydraulic channels; lake surface levels are visual approximations. Reflections, tides, realistic bridge spans/harbours, specialist building assets, weather, seasons and seamless mixed-resolution streaming are still to be developed. Vegetation remains a deterministic visual representation of the source habitats and does not change simulation obstacles.

## Interactive placement (milestone 3)

No existing simulation-system files were modified. Babylon raycasts the actual visible terrain meshes, converts the hit to original tile coordinates, then uses the original footprint and orientation conventions. Hovering/drafting cannot create model objects; confirmation revalidates and calls `BuildingManager.place`, `RoadManager.place` or `FieldManager.create`. Invalid candidates display the manager's own reason. A reserved building has a real construction project at 0% and a visible unfinished site, not a completed working building. Road additions/removals update the shared road painter and clear field obstacle caches. Field and building changes invalidate affected decoration batches; terrain and water meshes stay intact. Model changes redraw local meshes using the existing four-chunk streaming budget.

The session is deliberately not a new saved game. The original calendar, population/founding flow, worker dispatch, production and save/load remain disconnected. Accordingly, the unmodified FieldManager uses its no-population fallback (nearest completed farmhouse, including generated town farmhouses) for field placement; player-village ownership and local labour checks must be restored when the existing Villagers system is connected. A pasture still requires a completed player barn, and newly queued buildings cannot progress until the clock/worker migration. The preview does not unlock or fake those prerequisites. Garden-specific placement, field amendment, crop assignment, NPC demolition and full gameplay inspectors are deferred. The undo history removes only placements from this session, in reverse order. Specialist building models and actual bridge spans remain simplified.

## Verification

- `node --test tests/babylon-terrain.test.js`: 12 passing tests cover coordinate round-trips, DEM interpolation, bounded LOD, shared seam vertices, overlay elevation, winding, joined ribbons, shoreline clipping, connected lake levels, detail textures, deterministic buildings and road snapshots.
- `node tools/check-babylon-world.mjs`: full shipped terrain/habitat, original NPC towns and real production terrain, river, settlement and field geometry at Winchester.
- `node --test tests/babylon-placement.test.js`: six passing placement tests using real original model managers and road painter, covering rotated/diagonal sites, queued construction, overlaps/dry land/mineral constraints, farmhouse/barn requirements, polygons, grid road PIs, road/field/building interlocks, undo and preview geometry/invalidation.
- `node --test`: 153 of 172 pass. The same 19 pre-existing failure names are present as on main's baseline (135 of 154); no new failed test names.
- `node tools/check-babylon-placement-browser.mjs`: real Chromium WebGL2 test at Winchester. Visually reviewed invalid red footprint, rotated 3D blueprint, queued construction site, valid grid-road preview, field outline, all three committed placements, blocked pasture, session undo and restored original map. Verified no JavaScript or shader errors. Uses the same optional Playwright/cloud browser configuration as the visual smoke test.
- Chromium real WebGL2 visual smoke test: Winchester, Britain overview, Highland Crags, Southampton Water, Woodland Valley and rotated/zoomed Winchester. Tested initial loading, place selection, terrain inspection, dragging, fit, rotate, zoom and shader compilation. Before/after screenshots reviewed. Testing used a cloud Chromium with SwiftShader software WebGL2 and an exact copy of the pinned CDN library; this is not a hardware GPU performance benchmark.
- Reproduce the optional visual smoke test with Playwright in a development/cloud environment: start a static server at the repository root, then run `ATLAS_URL=http://localhost:8134 node tools/check-babylon-browser.mjs`. Set `ATLAS_SCREENSHOTS` to choose the output folder, or `PLAYWRIGHT_MODULE`, `CHROME_PATH`, `ATLAS_SOFTWARE_WEBGL=1`, and `BABYLON_TEST_LIBRARY` to use an existing test browser and local exact-version engine. Playwright is optional for developer testing, not a runtime requirement.

## Next milestones

1. Review the visual direction and check hardware GPU performance (initialization, memory and frame times).
2. Connect the original founding, calendar, population/households and construction worker dispatch to the 3D preview; restore player-village ownership prerequisites, show construction progress and render characters separately.
3. Connect workshop/agriculture/production simulation, field editing, livestock, and the gameplay inspectors. Keep all state renderer-independent.
4. Connect the existing save/load system (read-only testing first, with explicit save compatibility tests), improve specialist 3D assets, and migrate historical overlays and UI.
5. Only promote the 3D renderer to default once the parity checklist passes. Self-host engine dependencies and configure a browser-accessible build/deployment at that point.
