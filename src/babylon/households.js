import {paintPeasant} from "../render/peasant-art.js";
import {generations,fullName,occupation} from "../systems/Villagers.js";
import {BUILDINGS} from "../systems/BuildingManager.js";
import {thumbnail} from "./illustrations.js";
import {summary,stockRows,projectsFor} from "./ledger.js";

const el=id=>document.getElementById(id);
function node(tag,text){
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  return n;
}

export function showCard(kind,site){
  const card=el("site-card");
  card.replaceChildren();card.hidden=kind!=="building"&&kind!=="person";
  if(kind==="building"){
    const d=BUILDINGS[site.type],copy=node("div");
    copy.append(node("strong",d.role+" · #"+site.id),node("small",d.width+" × "+d.height+" cells"));
    if(d.recipe)copy.append(node("small",Object.keys(d.recipe.outputs).join(", ")+" · "+d.recipe.days+" days"));
    card.append(thumbnail(site.type),copy);
  }else if(kind==="person"){
    card.append(portrait(site),node("strong",occupation(site)));
  }
}
function portrait(p){
  const canvas=paintPeasant(p.gender==="Female",Math.abs(p.key)%6);
  canvas.className="portrait";canvas.setAttribute("aria-hidden","true");return canvas;
}

export function bindHouseholds(world,session,ledger,selectPerson){
  const family=el("family"),kin=el("kin"),strip=el("reserves");
  const home=()=>session.village??world.population.villages[0];
  el("close-family").onclick=()=>family.close();
  el("view-family").onclick=()=>{
    const residents=home().residents;
    openFamily(residents.find(p=>String(p.id)===el("people").value)??residents[0]);
  };
  function openFamily(p){
    if(!p)return;
    el("family-title").textContent=fullName(p);
    kin.replaceChildren();
    const row=(label,people)=>{
      if(!people.length)return;
      const group=node("section");
      group.append(node("h3",label));
      for(const person of people){
        const button=node("button");
        button.append(portrait(person),node("span",fullName(person)),node("small",person.age+" · "+(person.status==="Resident"?occupation(person):person.status)));
        button.setAttribute("aria-pressed",String(person===p));
        button.onclick=()=>openFamily(person);
        group.append(button);
      }
      kin.append(group);
    };
    const ancestors=generations(p);
    for(let i=ancestors.length-1;i>0;i--)row(["","Parents","Grandparents","Great-grandparents"][i],ancestors[i]);
    row(p.spouse?"Household · spouses":"Household",p.spouse?[p,p.spouse]:[p]);
    row("Children",p.children);
    const visit=el("visit-person");
    visit.hidden=!home().residents.includes(p);
    visit.onclick=()=>{family.close();selectPerson(p);};
    if(!family.open)family.showModal();
    const focus=kin.querySelector('[aria-pressed="true"]');
    focus.focus({preventScroll:true});focus.scrollIntoView({block:"center"});
  }

  let previous=null,history=[];
  const counters=new Map(),log=el("notices");
  function notify(message){
    const item=node("button",message+"  ×");
    item.title="Dismiss";item.onclick=()=>item.remove();log.prepend(item);
    if(log.children.length>3)log.lastChild.remove();
    setTimeout(()=>item.remove(),9000);
  }
  world.buildings.addEventListener("completed",({detail:b})=>{
    if(session.running&&home()?.sites.includes(b))notify(BUILDINGS[b.type].name+" completed");
  });
  function update(v){
    strip.hidden=!session.running||!v;
    document.body.classList.toggle("settled",!strip.hidden);
    if(strip.hidden)return;
    el("view-family").disabled=!v.residents.length;
    const current=projectsFor(world,v);
    const stats=summary(v),stock=new Map(stockRows(v).map(item=>[item.name,Math.floor(item.output)]));
    for(const [name,count,page] of [
      ["Food",stats["Food portions"],"stocks"],["Heat",stats["Heat reserve"],"stocks"],
      ["Logs",stock.get("Logs")??0,"stocks"],["Stone",stock.get("Stone")??0,"stocks"],
      ["Idle",stats["Idle adults"],"people"],["Beds",stats.Beds+"/"+stats.Residents,"sites"],
      ["Unhoused",stats.unhoused,"people"],["Builds",current.length,"queues"]
    ]){
      if(!counters.has(name)){
        const button=node("button"),value=node("strong");
        button.title=({Beds:"Beds available / total residents",Builds:"Construction projects",Idle:"Available adults",Food:"Food portions",Heat:"Heat reserve"})[name]??name+" in stock";
        button.append(node("span",name),value);button.onclick=()=>ledger.open(page);
        strip.append(button);counters.set(name,value);
      }
      const value=counters.get(name);
      value.classList.toggle("low",name==="Unhoused"?count>0:(name==="Food"||name==="Heat")&&count===0);
      if(value.textContent!==String(count))value.textContent=count;
    }
    if(previous===v){
      const index=v.history.indexOf(history[0]);
      if(index!==0)for(const message of v.history.slice(0,index<0?3:index).reverse())notify(message);
    }
    previous=v;history=v.history.slice();
  }
  return {openFamily,update};
}
