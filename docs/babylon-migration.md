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

## Step 10 — water and landscapes

Use the location selector to visit five close views. Each link opens the sandbox. Choose **Map → Light & weather** to compare months, weather and time of day without advancing the settlement clock.

| View | What to look for |
| --- | --- |
| [Dorset shore](../babylon.html?sandbox=1&place=dorset-shore&month=5&light=morning&weather=clear) | Breaking waves, bands of wet sand and layered rock ledges |
| [Avon bend](../babylon.html?sandbox=1&place=avon-bend&month=7&weather=clear) | Translucent shallows and reflections along the wooded bank |
| [Avon Gorge](../babylon.html?sandbox=1&place=avon-water&month=4&weather=shower) | Expanding rain rings and rougher water in a storm |
| [Highland stream](../babylon.html?sandbox=1&place=highland-stream&month=7&weather=clear) | White water on steep reaches above the loch |
| [Dorset woodland](../babylon.html?sandbox=1&place=dorset-wood&month=10&light=evening&weather=clear) | Autumn crowns, evergreen trees, shrubs and fallen branches |

Water uses the existing animation clock, including pause and reduced motion. Reflections approximate terrain, tree crowns and roofs from a single 256 × 256 local height texture. It updates after streaming or scenery changes and when the camera crosses a four-tile boundary. Detail fades with distance and the overhead view skips local reflections. Moving actors are excluded.

At close range, the river mesh samples the bed across its width. Current speed responds to slope and constrictions. The surf follows the coastline and weakens in sheltered tidal water. The changes affect presentation only. River navigation, construction rules, surveyed elevations and saves retain their existing data. Run `node --test tests/babylon-landscape.test.js` for the landscape checks.

## Step 9 — settlement life and logistics

In a founded hamlet, open **Ledger → Deliveries** to see the worker, goods, quantity, origin and destination of each active workshop, storage, harvest or feed trip. **Show route** closes the ledger, selects the worker and centres the camera on the current leg. The progress bar covers that leg. “Up to” marks a quantity that can still change at collection or unloading.

Open **Map → Minimap & overlays → Deliveries** to follow several trips together. Blue marks a collection, gold marks a loaded worker and red marks a blocked trip. Zoom in to see the remaining route and cargo. Wheels turn with distance travelled and hold their position when paused. The existing simulation handles stock transfers. Manual trade and storage actions keep their existing timing and saves use the same format.

For a quick look, open [Winchester in July](../babylon.html?sandbox=1&place=winchester&month=7&weather=clear) and zoom in near the market. Watch carts arrive loaded and leave empty as shoppers visit the stalls. Historic market traffic is visual only. It uses the town streets without creating jobs, stock or residents in the ledger. The sandbox animates these visits while its calendar stays still. Reduced motion stops this ambient traffic.

Run `node --test tests/babylon-logistics.test.js` for the delivery rules. To check Winchester routes, cargo, pause and zoom cleanup, run `BABYLON_TEST_LIBRARY=/path/to/babylon.cjs node tools/check-babylon-logistics.mjs` with the pinned Babylon.js 9.40.0 bundle.

## Settlement controls

Open **Map** for the minimap, local or national navigation and the fertility, stock, ownership and accessibility overlays. In a founded hamlet, the resource counters open the ledger. **Hamlet** includes family trees, a work queue and a visual building catalogue. A field changes row by row during farm work, and material piles reflect the current harvest.

## Lighting and seasons

Under **Map → Light & weather**, select **Lighting** to switch between automatic light, dawn, daylight, dusk and night. One visual cycle takes 90 game days (4½ minutes at 1× or 27 seconds at 10×). The cycle follows the calendar tick, including pause and reload. A fixed lighting choice lasts for the current page session. Reduced motion holds automatic lighting at daylight.

Local weather affects light, wet surfaces and snow. Snow cover reflects the season and current weather. Occupied homes and houses in the original towns show warm windows at close range after dusk. These effects leave production, fuel use and work schedules unchanged.

In the [paused sandbox](../babylon.html?sandbox=1), use **Season** and **Lighting** independently. Try [autumn at dusk](../babylon.html?sandbox=1&season=autumn&lighting=dusk) or [a snowy night](../babylon.html?sandbox=1&season=winter&lighting=night). The season selector changes a preview calendar only.

## Step 8 — environmental detail and immersion

Open **Map** to toggle **Meadows, wildlife & smoke**. Select **Sound off** to start the ambient mix and adjust the volume beside it. Sound starts off each time the page opens. The browser fetches and decodes three bundled MP3 loops on first use. Returning to a hidden tab resumes the mix only if you left it enabled.

- Grass and wildflowers share the habitat checks for dry ground, roads, plots and building footprints. Their positions stay fixed as the camera moves. Wind follows the clouds. Blossoms recede in autumn and grass shortens in snow.
- Rooks circle inland. Gulls appear around coasts, estuaries and lakes. Flights stop at night, in strong storms and in heavy snow.
- Completed homes with residents and working ovens emit drifting smoke. Historic town hearths also burn in the sandbox. Production advances heat workshops, then the smoke fades after a short idle period.
- Birdsong follows daylight and weather. Running water follows the camera’s distance from the nearest channel. Showers and storms add rain. The mix fades to silence as you zoom out.

Meadows use one non-pickable batch per detailed chunk. A single flock mesh covers nine nearby cells, and one transparent mesh carries up to 16 plumes. Pausing holds the animation clock. The system reduced-motion preference stops the breeze and hides the birds and smoke. The display and sound settings do not change simulation rules or saves.

Try `babylon.html?sandbox=1&month=5&light=morning&weather=clear`. Follow the river in Winchester, then switch to a January night with snow in **Light & weather**. In a live game, try building over a meadow and pausing production at a bakery. For device checks, confirm that muting, backgrounding and returning to the page work in the target browser. Automated audio tests use a Web Audio test double.

## Step 7 — interface, camera and gameplay

The command bar keeps camera and placement controls on the map. **Map** opens places and inspection. **Hamlet** opens founding, tool options, the population and saved games. Wide layouts can show both panels. At 900 CSS pixels or less, one panel opens at a time. Choose the same panel again to close it. Select **?** to see controls and pause the live game while reading.

| Action | With the map focused |
| --- | --- |
| Pan | Drag, arrow keys or WASD |
| Zoom | Pinch or scroll over a point, or use + and − for the centre |
| Rotate and orient | Q and E turn 45°. N faces north. V changes projection. |
| Navigate | R fits Britain. H returns to a founded hamlet. **Go back** restores the previous camera after using a place, Fit Britain or the home flag. |
| Hide or restore panels | F or the corners icon |
| Place | B for buildings, T for roads, P for plots. Q rotates a building when placing. Enter confirms. Escape cancels. |
| Time | Space pauses and resumes. 1, 2 and 3 choose 1×, 3× and 10×. |

Follow the District, Square and Workshop steps to start. Pick a point to bring the placement details into view. Only confirmed points count toward a road or plot. On wide screens the top bar shows the hamlet’s available food, heat reserve and unhoused residents. The Hamlet panel keeps those figures available on compact screens.

Run `node tools/check-babylon-interface.mjs` with the browser setup below to check the command bar at desktop, landscape and portrait sizes. This check requires WebGL and Playwright. Headless engine tests alone do not validate layout or touch targets.

## Step 6 — integration and playtesting

The preview combines the 53 building designs shown in [the catalogue](../buildings.html) with streamed terrain, animated residents and livestock, seasonal light and local weather. The gallery and live scene use the same building materials. Zoom changes building detail at projected widths of 14, 42 and 112 pixels, independently of terrain resolution.

1. Open [Winchester in January](../babylon.html?sandbox=1&month=1&weather=snow&light=night&perf=1). Use **Light & weather** to switch between night and daylight. At close range, finished homes should have warm windows at night. Barn doors, scaffolds and stall canopies should stay dark.
2. Switch to July and clear skies. Zoom in and out over a market. Check the roof edges, produce, shadows and field boundaries. The performance overlay reports frame times and streaming work.
3. Open [the live game](../babylon.html) separately to check construction, production, pause and save recovery. In a working mill, movement follows production time. A paused or idle mill keeps its last angle.

## Architecture and renderer separation

| Module | Role |
| --- | --- |
| `src/world/infrastructure.js` | Shared authoritative placement/road geometry and validation (earlier milestone) |
| `src/babylon/bootstrap.js` | Real elevation/habitat, TerrainGen, original NPC towns, Calendar, FieldManager, BuildingManager, RoadManager, Footpaths, Villagers and baseline |
| `src/babylon/game-session.js` | Founding flow, clock dispatch, grant checks, original SaveGame adapter, separate storage namespace |
| `src/babylon/game-ui.js` | Player population and gameplay inspectors, original manager actions, save slots and JSON import/export |
| `src/babylon/terrain-data.js`, `water-geometry.js`, `materials.js` | DEM, bounded LOD meshes, shorelines, standing water, detail textures, lighting and animated water |
| `src/babylon/geometry.js`, `architecture.js`, `building-kit.js`, `workyards.js` | Roads, bridges, fields, vegetation, construction phases, building textures and working mills |
| `src/babylon/people.js`, `herds.js` | Animated livestock and 3D residents anchored to real model construction/farm task positions; idle errands use the same path network |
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

Run these checks from the repository root with Node 22 or later. Set `BABYLON_TEST_LIBRARY` to the absolute path of the pinned Babylon.js 9.40.0 script for the headless engine checks.

```sh
node --test
node tools/check-babylon-world.mjs
node tools/check-babylon-streaming.mjs
node tools/check-babylon-actors.mjs
node --expose-gc tools/bench-babylon.mjs
```

The combined Step 8 and settlement interface build passed 252 tests. Camera checks exercise wheel zoom in both projections, north, rotation and recovery after an overview. The world check loaded eight towns, 164 buildings, 56 plots and 2,371 road sections. The streaming check covers detail changes inside a single terrain window, independent mill production and pause, shadow reuse and interrupted zooms. Actor checks cover 8, 100 and 400 residents. NullEngine benchmarks measure CPU work and heap use. Measure frame rates on actual devices using `?perf=1`.

### Browser checks

The following results predate Step 6. Repeat them on the combined preview, including `node tools/check-babylon-seasons.mjs` for weather, seasonal foliage and working mills.

- `node tools/check-babylon-browser.mjs` and `node tools/check-babylon-placement-browser.mjs` passed again in Chromium with SwiftShader: geographic navigation, inspection, shader compilation, invalid sites, rotated placement, construction reservation, plot/road placement and temporary undo. `node tools/check-babylon-game-browser.mjs` passed the initial live browser playthrough (99 original historical districts, founding in Hampshire, eight settlers, free workshop, first house constructed by the real workers, pause, local save and reload). An extended real-browser pass also completed, including isometric view, contour overlay, historical boundaries and 252 charted navigable routes, with no page errors.
- To reproduce browser testing, serve the repository at `http://localhost:8134`, run the relevant script with Playwright in a cloud/developer environment, and optionally set `PLAYWRIGHT_MODULE`, `CHROME_PATH`, `ATLAS_SOFTWARE_WEBGL=1`, `BABYLON_TEST_LIBRARY` and `ATLAS_SCREENSHOTS`.

## Promotion checklist / remaining limitations

- Preserve main and its published site; do not set Babylon as the repository default before validating parity.
- Verify a complete first-year unassisted playthrough, multiple hamlets, long-term births/migration/food/heat, detailed farming, livestock and production supply chains in both renderers. Unit tests use real managers but are not exhaustive playthroughs.
- Verify WebGL2 load time, frame time, browser memory and behavior on the user's target GPU and mobile devices. Software-browser screenshots are not hardware benchmarks.
- Water surface/shoreline visuals remain representative rather than physical hydraulic channels; bridges, harbours, buildings, livestock and characters remain simplified procedural models. Characters do not yet recreate all ambient NPC animations, garden errands or specialised worker animations from the PixiJS renderer. Full political colouring/labels, lake-specific navigation graphics, presentation polish, tides/reflections and some original specialised inspector detail remain incomplete.
- Before promoting, complete interoperability and UI regression testing on the separate browser preview.
