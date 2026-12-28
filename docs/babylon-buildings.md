# Buildings in the 1066 landscape

Open [the building gallery](../buildings.html) over HTTP to inspect the Babylon models. Select any building, drag to orbit and use the scroll wheel or pinch to zoom. The gallery starts at maximum detail. Auto uses projected size. The gallery uses the game's geometry and materials with a neutral ground plane, a fixed sun and stationary machinery. It never opens a saved game.

The designs interpret late Anglo-Saxon and early Norman rural England. They use post frames, earth-coloured infill, split boards, deep thatch, timber shingles, small unglazed openings, raised stores and simple stonework. Yard tools distinguish occupations. The church has a lower chancel and a square entrance tower. These are stylised reconstructions at settlement scale. Tools, building categories and production chains follow the existing game. The timber post mill deliberately preserves an anachronism. Historic England identifies the first certain English reference to a windmill in 1185.

## Rendering

Choose **Map → Visual detail**. This preference is local to the browser and independent of the save. The camera, picking and simulation use the same coordinates at every setting.

| Setting | Building size multiplier | Woodland |
| --- | --- | --- |
| Performance | 0.85× | Fewer crowns and simpler foliage at town scale |
| Balanced (default) | 1.35× | Grouped crowns keep wooded areas visible from a distance |
| High detail | 1.85× | More crown clusters and finer shadow filtering |

The game multiplies the long side of the footprint in screen pixels by the selected multiplier. The gallery uses the unscaled measurement. The table gives the initial model. When zooming in, a model gains detail 6% above the boundary. When zooming out, it keeps that detail until 10% below the boundary. The regional grid at two tiles per sample retains only silhouettes.

| Adjusted length | Model |
| --- | --- |
| Below 14 px | Simplified mass or ground plan |
| 14 to under 42 px | Doorways, roof forms, primary equipment and working axles |
| 42 to under 112 px | Structural members, openings, roof edges and yard fittings |
| 112 px and above | Close details including shutters, thatch ends, ironwork and loose goods |

Thresholds are in buildingLOD. The renderer queues affected chunks on zoom and reuses the existing terrain. Buildings share a textured mesh per occupied chunk. Supported devices use a 1024-pixel shadow map. Shadows run at a camera half-height of 20 tiles or less.

The original constructionPhase drives ground preparation, framing and finishing, followed by the completed model. Open sites have corresponding earthwork, enclosure or decking stages. Finished mill parts use the existing activeDays animation. The catalogue renderer does not change placement rules, save data, construction costs or recipes.

## References

- [Berkshire Archaeological Society on the West Stow reconstructions](https://www.berksarch.co.uk/index.php/visit-to-west-stow-anglo-saxon-village/)
- [Northamptonshire Historic Environment Record on the Saxon tower at Earls Barton](https://her.northamptonshire.gov.uk/Monument/MNN23520)
- [Historic England, Mills](https://historicengland.org.uk/images-books/publications/iha-mills/heag212-mills/)
