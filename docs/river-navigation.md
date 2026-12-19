# River navigation in Marches Atlas

Open **Map legend → Navigable rivers** and select a river. The picker groups named rivers first, followed by channels identified by their upstream coordinates. Click a distance beside a boat class to jump to its last reachable point. A dash means that the vessel cannot enter. The ≋ symbol marks an upstream limit caused by rapids. An anchor marks other limits. Hover over either marker to see why boats stop. For a slope limit, the tooltip shows the gradient on the last passable stretch and the gradient immediately upstream. Zoomed out, markers appear as small circles.

To inspect a rapid, choose **River Tay** or **River Dee (Galloway)** and click the shallow-draught distance. Look just upstream of the marker. The exposed rocks and whitewater remain visible when you switch off the overlay. At LOD 0, the foam moves downstream even when the game clock is paused. Reduced motion keeps the whitewater still. At 3× zoom and closer, reflections also follow the current when motion is enabled. Water moves more slowly at the banks and speeds up through constrictions. At rapids, foam divides around exposed rocks and spreads downstream. Larger drops produce faster wakes. These effects leave boat limits unchanged.

The terrain model identifies 800 stretches with rapids, including 60 that stop a mapped route. Several adjacent stretches can form one rapid. These are estimates based on riverbed elevation.

Zoom in to see connected lakes shaded by the largest boat that can reach each part of the lake. Red marks inaccessible water. Hover over the lake to see estimated depth and access.

The shipped map has **252 continuous routes** covering 6,283.0 km. These include 94 named routes and 158 channels identified by coordinates. Merchant boats can enter 111 routes and large barges can enter 17. Of 386 connected lake basins, 368 have some accessible water.

## Coverage audit

All 25 rivers labelled on the base map now have a navigable section. The previous 5 km minimum removed the whole route if the first steep section occurred too close to the mouth. Four labelled rivers gained their first charted passage. The North Esk and the Galloway Dee also gained entries in the navigation picker.

| Newly charted river | Small boat (km) | Merchant (km) | Barge (km) |
| --- | ---: | ---: | ---: |
| Dee (Aberdeenshire) | 34.2 | 2.6 | — |
| North Esk | 17.1 | 4.3 | — |
| Teifi | 13.6 | 4.0 | — |
| Spey | 6.7 | 4.3 | 3.3 |
| Dee (Galloway) | 3.7 | 3.1 | — |
| Don (Aberdeenshire) | 3.2 | 1.3 | — |

The terrain classifies 127 coastal outlets as rivers. Of these, 110 support a continuous 3 km trip. At the remaining 17, the model finds rapids at 12 outlets, shallow lakes at three and excessive gradients at two before the 3 km mark. The route count also includes 20 smaller coastal channels and 122 tributaries. The [route table](#route-table) counts shared reaches only once.

### Review of upstream limits

The distances below follow the displayed channel inland from the river mouth. The grade in the final column is the first failing grade. The two Scottish Dees have separate outlets and profiles.

| River | Small boat (km) | Merchant (km) | Barge (km) | Why passage ends |
| --- | ---: | ---: | ---: | --- |
| Nith | 39.1 | 21.8 | — | The old 23.5 km stop relied on one low reading. The later gradient reaches 2.09 m/km. |
| Dee (Galloway) | 3.7 | 3.1 | — | The terrain rises from 10 m to 26 m in two steps. The lower drop still qualifies as rapids. |
| Tay | 22.2 | 22.2 | 21.9 | The terrain rises from 19 m to 27 m and stays high above the step. |
| Dee (Aberdeenshire) | 34.2 | 2.6 | — | The gradient increases from 1.98 to 2.01 m/km and continues rising. |
| Great Ouse | 89.7 | 68.8 | 68.8 | The model restricts passage at St Ives and ends it at St Neots. |
| Annan | 4.1 | 2.4 | — | One low reading previously hid the route. The gradient reaches 2.10 m/km before the lake. |
| Coquet | 3.4 | 2.4 | — | The gradient rises from 1.87 to 2.28 m/km. |
| Derwent (Cumbria) | 4.9 | 2.9 | — | The gradient rises from 1.83 to 2.16 m/km. |

## How the game decides

| Colour | Largest boat | Minimum channel width | Minimum depth | Maximum average gradient |
| --- | --- | ---: | ---: | ---: |
| Navy | Large barge | 35 m | 1.8 m | 0.70 m/km |
| Blue | Merchant boat | 16 m | 1.0 m | 1.00 m/km |
| Light cyan | Shallow-draught boat | 9 m | 0.75 m | 2.00 m/km |

At every reach, Atlas tries the largest boat that could arrive from downstream. If that boat fails any check, Atlas tries the next smaller class. A wider pool beyond a shallow stretch cannot restore barge access. Tributaries inherit their downstream restrictions and receive their own checks.

On the Trent a barge can travel 116.8 km inland to Nottingham. Merchant boats can continue to 187.4 km and shallow-draught boats to 220.8 km. All three classes can still stop at the same point if they encounter a barrier.

Each route must have 3 km of continuous passage from the coast or a qualifying confluence. A tributary needs its own 3 km. Individual boat classes can cover shorter distances.

* **Dimensions** are gameplay estimates. The game uses the ratio of runoff to a fixed reference of 360 runoff units. The game tests streams and rivers against the same vessel limits. Width in metres is 20 times the square root of that ratio and depth is 1.5 times the ratio raised to 0.32. These estimates stay fixed across seasons and zoom levels. The data lacks surveyed depths and seasonal low flows.
* **Lakes** use estimated depth from basin area, distance to shore and the flow of any through-channel, with up to 0.35 m deducted from channel depth for silting. For a pool the depth estimate in metres is 0.40 plus half the clearance from shore in terrain cells plus 0.20 times the square root of the area in square kilometres. A deeper through-channel takes precedence. The game treats open water as level. Access spreads from a reachable channel across shared cell edges where the elevation changes by at most 6 m. A shallow neck can restrict the rest of the lake. A dry gap separates basins.
* **Gradient** uses low ground within 1 km downstream and looks up to 5 km upstream to reduce errors from high banks. At a fork the bank check follows an arm only if it carries at least 80% of the downstream flow. The game estimates rise over 20 km downstream, using a minimum denominator of 5 km near the mouth. It then averages those slopes over up to 2 km each way, weighted by channel distance. The upstream average stops at forks.
* **Rapids** close the channel when the valley floor rises at least 6 m within 1 km and the game confirms a step of at least 6 m at the foot of the drop. It checks the lowest ground over 2 km to filter out isolated spikes. To avoid mistaking a single depression for rapids, at least two of the three nearest raw elevation samples downstream must confirm the drop. If fewer than three samples exist, all available samples must agree. The mapped Bristol tidal courses use their low-gradient routing beds.
* **Tidal approaches** follow connected water cells out to chart points on the Humber, Thames, Severn, Mersey, Tay, Clyde and Forth. They inherit the river mouth's boat class. Distances exclude these approaches.
* **Limits** reflect the simulated terrain, sampled about every 330 m. There is no comprehensive inventory of medieval weirs, bridge clearances or rapids. Small hazards, local shoals and seasonal passage may differ. Use the results for gameplay only.

## Historical checks

The model starts in 1066. The following historical accounts inform the gameplay assumptions. They cannot establish exact conditions in that year.

* The [Trent](https://en.wikipedia.org/wiki/River_Trent#Navigation) model reaches well beyond Nottingham. The account identifies Trent Bridge as a difficulty before later improvements. The game assumes the bridge stops large barges and lets smaller boats pass.
* On the [Great Ouse](https://en.wikipedia.org/wiki/River_Great_Ouse), later works from St Ives towards St Neots and Bedford bypassed mill weirs and shallows. For gameplay the model ends barge and merchant access near St Ives and lets shallow-draught craft continue to St Neots. These are approximate limits based on the stretch that later required improvements. The historical record does not establish continuous passage to St Neots in 1066.
* The [Humber](https://en.wikipedia.org/wiki/Humber) connects the Trent and [Yorkshire Ouse](https://en.wikipedia.org/wiki/River_Ouse,_Yorkshire). The simulation follows the Ouse past York. Its shared downstream stretch at Trent Falls is counted once under the Trent.
* The [Thames](https://en.wikipedia.org/wiki/River_Thames) route passes Oxford. The [Severn](https://en.wikipedia.org/wiki/River_Severn) passes Worcester. Later locks and engineering works make modern limits unreliable guides to the medieval period.
* The [Wye](https://en.wikipedia.org/wiki/River_Wye) illustrates a limitation. The generated confluence lies near Gloucester instead of Chepstow. The overlay follows the water drawn in the game. Historical accounts also describe obstructions on this river. The simulated Weaver likewise extends into parts of the historical Severn catchment.

## Route table

Distances are kilometres from the mapped outlet or confluence to the farthest point each craft can reach. The coordinates identify the final small-boat limit. The downstream column follows the game’s drainage. Names are approximate where the terrain model diverges from real rivers.

Run `node tools/review-rivers.mjs` to regenerate this table and verify labelled rivers, route connections, lake access, vessel limits and distances against the shipped terrain. The tool reports the coordinates of uncharted river mouths on standard error.

| Channel | Downstream | Upstream limit | Small boat | Merchant | Barge | Reason for stop |
| --- | --- | --- | ---: | ---: | ---: | --- |
| River Thames | Thames estuary | 51.65°N 1.90°W | 223.8 | 209.6 | 161.6 | Channel too shallow or narrow |
| River Trent | Humber | 52.66°N 2.14°W | 220.8 | 187.4 | 116.8 | Channel too shallow or narrow |
| River Weaver | Coast | 52.53°N 3.26°W | 149.3 | 7.0 | 4.7 | Estimated rapids |
| River Nene | Coast | 52.23°N 1.02°W | 141.9 | 134.0 | 21.1 | Channel too shallow or narrow |
| River Severn | Severn estuary | 52.56°N 2.39°W | 123.3 | 103.0 | 47.5 | Lake too shallow |
| Ouse (Yorkshire) | River Trent | 54.19°N 1.60°W | 105.6 | 102.1 | 75.2 | Estimated rapids |
| Avon (Warwickshire) | River Severn | 52.38°N 1.26°W | 104.9 | 82.3 | — | Channel too shallow or narrow |
| Fenland channel (south) | River Nene | 52.53°N 0.87°W | 93.2 | 54.2 | — | Channel too shallow or narrow |
| Great Ouse | Coast | 52.23°N 0.27°W | 89.7 | 68.8 | 68.8 | Historical limit · St Neots |
| Yare and Wensum | Coast | 52.79°N 0.93°E | 79.7 | 58.4 | — | Lake too shallow |
| Witham basin | Coast | 53.28°N 0.41°W | 78.8 | 60.2 | 12.9 | Channel too shallow or narrow |
| River Aire | Ouse (Yorkshire) | 53.69°N 1.84°W | 74.9 | 52.5 | — | Estimated rapids |
| Avon (Hampshire) | Coast | 51.15°N 2.05°W | 69.5 | 24.7 | 2.4 | Channel too shallow or narrow |
| River Cam | Great Ouse | 52.11°N 0.00°E | 68.3 | 58.9 | — | Channel too shallow or narrow |
| Little Ouse | Great Ouse | 52.38°N 0.79°E | 60.5 | 52.3 | — | Channel too shallow or narrow |
| River Tees | Coast | 54.54°N 1.70°W | 58.5 | 44.6 | — | Gradient exceeds 2 m/km |
| River Mersey | Mersey estuary | 53.55°N 2.38°W | 57.7 | 50.8 | 1.6 | Estimated rapids |
| River Teme | River Severn | 52.39°N 2.76°W | 57.3 | 17.0 | — | Channel too shallow or narrow |
| River Earn | River Tay | 56.38°N 4.03°W | 56.9 | 35.0 | — | Gradient exceeds 2 m/km |
| Witham (Lincoln) | River Trent | 52.95°N 0.62°W | 56.8 | 26.5 | — | Channel too shallow or narrow |
| Stour (Dorset) | Avon (Hampshire) | 50.97°N 2.34°W | 55.6 | 30.6 | — | Channel too shallow or narrow |
| River Medway | Coast | 51.14°N 0.16°E | 54.7 | 31.8 | — | Mapped channel ends |
| River Ness | Coast | 57.14°N 4.68°W | 54.2 | 4.6 | 2.4 | Estimated rapids |
| Great Ouse (Fen branch) | Great Ouse | 52.31°N 0.63°E | 53.8 | — | — | Lake too shallow |
| River Usk | Coast | 51.87°N 3.17°W | 53.8 | 28.2 | — | Gradient exceeds 2 m/km |
| River Tywi | Coast | 52.00°N 3.80°W | 53.7 | 31.0 | — | Gradient exceeds 2 m/km |
| River Swale | Ouse (Yorkshire) | 54.39°N 1.66°W | 53.1 | 48.6 | — | Gradient exceeds 2 m/km |
| Vale of Pickering | Coast | 54.24°N 1.07°W | 52.4 | 30.4 | — | Gradient exceeds 2 m/km |
| Don (Yorkshire) | River Trent | 53.38°N 1.36°W | 51.4 | 32.2 | — | Estimated rapids |
| River Parrett | Coast | 50.93°N 2.61°W | 51.2 | 29.7 | — | Channel too shallow or narrow |
| River Idle | River Trent | 53.24°N 1.02°W | 51.0 | 23.3 | — | Channel too shallow or narrow |
| River Test | Coast | 51.21°N 1.37°W | 50.9 | 25.6 | — | Channel too shallow or narrow |
| River Lea | River Thames | 51.77°N 0.12°W | 50.8 | 45.4 | — | Channel too shallow or narrow |
| River Wharfe | Ouse (Yorkshire) | 53.91°N 1.73°W | 50.4 | 26.0 | — | Estimated rapids |
| River Cherwell | River Thames | 52.10°N 1.32°W | 49.8 | 15.1 | — | Channel too shallow or narrow |
| River Tweed | Coast | 55.58°N 2.51°W | 49.4 | 10.7 | 8.8 | Estimated rapids |
| River Soar | River Trent | 52.76°N 0.85°W | 48.2 | 23.9 | — | Channel too shallow or narrow |
| River Kennet | River Thames | 51.43°N 1.52°W | 47.5 | 21.2 | — | Estimated rapids |
| Stour (Essex) | Coast | 52.07°N 0.59°E | 47.0 | 10.4 | — | Channel too shallow or narrow |
| River Tame | River Trent | 52.52°N 1.92°W | 45.2 | 28.7 | — | Estimated rapids |
| River Avon (Bristol) | Coast | 51.34°N 2.30°W | 44.6 | 38.5 | — | Estimated rapids |
| River Forth | Firth of Forth | 56.18°N 4.38°W | 44.2 | 20.7 | — | Mapped channel ends |
| River Wey | River Thames | 51.18°N 0.75°W | 43.4 | 27.2 | — | Channel too shallow or narrow |
| River Waveney | Yare and Wensum | 52.39°N 1.31°E | 43.1 | 14.7 | — | Lake too shallow |
| River Dee | Coast | 52.99°N 2.96°W | 42.8 | 42.8 | — | Estimated rapids |
| Unnamed channel | River Thames | 51.70°N 0.33°W | 42.0 | 17.7 | — | Channel too shallow or narrow |
| River Hull | Coast | 54.00°N 0.43°W | 41.6 | 12.2 | — | Channel too shallow or narrow |
| Fenland channel (north) | River Nene | 52.79°N 0.24°W | 41.3 | 31.6 | — | Channel too shallow or narrow |
| Eden (Fife) | Coast | 56.27°N 3.30°W | 41.0 | 12.7 | — | Estimated rapids |
| River Arun | Coast | 51.00°N 0.80°W | 40.5 | 19.5 | — | Channel too shallow or narrow |
| River Nith | Coast | 55.27°N 3.80°W | 39.1 | 21.8 | — | Gradient exceeds 2 m/km |
| River Thame | River Thames | 51.83°N 0.85°W | 39.0 | 10.1 | — | Channel too shallow or narrow |
| Unnamed channel | Fenland channel (north) | 52.71°N 0.47°W | 38.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 52.80°N 1.27°E | 38.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 50.99°N 0.48°E | 37.8 | — | — | Channel too shallow or narrow |
| River Ribble | Coast | 53.82°N 2.50°W | 36.2 | 33.8 | — | Estimated rapids |
| River Itchen | River Test | 51.09°N 1.19°W | 36.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Trent | 52.99°N 1.79°W | 36.0 | 11.9 | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Tweed | 55.51°N 1.92°W | 34.3 | — | — | Channel too shallow or narrow |
| River Dee (Aberdeenshire) | Coast | 57.05°N 2.50°W | 34.2 | 2.6 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 51.09°N 2.59°W | 33.7 | — | — | Channel too shallow or narrow |
| River Taw | Coast | 50.94°N 3.90°W | 33.3 | 22.3 | — | Gradient exceeds 2 m/km |
| River Ancholme | Coast | 53.42°N 0.45°W | 32.2 | 16.0 | — | Channel too shallow or narrow |
| River Wye | River Severn | 52.06°N 2.44°W | 31.9 | 16.9 | 15.0 | Gradient exceeds 2 m/km |
| River Lune | Coast | 54.19°N 2.60°W | 31.9 | 10.9 | — | Estimated rapids |
| River Wyre | Coast | 53.81°N 2.69°W | 31.7 | 9.1 | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Trent | 53.01°N 2.17°W | 31.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | Little Ouse | 52.56°N 0.69°E | 30.8 | 1.6 | — | Channel too shallow or narrow |
| River Tone | River Parrett | 51.01°N 3.18°W | 30.7 | 21.0 | — | Channel too shallow or narrow |
| Unnamed channel | River Tweed | 55.45°N 2.73°W | 30.3 | — | — | Estimated rapids |
| Unnamed channel | River Thames | 51.22°N 0.27°W | 30.2 | — | — | Channel too shallow or narrow |
| River Clwyd | Coast | 53.14°N 3.32°W | 29.5 | 10.9 | — | Channel too shallow or narrow |
| Unnamed channel | River Weaver | 52.69°N 3.28°W | 29.2 | — | — | Estimated rapids |
| Unnamed channel | Coast | 57.62°N 5.31°W | 28.7 | 4.1 | — | Estimated rapids |
| Unnamed channel | River Usk | 51.87°N 2.78°W | 28.5 | 8.1 | — | Estimated rapids |
| River Tyne | Coast | 54.98°N 1.77°W | 28.4 | 28.4 | 20.9 | Estimated rapids |
| Derwent (Derbyshire) | River Trent | 53.05°N 1.48°W | 28.1 | 13.6 | — | Estimated rapids |
| River Leven (Dunbartonshire) | Coast | 56.05°N 4.40°W | 27.8 | 4.1 | — | Estimated rapids |
| River Conwy | Coast | 53.09°N 3.80°W | 27.8 | 12.2 | — | Estimated rapids |
| Unnamed channel | Ouse (Yorkshire) | 53.96°N 0.93°W | 27.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | Avon (Hampshire) | 51.27°N 1.80°W | 27.5 | — | — | Channel too shallow or narrow |
| River Exe | Coast | 50.84°N 3.51°W | 27.3 | 15.3 | — | Gradient exceeds 2 m/km |
| River Clyde | Firth of Clyde | 55.82°N 4.10°W | 27.0 | 27.0 | 26.0 | Estimated rapids |
| River Eden | Coast | 54.89°N 2.83°W | 26.9 | 26.5 | — | Estimated rapids |
| Ouse (Sussex) | Coast | 50.96°N 0.05°E | 25.5 | — | — | Channel too shallow or narrow |
| South Esk | Coast | 56.71°N 2.80°W | 25.4 | 11.5 | — | Gradient exceeds 2 m/km |
| Frome (Dorset) | Coast | 50.71°N 2.39°W | 24.9 | 0.5 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 51.26°N 1.01°E | 24.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 57.97°N 4.65°W | 24.2 | 3.4 | — | Estimated rapids |
| Unnamed channel | River Mersey | 53.41°N 2.12°W | 23.8 | 13.8 | — | Estimated rapids |
| Unnamed channel | Coast | 55.09°N 2.96°W | 23.5 | 16.1 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Vale of Pickering | 54.17°N 0.69°W | 22.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Nene | 52.48°N 0.02°W | 22.3 | 12.0 | — | Channel too shallow or narrow |
| Unnamed channel | River Exe | 50.81°N 3.37°W | 22.2 | — | — | Gradient exceeds 2 m/km |
| River Tay | Firth of Tay | 56.46°N 3.46°W | 22.2 | 22.2 | 21.9 | Estimated rapids |
| River Lossie | Coast | 57.60°N 3.34°W | 22.1 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Severn | 52.47°N 2.20°W | 21.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Medway | 51.15°N 0.69°E | 21.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Channel at 53.65°N 2.79°W | 53.52°N 2.97°W | 20.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Ness | 57.46°N 4.51°W | 20.7 | 20.7 | — | Estimated rapids |
| Unnamed channel | Coast | 51.74°N 0.45°E | 20.6 | 3.6 | — | Channel too shallow or narrow |
| Unnamed channel | River Thames | 51.80°N 1.59°W | 20.0 | — | — | Estimated rapids |
| Unnamed channel | River Soar | 52.57°N 1.19°W | 20.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 52.14°N 1.08°E | 19.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Witham basin | 52.91°N 0.25°W | 19.2 | 3.7 | — | Channel too shallow or narrow |
| River Loddon | River Thames | 51.36°N 0.94°W | 18.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.18°N 2.79°W | 17.9 | 0.5 | — | Channel too shallow or narrow |
| Unnamed channel | Little Ouse | 52.47°N 0.91°E | 17.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.91°N 0.79°E | 17.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Weaver | 52.68°N 2.65°W | 17.3 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Weaver | 53.21°N 2.34°W | 17.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 54.12°N 0.32°W | 17.2 | — | — | Channel too shallow or narrow |
| North Esk | Coast | 56.81°N 2.64°W | 17.1 | 4.3 | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Leven (Dunbartonshire) | 56.18°N 4.67°W | 17.0 | — | — | Lake too shallow |
| Unnamed channel | Coast | 53.82°N 0.83°W | 16.5 | 0.5 | — | Channel too shallow or narrow |
| River Torridge | River Taw | 50.96°N 4.17°W | 16.2 | 14.4 | — | Estimated rapids |
| Unnamed channel | Coast | 53.65°N 2.79°W | 16.2 | 2.6 | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 58.42°N 4.18°W | 16.0 | 6.9 | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Tame | 52.59°N 1.54°W | 16.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 57.57°N 4.60°W | 15.8 | 4.0 | — | Estimated rapids |
| River Dyfi | Coast | 52.62°N 3.77°W | 15.8 | 3.2 | — | Estimated rapids |
| Unnamed channel | Avon (Warwickshire) | 52.08°N 1.62°W | 15.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | Fenland channel (north) | 52.71°N 0.38°W | 15.7 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Cherwell | 51.86°N 1.19°W | 15.6 | — | — | Channel too shallow or narrow |
| River Ythan | Coast | 57.38°N 2.13°W | 14.6 | 1.5 | — | Lake too shallow |
| Unnamed channel | Coast | 51.62°N 0.05°E | 14.4 | — | — | Lake too shallow |
| Unnamed channel | Avon (Warwickshire) | 52.32°N 1.41°W | 14.0 | — | — | Channel too shallow or narrow |
| River Irvine | Coast | 55.60°N 4.48°W | 14.0 | 1.1 | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 58.48°N 3.27°W | 13.8 | — | — | Channel too shallow or narrow |
| River Teith | River Forth | 56.20°N 4.11°W | 13.7 | 8.3 | — | Gradient exceeds 2 m/km |
| River Teifi | Coast | 52.05°N 4.54°W | 13.6 | 4.0 | — | Estimated rapids |
| Unnamed channel | River Trent | 53.53°N 0.73°W | 13.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Eden | 54.97°N 2.68°W | 13.5 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Weaver | 52.78°N 2.47°W | 13.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Arun | 51.06°N 0.48°W | 13.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Trent | 52.98°N 0.89°W | 13.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 50.93°N 0.31°W | 13.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.70°N 3.72°W | 13.0 | — | — | Lake too shallow |
| Unnamed channel | Channel at 51.74°N 0.45°E | 51.84°N 0.71°E | 12.7 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Thames | 51.64°N 1.45°W | 12.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | Ouse (Yorkshire) | 54.04°N 1.53°W | 12.6 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 54.94°N 3.84°W | 12.5 | — | — | Estimated rapids |
| Unnamed channel | Don (Yorkshire) | 53.41°N 1.50°W | 11.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Severn | 51.74°N 2.25°W | 11.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Great Ouse | 52.69°N 0.48°E | 11.8 | — | — | Lake too shallow |
| Unnamed channel | River Idle | 53.35°N 1.05°W | 11.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Mersey | 53.49°N 2.55°W | 11.6 | — | — | Lake too shallow |
| Unnamed channel | River Mersey | 53.43°N 2.63°W | 11.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 58.52°N 3.50°W | 11.4 | 2.5 | — | Gradient exceeds 2 m/km |
| River Findhorn | Coast | 57.59°N 3.66°W | 11.4 | 8.8 | — | Estimated rapids |
| River Tamar | Coast | 50.51°N 4.21°W | 11.3 | 11.3 | — | Estimated rapids |
| Unnamed channel | River Swale | 54.31°N 1.45°W | 11.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.82°N 4.56°W | 11.2 | — | — | Lake too shallow |
| Unnamed channel | Coast | 55.69°N 4.71°W | 11.1 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Witham basin | 53.16°N 0.14°W | 10.9 | — | — | Channel too shallow or narrow |
| River Teign | Coast | 50.57°N 3.63°W | 10.9 | — | — | Estimated rapids |
| Unnamed channel | Coast | 52.06°N 1.33°E | 10.8 | — | — | Lake too shallow |
| Unnamed channel | Coast | 54.26°N 2.78°W | 10.6 | 3.9 | — | Estimated rapids |
| Unnamed channel | River Nith | 55.10°N 3.75°W | 10.5 | — | — | Estimated rapids |
| Unnamed channel | River Hull | 53.86°N 0.40°W | 10.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Yare and Wensum | 52.63°N 1.22°E | 10.5 | — | — | Lake too shallow |
| Unnamed channel | River Nene | 52.38°N 0.71°W | 10.5 | — | — | Channel too shallow or narrow |
| River Cree | Coast | 54.97°N 4.49°W | 10.2 | 6.6 | — | Estimated rapids |
| River Taff | Coast | 51.52°N 3.25°W | 10.2 | 2.5 | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Forth | 56.15°N 3.75°W | 10.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Weaver | 52.68°N 2.81°W | 10.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Channel at 55.09°N 2.96°W | 55.01°N 2.89°W | 9.7 | — | — | Estimated rapids |
| Unnamed channel | Coast | 54.87°N 3.18°W | 9.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Cam | 52.12°N 0.17°E | 9.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.74°N 4.04°W | 9.3 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Nene | 52.30°N 0.93°W | 9.3 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Lea | 51.79°N 0.13°E | 9.3 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Mersey | 53.36°N 2.37°W | 8.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Ouse (Yorkshire) | 53.98°N 1.30°W | 8.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 50.77°N 3.02°W | 8.6 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Trent | 52.95°N 1.28°W | 8.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Weaver | 52.87°N 2.65°W | 8.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Don (Yorkshire) | 53.53°N 1.35°W | 8.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 56.96°N 5.77°W | 8.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.67°N 3.90°W | 8.2 | — | — | Estimated rapids |
| Unnamed channel | Coast | 51.54°N 3.12°W | 8.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.62°N 0.79°E | 8.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 56.22°N 5.07°W | 7.8 | — | — | Mapped channel ends |
| Unnamed channel | Coast | 55.17°N 1.63°W | 7.8 | — | — | Estimated rapids |
| Unnamed channel | Coast | 52.75°N 3.94°W | 7.5 | — | — | Lake too shallow |
| Unnamed channel | Avon (Warwickshire) | 52.21°N 1.87°W | 7.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Don (Yorkshire) | 53.65°N 0.97°W | 7.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 56.74°N 5.76°W | 7.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Thames | 51.83°N 1.38°W | 7.2 | — | — | Lake too shallow |
| Unnamed channel | Coast | 56.63°N 2.60°W | 7.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.83°N 4.99°W | 7.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 56.01°N 3.82°W | 7.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Parrett | 50.99°N 2.88°W | 6.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Channel at 52.69°N 3.28°W | 52.82°N 3.00°W | 6.7 | — | — | Channel too shallow or narrow |
| River Spey | Coast | 57.64°N 3.10°W | 6.7 | 4.3 | 3.3 | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 54.92°N 1.42°W | 6.7 | 6.7 | — | Estimated rapids |
| Unnamed channel | Coast | 50.42°N 3.65°W | 6.6 | — | — | Lake too shallow |
| Unnamed channel | Fenland channel (north) | 52.75°N 0.08°E | 6.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Parrett | 50.97°N 2.79°W | 6.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Aire | 53.75°N 1.41°W | 6.3 | 6.3 | — | Estimated rapids |
| Unnamed channel | River Exe | 50.79°N 3.62°W | 6.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Avon (Hampshire) | 51.08°N 1.95°W | 6.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Avon (Warwickshire) | 52.38°N 1.49°W | 6.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 54.24°N 3.01°W | 6.1 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 53.43°N 0.12°E | 6.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 58.52°N 3.90°W | 5.5 | — | — | Estimated rapids |
| Unnamed channel | Coast | 50.68°N 3.30°W | 5.4 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 57.53°N 1.87°W | 5.4 | — | — | Gradient exceeds 2 m/km |
| River Lochy | Coast | 56.84°N 5.11°W | 5.3 | 5.3 | — | Estimated rapids |
| River Ayr | Coast | 55.47°N 4.56°W | 5.3 | 4.5 | — | Estimated rapids |
| Unnamed channel | Witham basin | 53.07°N 0.29°W | 5.3 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Nith | 55.23°N 3.82°W | 5.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Clyde | 55.88°N 4.46°W | 5.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 54.86°N 4.48°W | 5.0 | — | — | Gradient exceeds 2 m/km |
| Derwent (Cumbria) | Coast | 54.66°N 3.51°W | 4.9 | 2.9 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 53.66°N 0.76°W | 4.7 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.49°N 3.60°W | 4.7 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Idle | 53.52°N 0.99°W | 4.7 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Clwyd | 53.24°N 3.44°W | 4.6 | — | — | Estimated rapids |
| Unnamed channel | River Aire | 53.66°N 1.77°W | 4.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 56.12°N 5.50°W | 4.4 | 3.4 | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Dee | 53.12°N 2.98°W | 4.3 | — | — | Estimated rapids |
| Unnamed channel | Coast | 55.25°N 4.82°W | 4.3 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 53.55°N 0.15°W | 4.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 57.44°N 5.42°W | 4.2 | — | — | Gradient exceeds 2 m/km |
| River Annan | Coast | 55.01°N 3.26°W | 4.1 | 2.4 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Channel at 55.45°N 2.73°W | 55.50°N 2.54°W | 4.0 | — | — | Estimated rapids |
| Unnamed channel | River Ribble | 53.74°N 2.64°W | 3.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 58.58°N 3.64°W | 3.9 | — | — | Estimated rapids |
| Unnamed channel | River Avon (Bristol) | 51.48°N 2.56°W | 3.8 | — | — | Estimated rapids |
| Unnamed channel | Coast | 51.57°N 3.03°W | 3.8 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Ness | 57.21°N 4.62°W | 3.8 | — | — | Estimated rapids |
| Unnamed channel | Channel at 51.26°N 1.01°E | 51.29°N 1.20°E | 3.8 | — | — | Lake too shallow |
| Unnamed channel | River Kennet | 51.42°N 1.35°W | 3.8 | — | — | Channel too shallow or narrow |
| River Dee (Galloway) | Coast | 54.86°N 4.04°W | 3.7 | 3.1 | — | Estimated rapids |
| Unnamed channel | Coast | 57.64°N 2.54°W | 3.7 | 2.2 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 55.99°N 2.65°W | 3.7 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | River Tay | 56.41°N 3.51°W | 3.6 | — | — | Estimated rapids |
| Unnamed channel | Coast | 52.41°N 4.06°W | 3.6 | — | — | Estimated rapids |
| Unnamed channel | Ouse (Yorkshire) | 54.04°N 1.22°W | 3.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Severn | 52.25°N 2.20°W | 3.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 53.27°N 2.86°W | 3.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 50.36°N 4.63°W | 3.4 | — | — | Mapped channel ends |
| River Coquet | Coast | 55.35°N 1.62°W | 3.4 | 2.4 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 56.19°N 3.02°W | 3.4 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 56.00°N 3.68°W | 3.3 | — | — | Estimated rapids |
| Unnamed channel | River Eden | 54.87°N 2.94°W | 3.2 | — | — | Estimated rapids |
| Unnamed channel | Coast | 51.17°N 3.31°W | 3.2 | — | — | Channel too shallow or narrow |
| River Don | Coast | 57.18°N 2.12°W | 3.2 | 1.3 | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 58.16°N 5.19°W | 3.2 | — | — | Lake too shallow |
| Unnamed channel | Coast | 55.92°N 3.05°W | 3.1 | — | — | Gradient exceeds 2 m/km |
| Unnamed channel | Coast | 50.22°N 5.02°W | 3.1 | — | — | Mapped channel ends |
