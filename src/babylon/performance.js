// One chunk is atomic. Always make progress, then check elapsed time before
// starting another build. Cap fast frames too, to bound GPU upload bursts.
export function streamSlice(buildNext,now=()=>performance.now()){
  const deadline=now()+6;
  for(let i=0;i<4;i++){
    if(!buildNext()||now()>=deadline)break;
  }
}

// Count completed scene renders only. Keep CPU submission time separate
// from elapsed wall time, which includes display pacing and game updates.
export function frameMeter(report){
  let start,frames=0,worst=0;
  return (end,rendered,cpuMs,pending)=>{
    start??=end-cpuMs;
    if(rendered){frames++;worst=Math.max(worst,cpuMs);}
    const elapsed=end-start;
    if(elapsed<1000)return;
    report({fps:Math.round(frames*1000/elapsed),worstMs:Math.round(worst),pending,idle:frames===0});
    start=end;frames=0;worst=0;
  };
}
