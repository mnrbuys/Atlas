// Depth for a short hedge piece from a to b (map u,v), in the same units as
// building zIndex ((u1+v1)*100). It sorts by its own front-most point, then is
// lifted above any building it stands in front of and kept below any building
// that stands in front of it, using the same tests as depth-sorted foliage.
export function hedgeDepth(a,b,buildings){
  // Sample just inside the ends so a piece that only touches a building's
  // corner is not dragged in front of the whole building.
  const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const samples=[at(.08),at(.5),at(.92)];
  let depth=-Infinity,lo=-Infinity,hi=Infinity;
  for(const [u,v] of samples){
    depth=Math.max(depth,(u+v)*100);
    for(const s of buildings){
      const d=(s.u1+s.v1)*100;
      // Front corners count as in front, the back-right corner as neither.
      const past=(v>=s.v1&&u>=s.u0&&u<=s.u1)||(u>=s.u1&&v>s.v0&&v<=s.v1);
      const behind=(v<=s.v0&&u>=s.u0&&u<s.u1)||(u<=s.u0&&v>=s.v0&&v<s.v1);
      if(past)lo=Math.max(lo,d+.002);
      else if(behind)hi=Math.min(hi,d-.002);
    }
  }
  depth=Math.max(depth,lo);
  return lo<=hi?Math.min(depth,hi):depth;
}
