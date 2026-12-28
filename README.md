# Marches Atlas

> **Babylon.js migration preview:** Open [babylon.html](babylon.html) on the same static HTTP server as the original game to play the 3D migration: found a hamlet, develop it using the original live simulation, and save or restore progress. For the former placement-only sandbox use `babylon.html?sandbox=1`. The original PixiJS game and its save slots remain unchanged. See [migration notes](docs/babylon-migration.md).

[Inspect the 3D building catalogue](buildings.html) · [Construction stages and detail levels](docs/babylon-buildings.md)

An interactive Great Britain map built with native JavaScript modules and PixiJS. The island occupies a bounded 4,000 × 6,400 tile world with a north-up overview that tilts into the isometric view as you zoom.

Serve this folder over HTTP, then open **http://localhost:8000**.

\`\`\`sh
python3 -m http.server 8000 --bind 127.0.0.1
\`\`\`

A static HTTP server is required for module imports. The project runs directly in the browser. The browser loads the included PixiJS 8.23.0 ESM build from the same host as the atlas.

| Location | Responsibility |
| --- | --- |
| \`src/config.js\` | World dimensions, zoom limits, biome identifiers, and swatches |
| \`src/TerrainGen.js\` | Imported elevation, seeded coastline, moisture, and biome classification |
| \`src/world/\` | Geographic coordinates, simplex noise, and drainage routing |
| \`src/ChunkManager.js\` | Visible detail chunks, biome marks, and river drawing |
| \`src/camera/\` | Bounded camera, overview projection, and navigation |
| \`src/render/\` and \`src/ui/\` | PixiJS layers, labels, legend, and controls |

The close views use textured ground, procedural woodland canopies, pebbled riverbanks, hedged fields, and drifting clouds. Select Woodland Valley or Winchester in Places to see the terrain up close. The same views open directly with ?place=woodland-valley or ?place=winchester.

At LOD 0, wet sand, gravel, exposed rock and reed beds follow the waterline. River mouths blend into the lake or sea, with silt in sheltered estuaries and breaking waves on exposed beaches. Use the Places menu to visit Woodland Valley, Windermere, Southampton Water or Dorset Coast. Zoom in to inspect the banks. Roads, fields, buildings and walking routes check the same waterline. Bridges can span river channels, while lakes and open coast block road construction.

The terrain renderer scales vertical relief with the map expansion. Directional light and cast shadows use twice the surveyed height differences on the expanded map. Elevation contours are off by default. Toggle them in the map legend to display successively finer intervals from 40 m in the atlas to 1 m at full zoom, with every fifth line emphasized in the closest views. The interval is labeled in surveyed metres. Zoom runs from the full-island overview up to 5×, with a separate inspection tier for roof tiles, timber framing and shoreline props. The chunk renderer reuses cached lower-resolution terrain while the higher tier loads.

At inspection zoom, woodland, shrubs, shaded grass tufts and individual rock faces gain a finer level of detail. River width follows upstream flow at every zoom level, so the largest channels read as broad stretches of open water and creeks remain small. Use Woodland Valley, Winchester or Highland Crags in Places to inspect these details. Place links can include a zoom, for example ?place=woodland-valley&zoom=5.

Drag or use WASD to pan. Scroll or pinch to zoom. Use Places to visit settlements and regions. Press **R** to fit the whole island.

Countryside detail stays fully visible down to 0.25×, then fades into the regional atlas by 0.20×.

At 3× zoom and above, textured grass, reed beds and leaves sway. Ripples move faster in the centre of a stream, reverse in tidal reaches and lap gently against lakeshores. Rain makes expanding rings and storms intensify the wave crests. Tidal motion leaves the buildable shoreline fixed. Clouds drift independently over the landscape and scale as the camera zooms. All motion respects the browser's reduced-motion preference. Tree canopies are set back from banks and roads, and building and field placement leaves the road network clear.

Grass reaches the water along many river stretches, alongside longer stretches of sand and mud and occasional fine gravel. Road shoulders feather into the terrain, and curved approaches lead onto ramps at both ends of each raised bridge deck. Generated town-to-town roads favor routes with fewer river crossings and use gravel surfaces and wooden bridges. Town streets and player-built roads use gravel or stone. The Places panel lists estimated walking times between towns. Road bends use the shared 8 × 8 grid. Surface and deck widths use cell-based profiles, and placement uses road widths on the grid and checks the deck and ramp footprints at crossings.

The coastline is adapted from Natural Earth 1:10m Admin 0 Countries and rotated 13° clockwise in the overview. Terrain height comes from a modern digital elevation model. The river network and rainfall are derived from the terrain. Habitats use ESA WorldCover 2021 and known habitat districts alongside surveyed elevation, slope, slope direction, exposure and drainage. The close views evaluate each playable tile independently, so sheltered hollows, exposed ridges and river edges can support different vegetation within one source terrain sample. Wet woodland grows on sheltered floodplains with alder, willow and sedges. Woodland cover influences the simulation, while modern towns and cropland are treated as potential habitat. The result is a medieval-style reconstruction of habitat potential. The 1066 political atlas is a reconstruction of earldoms and realms before Hastings, with dark grey boundary lines.


Open **Map legend → Navigable rivers** to see colour-coded routes and connected lake access, inspect estimated width and depth, or jump to an upstream limit. The [river review](docs/river-navigation.md) lists the distances each boat can travel on the shipped map.

The **Historic districts** legend switch shows English shires, Welsh cantrefi, Scottish provinces and Norse island groups. The Atlas overview shows district borders and labels where space allows. Hover over a district to highlight it, and select it to open the Countryside view. The Countryside ribbon shows the district under the camera. The boundaries combine later geographic records with terrain alignment. Uncovered land is assigned to adjacent districts within its realm. Coasts and estuary shores close territories without a border stroke. District boundaries are approximate, especially for northern and Welsh territories with limited contemporary evidence. See [data sources and licences](assets/habitat-and-history-credits.txt) for the English and Welsh inputs.

Small streams join larger rivers according to upstream runoff. Lakes use inland permanent-water evidence and connected elevation depressions; selected modern reservoirs are excluded. Small depressions can produce ponds. The source terrain is sampled at roughly 330 metres on the north–south axis, and the expanded game tiles span about 165 metres on that axis. Small historic watercourses and ponds may differ from the historical landscape. Open Loch Lomond, Windermere, The Fens or Speyside from Places to inspect the result.

[Habitat, water and historical sources](assets/habitat-and-history-credits.txt)

[Public-domain coastline source](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/)

## Importing elevation

The atlas ships with a compressed terrain asset, `assets/britain-elevation.bin.gz`. It stores elevation in metres on a 2,000 × 3,200 sample grid. Each sample spans 2 × 2 world tiles. The atlas interpolates terrain for the detailed view, while each world tile has its own 8 × 8 placement grid. Hillshade, contours, river routing, and terrain-aware roads use those elevations. The build utility resamples the source into the rotated map grid, so the original raster can stay on your computer.

For a local GeoTIFF or other GDAL-readable DEM, install NumPy and Rasterio into a Python environment and run the converter from the project directory. Node.js is also required so the converter can read the game's dimensions and projection. The raster needs a declared coordinate reference system and elevation in metres in its first band.

```sh
python -m pip install numpy rasterio
python tools/import-elevation.py --input /path/to/britain-dem.tif
```

This replaces the bundled elevation asset. Areas outside the source coverage use procedural relief. If the asset cannot load, the atlas uses procedural relief across the map.

The included asset was reprojected and resampled from Mapzen/Terrain Tiles at zoom 8. To rebuild it from the public tiles, install NumPy and Pillow, then run `python tools/import-elevation.py --public`. [Elevation source credits](assets/elevation-credits.txt)


## Calendar and weather

The simulation begins on 1 January 1066. Each month has 30 days. The parchment banner offers Pause, 1× (one day per second), 3×, and 10× and reports weather at the centre of the camera. Two to four weather fronts drift east in map coordinates. Winter frost covers land and structures while flowing rivers, estuaries, and seas remain liquid.

For a paused seasonal view, open the atlas with a place, month, day, and speed in the URL. For example, `?place=winchester&zoom=2&month=1&day=14&speed=0` opens a winter scene. April (4) brings peak flowers, July (7) summer greens and dry chalk, October (10) peak autumn colour, and November (11) the leafless transition.


## Peasant households

The eight named towns are NPC settlements. Buildings face the high street and connecting lanes. Each town has four seasonal crop fields and three pastures. Anonymous walkers visit different buildings in Settlement view. They have no household records, assigned jobs or personal profiles.

To start your own hamlet, place a **Builders’ Workshop** under **Construct → Civic** and queue a nearby hovel. NPC workshops and barns belong to their towns. New buildings join your nearest village within 16 tiles of its centre. Each hovel has two, three or four beds and houses one family or a group of single lodgers.

In your hamlet, open **Settlement** and choose **Villagers** above Places for the local register, food supplies and recent events. Hover over a walker for their name and tier, or select them to view their needs, change their workplace, jump to a building or explore their family tree. The register and profiles pause the calendar. Closing the dialog resumes the previous speed. Residents are visible only in Settlement view. Their needs and production continue while you visit other parts of Britain. Reloading starts a fresh session.

- **Work**. New workplaces recruit available adults. Choose a villager's workplace in their profile or assign a free worker from the building. Recipes require staff. A worker contributes 1×, 1.25× or 1.5× speed at unskilled, skilled and highly skilled levels. Trade experience carries between sites in the same profession. Time spent waiting for materials or storage space earns no practice.
- **School**. Build under **Construct → Civic → School**. Enrol children in their profile or at the school. Each school has eight seats and one teaching post. Study counts towards every profession, with half a point per day without a teacher or the teacher’s work rate when staffed. Skill thresholds are 60 and 180 points. Children enter the workforce at 16.
- **Needs**. Housing, a daily portion of food and a local church contribute 30, 50 and 20 morale points. One unit of bread, fish, smoked fish, game, cheese, meat or raw milk supplies 24 portions from local output inventories. Missing meals costs 10 points per day up to 50. After 21 consecutive days without food, a peasant dies. Natural lifespans range from 65 to 85 years.
- **Families**. Every 30 days, morale of at least 85% attracts newcomers if housing permits. Below 75%, a household leaves. Unrelated adults can marry and have children if there is room. Family records retain deceased and departed relatives. Select a relative to follow their branch through four generations.

Walking routes favour roads, avoid buildings and use bridges at waterways. Farm work includes travel time to rows and granaries. Workshop production, education and meals use the calendar independently of a figure’s position.

Run the simulation and routing checks with `node --test` on Node.js 22 or later.

## Pastures

Build a **Barn**, designate a **Pasture** with the Pastures/Fields tool, then choose cattle or sheep. Each settlement receives a breeding pair the first time it designates each species. Later pastures start empty, even after demolishing the original plot. Transfer livestock out before changing species. Villagers enter and leave fields and pastures through the visible gates. Herd size is unlimited. Select **Transfer animals** and choose another pasture of the same kind or an unassigned plot. Enter a whole number or choose **All**. Transfers are immediate. The animals keep their ages and pending births, while grass and hay stay on each plot. An unassigned destination takes the herd without adding a new pair.

Enable **Auto rotate** on each participating pasture in the same settlement. When three days of grass and hay remain, the whole herd moves to the next compatible enrolled pasture in placement order, looping back to the first. Plots with three days or less for the combined herd are skipped. If less than a day remains and no plot has recovered, even a single day's reserve qualifies. If no destination qualifies, the herd stays put.

One cow needs one feed unit per day and a sheep needs a quarter unit. A map tile holds 100 units of grass. It regrows by 1.4% of the maximum daily in spring, 2.5% in summer, 0.7% in autumn and zero in winter. A shortfall pauses new pregnancies. Each animal dies after missing seven days’ worth of rations. Partial rations slow starvation and a day of full feeding restores one day of reserves. Hunger follows animals between pastures. A pending birth is lost if the parent dies.

Enable **Supplement feed** to have a local barn worker collect barley, rye grain or wheat grain from a reachable granary. Each grain unit supplies 12 feed units. A worker carries up to six grain units and requests another load when the hay reserve falls to five days of full rations. Animals eat a mix of grass and hay while both last and can rely on either alone. Turning off deliveries leaves any hay already stacked in the pasture.

### Slaughter and the butcher

**Slaughter surplus adults** is on by default for player pastures. Turn it off in the pasture inspector to keep the herd intact. After feed deliveries, a barn herdsman can take the oldest eligible adult, leaving at least four healthy adults on that pasture. Young, pregnant and recovering animals are protected. Slaughter stops during a feed shortage. All barns in one settlement share a limit of one animal per species every 30 days, including after rotation. Workers stop collecting when two carcasses are stored or on their way.

Build a **Butcher** under **Construct → Livestock**. This 4 × 4 shop employs up to two workers. One carcass from a local barn yields four units of edible Meat (96 portions) in four days with one unskilled worker. More workers and higher skill shorten the processing time. Carcasses are not edible until processed. Livestock deaths from starvation yield no carcasses.

## Cropland

Build a **Small Farmhouse** or **Farmhouse** under **Construct → Farming & Food**. Assign adults there, then open **Pastures/Fields → Field**. Drag a rectangle or mark corners on open ground in the same village. The nearest local farmhouse takes responsibility for the plot. The field inspector shows its number, workforce and progress.

When placing a field or pasture, the ringed diamond marks the next snapped corner. A 9 × 9 guide follows the corner, with blocked cells in red. The solid yellow line follows the next corner from the first click, and the dashed line previews how the boundary will close. Click the green starting corner, double-click or press **Enter** to finish. Right-click or press **Backspace** to undo one corner.

New fields start **unplowed** and fallow. Select a crop to queue plowing, or use **Plow field** to prepare bare soil before deciding what to grow. Farmers work separate rows along the longer axis, turning at the ends. They sow barley and flax in March–April and wheat and rye in October–November. Growth continues without labour after sowing. Crops ripen in August and remain standing until harvested. Without workers, unfinished rows wait for someone to resume them.

Select a field and choose **Edit layout** to drag its corners or **Redraw** to replace the boundary. The dashed line shows the old boundary. Time pauses until **Save layout** or **Cancel**. The field keeps its name, chosen crop, fertility, recovery setting and harvested goods. Shrinking a planted field keeps the crop on the remaining cells. Adding new ground requires replanting. Changing the boundary during an unfinished pass resets row work.

Turn on **Leave fallow until 50% fertility** to let a depleted plot recover before the next planting. Farmers finish any crop they have started sowing and can still collect the harvest. At 50% fertility, the chosen crop resumes its normal seasonal schedule. Choosing **Fallow** in the crop menu instead leaves the plot resting until you choose a crop.

Harvested crops wait in bundles on the field. Farmers carry up to six units per trip to a local **Small Granary** or **Granary**. If storage is absent or full, the remaining crop stays on the plot for later collection. Once the crop is stored, farmers prepare the field again 15 days before its next sowing season. Choose fallow to restore fertility. Demolishing a plot removes any produce still on it.

## Construction

Open **Construct** to browse 43 structures across eight categories. Choose a blueprint and place it with a click or tap. Each world tile has an 8 × 8 construction grid. Footprint sizes are shown in the menu. The 9 × 9 guide around the blueprint marks individual blocked cells in red. Green previews indicate a clear site and red previews give the blocking reason. Use **Rotate** or **Q** to turn the blueprint, and **Escape**, right-click, or **Cancel** to leave placement.

Build a **Builders’ Workshop** under **Construct → Civic** to supply your own builders. Select a workshop to assign up to three adults. Builders walk to the oldest reachable project with room for them. Up to three builders can work together on one site. Their skill increases with time spent hammering and makes subsequent work faster. Larger buildings and stone structures take longer.

Select a construction site to see who is coming, who is working and the percentage complete. The first third shows foundations, the second shows timber frames or stepped masonry and the last shows finished walls and bare rafters. Open-air sites show the equivalent work, such as excavating a fish pond. A site blocks its footprint from placement onward. It provides housing, storage, services and jobs only once complete. Reassigning workers pauses their contribution and preserves progress. Demolishing the site cancels it.

When you place your first workshop, a founding builder arrives with 60 food portions to raise it. Queue a nearby hovel early to give them a home before the first monthly migration check. If a village loses its last workshop, an unassigned adult can rebuild it. Other sites wait for a staffed workshop and an open route.

Water mills and fisheries need a footprint edge at the waterline. Mines need mountain, crag, or limestone throughout their footprint. Logging camps need ancient woodland on or adjacent to the site. Roads, rivers, settlement buildings, farm plots, and designated fields are excluded.

Select a building on the map to see its site, inputs, outputs, and production status or confirm demolition. Production uses the calendar, and **Stock one batch** supplies recipe inputs directly in the prototype. Buildings and their inventories persist through pan, zoom, and chunk streaming within the current session.

Building detail follows the zoom. Above 1.1×, structures show timber bracing, roof texture, stone footings, and animated close-up effects. From 0.45× through 1.1×, they use simplified geometry. Below 0.45×, named settlement banners with heraldic shields mark towns. Construction and farming continue to use the shared 8 × 8 footprint grid.

### Building roads

Villagers walk at normal speed on open ground and farm tracks, 1.2× on gravel and 1.5× on stone. The bonuses apply to errands, trips to work and deliveries.

Choose **Road**, select a surface, and click or tap to add points of intersection (PIs) to the draft. Red cells in the 9 × 9 guide show where a road cannot start or end. Grid mode snaps PIs to cell centres on the 8 × 8 grid and allows straight runs along either axis or at 45°. Freeform places each PI at the cursor and offers straight or curved corners. Right-click removes the latest PI. Double-click near the last PI or choose **Build Road** to construct the draft. Escape closes the tool. **Demolish** removes the road segment you click between PIs. Bridge decks and ramps are treated as one crossing.
