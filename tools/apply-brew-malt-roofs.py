from pathlib import Path

root = Path(__file__).resolve().parents[1]

def replace(path, old, new):
    p = root / path
    s = p.read_text()
    n = s.count(old)
    if n != 1:
        raise SystemExit(f'{path}: expected one anchor, found {n}: {old[:80]}')
    p.write_text(s.replace(old, new, 1))

rw = 'src/render/roof-weathering.js'
# Two darker, matte fired-clay palettes: warm umber (malthouse) and cool charcoal-brown (brew house).
replace(rw, "  clay:['#985b40','#a46a4c','#88533e','#ad7350','#905b48'],\n",
        "  clay:['#985b40','#a46a4c','#88533e','#ad7350','#905b48'],\n  umber:['#6e4b37','#795541','#624331','#83604a','#6b4b3b'],\n  charcoal:['#554a40','#5e5247','#4a4038','#675b4f','#51463d'],\n")
replace(rw, "const tiled=material==='clay'||material==='school'||material==='slate';",
        "const tiled=material==='clay'||material==='umber'||material==='charcoal'||material==='school'||material==='slate';")

ba = 'src/render/brewing-art.js'
replace(ba, "import { paintFieldstone } from './fieldstone.js';\n",
        "import { paintFieldstone } from './fieldstone.js';\nimport { weatheredGabled, solidSpire } from './roof-weathering.js';\n")
# Malthouse main range: same weathered tile painter as the Market Hall, warm dark umber clay.
replace(ba, "items.push({y:mainC[1],draw:()=>gabled(c,L,{rect:[.12,.30,.88,.96],h:7.4,rise:5.2,alongT:true,plinth:3,upper:'plaster',roof:'tile',lod,frozen,seed,openings:",
        "items.push({y:mainC[1],draw:()=>weatheredGabled(c,L,{rect:[.12,.30,.88,.96],h:7.4,rise:5.2,alongT:true,plinth:3,upper:'plaster',material:'umber',lod,frozen,seed,openings:")
# Malthouse kiln pyramid: matching umber tiles instead of the flat red tile face.
replace(ba, "      pyramid(c,e,up(point(.5,.165),h+5.4),frozen,lod,seed+20,'tile');\n",
        "      solidSpire(c,e,up(point(.5,.165),h+5.4),{material:'umber',frozen,lod,seed:seed+20});\n")
# Brew house hall: thatch replaced with cool charcoal-brown weathered clay tiles.
replace(ba, "gabled(c,L,{rect:[.05,.30,.63,.92],h,rise,alongT:false,plinth:1,upper:'studs',roof:'thatch',lod,frozen,seed,openings:",
        "weatheredGabled(c,L,{rect:[.05,.30,.63,.92],h,rise,alongT:false,plinth:1,upper:'studs',material:'charcoal',lod,frozen,seed,openings:")
