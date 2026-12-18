# River navigation in Marches Atlas

Open **Map legend → Navigable rivers**. Select a channel to jump to the upstream limit. At island scale the limits are small circles. Zoom in to see anchors, and hover over a route to read the estimated local dimensions and the largest boat that can get there. A colour change marks the limit for a larger vessel.

The shipped map has **96 continuous routes**. They include tributaries and 14 channels identified by coordinates. Of those 96, 62 can take merchant boats for at least part of the journey and 10 can take large barges. The [route table](#route-table) lists each upstream limit.

## How the game decides

| Colour | Largest boat | Minimum channel width | Minimum depth |
| --- | --- | ---: | ---: |
| Light cyan | Shallow-draught boat | 12 m | 1.2 m |
| Blue | Merchant boat | 20 m | 1.5 m |
| Navy | Large barge | 40 m | 2.5 m |

Each route must have at least 5 km of continuous passage from the coast or a qualifying confluence. A tributary needs its own 5 km. A boat must fit every reach along the way. On the Thames a barge can travel about 111 km inland, a merchant boat 199 km and a smaller boat 216 km.

* **Dimensions** are gameplay estimates. The game uses the ratio of runoff to the existing merchant-boat threshold. Width in metres is 20 times the square root of that ratio and depth is 1.5 times the ratio raised to 0.32. These estimates stay fixed across seasons and zoom levels. The data lacks surveyed depths and seasonal low flows.
* **Gradient** uses a smoothed valley floor and a 10 km downstream window with a 5 km minimum distance for averaging near the mouth. The cut-off is 1 m/km. A sustained 6 m drop within 1 km also blocks passage. The mapped Bristol tidal courses use their low-gradient routing beds.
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

| Channel | Downstream | Upstream limit | Small boat | Merchant | Barge |
| --- | --- | --- | ---: | ---: | ---: |
| River Thames | Thames estuary | 51.66°N 1.81°W | 216.0 | 199.3 | 110.8 |
| River Nene | Coast | 52.23°N 0.90°W | 133.2 | 112.3 | 4.9 |
| River Trent | Humber | 52.93°N 1.13°W | 116.8 | 116.8 | 116.8 |
| Ouse (Yorkshire) | River Trent | 54.19°N 1.54°W | 100.1 | 92.6 | 37.2 |
| River Severn | Severn estuary | 52.29°N 2.27°W | 85.6 | 85.6 | 47.5 |
| Yare and Wensum | Coast | 52.73°N 0.98°E | 71.0 | 38.1 | — |
| Great Ouse | Coast | 52.32°N 0.09°W | 68.8 | 68.8 | 23.1 |
| Witham basin | Coast | 53.14°N 0.33°W | 60.2 | 48.7 | — |
| River Cam | Great Ouse | 52.20°N 0.11°E | 53.6 | 35.0 | — |
| Little Ouse | Great Ouse | 52.41°N 0.75°E | 52.3 | 31.2 | — |
| Fenland channel (south) | River Nene | 52.65°N 0.38°W | 48.8 | 42.0 | — |
| River Swale | Ouse (Yorkshire) | 54.37°N 1.59°W | 46.8 | 24.6 | — |
| River Aire | Ouse (Yorkshire) | 53.68°N 1.47°W | 44.8 | 44.8 | — |
| River Mersey | Mersey estuary | 53.47°N 2.30°W | 41.9 | 31.3 | — |
| River Idle | River Trent | 53.27°N 0.95°W | 41.1 | 18.2 | — |
| Vale of Pickering | Coast | 54.22°N 0.88°W | 37.8 | 15.0 | — |
| Fenland channel (north) | River Nene | 52.77°N 0.19°W | 37.5 | 20.1 | — |
| River Parrett | Coast | 51.00°N 2.70°W | 37.4 | 27.8 | — |
| River Lea | River Thames | 51.77°N 0.01°E | 36.5 | 36.5 | — |
| River Tees | Coast | 54.47°N 1.46°W | 35.6 | 35.6 | — |
| River Waveney | Yare and Wensum | 52.43°N 1.39°E | 34.5 | — | — |
| River Earn | River Tay | 56.33°N 3.73°W | 33.4 | 33.4 | — |
| Witham (Lincoln) | River Trent | 53.11°N 0.63°W | 33.1 | 7.4 | — |
| River Ribble | Coast | 53.80°N 2.58°W | 29.9 | 29.9 | — |
| Avon (Warwickshire) | River Severn | 52.11°N 1.96°W | 29.7 | 29.7 | — |
| Don (Yorkshire) | River Trent | 53.51°N 1.19°W | 29.1 | 29.1 | — |
| River Thame | River Thames | 51.76°N 0.99°W | 25.4 | — | — |
| River Forth | Firth of Forth | 56.14°N 4.16°W | 25.2 | 7.9 | — |
| River Tone | River Parrett | 51.02°N 3.11°W | 24.8 | — | — |
| River Wey | River Thames | 51.25°N 0.57°W | 24.4 | — | — |
| River Clyde | Firth of Clyde | 55.83°N 4.14°W | 23.7 | 23.7 | — |
| River Usk | Coast | 51.70°N 2.90°W | 22.6 | 22.6 | — |
| Avon (Hampshire) | Coast | 50.89°N 1.80°W | 22.5 | 22.5 | — |
| River Tay | Firth of Tay | 56.46°N 3.46°W | 22.2 | 22.2 | 22.2 |
| River Nith | Coast | 55.15°N 3.69°W | 21.8 | 17.9 | — |
| River Wharfe | Ouse (Yorkshire) | 53.91°N 1.35°W | 21.5 | 21.5 | — |
| River Taw | Coast | 51.00°N 3.99°W | 21.3 | 21.3 | — |
| River Test | Coast | 51.00°N 1.50°W | 20.0 | 20.0 | — |
| River Arun | Coast | 50.95°N 0.53°W | 19.5 | — | — |
| River Cherwell | River Thames | 51.87°N 1.30°W | 19.3 | 4.2 | — |
| Stour (Essex) | Coast | 51.96°N 0.84°E | 18.5 | — | — |
| Great Ouse (Fen branch) | Great Ouse | 52.53°N 0.37°E | 18.1 | — | — |
| River Wyre | Coast | 53.86°N 2.79°W | 17.3 | — | — |
| Unnamed channel | Coast | 55.04°N 2.95°W | 17.1 | 17.1 | — |
| River Avon (Bristol) | Coast | 51.45°N 2.56°W | 16.5 | 16.5 | — |
| River Ancholme | Coast | 53.55°N 0.50°W | 16.0 | — | — |
| Unnamed channel | River Nene | 52.53°N 0.03°E | 16.0 | — | — |
| Stour (Dorset) | Avon (Hampshire) | 50.80°N 1.96°W | 16.0 | 16.0 | — |
| River Dee | Coast | 53.17°N 2.97°W | 15.5 | 15.5 | — |
| River Wye | River Severn | 51.96°N 2.36°W | 15.4 | 15.4 | 15.4 |
| River Medway | Coast | 51.32°N 0.46°E | 15.3 | 15.3 | — |
| River Tywi | Coast | 51.86°N 4.22°W | 15.0 | 15.0 | — |
| River Kennet | River Thames | 51.41°N 1.11°W | 14.6 | 10.5 | — |
| River Itchen | River Test | 50.98°N 1.35°W | 14.3 | — | — |
| River Eden | Coast | 54.90°N 2.96°W | 13.7 | 13.7 | — |
| Eden (Fife) | Coast | 56.33°N 2.95°W | 13.3 | — | — |
| River Exe | Coast | 50.73°N 3.54°W | 12.9 | 12.9 | — |
| River Clwyd | Coast | 53.25°N 3.42°W | 12.5 | 8.0 | — |
| River Teme | River Severn | 52.20°N 2.37°W | 12.4 | 12.4 | — |
| River Hull | Coast | 53.79°N 0.29°W | 12.2 | 6.5 | — |
| River Lune | Coast | 54.08°N 2.76°W | 12.1 | 12.1 | — |
| Unnamed channel | River Thames | 51.52°N 0.49°W | 11.9 | 11.9 | — |
| Unnamed channel | River Mersey | 53.42°N 2.27°W | 11.6 | — | — |
| Unnamed channel | River Exe | 50.74°N 3.44°W | 11.4 | — | — |
| South Esk | Coast | 56.71°N 2.61°W | 11.3 | — | — |
| River Cree | Coast | 54.97°N 4.49°W | 11.0 | — | — |
| Unnamed channel | Little Ouse | 52.57°N 0.53°E | 10.8 | — | — |
| River Tyne | Coast | 54.97°N 1.53°W | 10.5 | 10.5 | — |
| River Loddon | River Thames | 51.42°N 0.91°W | 10.5 | — | — |
| River Findhorn | Coast | 57.60°N 3.65°W | 10.4 | — | — |
| Unnamed channel | Coast | 52.70°N 1.57°E | 9.7 | — | — |
| River Tweed | Coast | 55.76°N 2.10°W | 9.6 | 9.6 | 9.6 |
| River Conwy | Coast | 53.24°N 3.81°W | 9.5 | — | — |
| Unnamed channel | Coast | 51.02°N 0.83°E | 9.5 | — | — |
| Ouse (Sussex) | Coast | 50.84°N 0.03°E | 8.6 | — | — |
| River Teith | River Forth | 56.18°N 4.05°W | 8.3 | — | — |
| Unnamed channel | Coast | 51.75°N 0.60°E | 8.3 | — | — |
| Unnamed channel | Coast | 51.32°N 1.21°E | 8.1 | — | — |
| River Taff | Coast | 51.50°N 3.23°W | 8.0 | — | — |
| River Weaver | Coast | 53.28°N 2.65°W | 7.0 | 7.0 | 7.0 |
| River Leven (Dunbartonshire) | Coast | 55.99°N 4.58°W | 6.6 | 6.6 | — |
| River Ythan | Coast | 57.35°N 2.04°W | 6.6 | — | — |
| Unnamed channel | River Aire | 53.75°N 1.41°W | 6.3 | 6.3 | — |
| River Tamar | Coast | 50.48°N 4.22°W | 6.0 | — | — |
| River Irvine | Coast | 55.61°N 4.59°W | 6.0 | — | — |
| Unnamed channel | Coast | 56.13°N 5.49°W | 5.9 | 5.9 | — |
| North Esk | Coast | 56.77°N 2.51°W | 5.8 | 5.8 | — |
| River Ness | Coast | 57.46°N 4.23°W | 5.5 | 5.5 | — |
| River Teign | Coast | 50.54°N 3.58°W | 5.5 | — | — |
| Frome (Dorset) | Coast | 50.67°N 2.14°W | 5.4 | — | — |
| River Spey | Coast | 57.65°N 3.09°W | 5.3 | 5.3 | — |
| River Lochy | Coast | 56.84°N 5.11°W | 5.3 | 5.3 | — |
| River Ayr | Coast | 55.47°N 4.56°W | 5.3 | 5.1 | — |
| River Lossie | Coast | 57.68°N 3.26°W | 5.3 | — | — |
| Unnamed channel | Witham basin | 53.01°N 0.15°W | 5.3 | — | — |
| Unnamed channel | Coast | 57.55°N 4.48°W | 5.1 | 5.1 | — |
