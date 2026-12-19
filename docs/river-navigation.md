# River navigation in Marches Atlas

Open **Map legend → Navigable rivers** and select a river. Click a distance beside a boat class to jump to its last reachable point. A dash means that the vessel cannot enter. The anchor marks the final limit for all boats. Hover over the anchor to see the reason. Zoomed out, anchors appear as small circles.

Zoom in to see connected lakes shaded by the largest boat that can reach each part of the lake. Red marks inaccessible water. Hover over the lake to see estimated depth and access.

The shipped map has **132 continuous routes** including tributaries and 47 channels identified by coordinates. Of these, 65 take merchant boats for at least part of the journey and 12 take large barges. The routes touch 201 lake basins, of which 196 have some accessible water. The [route table](#route-table) lists all 132 limits.

## How the game decides

| Colour | Largest boat | Minimum channel width | Minimum depth | Maximum average gradient |
| --- | --- | ---: | ---: | ---: |
| Navy | Large barge | 40 m | 2.0 m | 0.65 m/km |
| Blue | Merchant boat | 20 m | 1.2 m | 0.80 m/km |
| Light cyan | Shallow-draught boat | 12 m | 0.8 m | 1.25 m/km |

At every reach, Atlas tries the largest boat that could arrive from downstream. If that boat fails any check, Atlas tries the next smaller class. A wider pool beyond a shallow stretch cannot restore barge access. Tributaries inherit their downstream restrictions and receive their own checks.

On the Trent a barge can travel 116.8 km inland to Nottingham. Merchant boats can continue to 184.6 km and shallow-draught boats to 211.4 km. All three classes can still stop at the same point if they encounter a barrier.

Each route must have 5 km of continuous passage from the coast or a qualifying confluence. A tributary needs its own 5 km. Individual boat classes can cover shorter distances.

* **Dimensions** are gameplay estimates. The game uses the ratio of runoff to the existing merchant-boat threshold. Width in metres is 20 times the square root of that ratio and depth is 1.5 times the ratio raised to 0.32. These estimates stay fixed across seasons and zoom levels. The data lacks surveyed depths and seasonal low flows.
* **Lakes** use estimated depth from basin area, distance to shore and the flow of any through-channel, with up to 0.35 m deducted from channel depth for silting. The game treats open water as level. Access spreads from a reachable channel across shared cell edges where the elevation changes by at most 6 m. A shallow neck can restrict the rest of the lake. A dry gap separates basins.
* **Gradient** uses low ground within 1 km downstream and looks up to 5 km upstream along unbranched channels to reduce errors from high banks. The game estimates rise over 20 km downstream, using a minimum denominator of 5 km near the mouth. It then averages those slopes over up to 2 km each way, weighted by channel distance. The upstream average stops at forks.
* **Rapids** close the channel when the valley floor rises at least 6 m within 1 km and the game confirms a step of at least 6 m at the foot of the drop. It checks the lowest ground over 2 km to filter out isolated spikes. The mapped Bristol tidal courses use their low-gradient routing beds.
* **Tidal approaches** follow connected water cells out to chart points on the Humber, Thames, Severn, Mersey, Tay, Clyde and Forth. They inherit the river mouth's boat class. Distances exclude these approaches.
* **Limits** reflect the simulated terrain, sampled about every 330 m. There is no comprehensive inventory of medieval weirs, bridge clearances or rapids. Small hazards, local shoals and seasonal passage may differ. Use the results for gameplay only.

## Historical checks

The model starts in 1066. The following historical accounts inform plausibility and two conservative limits. They cannot establish exact conditions in that year.

* The [Trent](https://en.wikipedia.org/wiki/River_Trent#Navigation) model reaches well beyond Nottingham. The account identifies Trent Bridge as a difficulty before later improvements. The game assumes the bridge stops large barges and lets smaller boats pass.
* On the [Great Ouse](https://en.wikipedia.org/wiki/River_Great_Ouse), later works from St Ives towards St Neots and Bedford bypassed mill weirs and shallows. The game stops near St Ives.
* The [Humber](https://en.wikipedia.org/wiki/Humber) connects the Trent and [Yorkshire Ouse](https://en.wikipedia.org/wiki/River_Ouse,_Yorkshire). The simulation follows the Ouse past York. Its shared downstream stretch at Trent Falls is counted once under the Trent.
* The [Thames](https://en.wikipedia.org/wiki/River_Thames) route passes Oxford. The [Severn](https://en.wikipedia.org/wiki/River_Severn) passes Worcester. Later locks and engineering works make modern limits unreliable guides to the medieval period.
* The [Wye](https://en.wikipedia.org/wiki/River_Wye) illustrates a limitation. The generated confluence lies near Gloucester instead of Chepstow. The overlay follows the water drawn in the game. Historical accounts also describe obstructions on this river.

## Route table

Distances are kilometres from the mapped outlet or confluence to the farthest point each craft can reach. The coordinates identify the final small-boat limit. The downstream column follows the game’s drainage. Names are approximate where the terrain model diverges from real rivers.

Run `node tools/review-rivers.mjs` to regenerate this table and verify the route connections, lake access, vessel limits and distances against the shipped terrain.

| Channel | Downstream | Upstream limit | Small boat | Merchant | Barge | Reason for stop |
| --- | --- | --- | ---: | ---: | ---: | --- |
| River Thames | Thames estuary | 51.65°N 1.85°W | 219.5 | 199.3 | 140.4 | Lake too shallow |
| River Trent | Humber | 52.73°N 2.12°W | 211.4 | 184.6 | 116.8 | Channel too shallow or narrow |
| River Nene | Coast | 52.23°N 0.95°W | 136.9 | 112.3 | 9.3 | Channel too shallow or narrow |
| River Severn | Severn estuary | 52.55°N 2.41°W | 122.0 | 90.1 | 47.5 | Channel too shallow or narrow |
| Ouse (Yorkshire) | River Trent | 54.20°N 1.58°W | 103.5 | 92.6 | 62.5 | Gradient exceeds 1.25 m/km |
| Avon (Warwickshire) | River Severn | 52.38°N 1.39°W | 95.8 | 72.8 | — | Channel too shallow or narrow |
| Yare and Wensum | Coast | 52.74°N 0.96°E | 72.8 | 38.1 | — | Channel too shallow or narrow |
| Witham basin | Coast | 53.23°N 0.36°W | 71.4 | 48.7 | — | Channel too shallow or narrow |
| Great Ouse | Coast | 52.32°N 0.09°W | 68.8 | 68.8 | 56.1 | Historical limit · St Ives |
| River Aire | Ouse (Yorkshire) | 53.67°N 1.68°W | 62.9 | 45.7 | — | Gradient exceeds 1.25 m/km |
| River Cam | Great Ouse | 52.16°N 0.08°E | 58.9 | 35.0 | — | Channel too shallow or narrow |
| Little Ouse | Great Ouse | 52.39°N 0.78°E | 58.8 | 31.2 | — | Channel too shallow or narrow |
| River Weaver | Coast | 52.96°N 2.52°W | 58.2 | 5.1 | 4.0 | Gradient exceeds 1.25 m/km |
| Fenland channel (south) | River Nene | 52.65°N 0.48°W | 56.5 | 42.0 | — | Gradient exceeds 1.25 m/km |
| Avon (Hampshire) | Coast | 51.11°N 1.88°W | 55.4 | 21.0 | — | Gradient exceeds 1.25 m/km |
| River Tees | Coast | 54.53°N 1.64°W | 54.6 | 41.0 | — | Gradient exceeds 1.25 m/km |
| Stour (Dorset) | Avon (Hampshire) | 50.95°N 2.33°W | 52.5 | 18.6 | — | Channel too shallow or narrow |
| River Mersey | Mersey estuary | 53.53°N 2.31°W | 52.4 | 31.3 | — | Gradient exceeds 1.25 m/km |
| Don (Yorkshire) | River Trent | 53.38°N 1.36°W | 51.4 | 29.6 | — | Estimated rapids |
| River Swale | Ouse (Yorkshire) | 54.38°N 1.63°W | 50.2 | 24.6 | — | Gradient exceeds 1.25 m/km |
| River Medway | Coast | 51.17°N 0.19°E | 49.9 | 30.9 | — | Mapped channel ends |
| Witham (Lincoln) | River Trent | 53.00°N 0.70°W | 47.8 | 7.4 | — | Channel too shallow or narrow |
| River Lea | River Thames | 51.80°N 0.09°W | 47.1 | 31.1 | — | Channel too shallow or narrow |
| River Idle | River Trent | 53.25°N 0.96°W | 46.5 | 18.2 | — | Channel too shallow or narrow |
| River Tweed | Coast | 55.59°N 2.47°W | 45.9 | 9.1 | 7.6 | Gradient exceeds 1.25 m/km |
| River Tywi | Coast | 51.95°N 3.89°W | 44.3 | 28.8 | — | Gradient exceeds 1.25 m/km |
| River Wey | River Thames | 51.18°N 0.75°W | 43.4 | — | — | Channel too shallow or narrow |
| River Waveney | Yare and Wensum | 52.39°N 1.31°E | 43.1 | — | — | Lake too shallow |
| Great Ouse (Fen branch) | Great Ouse | 52.34°N 0.48°E | 42.9 | — | — | Channel too shallow or narrow |
| River Dee | Coast | 52.99°N 2.96°W | 42.8 | 42.4 | — | Estimated rapids |
| River Earn | River Tay | 56.36°N 3.85°W | 42.5 | 33.4 | — | Gradient exceeds 1.25 m/km |
| River Parrett | Coast | 51.01°N 2.66°W | 40.3 | 27.8 | — | Channel too shallow or narrow |
| River Soar | River Trent | 52.76°N 0.97°W | 38.9 | 23.9 | — | Channel too shallow or narrow |
| Stour (Essex) | Coast | 52.07°N 0.71°E | 38.0 | — | — | Channel too shallow or narrow |
| Vale of Pickering | Coast | 54.22°N 0.88°W | 37.8 | 15.0 | — | Channel too shallow or narrow |
| River Forth | Firth of Forth | 56.15°N 4.31°W | 37.6 | 7.9 | — | Channel too shallow or narrow |
| Fenland channel (north) | River Nene | 52.77°N 0.19°W | 37.5 | 20.1 | — | Channel too shallow or narrow |
| River Tame | River Trent | 52.51°N 1.82°W | 37.4 | 16.2 | — | Gradient exceeds 1.25 m/km |
| River Ribble | Coast | 53.82°N 2.50°W | 36.2 | 30.4 | — | Estimated rapids |
| River Cherwell | River Thames | 52.00°N 1.28°W | 36.1 | 4.2 | — | Channel too shallow or narrow |
| River Hull | Coast | 53.98°N 0.36°W | 35.8 | 6.5 | — | Channel too shallow or narrow |
| River Usk | Coast | 51.77°N 2.93°W | 32.4 | 26.4 | — | Gradient exceeds 1.25 m/km |
| River Lune | Coast | 54.19°N 2.60°W | 31.5 | 9.1 | — | Gradient exceeds 1.25 m/km |
| River Test | Coast | 51.08°N 1.51°W | 31.0 | 21.3 | — | Gradient exceeds 1.25 m/km |
| River Wharfe | Ouse (Yorkshire) | 53.91°N 1.44°W | 28.9 | 21.0 | — | Gradient exceeds 1.25 m/km |
| River Avon (Bristol) | Coast | 51.39°N 2.42°W | 28.7 | 28.7 | — | Estimated rapids |
| Unnamed channel | River Usk | 51.87°N 2.78°W | 28.5 | — | — | Estimated rapids |
| River Tone | River Parrett | 51.02°N 3.16°W | 28.5 | — | — | Channel too shallow or narrow |
| River Tyne | Coast | 54.98°N 1.77°W | 28.4 | 28.4 | — | Estimated rapids |
| River Arun | Coast | 50.97°N 0.65°W | 28.4 | — | — | Channel too shallow or narrow |
| River Wyre | Coast | 53.80°N 2.74°W | 27.6 | — | — | Gradient exceeds 1.25 m/km |
| River Conwy | Coast | 53.09°N 3.80°W | 27.5 | — | — | Gradient exceeds 1.25 m/km |
| River Clyde | Firth of Clyde | 55.82°N 4.10°W | 27.0 | 27.0 | 10.7 | Estimated rapids |
| River Eden | Coast | 54.89°N 2.83°W | 26.9 | 10.7 | — | Estimated rapids |
| River Kennet | River Thames | 51.39°N 1.25°W | 26.4 | 10.5 | — | Gradient exceeds 1.25 m/km |
| River Thame | River Thames | 51.76°N 0.98°W | 26.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 57.97°N 4.65°W | 24.2 | 2.5 | — | Estimated rapids |
| River Taw | Coast | 50.99°N 3.99°W | 23.7 | 21.3 | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 51.01°N 0.67°E | 23.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Thames | 51.61°N 0.50°W | 23.3 | 11.9 | — | Gradient exceeds 1.25 m/km |
| River Wye | River Severn | 52.00°N 2.43°W | 23.3 | 15.7 | 14.7 | Gradient exceeds 1.25 m/km |
| River Nith | Coast | 55.15°N 3.70°W | 23.2 | 10.5 | — | Gradient exceeds 1.25 m/km |
| River Tay | Firth of Tay | 56.46°N 3.46°W | 22.2 | 22.2 | 21.9 | Estimated rapids |
| Ouse (Sussex) | Coast | 50.93°N 0.05°E | 21.0 | — | — | Channel too shallow or narrow |
| River Itchen | River Test | 51.03°N 1.32°W | 21.0 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Nene | 52.49°N 0.01°W | 21.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 55.07°N 2.94°W | 20.9 | 13.8 | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Ness | 57.46°N 4.51°W | 20.7 | 20.7 | — | Estimated rapids |
| Derwent (Derbyshire) | River Trent | 52.99°N 1.48°W | 20.2 | 9.2 | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Thames | 51.29°N 0.33°W | 20.2 | — | — | Gradient exceeds 1.25 m/km |
| River Teme | River Severn | 52.24°N 2.38°W | 19.3 | 13.6 | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 52.70°N 1.45°E | 18.8 | — | — | Lake too shallow |
| Unnamed channel | River Trent | 52.91°N 2.17°W | 18.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Mersey | 53.41°N 2.19°W | 18.4 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 51.14°N 2.78°W | 18.0 | — | — | Channel too shallow or narrow |
| River Ancholme | Coast | 53.54°N 0.51°W | 17.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Little Ouse | 52.54°N 0.60°E | 17.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Trent | 52.88°N 1.77°W | 16.6 | — | — | Gradient exceeds 1.25 m/km |
| River Loddon | River Thames | 51.38°N 0.96°W | 15.8 | — | — | Channel too shallow or narrow |
| Eden (Fife) | Coast | 56.32°N 2.99°W | 15.7 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Exe | 50.77°N 3.42°W | 15.6 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 57.58°N 4.60°W | 15.6 | 3.4 | — | Gradient exceeds 1.25 m/km |
| Frome (Dorset) | Coast | 50.69°N 2.26°W | 14.8 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Ouse (Yorkshire) | 53.86°N 0.94°W | 14.8 | — | — | Channel too shallow or narrow |
| River Clwyd | Coast | 53.24°N 3.41°W | 14.5 | 8.0 | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Soar | 52.61°N 1.15°W | 14.2 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 53.63°N 2.82°W | 13.4 | — | — | Channel too shallow or narrow |
| River Exe | Coast | 50.74°N 3.55°W | 13.2 | 12.7 | — | Estimated rapids |
| River Ythan | Coast | 57.37°N 2.12°W | 13.1 | — | — | Lake too shallow |
| Unnamed channel | Coast | 51.20°N 2.85°W | 13.1 | — | — | Channel too shallow or narrow |
| South Esk | Coast | 56.72°N 2.62°W | 12.7 | — | — | Gradient exceeds 1.25 m/km |
| River Lossie | Coast | 57.65°N 3.29°W | 12.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Witham basin | 52.96°N 0.20°W | 12.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Tame | 52.61°N 1.58°W | 11.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 53.79°N 0.78°W | 11.6 | — | — | Channel too shallow or narrow |
| River Dyfi | Coast | 52.60°N 3.83°W | 10.3 | — | — | Gradient exceeds 1.25 m/km |
| River Findhorn | Coast | 57.60°N 3.65°W | 10.0 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Medway | 51.19°N 0.53°E | 9.8 | — | — | Channel too shallow or narrow |
| River Cree | Coast | 54.96°N 4.48°W | 9.8 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Weaver | 53.20°N 2.45°W | 9.6 | — | — | Channel too shallow or narrow |
| River Teith | River Forth | 56.19°N 4.06°W | 9.5 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Channel at 53.63°N 2.82°W | 53.61°N 2.98°W | 9.4 | — | — | Channel too shallow or narrow |
| Unnamed channel | Ouse (Yorkshire) | 54.04°N 1.49°W | 9.2 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 58.48°N 4.20°W | 8.2 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 54.24°N 2.80°W | 8.1 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.32°N 1.21°E | 8.1 | — | — | Channel too shallow or narrow |
| River Torridge | River Taw | 51.01°N 4.20°W | 7.9 | — | — | Estimated rapids |
| River Teign | Coast | 50.55°N 3.61°W | 7.7 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.75°N 0.61°E | 7.3 | — | — | Gradient exceeds 1.25 m/km |
| River Taff | Coast | 51.50°N 3.21°W | 7.1 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | River Eden | 54.95°N 2.77°W | 7.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Severn | 52.37°N 2.25°W | 6.9 | — | — | Channel too shallow or narrow |
| River Irvine | Coast | 55.60°N 4.58°W | 6.9 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 54.92°N 1.42°W | 6.7 | 6.7 | — | Estimated rapids |
| Unnamed channel | River Arun | 51.00°N 0.50°W | 6.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Trent | 53.03°N 0.83°W | 6.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Mersey | 53.47°N 2.49°W | 6.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Aire | 53.75°N 1.41°W | 6.3 | 6.3 | — | Estimated rapids |
| Unnamed channel | Coast | 50.41°N 3.64°W | 6.2 | — | — | Lake too shallow |
| Unnamed channel | Coast | 50.76°N 3.04°W | 6.1 | — | — | Gradient exceeds 1.25 m/km |
| River Tamar | Coast | 50.48°N 4.22°W | 6.0 | — | — | Estimated rapids |
| Unnamed channel | Coast | 54.89°N 3.82°W | 5.9 | — | — | Mapped channel ends |
| Unnamed channel | Avon (Warwickshire) | 52.29°N 1.50°W | 5.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Fenland channel (north) | 52.74°N 0.05°W | 5.9 | — | — | Channel too shallow or narrow |
| Unnamed channel | Avon (Hampshire) | 51.11°N 1.83°W | 5.8 | — | — | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 58.52°N 3.90°W | 5.5 | — | — | Estimated rapids |
| Unnamed channel | Coast | 51.80°N 4.49°W | 5.5 | — | — | Channel too shallow or narrow |
| River Lochy | Coast | 56.84°N 5.11°W | 5.3 | 5.3 | — | Estimated rapids |
| River Ness | Coast | 57.47°N 4.24°W | 5.2 | 4.1 | 2.4 | Gradient exceeds 1.25 m/km |
| Unnamed channel | Coast | 55.64°N 4.69°W | 5.1 | — | — | Channel too shallow or narrow |
| River Leven (Dunbartonshire) | Coast | 55.98°N 4.58°W | 5.1 | 3.9 | — | Gradient exceeds 1.25 m/km |
| River Ayr | Coast | 55.47°N 4.56°W | 5.1 | 4.1 | — | Gradient exceeds 1.25 m/km |
