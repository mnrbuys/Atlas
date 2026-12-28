// Both drawers can stay open on a wide map. Smaller screens share one sheet.
export function panelState(current,action,compact,last="build"){
  if(action==="close")return "";
  if(action==="resize")return compact&&current==="both"?last:!compact&&current?"both":current;
  const [op,side]=action.split("-");
  const other=side==="build"?"map":"build";
  if(op==="toggle"&&(current===side||current==="both"))return current==="both"?other:"";
  return !compact&&(current===other||current==="both")?"both":side;
}

export function bindPanels(sandbox){
  const compact=matchMedia("(max-width: 900px)");
  const buttons=document.querySelectorAll("#drawers [data-panel]");
  const focus=document.getElementById("focus-view");
  let last="build",panels=compact.matches?(sandbox?"":"build"):"both";
  function render(){
    const focused=document.body.classList.contains("focus-view");
    document.body.dataset.panel=focused?"":panels;
    for(const button of buttons){
      const open=!focused&&(panels==="both"||panels===button.dataset.panel);
      button.setAttribute("aria-expanded",String(open));
    }
    focus.setAttribute("aria-pressed",String(focused));
    const label=focused?"Show panels":"Hide panels";
    focus.setAttribute("aria-label",label);focus.title=label+" (F)";
  }
  const change=action=>{
    document.body.classList.remove("focus-view");
    panels=panelState(panels,action,compact.matches);
    last=panels==="both"?action.split("-")[1]:panels;
    render();
  };
  focus.onclick=()=>{document.body.classList.toggle("focus-view");render();};
  for(const button of buttons)button.onclick=()=>change("toggle-"+button.dataset.panel);
  compact.addEventListener("change",()=>{panels=panelState(panels,"resize",compact.matches,last);render();});
  render();
  return {
    show(side){change("show-"+side);},
    close(){
      if(document.body.classList.contains("focus-view"))focus.click();
      else change("close");
    },
    reveal(id){
      const node=document.getElementById(id);
      const panel=node.closest(".panel,.construction-panel");
      if(panel&&panel.clientHeight){
        const offset=node.getBoundingClientRect().top-panel.getBoundingClientRect().top;
        panel.scrollTop+=offset-14;
      }
    }
  };
}

// The map owns shortcuts. Form controls, browser shortcuts and modal dialogs
// keep their native key handling. Draft keys are handled before this layer.
export function mapShortcuts({calendar,session,click,close,refresh}){
  let resumeSpeed=1;
  const commands={b:"building-tool",t:"road-tool",p:"plot-tool",n:"north",v:"projection",
    h:"home",f:"focus-view","?":"help",r:"fit",escape:"close"};
  const rates={"1":1,"2":3,"3":10};
  return event=>{
    const key=event.key.toLowerCase();
    if(event.ctrlKey||event.altKey||event.metaKey||event.isComposing)return false;
    if(Object.hasOwn(commands,key)){
      if(!event.repeat){
        if(key==="escape")close();
        else click(commands[key]);
      }
      return true;
    }
    if(!session.running||!(key===" "||Object.hasOwn(rates,key)))return false;
    if(!event.repeat){
      if(calendar.speed)resumeSpeed=calendar.speed;
      calendar.setSpeed(key===" "?(calendar.speed?0:resumeSpeed):rates[key]);
      refresh();
    }
    return true;
  };
}
