# River navigation in Marches Atlas

Open **Map legend → Navigable rivers** and select a river. Click a distance beside a boat class to jump to its last reachable point. A dash means that the vessel cannot enter. The anchor marks the final limit for all boats. Hover over the anchor to see the reason. Zoomed out, anchors appear as small circles.

The shipped map has **91 continuous routes** including tributaries and 13 channels identified by coordinates. Of those, 56 take merchant boats for at least part of the journey and 9 take large barges. The [route table](#route-table) lists all 91 limits.

## How the game decides

| Colour | Largest boat | Minimum channel width | Minimum depth | Maximum average gradient |
| --- | --- | ---: | ---: | ---: |
| Navy | Large barge | 40 m | 2.5 m | 0.65 m/km |
| Blue | Merchant boat | 20 m | 1.5 m | 0.80 m/km |
| Light cyan | Shallow-draught boat | 12 m | 1.2 m | 1.00 m/km |

At every reach, Atlas tries the largest boat that could arrive from downstream. If that boat fails any check, Atlas tries the next smaller class. A wider pool beyond a shallow stretch cannot restore barge access. Tributaries inherit their downstream restrictions and receive their own checks.

On the Tay a barge can travel 20.4 km inland. Merchant boats can continue to 21.4 km and shallow-draught boats to 22.2 km. A river can end abruptly when all three classes encounter a barrier. Of the 13 routes ending in merchant or barge water, 11 meet estimated rapids and two reach historical limits.

Each route must have 5 km of continuous passage from the coast or a qualifying confluence. A tributary needs its own 5 km. Individual boat classes can cover shorter distances. With the revised slope and rapid checks the North Esk, Ness, Spey, Weaver and one unnamed channel near 57.55°N 4.48°W fell below this minimum.

* **Dimensions** are gameplay estimates. The game uses the ratio of runoff to the existing merchant-boat threshold. Width in metres is 20 times the square root of that ratio and depth is 1.5 times the ratio raised to 0.32. These estimates stay fixed across seasons and zoom levels. The data lacks surveyed depths and seasonal low flows.
* **Gradient** uses the lowest ground in the preceding kilometre to reduce errors from high banks. The game estimates rise over 10 km downstream, using a minimum denominator of 5 km near the mouth. It then averages those slopes over up to 2 km each way, weighted by channel distance. The upstream average stops at forks. The boat-specific limits are gameplay assumptions about how well smaller craft can cope with stronger current.
* **Rapids** are checked separately before assigning boat classes. A sustained rise of at least 6 m within 1 km in the valley floor, measured using a 2 km low envelope, closes the channel at the foot of the drop. The mapped Bristol tidal courses use their low-gradient routing beds.
* **Tidal approaches** follow connected water cells out to chart points on the Humber, Thames, Severn, Mersey, Tay, Clyde and Forth. They inherit the river mouth's boat class. Distances exclude these approaches.
* **Limits** reflect the simulated terrain, sampled about every 330 m. There is no comprehensive inventory of medieval weirs, bridge clearances or rapids. Small hazards, local shoals and seasonal passage may differ. Use the results for gameplay only.

## Historical checks

The model starts in 1066. The following historical accounts inform plausibility and two conservative limits. They cannot establish exact conditions in that year.

* The [Trent](https://en.wikipedia.org/wiki/River_Trent#Navigation) model reaches well beyond Nottingham. The account identifies Trent Bridge as a difficulty before later improvements. The game stops near the bridge.
* On the [Great Ouse](https://en.wikipedia.org/wiki/River_Great_Ouse), later works from St Ives towards St Neots and Bedford bypassed mill weirs and shallows. The game stops near St Ives.
* The [Humber](https://en.wikipedia.org/wiki/Humber) connects the Trent and [Yorkshire Ouse](https://en.wikipedia.org/wiki/River_Ouse,_Yorkshire). The simulation follows the Ouse past York. Its shared downstream stretch at Trent Falls is counted once under the Trent.
* The [Thames](https://en.wikipedia.org/wiki/River_Thames) route passes Oxford. The [Severn](https://en.wikipedia.org/wiki/River_Severn) passes Worcester. Later locks and engineering works make modern limits unreliable guides to the medieval period.
* The [Wye](https://en.wikipedia.org/wiki/River_Wye) illustrates a limitation. The generated confluence lies near Gloucester instead of Chepstow. The overlay follows the water drawn in the game. Historical accounts also describe obstructions on this river.

## Route table

Distances are kilometres from the mapped outlet or confluence to the farthest point each craft can reach. The coordinates identify the final small-boat limit. The downstream column follows the game’s drainage. Names are approximate where the terrain model diverges from real rivers.

Run `node tools/review-rivers.mjs` to regenerate this table and verify the route connections, vessel limits and distances against the shipped terrain.

| Channel | Downstream | Upstream limit | Small boat | Merchant | Barge | Reason for stop |
| --- | --- | --- | ---: | ---: | ---: | --- |
| River Thames | Thames estuary | 51.66°N 1.81°W | 216.0 | 199.3 | 110.8 | Channel too shallow or narrow |
| River Nene | Coast | 52.23°N 0.89°W | 132.0 | 86.4 | 4.9 | Gradient exceeds 1 m/km |
| River Trent | Humber | 52.93°N 1.13°W | 116.8 | 116.8 | 116.8 | Historical limit · Trent Bridge, Nottingham |
| Ouse (Yorkshire) | River Trent | 54.18°N 1.53°W | 99.3 | 92.6 | 37.2 | Gradient exceeds 1 m/km |
| River Severn | Severn estuary | 52.29°N 2.27°W | 85.6 | 85.6 | 47.5 | Estimated rapids |
| Yare and Wensum | Coast | 52.73°N 0.98°E | 71.0 | 38.1 | — | Channel too shallow or narrow |
| Great Ouse | Coast | 52.32°N 0.09°W | 68.8 | 68.8 | 23.1 | Historical limit · St Ives |
| Witham basin | Coast | 53.14°N 0.33°W | 60.2 | 48.7 | — | Channel too shallow or narrow |
| River Cam | Great Ouse | 52.16°N 0.08°E | 58.9 | 35.0 | — | Channel too shallow or narrow |
| Little Ouse | Great Ouse | 52.41°N 0.75°E | 52.3 | 31.2 | — | Channel too shallow or narrow |
| Fenland channel (south) | River Nene | 52.65°N 0.36°W | 47.4 | 42.0 | — | Gradient exceeds 1 m/km |
| River Swale | Ouse (Yorkshire) | 54.36°N 1.57°W | 45.1 | 21.3 | — | Gradient exceeds 1 m/km |
| River Aire | Ouse (Yorkshire) | 53.68°N 1.46°W | 43.9 | 26.5 | — | Gradient exceeds 1 m/km |
| River Mersey | Mersey estuary | 53.47°N 2.27°W | 43.7 | 31.3 | — | Gradient exceeds 1 m/km |
| River Idle | River Trent | 53.27°N 0.95°W | 41.6 | 18.2 | — | Channel too shallow or narrow |
| Vale of Pickering | Coast | 54.22°N 0.88°W | 37.8 | 15.0 | — | Channel too shallow or narrow |
| Fenland channel (north) | River Nene | 52.77°N 0.19°W | 37.5 | 20.1 | — | Channel too shallow or narrow |
| River Parrett | Coast | 51.00°N 2.70°W | 37.4 | 27.8 | — | Channel too shallow or narrow |
| River Lea | River Thames | 51.77°N 0.01°E | 36.8 | 19.7 | — | Gradient exceeds 1 m/km |
| River Waveney | Yare and Wensum | 52.43°N 1.39°E | 34.5 | — | — | Channel too shallow or narrow |
| River Tees | Coast | 54.49°N 1.46°W | 33.8 | 32.9 | — | Gradient exceeds 1 m/km |
| River Earn | River Tay | 56.33°N 3.73°W | 33.4 | 32.9 | — | Estimated rapids |
| Witham (Lincoln) | River Trent | 53.11°N 0.63°W | 33.1 | 7.4 | — | Channel too shallow or narrow |
| Avon (Warwickshire) | River Severn | 52.11°N 1.96°W | 29.4 | 27.6 | — | Gradient exceeds 1 m/km |
| River Ribble | Coast | 53.79°N 2.59°W | 29.1 | 28.5 | — | Gradient exceeds 1 m/km |
| Don (Yorkshire) | River Trent | 53.51°N 1.17°W | 27.6 | 27.4 | — | Estimated rapids |
| River Clyde | Firth of Clyde | 55.83°N 4.10°W | 26.6 | 23.4 | — | Gradient exceeds 1 m/km |
| River Thame | River Thames | 51.76°N 0.99°W | 25.4 | — | — | Channel too shallow or narrow |
| River Wey | River Thames | 51.25°N 0.58°W | 25.4 | — | — | Gradient exceeds 1 m/km |
| River Forth | Firth of Forth | 56.14°N 4.16°W | 25.2 | 7.9 | — | Channel too shallow or narrow |
| River Tone | River Parrett | 51.02°N 3.09°W | 24.1 | — | — | Gradient exceeds 1 m/km |
| River Usk | Coast | 51.70°N 2.90°W | 22.6 | 22.6 | — | Estimated rapids |
| River Tay | Firth of Tay | 56.46°N 3.46°W | 22.2 | 21.4 | 20.4 | Estimated rapids |
| Avon (Hampshire) | Coast | 50.88°N 1.80°W | 21.4 | 12.9 | — | Gradient exceeds 1 m/km |
| River Nith | Coast | 55.14°N 3.68°W | 20.9 | 15.6 | — | Estimated rapids |
| River Wharfe | Ouse (Yorkshire) | 53.90°N 1.34°W | 19.6 | 19.6 | — | Estimated rapids |
| River Arun | Coast | 50.95°N 0.53°W | 19.5 | — | — | Channel too shallow or narrow |
| River Taw | Coast | 51.01°N 4.01°W | 19.4 | 19.4 | — | Estimated rapids |
| River Test | Coast | 51.00°N 1.51°W | 18.7 | 17.7 | — | Gradient exceeds 1 m/km |
| River Cherwell | River Thames | 51.86°N 1.30°W | 18.6 | 4.2 | — | Gradient exceeds 1 m/km |
| Great Ouse (Fen branch) | Great Ouse | 52.53°N 0.37°E | 18.1 | — | — | Channel too shallow or narrow |
| Stour (Essex) | Coast | 51.96°N 0.85°E | 17.7 | — | — | Gradient exceeds 1 m/km |
| River Wyre | Coast | 53.86°N 2.79°W | 17.3 | — | — | Channel too shallow or narrow |
| River Avon (Bristol) | Coast | 51.45°N 2.56°W | 16.5 | 16.5 | — | Estimated rapids |
| River Ancholme | Coast | 53.55°N 0.50°W | 16.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Nene | 52.53°N 0.03°E | 16.0 | — | — | Channel too shallow or narrow |
| Stour (Dorset) | Avon (Hampshire) | 50.80°N 1.96°W | 16.0 | 13.8 | — | Gradient exceeds 1 m/km |
| River Dee | Coast | 53.17°N 2.97°W | 15.5 | 15.5 | — | Estimated rapids |
| River Wye | River Severn | 51.96°N 2.36°W | 15.4 | 15.0 | 14.7 | Estimated rapids |
| River Medway | Coast | 51.32°N 0.46°E | 15.3 | 15.3 | — | Estimated rapids |
| Unnamed channel | Coast | 55.03°N 2.97°W | 15.3 | 12.4 | — | Gradient exceeds 1 m/km |
| River Kennet | River Thames | 51.41°N 1.11°W | 15.1 | 9.0 | — | Gradient exceeds 1 m/km |
| River Tywi | Coast | 51.86°N 4.22°W | 15.0 | 15.0 | — | Estimated rapids |
| River Itchen | River Test | 50.98°N 1.35°W | 14.3 | — | — | Gradient exceeds 1 m/km |
| River Eden | Coast | 54.90°N 2.97°W | 12.3 | 5.2 | — | Gradient exceeds 1 m/km |
| River Hull | Coast | 53.79°N 0.29°W | 12.2 | 6.5 | — | Channel too shallow or narrow |
| River Exe | Coast | 50.73°N 3.55°W | 12.1 | 11.4 | — | Gradient exceeds 1 m/km |
| Unnamed channel | River Exe | 50.74°N 3.44°W | 11.4 | — | — | Channel too shallow or narrow |
| South Esk | Coast | 56.71°N 2.61°W | 11.3 | — | — | Estimated rapids |
| River Clwyd | Coast | 53.26°N 3.44°W | 10.9 | 8.0 | — | Gradient exceeds 1 m/km |
| Unnamed channel | River Mersey | 53.43°N 2.28°W | 10.8 | — | — | Gradient exceeds 1 m/km |
| Unnamed channel | Little Ouse | 52.57°N 0.53°E | 10.8 | — | — | Channel too shallow or narrow |
| Unnamed channel | River Thames | 51.52°N 0.49°W | 10.7 | 7.8 | — | Gradient exceeds 1 m/km |
| River Tyne | Coast | 54.97°N 1.53°W | 10.5 | 10.5 | — | Estimated rapids |
| River Teme | River Severn | 52.19°N 2.35°W | 10.5 | 8.7 | — | Gradient exceeds 1 m/km |
| River Loddon | River Thames | 51.42°N 0.91°W | 10.5 | — | — | Channel too shallow or narrow |
| River Lune | Coast | 54.07°N 2.78°W | 10.3 | 9.1 | — | Gradient exceeds 1 m/km |
| Unnamed channel | Coast | 52.70°N 1.57°E | 9.7 | — | — | Channel too shallow or narrow |
| River Tweed | Coast | 55.76°N 2.10°W | 9.6 | 9.1 | 3.6 | Estimated rapids |
| River Conwy | Coast | 53.24°N 3.81°W | 9.5 | — | — | Estimated rapids |
| Unnamed channel | Coast | 51.02°N 0.83°E | 9.5 | — | — | Channel too shallow or narrow |
| Eden (Fife) | Coast | 56.35°N 2.91°W | 9.4 | — | — | Gradient exceeds 1 m/km |
| River Cree | Coast | 54.96°N 4.48°W | 9.3 | — | — | Estimated rapids |
| River Findhorn | Coast | 57.61°N 3.63°W | 8.8 | — | — | Gradient exceeds 1 m/km |
| Ouse (Sussex) | Coast | 50.84°N 0.03°E | 8.6 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.32°N 1.21°E | 8.1 | — | — | Channel too shallow or narrow |
| River Teith | River Forth | 56.17°N 4.04°W | 7.1 | — | — | Gradient exceeds 1 m/km |
| Unnamed channel | River Aire | 53.75°N 1.41°W | 6.3 | — | — | Estimated rapids |
| River Tamar | Coast | 50.48°N 4.22°W | 6.0 | — | — | Estimated rapids |
| River Irvine | Coast | 55.61°N 4.59°W | 6.0 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 56.13°N 5.49°W | 5.9 | 5.9 | — | Estimated rapids |
| River Taff | Coast | 51.49°N 3.20°W | 5.8 | — | — | Gradient exceeds 1 m/km |
| River Teign | Coast | 50.54°N 3.58°W | 5.5 | — | — | Channel too shallow or narrow |
| Unnamed channel | Coast | 51.75°N 0.64°E | 5.4 | — | — | Gradient exceeds 1 m/km |
| Frome (Dorset) | Coast | 50.67°N 2.14°W | 5.4 | — | — | Channel too shallow or narrow |
| River Lochy | Coast | 56.84°N 5.11°W | 5.3 | 5.3 | — | Estimated rapids |
| River Lossie | Coast | 57.68°N 3.26°W | 5.3 | — | — | Channel too shallow or narrow |
| Unnamed channel | Witham basin | 53.01°N 0.15°W | 5.3 | — | — | Channel too shallow or narrow |
| River Ythan | Coast | 57.35°N 2.02°W | 5.1 | — | — | Estimated rapids |
| River Leven (Dunbartonshire) | Coast | 55.98°N 4.58°W | 5.1 | 4.6 | — | Gradient exceeds 1 m/km |
| River Ayr | Coast | 55.47°N 4.56°W | 5.1 | 4.5 | — | Gradient exceeds 1 m/km |
