# Babylon.js migration — milestone 2: visual refinement

This branch includes a **parallel, read-only 3D renderer**. It does not replace the playable PixiJS entry point, modify saves, or fork game rules. All runtime browser files remain static; no installation, Node toolchain or Unity editor is needed on the player's PC.

## Open the preview

Serve the repository root over HTTP (the existing Atlas server works). Open **`babylon.html`**, or follow **Explore 3D preview** on the original title screen. In a hosted/cloud Codex environment, preview that URL on the provided static server. The original playable game remains at `index.html`.

- Default view: Winchester. To start with the full map use `babylon.html?place=atlas`.
- Choose a location from the Places menu, drag the map or use WASD, scroll to zoom, rotate in 45° steps or choose top-down/isometric view.
- Click terrain to inspect its location and elevation, and the underlying building or field if applicable.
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
| `src/babylon/renderer.js` | Babylon engine, warm sun/cool sky light, close-view shadows, orthographic navigation, staged LOD streaming and mesh disposal |
| `src/babylon/main.js` | Browser preview controls and terrain inspection |

The world stays 4,000 × 6,400 Atlas tiles, with its original 8 × 8 construction subgrid. One scene unit is one Atlas tile, and the height is scaled using surveyed metres and the existing relief exaggeration. At most 81 chunks are active at a single LOD; during a transition the outgoing level stays visible while incoming chunks are staged (four built per frame). Neighbours at a level share terrain vertices, and overlay elevations are sampled on the actual rendered triangles. Meshes outside the desired view are disposed. Wide, static views only redraw when the view changes; at close scales moving water is rendered continuously.

## Visual pass

The browser baseline showed dark/inverted roof/field faces, visible gaps in river strips, flat grass and a distinct rectangular sea boundary. This milestone corrects winding, produces shared river-strip corners and bank geometry from the original channel centerlines, clips close-range water against the original shoreline, gives connected standing water consistent visual levels, adds detail and biome shading, and blends the surrounding ocean with the atlas. Buildings retain the original footprints and entrance edges; visible crop rows, fencing, tree canopies and shadows make local settlements more legible. These are original procedural approximations, not imported models.

No model-side simulation logic was changed in this milestone. The preview reconstructs the same eight towns, 164 buildings, 56 plots and 2,371 original road sections. The preview does not presently run the clock, allow founding or construction, load a player's saves, or render animated villagers. No save conversion is necessary or attempted. Rivers remain terrain-draped visuals rather than excavated hydraulic channels; lake surface levels are visual approximations. Reflections, tides, realistic bridge spans/harbours, specialist building assets, weather, seasons and seamless mixed-resolution streaming are still to be developed. Vegetation remains a deterministic visual representation of the source habitats and does not change simulation obstacles.

## Verification

- `node --test tests/babylon-terrain.test.js`: 12 passing tests cover coordinate round-trips, DEM interpolation, bounded LOD, shared seam vertices, overlay elevation, winding, joined ribbons, shoreline clipping, connected lake levels, detail textures, deterministic buildings and road snapshots.
- `node tools/check-babylon-world.mjs`: full shipped terrain/habitat, original NPC towns and real production terrain, river, settlement and field geometry at Winchester.
- `node --test`: 147 of 166 pass. The same 19 pre-existing failures are present as on main's baseline (135 of 154); no new failed test names.
- Chromium real WebGL2 visual smoke test: Winchester, Britain overview, Highland Crags, Southampton Water, Woodland Valley and rotated/zoomed Winchester. Tested initial loading, place selection, terrain inspection, dragging, fit, rotate, zoom and shader compilation. Before/after screenshots reviewed. Testing used a cloud Chromium with SwiftShader software WebGL2 and an exact copy of the pinned CDN library; this is not a hardware GPU performance benchmark.
- Reproduce the optional visual smoke test with Playwright in a development/cloud environment: start a static server at the repository root, then run `ATLAS_URL=http://localhost:8134 node tools/check-babylon-browser.mjs`. Set `ATLAS_SCREENSHOTS` to choose the output folder, or `PLAYWRIGHT_MODULE`, `CHROME_PATH`, `ATLAS_SOFTWARE_WEBGL=1`, and `BABYLON_TEST_LIBRARY` to use an existing test browser and local exact-version engine. Playwright is optional for developer testing, not a runtime requirement.

## Next milestones

1. Review the visual direction and check hardware GPU performance (initialization, memory and frame times).
2. Add Babylon ray-based placement using the original model managers, field/road validation and construction subgrid. Keep the existing 2D version as a parity reference.
3. Connect the original calendar, population/households and workshop/agriculture simulation to the 3D renderer. Keep all state renderer-independent and display characters separately.
4. Connect the existing save/load system (read-only testing first, with explicit save compatibility tests), improve specialist 3D assets, and migrate historical overlays and UI.
5. Only promote the 3D renderer to default once the parity checklist passes. Self-host engine dependencies and configure a browser-accessible build/deployment at that point.
