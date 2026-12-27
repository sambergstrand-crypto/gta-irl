import {occasions, idOf, isLook, partsOf, readProfile, change, counts, suggestions, upcoming, fromCalendar} from "./style-engine.mjs";

const key="sam.style.v1";
const icons={
  magic:"M10 3Q11 10 18 11Q11 12 10 20Q9 12 2 11Q9 10 10 3ZM19 2V8M16 5H22M19 15V21M16 18H22",
  clock:"M3 5V10H8M3 10A9 9 0 1 1 4 17M12 7V12L15 14",
  heart:"M12 21C9 18 2 14 2 8a5.5 5.5 0 0110-3 5.5 5.5 0 0110 3c0 6-7 10-10 13Z",
  calendar:"M3 5H21V21H3ZM3 10H21M8 3V7M16 3V7",
  down:"M5 9L12 16L19 9", back:"M10 5L3 12L10 19M3 12H21", pass:"M6 6L18 18M6 18L18 6"
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
const formatDay=d=>new Date(d+"T12:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
const clock=t=>(+t.slice(0,2)%12||12)+t.slice(2)+(+t.slice(0,2)<12?" AM":" PM");
const clockNow=()=>hZone(Date.now());
const lookFrom=id=>id.split(".").map(Number);
const savedID=x=>(x.parts?"saved:":"item:")+x.id;
const dayCount=n=>n+" day"+(n===1?"":"s");

export function createStylist({root,signal,day,api,onLock,demo,look,preview,openSheet,closeSheet,loadCloset,
                              names,pieces,safe,draw,message}){
  let profile=readProfile(null),unavailable=false,active=false,kind="casual",options=[],events=[],chosen="";
  let imported=null;
  let calendarState="",historyTab="Most worn",logLook,closet=[],request;
  const $=s=>root.querySelector(s);
  const tools=document.createElement("div");
  tools.className="style-tools";
  tools.innerHTML=`<button data-style="toggle"></button>
    <button data-style="history" aria-label="Wear log" title="Wear log">${icon("clock")}<span>Wear log</span></button>
    <button data-style="like" title="Favorite outfit">${icon("heart")}</button>`;
  $(".wd-stage").appendChild(tools);
  const panel=document.createElement("section");
  panel.className="style-panel";panel.setAttribute("aria-label","For you");panel.hidden=true;
  $(".wd-panel").after(panel);

  function load(){
    try{profile=readProfile(localStorage.getItem(key));unavailable=false}
    catch{unavailable=true}
  }
  load();
  function save(action,id,when=day(),parts=[],remove){
    load();
    try{
      if(unavailable)throw Error();
      if(action==="log"&&remove!==profile.wears.some(w=>w.id===id&&w.day===when))return true;
      const next=change(profile,action,id,when,parts);
      localStorage.setItem(key,JSON.stringify(next));
      profile=next;return true;
    }catch{
      message("Couldn’t save. Check this browser’s storage.");return false;
    }
  }
  const logged=id=>profile.wears.some(w=>w.id===id&&w.day===day());
  const picker=document.createElement("input");
  picker.type="file";picker.accept=".ics,text/calendar";picker.hidden=true;
  root.appendChild(picker);
  picker.onchange=async()=>{
    const file=picker.files?.[0];picker.value="";
    if(!file)return;
    if(file.size>3000000)return message("Choose a calendar file under 3 MB.");
    try{
      const {day,time}=clockNow();
      const result=fromCalendar(await file.text(),day,time,hAdd(day,30));
      if(!active||signal.aborted)return;
      if(!result.events.length)return message("No upcoming timed, one-off events in the next 30 days.");
      request?.abort();request=null;
      imported=result.events;events=imported;calendarState="Calendar file";choose("event0");
      message("Using this file for this visit."+(result.skipped?" Skipped recurring, all-day or unsupported events.":""));
    }catch{message("Couldn’t read that calendar file. Try an .ics file.")}
  };
  const logButton=id=>`<button data-style="log" data-id="${safe(id)}" aria-pressed="${logged(id)}">${logged(id)?"Undo wear":"Wore today"}</button>`;
  function controls(item){
    const id=savedID(item);
    return `<div class="style-custom" data-custom="${safe(id)}" data-parts="${safe((item.parts||[item]).map(savedID).join(","))}">${logButton(id)}
      ${item.parts?`<button data-style="like" aria-pressed="${profile.likes.includes(id)}">${icon("heart")} Favorite</button>`:""}</div>`;
  }
  function eventText(e){
    return occasions[e.kind][0]+" · "+(e.day===day()?"Today":formatDay(e.day))+" · "+clock(e.time);
  }
  function eventsMarkup(){
    const group=events.length?`<optgroup label="${calendarState}">${events.map((e,i)=>`<option value="event${i}">${eventText(e)}</option>`).join("")}</optgroup>`:"";
    return group+'<optgroup label="Pick an occasion">'+Object.entries(occasions).map(([id,[label]])=>`<option value="${id}">${label}</option>`).join("")+'</optgroup>';
  }
  function render(){
    const id=idOf(look()),liked=profile.likes.includes(id);
    const like=tools.querySelector('[data-style="like"]');
    like.setAttribute("aria-label",liked?"Remove favorite":"Favorite outfit");
    like.setAttribute("aria-pressed",liked);
    const toggle=tools.querySelector('[data-style="toggle"]');
    toggle.innerHTML=active?icon("back")+"Browse":icon("magic")+"For you";
    toggle.setAttribute("aria-expanded",active);
    panel.hidden=!active;
    root.classList.toggle("wd-advice",active);
    if(!active)return;
    const focus=panel.contains(document.activeElement)?document.activeElement:null;
    const selected=options.findIndex(l=>idOf(l)===id);
    const reason=liked?"One of your favorites.":occasions[kind][4];
    panel.innerHTML=`
      <div class="style-context">
        <label><select aria-label="Event or occasion">${eventsMarkup()}</select>${icon("down")}</label>
        <button data-style="file" aria-label="Import calendar file" title="Import .ics calendar file">${icon("calendar")} Import .ics</button>
      </div>
      <div class="style-reason" aria-live="polite"><strong>${chosen.startsWith("event")||(!events.length&&calendarState!=="Manual")?calendarState+" · ":""}</strong>${!chosen?"Choose an occasion or import a calendar file.":options.length?reason:"All picks passed. Restore a look in Wear log."}</div>
      <div class="style-picks">${options.map((l,i)=>`<button data-style="pick" data-index="${i}" aria-label="${pieces(l)}" aria-pressed="${i===selected}">
        <canvas width="235" height="418" aria-hidden="true"></canvas><span>${names[1][l[0]]}</span></button>`).join("")}</div>
      <div class="style-info"><strong>${pieces(look())}</strong>
        <button data-style="edit">Edit look</button></div>
      <div class="style-actions">
        <button data-style="pass" aria-label="Pass on this outfit" title="Pass on this outfit" ${selected<0?"disabled":""}>${icon("pass")}</button>
        ${logButton(id)}
        <button data-act="wear" ${$('[data-act=wear]').disabled?"disabled":""}>${$('[data-act=wear]').innerHTML}</button>
      </div>`;
    panel.querySelector("select").value=chosen;
    panel.querySelectorAll("canvas").forEach((c,i)=>draw(c,options[i]));
    if(focus){
      const selector=focus.tagName==="SELECT"?"select":focus.dataset.index?`[data-index="${focus.dataset.index}"]`:
        focus.dataset.style?`[data-style="${focus.dataset.style}"]`:"[data-act=wear]";
      panel.querySelector(selector)?.focus({preventScroll:true});
    }
  }
  function choose(value){
    chosen=value;
    kind=chosen.startsWith("event")?events[Number(chosen.slice(5))].kind:value;
    options=suggestions(kind,profile,day());
    if(options.length)preview(options[0]);else render();
  }
  panel.onchange=e=>choose(e.target.value);
  function step(delta){
    if(!active)return false;
    const i=options.findIndex(l=>idOf(l)===idOf(look()));
    if(options.length)preview(options[(i+delta+options.length)%options.length]);
    return true;
  }
  async function plans(){
    const controller=request=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    const now=clockNow();
    let rows=[],status="No events";
    try{
      const response=await fetch("api/missions?route=occasions",{signal:controller.signal,credentials:"same-origin",cache:"no-store"});
      if(response.status===401&&api()===true){if(!signal.aborted&&controller===request)onLock();return}
      if(response.ok){
        const data=await response.json();
        if(!Array.isArray(data.events))throw Error();
        rows=upcoming(data.events,now.day,now.time);
        if(rows.length)status=data.snapshot?"Calendar snapshot":"Calendar";
      }else if(api()===true)throw Error();
      else if(demo){
        rows=["dinner","studio","game"].map((k,i)=>({kind:k,day:hAdd(now.day,i+1),time:["19:00","10:30","16:00"][i]}));
        status="Sample events";
      }else status="Manual";
    }catch{status="Calendar offline"}
    finally{clearTimeout(timeout)}
    if(signal.aborted||controller!==request||!active)return;
    events=rows;calendarState=status;
    if(!chosen)choose(rows.length?"event0":"casual");else render();
  }
  function browse(){
    request?.abort();request=null;active=false;render();
  }
  function start(){
    active=true;options=[];chosen="";events=[];calendarState="Checking calendar";
    const now=clockNow();
    if(imported)events=upcoming(imported,now.day,now.time);
    if(events.length){calendarState="Calendar file";choose("event0")}
    else{render();plans()}
  }
  signal.addEventListener("abort",()=>request?.abort(),{once:true});

  function describe(id){
    if(isLook(id))return pieces(lookFrom(id));
    const item=closet.find(x=>savedID(x)===id);
    return item?safe(item.name):"Removed from closet";
  }
  function partName(part){
    if(!part.startsWith("item:")){
      const [category,index]=part.split(".").map(Number);
      return names[category+1][index];
    }
    const item=closet.find(x=>savedID(x)===part)||closet.flatMap(x=>x.parts||[]).find(x=>savedID(x)===part);
    return item?safe(item.name):"Removed piece";
  }
  function showLog(){
    const tabs=["Most worn","Favorites","History","Passed"];
    const data=counts(profile.wears);
    const itemRow=(label,sub,action="",id="",text="",when="")=>`<div class="style-line">
      <div><b>${label}</b><small>${sub}</small></div>
      ${action?`<button data-style="${action}" data-id="${id}" data-day="${when}">${text}</button>`:""}</div>`;
    let rows="";
    if(historyTab==="Most worn"){
      const max=data[0]?.count||1;
      rows=data.map(({part,count,last})=>`<div class="style-count">
        <div><b>${partName(part)}</b><strong>${dayCount(count)}</strong></div>
        <div class="style-track"><i style="width:${100*count/max}%"></i></div>
        <small>Last worn ${formatDay(last)}</small></div>`).join("");
    }else if(historyTab==="History"){
      rows=profile.wears.map(({id,day})=>itemRow(describe(id),day,"undo",id,"Undo",day)).join("");
    }else if(historyTab==="Favorites"){
      rows=profile.likes.map(id=>itemRow(describe(id),isLook(id)?"Animated look":"Saved outfit",
        isLook(id)?"try":"forget",id,isLook(id)?"Try on":"Unsave")).join("");
    }else{
      rows=profile.passes.map(id=>itemRow(describe(id),"Hidden from suggestions","restore",id,"Restore")).join("");
    }
    const empty=["Log what you wear to see your most-used pieces.","Tap the heart to keep a look here.",
      "Only outfits you mark as worn appear here.","Looks you pass on will appear here."];
    openSheet("history","Wear log",`
      <div class="style-log">
        <div class="style-today"><div><small>Selected outfit</small><b>${pieces(logLook)}</b></div>${logButton(idOf(logLook))}</div>
        <div class="wd-filters">${tabs.map(tab=>`<button data-style="filter" aria-pressed="${historyTab===tab}">${tab}</button>`).join("")}</div>
        ${unavailable?'<p>History unavailable. Check browser storage.</p>':rows||'<p class="wd-empty">'+empty[tabs.indexOf(historyTab)]+'</p>'}
        <p>Each piece counts once per day. Trying on or equipping a look doesn’t log it. Saved in this browser.</p>
      </div>`);
  }
  async function handle(button){
    const {style:action,index,id,day:date}=button.dataset;
    const custom=button.closest("[data-custom]");
    const target=custom?.dataset.custom||id||idOf(look());
    const history=!!button.closest(".style-log");
    if(action==="file"){picker.click();return}
    if(action==="toggle"){if(active)browse();else start();return}
    if(action==="edit"){browse();$(".wd-panel nav button").focus();return}
    if(action==="pick"){preview(options[+index]);return}
    if(action==="history"){
      // The calendar can resolve while this drawer is open. Freeze the displayed look.
      logLook=look().slice();
      load();historyTab="Most worn";
      try{closet=await loadCloset()}catch{closet=[]}
      if(!signal.aborted)showLog();return;
    }
    if(action==="filter"){historyTab=button.textContent;showLog();return}
    if(action==="try"){
      closeSheet();browse();preview(lookFrom(target));return;
    }
    if(action==="log"||action==="undo"){
      const when=date||day();
      const remove=action==="undo"||button.getAttribute("aria-pressed")==="true";
      const parts=remove?[]:custom?custom.dataset.parts.split(","):partsOf(lookFrom(target));
      if(!save("log",target,when,parts,remove))return;
    }else if(action==="like"||action==="forget"){
      if(!save("like",target))return;
    }else if(action==="pass"||action==="restore"){
      if(!save("pass",target))return;
      if(action==="pass"){choose(chosen);return}
      if(active&&chosen)choose(chosen);
    }else return;
    if(custom){
      button.setAttribute("aria-pressed",action==="log"?logged(target):profile.likes.includes(target));
      if(action==="log")button.textContent=logged(target)?"Undo wear":"Wore today";
      return;
    }
    render();
    if(history)showLog();
  }
  return {render,step,handle,controls,browse,panel};
}
