# Babylon.js migration — milestone 1

This branch introduces a **parallel, read-only 3D renderer**. It does not replace the playable PixiJS entry point, modify saves, or fork game rules. All browser files remain static; no installation, Node toolchain or Unity editor is needed on the player's PC.

## Open the preview

Serve the repository root over HTTP (the existing Atlas server works). Open **`babylon.html`**, or follow **Explore 3D preview** on the original title screen. In a hosted/cloud Codex environment, preview that URL on the provided static server. The original playable game remains at `index.html`.

- Default view: Winchester. To start with the full map use `babylon.html?place=atlas`.
- Choose another location from the Places menu, drag the map or use WASD, scroll to zoom, rotate in 45° steps or choose top-down/isometric view.
- Click terrain to inspect its location and elevation, and the underlying building or field if applicable.
- The preview downloads the fixed Babylon.js 9.40.0 build from the Babylon CDN, and uses the geographic assets from the same repository. WebGL and network access to the CDN are necessary. Before public production deployment, self-host the pinned library and its licence (the upstream CDN is intended for experiments).

## Architecture

| Module | Role |
| --- | --- |
| `src/world/infrastructure.js` | Original road geometry and placement validation, extracted unchanged from ChunkManager and shared by the two renderers |
| `src/babylon/bootstrap.js` | Loads the real elevation and habitat assets; builds the existing TerrainGen, field, building and road managers and original NPC settlements |
| `src/babylon/terrain-data.js` | World-to-3D coordinates, DEM interpolation, level-of-detail chunk bounds, mesh geometry, and biome texture |
| `src/babylon/geometry.js` | Batches terrain-draped road/river ribbons, original building footprints and field cells, terrain-aware woodland placeholders |
| `src/babylon/renderer.js` | Babylon engine, lighting, materials, orthographic navigation, bounded chunk streaming and mesh disposal |
| `src/babylon/main.js` | Browser preview controls and terrain inspection |

The world stays 4,000 × 6,400 Atlas tiles, with its original 8 × 8 construction subgrid. One scene unit is one Atlas tile, and the height is scaled using surveyed metres and the existing relief exaggeration. The renderer creates only small visible meshes (at most 81 chunks), not millions of scene objects. All meshes at a given level share border vertices. Meshes outside the current view are disposed; at most five new chunks are built per frame. This is an initial LOD implementation, not yet a seamless streaming hierarchy.

The 3D preview reconstructs the original generated NPC towns, farms and road network and consumes read-only model state. It does not presently run the simulation clock, allow founding or construction, load a player's saves, or render animated villagers. No save conversion is necessary or attempted. The current buildings, trees and water are deliberately simple geometry. River ribbons follow the existing channels but do not cut a true channel bed; shoreline transitions, bridge decks, road widths at crossings, material textures, historical overlays, weather, seasons, and shadows require additional development.

## Verification

- `node --test tests/babylon-terrain.test.js`: coordinate round-trips, DEM interpolation, bounded LOD, shared seam vertices, road snapshots and placeholder mesh indices.
- `node tools/check-babylon-world.mjs`: full shipped terrain and habitat, all original NPC towns, and valid terrain, river and settlement meshes around Winchester. This can take tens of seconds and needs enough memory for TerrainGen.
- `node --test`: compare with the pre-migration baseline. At milestone creation the baseline passed 135 of 154 tests and had 19 failures; the branch passed 141 of 160, with the same 19 failures.
- The 3D renderer has been exercised with Babylon.js NullEngine against the real world data, including overview, local terrain and zoom changes. No GPU/browser visual or performance sign-off has been completed yet.

## Next milestones

1. Visually verify the 3D preview in a GPU-enabled browser; adjust terrain normals, coastline, water, lighting, LOD transitions and model scale. Benchmark initialization, memory and frame time.
2. Add Babylon ray-based placement using the original model managers, field/road validation and construction subgrid. Keep the existing 2D version as a parity reference.
3. Connect the original calendar, population/households and workshop/agriculture simulation to the 3D renderer. Keep all state renderer-independent and display characters separately.
4. Connect the existing save/load system (read-only testing first, with explicit save compatibility tests), replace placeholders with original or licensed 3D assets, and migrate historical overlays and UI.
5. Only promote the 3D renderer to default once the parity checklist passes. Self-host engine dependencies and configure a browser-accessible build/deployment at that point.
