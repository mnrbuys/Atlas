from pathlib import Path

root=Path(__file__).resolve().parents[1]
def replace(path, old, new):
    p=root/path
    s=p.read_text()
    if s.count(old)!=1:
        raise SystemExit(f'Expected one matching anchor in {path}: {old[:90]} (found {s.count(old)})')
    p.write_text(s.replace(old,new,1))

# Only the malthouse main range is changed: its existing kiln roof stays tiled.
replace('src/render/brewing-art.js',"upper:'plaster',roof:'thatch',lod,frozen,seed,openings:","upper:'plaster',roof:'tile',lod,frozen,seed,openings:")
# Give tiles uneven colour and subtle weathering without altering geometry.
replace('src/render/brewing-art.js',"for(let k=1;k<rows;k++)line(c,at(0,k/rows),at(1,k/rows),'#4b2b1f8c',.2);", "for(let k=1;k<rows;k++){const t=(k+((hash(seed,k,117)-.5)*.11))/rows;line(c,at(0,t),at(1,t),'#4b2b1f8c',.2);}\n      if(lod===0)for(let k=0;k<rows;k++)for(let m=0;m<cols;m++){\n        const s=(m+.5+(k%2)*.5)/cols,t=(k+.5)/rows;\n        const v=hash(seed,k*cols+m,118);\n        if(v>.72)line(c,at(s-.038,t),at(s+.038,t+.025),v>.91?'#49382b70':'#b0806060',.15);\n      }")
# Keep the existing hovel thatch and smoke vent, but articulate its masonry-like
# smoke throat with a recessed opening, light-facing edge and LOD0 courses.
p='src/render/hovel-art.js'
s=(root/p).read_text()
anchor="      if(lod<2)line(c,[v[0]-.6,v[1]-.45],[v[0]+.6,v[1]-.45],'#2f2a24',.4);"
assert s.count(anchor)==1
new="""      // A soot-darkened flue mouth and a stepped, weathered rim make the
      // smoke outlet legible without turning the hovel into a tall chimney.
      poly(c,[[v[0]-.66,v[1]-.79],[v[0]+.66,v[1]-.79],[v[0]+.47,v[1]-.40],[v[0]-.47,v[1]-.40]],'#2b2924');
      line(c,[v[0]-.73,v[1]-.83],[v[0]+.73,v[1]-.83],frozen?'#e1e6e3':'#c1aa7b',.24);
      line(c,[v[0]-.72,v[1]-.39],[v[0]+.72,v[1]-.39],'#4d3b2b',.30);
      if(lod<2){
        for(const z of [.14,.43,.70]){
          line(c,[v[0]-.74,v[1]-z],[v[0]-.48,v[1]-z+.05],'#48372c',.14);
          line(c,[v[0]+.48,v[1]-z+.05],[v[0]+.74,v[1]-z],'#604c38',.14);
        }
        line(c,[v[0]-.6,v[1]-.45],[v[0]+.6,v[1]-.45],'#2f2a24',.22);
      }
      if(lod===0){
        for(let i=0;i<5;i++){
          const x=v[0]-.68+hash(seed,i,921)*1.36,y=v[1]-.85+hash(seed,i,922)*.48;
          line(c,[x,y],[x+.12,y-.08],'#4c392a88',.09);
        }
      }"""
(root/p).write_text(s.replace(anchor,new,1))
