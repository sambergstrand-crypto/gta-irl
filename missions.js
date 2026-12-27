// Shared navigation for the full-screen views. Stats keeps its original panel.
let completedView=false, showHud=false;
function gameHeading(view){
  const toggle=(id,label,active)=>`<button type="button" data-mode="${id}" aria-pressed="${active}">${label}</button>`;
  if(view==="brief")return toggle("current","Missions",!completedView)+toggle("completed","History",completedView);
  if(view==="map")return toggle("explore","Map",!showHud)+toggle("meters","HUD",showHud);
  return `<h2>${TITLES[view]}</h2>`;
}

function missionDistance(m){
  const p=locOf(DATA.missions.indexOf(m));
  if(!p)return "Location unset";
  if(!carRoute&&curRoute&&lastR?.tid===p.id)return esc(routeText(curRoute,p.name));
  return esc(p.name)+" · ~"+haversineMi(DATA.player,p).toFixed(1)+" mi";
}
function missionBoard(){
  const list=DATA.missions, done=list.filter(m=>m.done).length;
  const active=curM();
  const canRoute=active&&!active.done&&locOf(list.indexOf(active));
  const rows=list.map((m,i)=>{
    if(m.done!==completedView||(!completedView&&m===active))return "";
    const location=locOf(i)?.name || m.place || m.pin;
    const text=`<span class="job-icon">${catIcon(m)}</span><span class="job-title">${m.title}<small>${esc(location||"")}</small></span>`;
    if(completedView)return `<div class="job">${text}<button data-undo="${i}">Undo</button></div>`;
    return `<button class="job" data-job="${i}">${text}<span class="job-time">${m.overdue?"<strong>Overdue</strong>":""}${m.due}</span></button>`;
  }).join("");
  const summary=`<div class="job-progress"><span>Today</span><strong>${done} of ${list.length} complete</strong></div>
    <div class="job-track" aria-hidden="true">${list.map((_,i)=>i<done?"<b></b>":"<i></i>").join("")}</div>`;
  const heading='<h3 class="job-caption">';
  if(completedView)return summary+heading+'Completed today</h3>'+(rows||"<p>Completed missions will appear here.</p>");
  if(!active||active.done)return summary+heading+(done?"All done for today":"No missions yet")+'</h3>';
  return summary+`
    <div class="job-status"><strong>${active.overdue?"Overdue":selSet?"Selected":"Up next"}</strong><span>${active.due?"Due by "+active.due:""}</span></div>
    <h2>${active.title}</h2>
    <div class="job-distance">${missionDistance(active)}</div>
    ${active.note?`<details class="job-note"><summary>Briefing</summary><p>${active.note}</p></details>`:""}
    <div class="job-actions">
      ${canRoute?`<button data-route>${BTN_ARROW}Show route</button>`:""}
      <button data-finish><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12l6 6L21 5" stroke="currentColor" stroke-width="3" fill="none"/></svg>Mark done</button>
    </div>
    ${sendRow(active,list.indexOf(active))}
    ${rows?heading+"Other missions</h3>"+rows:""}`;
}
function focusTrip(animate=true){
  const t=targetPin();
  if(!t||!bigMap)return;
  userMoved=false;
  later(()=>fitPts(curRoute&&lastR?.tid===t.id?curRoute.coords:
    [[DATA.player.lon,DATA.player.lat],[t.lon,t.lat]],{animate}));
}
function bindGame(ui){
  const theme=ui.querySelector("[data-theme]");
  if(theme)theme.onclick=()=>{
    const value=themes[(themes.indexOf(themePreference())+1)%themes.length];
    try{store.setItem("lifehud.theme",value)}catch{return toast("Couldn’t save map colors")}
    applyMapTheme();renderUI();
    toast({night:"Night map",day:"Day map",sunset:"Sunset map",auto:"Auto · follows local time"}[value]);
  };
  ui.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
    if(tab==="brief")completedView=b.dataset.mode==="completed";
    else showHud=b.dataset.mode==="meters";
    renderUI();
    ui.querySelector('[data-mode][aria-pressed=true]')?.focus({preventScroll:true});
  });
  const board=ui.querySelector("#mission-board");
  if(!board)return;
  wireSend(board);
  board.querySelectorAll("[data-job]").forEach(b=>b.onclick=()=>{
    hideCard();selM=Number(b.dataset.job);selSet=true;carRoute=false;
    renderUI();focusTrip();
    document.querySelector("#mission-board").scrollTop=0;
  });
  board.querySelectorAll("[data-undo]").forEach(b=>b.onclick=()=>setDone(Number(b.dataset.undo),false));
  const route=board.querySelector("[data-route]"),finish=board.querySelector("[data-finish]");
  if(route)route.onclick=()=>{carRoute=false;selectTab("map");focusTrip()};
  if(finish)finish.onclick=()=>{
    const i=DATA.missions.indexOf(curM());
    if(i<0)return;
    selSet=false;hideCard();setDone(i,true);focusTrip();
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
      document.querySelector(".job-track b:last-of-type")?.animate(
        [{transform:"scaleY(2.2)",background:"#fff"},{transform:"scaleY(1)"}],{duration:480});
    }
  };
}

// Change only paint properties, preserving the route, pins and camera.
const themes=["night","day","sunset","auto"];
function themePreference(){
  const v=store.getItem("lifehud.theme");
  return themes.includes(v)?v:"night";
}
function mapTheme(){
  if(tab==="stats")return "day";
  const pref=themePreference();
  if(pref!=="auto")return pref;
  const hour=new Date().getHours();
  return hour<7||hour>=20?"night":hour>=17?"sunset":"day";
}
function applyMapTheme(){
  if(!bigMap?.getLayer("bg"))return;
  const layers=mapStyle(mapTheme()).layers;
  for(const layer of layers){
    const key=layer.type+"-color";
    if(layer.paint?.[key])bigMap.setPaintProperty(layer.id,key,layer.paint[key]);
    if(layer.id==="place-city")for(const k of ["text-color","text-halo-color","text-halo-width"])
      bigMap.setPaintProperty(layer.id,k,layer.paint[k]);
  }
}
function themeButton(){
  const name=themePreference();
  return `<button data-theme aria-label="Map colors, ${name}" title="Change map colors">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" fill="none" stroke-width="2"/><path d="M12 3a9 9 0 0 0 0 18Z"/></svg>
  </button>`;
}
