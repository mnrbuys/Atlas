import {BUILDINGS,productionStatus} from "../systems/BuildingManager.js";
import {canSupply} from "../systems/Haulage.js";

// Each offer is one indivisible barter lot. No credit or currency is created.
export const offers=[
  ["Logs",4,"Wheat Grain",2],["Game",2,"Firewood",4],["Fish",4,"Flour",2],
  ["Planks",3,"Ore",2],["Stone",3,"Logs",2],["Wool",2,"Salt",1],
  ["Leather",2,"Bread",3],["Ale",2,"Fish",2],["Salt",2,"Barley",3]
];
const general=new Set(["small-storehouse","storehouse","trade-house"]);
const ready=b=>!b.construction&&!b.npcTown&&b.inventory?.output;
export const stores=v=>v.sites.filter(b=>ready(b)&&general.has(b.type));
export const label=b=>BUILDINGS[b.type].name+" #"+b.id;
export const used=b=>Object.values(b.inventory.output).reduce((sum,n)=>sum+n,0);
const tasks=v=>v.residents.map(p=>p.farmTask).filter(Boolean);
export function space(v,b){
  const reserved=tasks(v).filter(t=>t.haul&&t.site===b&&t.storageCapacity!=null)
    .reduce((n,t)=>n+(t.want??0),0);
  return Math.max(0,BUILDINGS[b.type].capacity-used(b)-reserved);
}
export function available(v,b,item){
  const claimed=tasks(v).filter(t=>(t.source===b||t.bin===b)&&t.item===item&&(t.haul||!t.load))
    .reduce((n,t)=>n+(t.load||t.want||1),0);
  return Math.max(0,Math.floor((b.inventory.output[item]??0)-claimed));
}
export function stockChoices(v){
  return v.sites.filter(ready).flatMap(b=>Object.keys(b.inventory.output)
    .filter(item=>available(v,b,item)>0).map(item=>({b,item,count:available(v,b,item)})));
}

// Recheck quantities and destination at confirmation, even while the ledger is paused.
export function order(v,{source,destination,item,count,offer},commit=false){
  const trade=offer!==undefined;
  if(!v.sites.includes(source)||!ready(source)||!stores(v).includes(destination))
    return "Choose a completed, local storage building.";
  if(!destination.workerCount)return "Assign a worker at the destination first.";
  let receive=item,quantity=count;
  if(trade){
    const lot=offers[offer];
    if(!Number.isInteger(offer)||!lot||destination.type!=="trade-house"||lot[0]!==item)
      return "Choose an offer at a staffed Market Hall.";
    count=lot[1];receive=lot[2];quantity=lot[3];
  }else if(source===destination)return "Choose another destination.";
  if(!Number.isSafeInteger(count)||count<1||!Object.hasOwn(source.inventory.output,item)||
    available(v,source,item)<count)return "Insufficient uncommitted stock.";
  if(space(v,destination)+(source===destination?count:0)<quantity)return "Not enough storage space.";
  if(commit){
    source.inventory.output[item]-=count;
    const out=destination.inventory.output;
    out[receive]=(out[receive]??0)+quantity;
    v.note(trade?"Traded "+count+" "+item+" for "+quantity+" "+receive+" at "+label(destination)+"."
      :"Moved "+count+" "+item+" from "+label(source)+" to "+label(destination)+".");
  }
  return "";
}
const sourcesFor=item=>({"Wheat Grain":"Wheat field","Rye Grain":"Rye field",Barley:"Barley field",Carcasses:"Barn",Hides:"Barn"})[item]??
  Object.values(BUILDINGS).filter(d=>d.recipe?.outputs[item]).map(d=>d.name).join(" or ");
export function productionRows(v){
  const trips=tasks(v);
  return v.sites.filter(b=>ready(b)&&BUILDINGS[b.type].recipe).map(b=>{
    const {recipe}=BUILDINGS[b.type],sources=v.sites.filter(s=>s!==b&&ready(s));
    const missing=[];
    for(const [item,n] of Object.entries(recipe.inputs)){
      const stored=sources.reduce((sum,s)=>sum+(canSupply(s,item,BUILDINGS)?available(v,s,item):0),0);
      const incoming=trips.filter(t=>t.haul&&t.site===b&&t.item===item)
        .reduce((sum,t)=>sum+(t.load||t.want||0),0);
      const gap=n-(b.inventory.input[item]??0)-stored-incoming;
      if(gap>0)missing.push(gap+" "+item+" from "+(sourcesFor(item)||"a supplier"));
    }
    const goods=items=>Object.entries(items).map(([name,n])=>n+" "+name).join(" + ");
    const chain=[goods(recipe.inputs),goods(recipe.outputs)].filter(Boolean).join(" → ");
    const status=productionStatus(b,sources);
    return {b,chain,status,missing,blocked:!b.productionPaused&&(missing.length>0||!b.workRate||status==="Output buffer full")};
  }).sort((a,b)=>Number(b.blocked)-Number(a.blocked));
}

export function orderForm(v,trade,refresh){
  const form=document.createElement("form");
  form.className="stock-order";
  const note=document.createElement("p");
  note.textContent=trade?"Barter one lot with visiting traders. Imports go straight into the Market Hall.":"Move spare goods immediately. Automatic deliveries continue when the ledger closes.";
  form.append(note);
  const destinations=stores(v).filter(b=>!trade||b.type==="trade-house");
  const stock=stockChoices(v);
  if(!destinations.length||!stock.length){
    note.textContent=!destinations.length?(trade?"Build and staff a Market Hall to barter.":"Build a storehouse or Market Hall to move goods."):"No spare stock. Produce goods before placing an order.";
    return form;
  }
  function select(title){
    const wrapper=document.createElement("label"),input=document.createElement("select");
    wrapper.textContent=title;wrapper.append(input);form.append(wrapper);return input;
  }
  const lot=trade?select("Exchange rate"):null;
  const from=select("Available stock"),to=select("Destination"),amount=trade?null:select("Quantity");
  const status=document.createElement("p"),submit=document.createElement("button");
  status.setAttribute("role","status");submit.className="primary";
  form.append(status,submit);
  const text=i=>{const [a,n,b,m]=offers[i];return n+" "+a+" → "+m+" "+b;};
  if(trade)offers.forEach(([name,n],i)=>{
    const option=new Option(text(i),i);
    option.disabled=!stock.some(s=>s.item===name&&s.count>=n);
    lot.add(option);
  });
  if(trade){
    const first=[...lot.options].find(o=>!o.disabled);
    if(!first){note.textContent="No single source has enough spare stock for these offers.";submit.disabled=true;from.parentElement.hidden=to.parentElement.hidden=true;submit.hidden=true;return form;}
    lot.value=first.value;
  }
  function sources(){
    from.replaceChildren();
    stock.forEach(({b,item,count},i)=>{
      if(!trade||item===offers[lot.value][0]&&count>=offers[lot.value][1])
        from.add(new Option(count+" "+item+" · "+label(b),i));
    });
    targets();
  }
  function targets(){
    const {b,count}=stock[from.value];
    to.replaceChildren();
    destinations.forEach((d,i)=>{
      if(trade||b!==d)to.add(new Option(label(d)+" · "+space(v,d)+" free"+(!d.workerCount?" · unstaffed":""),i));
    });
    if(amount){
      amount.replaceChildren();
      for(let i=1;i<=Math.min(count,120);i++)amount.add(new Option(i,i));
    }
    preview();
  }
  function request(){
    const {b,item}=stock[from.value];
    return {source:b,destination:destinations[to.value],item,offer:trade?Number(lot.value):undefined,count:Number(amount?.value)};
  }
  function preview(){
    const req=request(),error=order(v,req);
    status.textContent=!to.options.length?"No other storage building. Choose a different source or build another storehouse.":error;
    submit.disabled=!!error;
    submit.textContent=trade?"Confirm trade · "+text(lot.value):"Move stock · "+req.item+" × "+req.count;
  }
  if(lot)lot.onchange=sources;
  from.onchange=targets;to.onchange=preview;
  if(amount)amount.onchange=preview;
  form.onsubmit=event=>{
    event.preventDefault();
    const error=order(v,request(),true);
    if(error){status.textContent=error;return;}
    refresh(v.history[0]);
  };
  sources();return form;
}
