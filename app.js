/* ================= DATA (backend replaces this) ================= */
const DATA = {
  name:"SAM", cash:12480, savings:8200, cashGoal:20000, savingsGoal:25000,
  health:0.82, stamina:0.6, focus:0.7, overdueTasks:2,
  get weekday(){return new Date().toLocaleDateString("en-US",{weekday:"long"})}, get time(){return new Date().toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})},
  player:{lat:43.66853,lon:-116.35099},                      // starts at the Work pin
  missions:[
    {title:"Finish the podcast cut", hl:"podcast cut", due:"5:00 PM", done:false, overdue:false, pin:"Home", note:"Final pass on the episode edit. Export and drop it in the delivery folder."},
    {title:"Reply to Max about links", hl:"links", due:"11:00 AM", done:false, overdue:true, pin:"Work", note:"Confirm the five tracking tags before the link request goes out."},
    {title:"Approve Friday posts", hl:"posts", due:"9:30 AM", done:false, overdue:true, pin:"Work", note:"Skim the queue and approve or flag each one."},
    {title:"Gym session", hl:"Gym", due:"6:30 PM", done:false, overdue:false, pin:"Gym", note:"Lower body day. Bring the watch."},
    {title:"Pay studio invoice", hl:"invoice", due:"8:00 AM", done:true, overdue:false, pin:"Home", note:"Paid from the business account."},
    {title:"Plan next week", hl:"week", due:"7:30 PM", done:false, overdue:false, pin:"Home", note:"Pick three big wins and block time for them."}
  ],
  stats:[["Stamina",.6],["Focus",.7],["Sleep",.45],["Recovery",.82],["Strength",.55],["Cash Flow",.4],["Social",.33]],
  transactions:[["Studio invoice","-$1,200"],["Client payment","+$3,500"],["Coffee","-$6.40"],["Gym membership","-$49"]],
  car:{lat:43.6692,lon:-116.3532,text:"2:14 PM",sample:true},        // sample spot near Work, dropped once a real one is saved
  pins:[
    {id:"d-work",type:"Work",name:"Contio",desc:"Contio. Alturas building, Eagle.",lat:43.66853,lon:-116.35099},
    {id:"d-gym",type:"Gym",name:"Idaho Fitness Factory",desc:"Idaho Fitness Factory.",lat:43.64527,lon:-116.43275},
    {id:"d-school",type:"School",name:"Boise State",desc:"Boise State University.",lat:43.6034,lon:-116.2025},
    /* campus buildings (public map data): minor pins, shown only when zoomed in or when a mission is there */
    {id:"d-bsu-mbeb",type:"School",name:"MBEB",desc:"Micron Business and Economics Building. Boise State.",lat:43.60566,lon:-116.21020,minor:true},
    {id:"d-bsu-mb",type:"School",name:"MB",desc:"Mathematics Building. Boise State.",lat:43.60445,lon:-116.20567,minor:true},
    {id:"d-bsu-mcmr",type:"School",name:"MCMR",desc:"Micron Center for Materials Research. Boise State.",lat:43.60049,lon:-116.19923,minor:true},
    {id:"d-bsu-sub",type:"School",name:"SUB",desc:"Student Union Building. Boise State.",lat:43.60210,lon:-116.20147,minor:true},
    {id:"d-bsu-albr",type:"School",name:"Library",desc:"Albertsons Library. Boise State.",lat:43.60424,lon:-116.20334,minor:true},
    {id:"d-bsu-ilc",type:"School",name:"ILC",desc:"Interactive Learning Center. Boise State.",lat:43.60488,lon:-116.20634,minor:true},
    {id:"d-bsu-mpcb",type:"School",name:"MPCB",desc:"Multipurpose Classroom Building. Boise State.",lat:43.60511,lon:-116.20701,minor:true},
    {id:"d-bsu-scnc",type:"School",name:"SCNC",desc:"Science and Education Building. Boise State.",lat:43.60584,lon:-116.20615,minor:true},
    {id:"d-bsu-rfh",type:"School",name:"RFH",desc:"Riverfront Hall. Boise State.",lat:43.60489,lon:-116.20473,minor:true},
    {id:"d-bsu-lart",type:"School",name:"LART",desc:"Liberal Arts Building. Boise State.",lat:43.60331,lon:-116.20336,minor:true},
    {id:"d-bsu-comb",type:"School",name:"COMB",desc:"Communication Building. Boise State.",lat:43.60372,lon:-116.20149,minor:true},
    {id:"d-bsu-admn",type:"School",name:"ADMN",desc:"Administration Building. Boise State.",lat:43.60371,lon:-116.20476,minor:true},
    {id:"d-bsu-smash",type:"School",name:"SMASH",desc:"Simplot Micron Advising and Success Hub. Boise State.",lat:43.60520,lon:-116.20529,minor:true},
    {id:"d-bsu-ruch",type:"School",name:"RUCH",desc:"Ruch Engineering Building. Boise State.",lat:43.60055,lon:-116.19826,minor:true},
    {id:"d-bsu-honr",type:"School",name:"HONR",desc:"Honors College and Sawtooth Hall. Boise State.",lat:43.60144,lon:-116.20338,minor:true},
    {id:"d-bsu-rec",type:"School",name:"Rec Center",desc:"Recreation Center. Boise State.",lat:43.60028,lon:-116.20049,minor:true},
    {id:"d-bsu-arena",type:"School",name:"Arena",desc:"ExtraMile Arena. Boise State.",lat:43.60358,lon:-116.19894,minor:true},
    {id:"d-bsu-stad",type:"School",name:"Stadium",desc:"Albertsons Stadium. Boise State.",lat:43.60271,lon:-116.19599,minor:true},
    {id:"d-bsu-linc",type:"School",name:"Lincoln Garage",desc:"Lincoln Avenue Garage (parking). Boise State.",lat:43.60032,lon:-116.20170,minor:true},
    {id:"d-bsu-brady",type:"School",name:"Brady Garage",desc:"Brady Street Garage (parking). Boise State.",lat:43.60524,lon:-116.20837,minor:true},
    /* Home is not built in: add it on your own device with a long-press, so it stays out of the hosted files */
  ]
};
const OPEN_SIZE = new URLSearchParams(location.search).has("alt") ? {w:669,h:951} : {w:626,h:890};
const SIZES = {closed:{w:466,h:678}, open:OPEN_SIZE};
const CLOSED_BELOW = 540;
const store=(()=>{try{localStorage.setItem("lifehud.t","1");localStorage.removeItem("lifehud.t");return localStorage}catch(e){const m={};return{getItem:k=>m[k]||null,setItem:(k,v)=>{m[k]=v}}}})();
let pst=pinsLoad(store);
/* private saved places: localStorage is the cache; with the API present the overlay is also kept on the server (newer `updated` wins) */
function commitPins(){pst.updated=Date.now();pinsSave(store,pst);pushPins()}
async function pushPins(){if(!API||locked)return;try{const r=await fetch("api/pins",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({saved:pst.saved,hidden:pst.hidden,updated:pst.updated})});if(!r.ok)throw 0;
  /* the server's reply is the truth (it caps clocks that run ahead, and may have kept a newer copy from another device) */
  const j=await r.json(),c=pinsClean(j);if(c.value){pst=c.value;pinsSave(store,pst);if(j.kept==="server"){toast("Another device had newer places");if(typeof buildMarkers==="function")buildMarkers()}}}catch(e){toast("Pins saved on this device only")}}
/* no Home pin yet: offer once per session to set it at the spot the device is at now (Home is never in the public files; it lives only in the owner's private places) */
let homeAsked=false;
function askHome(){if(homeAsked||!API||locked||livePins().some(p=>p.type==="Home")||document.getElementById("homeask"))return;homeAsked=true;
  const d=document.createElement("div");d.id="homeask";d.className="glass";
  d.innerHTML='<span>No Home on your map yet</span><button class="btn pk" data-a="set">Set Home where I am</button><button class="btn" data-a="x" aria-label="dismiss">Not now</button>';
  d.onclick=e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.a==="set"){pst=pinsAdd(pst,{type:"Home",name:"Home",desc:"",lat:DATA.player.lat,lon:DATA.player.lon});commitPins();buildMarkers();if(bigMap)updateRoute();toast("Home set. Hold the pin to move it.")}
    d.remove()};
  scr.appendChild(d)}
async function loadPins(){try{const r=await fetch("api/pins",{cache:"no-store",credentials:"include"});
  if(r.status===404){if(pst.saved.length||pst.hidden.length){if(!pst.updated)pst.updated=Date.now();pinsSave(store,pst);pushPins()}return}
  if(!r.ok)return;const c=pinsClean(await r.json());if(!c.value)return;
  /* first sync of a device that already has its own pins: keep both sets, never silently drop local ones */
  if(!pst.updated&&(pst.saved.length||pst.hidden.length)){const have=new Set(c.value.saved.map(p=>p.id));pst={saved:c.value.saved.concat(pst.saved.filter(p=>!have.has(p.id))),hidden:[...new Set(c.value.hidden.concat(pst.hidden))],updated:Date.now()};pinsSave(store,pst);if(typeof buildMarkers==="function")buildMarkers();pushPins();return}
  if(c.value.updated>pst.updated){pst=c.value;pinsSave(store,pst);if(typeof buildMarkers==="function"){buildMarkers()}}
  else if(c.value.updated<pst.updated)pushPins()}catch(e){}}
const PRIO=["Home","Work","Gym","School","Car","Coffee","Other"];
const TYPES={Home:{color:"#F2B3CC",icon:"home"},Work:{color:"#A6EBD9",icon:"office"},Gym:{color:"#B9AEF5",icon:"gym"},Coffee:{color:"#F7DE8A",icon:"cup"},School:{color:"#F7C3A5",icon:"cap"},Car:{color:"#F7C3A5",icon:"car"},Other:{color:"#C8D0E2",icon:"dot"}};
const q = new URLSearchParams(location.search);
const $ = s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const rad=d=>d*Math.PI/180;
const pct = v=>Math.round(v*100)+"%";
const cash = n=>"$"+n.toLocaleString("en-US",Number.isInteger(n)?{}:{minimumFractionDigits:2,maximumFractionDigits:2}); // whole dollars stay short, cents always show two places ($6.40)
const INK="#2b2a33", INK2="#1f2430";

/* ---- car ---- */
let carSeed=DATA.car;
function curCar(){const c=carEffective(carSeed,carLoad(store));return c?{id:"car",type:"Car",name:"Car",lat:c.lat,lon:c.lon,c}:null}
function setParkedCar(lat,lon,time){const c=carSave(store,lat,lon,time);if(c&&typeof buildMarkers==="function"){buildMarkers();if(bigMap)updateRoute()}return c}
window.setParkedCar=setParkedCar;
function livePins(){const c=curCar();return pinsEffective(DATA.pins,pst).concat(c?[c]:[])}
/* car button: go to the parked car (it never moves the car). If this device has no car, ask the server for the last spot the phone reported. */
let carRoute=false;   // true while the route/pill points at the car instead of the mission
async function pullCar(){if(!API||locked)return;try{const r=await fetch("api/car",{cache:"no-store",credentials:"include"});if(!r.ok)return;const n=carPick(carLoad(store),await r.json());if(n)setParkedCar(n.lat,n.lon,n.time)}catch(e){}}
async function findCar(){
  if(carRoute){carRoute=false;updateRoute();return}
  await pullCar();const c=curCar();
  if(!c){toast("No parked car saved yet");return}
  carRoute=true;userMoved=true;toast(parkedText(c.c));await updateRoute();
  later(()=>fitPts(carRoute&&curRoute?curRoute.coords.concat([[c.lon,c.lat]]):[[c.lon,c.lat],[DATA.player.lon,DATA.player.lat]],{animate:1}))}

/* ================= state ================= */
const frame=$("#frame"), scr=$("#scr");
const fq = q.get("frame");
const isReal = ()=> fq==="0" || (fq!=="1" && (navigator.standalone===true || matchMedia("(display-mode: standalone)").matches || (matchMedia("(pointer: coarse)").matches && !matchMedia("(hover: hover)").matches)));
const TABS=["map","character","brief","cash","health","stats"];
let mode = q.get("mode")==="open"?"open":q.get("mode")==="closed"?"closed":(store.getItem("lifehud.mode")==="open"?"open":"closed");
let rot = q.get("rot")==="1"||(!q.has("rot")&&store.getItem("lifehud.rot")==="1");
const shortSide=()=>Math.min(innerWidth,innerHeight);
const isLand=()=>isReal()?innerWidth>innerHeight:rot;
let tab = TABS.includes(q.get("tab"))?q.get("tab"):"map";
let selM = 0, selPin=null, moving=null, userMoved=false, paramDone=false, bigMap=null, markers=[], mapwrap, bigRO=null, dataOffline=false, gotNet=false, API=null, locked=false, lastLoad=0;
let flight=flightBlank(), planeManual=null, gotFix=false, tileFail=false; const trail=[];

/* ================= map ================= */
const WORLD_BOUNDS=[[-116.85,43.40],[-115.95,43.85]];
const CITY_FALLBACK=[["Boise",43.615,-116.2023],["Meridian",43.6121,-116.3915],["Eagle",43.6955,-116.3535],["Nampa",43.5407,-116.5635],["Caldwell",43.6629,-116.6874],["Kuna",43.4918,-116.4201],["Star",43.6921,-116.4932],["Garden City",43.6226,-116.238]];
const dxy=(a,b)=>Math.hypot((a[0]-b[0])*80500,(a[1]-b[1])*111320);   // [lon,lat] metres (local approx)
function nearestCityStatic(lat,lon){return nearCity(lat,lon,CITY_FALLBACK,40)}
const mapOK=()=>typeof maplibregl!=="undefined"&&(!maplibregl.supported||maplibregl.supported());
function showOffline(t){let e=$("#offline");if(!e){e=document.createElement("div");e.id="offline";e.className="glass";scr.appendChild(e)}e.textContent=t;e.style.display="block"}
function hideOffline(){if(dataOffline)return;const e=$("#offline");if(e)e.style.display="none"}
function nextMission(){return DATA.missions.find(m=>!m.done)||DATA.missions[0]}
/* ---- where missions are: saved pins and one-off spots, grouped (one-offs within ~60 m merge) ---- */
let selSet=false;   // true once the user picked a mission: it (not the next one) drives route + pill
const curM=()=>selSet&&DATA.missions[selM]||nextMission();
const ACC="#FF6FB5";
function mGroups(){
  const pins=livePins().filter(p=>p.type!=="Car"),G=pins.map(p=>({key:p.id,pin:p,lat:p.lat,lon:p.lon,name:p.name,type:p.type,ms:[],open:0})),near=(a,b)=>dxy([a.lon,a.lat],[b.lon,b.lat])<60;
  DATA.missions.forEach((m,i)=>{if(m.done)return;let g;
    if(typeof m.lat==="number"&&typeof m.lon==="number"){g=G.find(x=>near(x,m));if(!g){g={key:"o"+i,oneoff:1,lat:m.lat,lon:m.lon,name:m.place||"Mission",type:m.pin,ms:[],open:0};G.push(g)}}
    else g=G.find(x=>x.pin&&x.type===m.pin);
    if(g){g.ms.push(i);g.open++}});
  return G;
}
function locOf(i){const m=DATA.missions[i];if(!m)return null;const g=mGroups().find(x=>x.ms.includes(i));
  if(g)return{id:g.key,lat:g.lat,lon:g.lon,name:g.name,type:g.type};
  if(typeof m.lat==="number"&&typeof m.lon==="number")return{id:"o"+i,lat:m.lat,lon:m.lon,name:m.place||"Mission",type:m.pin};
  return livePins().find(p=>p.type===m.pin&&p.type!=="Car")||null}
/* a finished mission has no destination: no route, no directions */
function targetPin(){if(carRoute){const c=curCar();if(c)return c;carRoute=false}const m=curM();if(!m||m.done)return null;return locOf(DATA.missions.indexOf(m))||livePins()[0]}
/* ---- driving route (OSRM) with daily cache, straight dashed fallback ---- */
const ROUTERS=["https://routing.openstreetmap.de/routed-car/route/v1/driving/","https://router.project-osrm.org/route/v1/driving/"];
let curRoute=null,routeTok=0,rtWhy=[];   // rtWhy: why each route service failed, shown beside a straight-line fallback
async function fetchOne(base,from,to){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),6000);
  const tag=base.includes("bike")?"b":base.includes("osrm.org")?"o":"c";let st="";
  try{const r=await fetch(`${base}${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`,{signal:c.signal});st=r.status;const j=await r.json();
    const rt=j&&j.code==="Ok"&&j.routes&&j.routes[0];if(rt&&rt.geometry.coordinates.length>1)return{coords:rt.geometry.coordinates,dist:rt.distance,dur:rt.duration};
    rtWhy.push(tag+st+(j&&j.code?j.code:""));return null}
  catch(e){rtWhy.push(tag+st+(e&&e.name||"err"));return null}finally{clearTimeout(t)}
}
/* the one place routing lives: returns {coords:[[lon,lat],...],dist(m),dur(s),approx?}; never throws */
/* both ends on the Boise State campus: route along bike and foot paths, not roads */
const BIKE_ROUTER="https://routing.openstreetmap.de/routed-bike/route/v1/driving/";
const onCampus=p=>p.lat>43.5965&&p.lat<43.6095&&p.lon>-116.2145&&p.lon<-116.1920;
async function viaProxy(from,to,bike){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),10000);let st="";
  try{const r=await fetch("api/route",{method:"POST",credentials:"include",signal:c.signal,headers:{"content-type":"application/json"},body:JSON.stringify({from:{lat:from.lat,lon:from.lon},to:{lat:to.lat,lon:to.lon},bike})});st=r.status;const j=await r.json();
    if(j&&j.coords&&j.coords.length>1)return{coords:j.coords,dist:j.dist,dur:j.dur};rtWhy.push("p"+st)}
  catch(e){rtWhy.push("p"+st+(e&&e.name||"err"))}finally{clearTimeout(t)}return null}
function saveRt(key,r){try{
  if(localStorage.length!==undefined)for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(RT_PREFIX)&&!k.startsWith(RT_PREFIX+dayStamp()))localStorage.removeItem(k)}
  store.setItem(key,JSON.stringify(r))}catch(e){}}
async function routeCoords(from,to){
  const bike=onCampus(from)&&onCampus(to),key=routeKey(from,to)+(bike?"|bike":"");
  try{const c=JSON.parse(store.getItem(key)||"null");if(c&&c.coords)return c}catch(e){}
  rtWhy=[];
  if(API===true&&!locked){const r=await viaProxy(from,to,bike);if(r){saveRt(key,r);return r}}
  for(const b of (bike?[BIKE_ROUTER].concat(ROUTERS):ROUTERS)){const r=await fetchOne(b,from,to);if(r){try{
      if(localStorage.length!==undefined)for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(RT_PREFIX)&&!k.startsWith(RT_PREFIX+dayStamp()))localStorage.removeItem(k)}
      store.setItem(key,JSON.stringify(r))}catch(e){}return r}}
  return{coords:[[from.lon,from.lat],[to.lon,to.lat]],dist:haversineMi(from,to)*1609.344,dur:0,approx:true,why:rtWhy.join(" ")};
}
let lastR=null;
async function updateRoute(){
  if(!bigMap)return;const t=targetPin(),tok=++routeTok;
  document.querySelectorAll(".pinw").forEach(e=>e.classList.toggle("target",!!t&&e.dataset.id===t.id));
  if(!t){curRoute=null;lastR=null;const s0=bigMap.getSource&&bigMap.getSource("route");if(s0)s0.setData({type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[]}});const m0=$("#pill .mi");if(m0)m0.textContent=curM()&&curM().done?"Done":"";return}
  /* one request per trip: callers share the in-flight promise (a burst of refreshes got the route service to refuse us); a failed one is retried after 15 s */
  if(!(lastR&&lastR.tid===t.id&&dxy([lastR.from.lon,lastR.from.lat],[DATA.player.lon,DATA.player.lat])<150&&dxy([lastR.to.lon,lastR.to.lat],[t.lon,t.lat])<150&&(!lastR.bad||Date.now()-lastR.bad<15000))){
    const o={tid:t.id,from:{...DATA.player},to:{lat:t.lat,lon:t.lon}};o.p=routeCoords(DATA.player,t).then(x=>{if(x.approx)o.bad=Date.now();return x});lastR=o}
  const r=await lastR.p;if(tok!==routeTok)return;
  curRoute=r;
  const src=bigMap&&bigMap.getSource&&bigMap.getSource("route");
  if(src)src.setData({type:"Feature",properties:{approx:!!r.approx},geometry:{type:"LineString",coordinates:r.coords}});
  const mi=$("#pill .mi");if(mi)mi.textContent=routeText(r,t.name)+(r.approx&&r.why?" ["+r.why+"]":"");
  window.__routePts=r.coords.length;
}
function mapPad(){if(frame.classList.contains("land")){const cl=$("#cluster");return{top:90,bottom:60,left:70,right:(cl?cl.offsetWidth:158)+30}}
  const cl=$("#cluster"),top=(cl?cl.offsetTop+cl.offsetHeight:150)+44;return{top,bottom:90,left:44,right:70}}
function allPoints(){return livePins().map(p=>[p.lon,p.lat]).concat(mGroups().filter(g=>g.oneoff).map(g=>[g.lon,g.lat])).concat([[DATA.player.lon,DATA.player.lat]])}
/* all camera work goes through here: one pending rAF, never inside a map event or ResizeObserver callback */
let fitReq=0,fitFn=null;
function later(fn){fitFn=fn;if(fitReq)return;fitReq=requestAnimationFrame(()=>{fitReq=0;const f=fitFn;fitFn=null;if(bigMap)f()})}
function fitPts(pts,o){
  if(!bigMap||!mapwrap.clientWidth)return;bigMap.resize();
  const b=new maplibregl.LngLatBounds();pts.forEach(p=>b.extend(p));
  const cam=bigMap.cameraForBounds(b,{padding:mapPad(),maxZoom:15,pitch:0,bearing:0});if(!cam)return;
  const opt={center:cam.center,zoom:cam.zoom,bearing:0};
  if(o&&o.animate)bigMap.easeTo({...opt,duration:900});else bigMap.jumpTo(opt);
}
const fitAll=()=>fitPts(pointsNear(DATA.player,allPoints(),60));
const scheduleFit=()=>later(()=>{bigMap.resize();if(!userMoved)fitAll()});
function applyParams(){
  const z=q.get("z"),la=+q.get("lat"),lo=+q.get("lon");
  if(z==="all"){bigMap.jumpTo({center:[-116.4,43.62],zoom:Math.log2(78271.5*Math.cos(rad(43.62))*mapwrap.clientWidth/90000)});return true}
  if(z||q.has("lat")){const lat=q.has("lat")?la:DATA.player.lat,lon=q.has("lon")?lo:DATA.player.lon;
    const km=z?+z:4,zoom=Math.log2(78271.5*Math.cos(rad(lat))*mapwrap.clientWidth/(km*1000));bigMap.jumpTo({center:[lon,lat],zoom,bearing:0});return true}
  return false;
}
function unproj(e){const r=mapwrap.getBoundingClientRect(),x=(e.clientX-r.left)*mapwrap.clientWidth/r.width,y=(e.clientY-r.top)*mapwrap.clientHeight/r.height;return bigMap.unproject([x,y])}
function createMap(){
  if(bigMap||!mapwrap)return;
  if(!mapOK()){showOffline("Map offline");return}
  try{
    bigMap=new maplibregl.Map({container:mapwrap,style:mapStyle(false),center:[DATA.player.lon,DATA.player.lat],zoom:12,attributionControl:false,dragRotate:false,pitchWithRotate:false,touchPitch:false,renderWorldCopies:false,fadeDuration:0,maxPitch:60,maxZoom:18,bearingSnap:0});
    window.bigMap=bigMap;
    bigMap.touchZoomRotate.disableRotation();
    bigMap.addControl(new maplibregl.AttributionControl({compact:true}),"bottom-right");
    bigMap.on("error",e=>{const net=!!(e&&(e.sourceId==="openmaptiles"||/Failed to fetch|NetworkError/i.test(String(e.error&&e.error.message))));if(!net)return;tileFail=true;if(!dataOffline)showOffline("Map offline");if(typeof navigator!=="undefined"&&navigator.onLine===false)syncPlane()});
    bigMap.on("data",e=>{if(e.sourceId==="openmaptiles"&&e.isSourceLoaded)hideOffline()});
    bigMap.on("movestart",e=>{if(e.originalEvent)userMoved=true});
    bigMap.on("move",declutter);
    bigMap.transformCameraUpdate=n=>({pitch:pitchFor(n.zoom)});
        if(window.ResizeObserver){bigRO=new ResizeObserver(()=>{if(paramDone)scheduleFit()});bigRO.observe(mapwrap)}
    bigMap.on("load",()=>{
      bigMap.addSource("route",{type:"geojson",data:{type:"Feature",geometry:{type:"LineString",coordinates:[]}}});
      bigMap.addLayer({id:"route-glow",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#F2B3CC","line-width":20,"line-blur":9,"line-opacity":.8}});
      bigMap.addLayer({id:"route",type:"line",source:"route",filter:["!=",["get","approx"],true],layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#F4A9C8","line-width":7}});
      bigMap.addLayer({id:"route-dash",type:"line",source:"route",filter:["==",["get","approx"],true],layout:{"line-join":"round"},paint:{"line-color":"#F4A9C8","line-width":6,"line-dasharray":[1.4,1.6]}});
      updateRoute();
    });
    const cc=bigMap.getCanvasContainer();let lp=0,lx=0,ly=0,moved=false;
    bigMap.on("click",e=>{if(moving){pst=pinsMove(pst,DATA.pins,moving,e.lngLat.lat,e.lngLat.lng);commitPins();moving=null;buildMarkers()}else{selPin=null;closeSheet();hideCard();declutter()}});
    const stopLP=()=>{clearTimeout(lp);lp=0};
    cc.addEventListener("pointerdown",e=>{stopLP();if(e.button!==0||!e.isPrimary||e.target.closest(".pinw"))return;lx=e.clientX;ly=e.clientY;moved=false;lp=setTimeout(()=>{lp=0;if(moved||bigMap.isMoving())return;const ll=unproj({clientX:lx,clientY:ly});openAddSheet(ll.lat,ll.lng)},600)});
    addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lx,e.clientY-ly)>8){moved=true;stopLP()}});
    ["pointerup","pointercancel"].forEach(t=>addEventListener(t,stopLP));
    cc.addEventListener("pointerleave",stopLP);
    cc.addEventListener("touchstart",e=>{if(e.touches.length>1){moved=true;stopLP()}},{passive:true});
    ["movestart","dragstart","zoomstart","pitchstart"].forEach(t=>bigMap.on(t,()=>{moved=true;stopLP()}));
    cc.addEventListener("contextmenu",e=>{e.preventDefault();if(e.pointerType==="touch"||e.sourceCapabilities&&e.sourceCapabilities.firesTouchEvents)return;stopLP();const ll=unproj(e);openAddSheet(ll.lat,ll.lng)});
    addEventListener("keydown",e=>{if(e.key==="Escape")closeSheet()});
    buildMarkers();
    const cp=(q.get("car")||"").split(",").map(Number);if(cp.length===2&&cp.every(isFinite)&&q.get("car")){carSave(store,cp[0],cp[1],Date.now());buildMarkers()}
    paramDone=true;later(()=>{if(applyParams())userMoved=true;else fitAll();declutter();updateLoc()});
  }catch(e){bigMap=null;showOffline("Map offline")}
}
/* ---- street / city label: decode the zoom-14 tile under the player directly ---- */
const streetCache={};
async function playerStreet(lat,lon){
  const key=lat.toFixed(4)+","+lon.toFixed(4);if(key in streetCache)return streetCache[key];
  let name="";
  try{
    const tj=await (await fetch("https://tiles.openfreemap.org/planet")).json();
    const T=tileOf(lat,lon,14),url=tj.tiles[0].replace("{z}",14).replace("{x}",T.x).replace("{y}",T.y);
    const [{default:Pbf},{VectorTile}]=await Promise.all([import("./vendor/vt/pbf.js"),import("./vendor/vt/vector-tile.js")]);
    const vt=new VectorTile(new Pbf(new Uint8Array(await (await fetch(url)).arrayBuffer()))),ly=vt.layers.transportation_name;
    if(ly){const E=ly.extent,p=[T.fx*E,T.fy*E];let best=Infinity;
      for(let i=0;i<ly.length;i++){const f=ly.feature(i),n=f.properties.name_en||f.properties.name;if(!n)continue;
        for(const line of f.loadGeometry()){const d=distToLine(p,line.map(q=>[q.x,q.y]));if(d<best){best=d;name=n}}}}
  }catch(e){}
  return streetCache[key]=simplifyStreet(name);
}
function updateLoc(){
  const P=DATA.player,a=$("#loc .a"),s=$("#loc .s"),city=nearestCityStatic(P.lat,P.lon);
  if(a)a.textContent=city;if(s&&!city)s.textContent="";
  playerStreet(P.lat,P.lon).then(n=>{const e=$("#loc .s");if(e&&n)e.textContent=n});
}
/* ---- pins ---- */
const GLYPH={
 home:'<rect x="3.200" y="-7.200" width="2.400" height="4.200"/><path d="M-8.500-.4L0-8 8.500-.4Z" stroke="#1f2430" stroke-width="1" stroke-linejoin="round"/><path d="M-5.600-.6H5.600V7.600H-5.600Z"/><rect x="-1.600" y="3" width="3.200" height="4.600" fill="${C}"/>',
 gym:'<path d="M-7-2h1.600v4H-7zM-5.400-3.600h1.800v7.200h-1.800zM-3.600-.9h7.200v1.800h-7.200zM3.600-3.600h1.800v7.200H3.600zM5.400-2H7v4H5.400z"/>',
 office:'<path d="M-6.500-2.500h13v9h-13z"/><path d="M-2.500-2.500v-2.500h5v2.500" fill="none" stroke="#1f2430" stroke-width="1.700"/><path d="M-6.500 1.500h13" stroke="${C}" stroke-width="1.200"/>',
 cup:'<path d="M-4.500-4.500h8v6.500a3.500 3.500 0 0 1-3.500 3.500h-1a3.500 3.500 0 0 1-3.500-3.500z"/><path d="M3.500-2.500h1.500a2 2 0 0 1 0 4.500H3.500" fill="none" stroke="#1f2430" stroke-width="1.600"/>',
 cap:'<path d="M0-6.500L8-2.800 0 .9-8-2.800Z"/><path d="M-4.500 0V3.500Q0 6.500 4.500 3.500V0L0 2Z"/>',
 dot:'<circle r="3.800"/>'
};
const CAR_SVG=(w,h)=>`<svg viewBox="0 0 30 18" width="${w}" height="${h}"><path d="M2 13V10.200Q2 8.600 3.600 8.200L7.200 7.400 10.200 3.500Q11 2.400 12.300 2.400H19Q20.300 2.400 21.200 3.500L24 7.200 26.600 7.900Q28.400 8.300 28.400 10V13Q28.400 14.200 27.200 14.200H3.200Q2 14.200 2 13Z" fill="#fff" stroke="${INK2}" stroke-width="1.700" stroke-linejoin="round"/><path d="M11.400 4.500H15V7.200H9.400ZM16.400 4.500H19.200L21.400 7.200H16.400Z" fill="#BFD6E8"/><circle cx="8.600" cy="14.200" r="3.300" fill="${INK2}" stroke="#fff" stroke-width="1"/><circle cx="21.800" cy="14.200" r="3.300" fill="${INK2}" stroke="#fff" stroke-width="1"/><circle cx="8.600" cy="14.200" r="1" fill="#fff"/><circle cx="21.800" cy="14.200" r="1" fill="#fff"/></svg>`;
function pinSVG(type,acc){if(type==="Car")return CAR_SVG(30,18);const T={...(TYPES[type]||TYPES.Other)};if(acc)T.color=acc;return`<svg viewBox="-15 -18 30 36"><path d="M-9-15H9a5 5 0 0 1 5 5V2a5 5 0 0 1-5 5H4L0 12-4 7H-9a5 5 0 0 1-5-5V-10a5 5 0 0 1 5-5Z" fill="${T.color}" stroke="${INK2}" stroke-width="1.400" stroke-linejoin="round" transform="translate(0 5.500)"/><g transform="translate(0 1.500)" fill="${INK2}">${(GLYPH[T.icon]||GLYPH.dot).replace(/\$\{C\}/g,T.color)}</g></svg>`}
function buildMarkers(){
  markers.forEach(m=>m.remove());markers=[];if(!bigMap)return;
  const t=targetPin(),brg=t?bearingTo(DATA.player,t):0;
  const me=document.createElement("div");me.className="me2";
  /* with the 3D Sam the arrow rides the ring (feet cover the middle) */
  me.innerHTML=`<svg viewBox="-22 -22 44 44"><circle r="19" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="14 8"/>${sam?`<g transform="rotate(${brg}) translate(0 -19)"><circle r="6.500" fill="${INK2}" stroke="#fff" stroke-width="1.500"/><path d="M0-4L3 3 0 1.500-3 3Z" fill="#fff"/></g>`:`<circle r="12" fill="${INK2}"/><g transform="rotate(${brg}) scale(1.1)"><path d="M0-6L5 6 0 3-5 6Z" fill="#fff"/></g>`}</svg>`;
  if(sam&&sam.attach(me))me.classList.add("sam");
  markers.push(new maplibregl.Marker({element:me,anchor:"center"}).setLngLat([DATA.player.lon,DATA.player.lat]).addTo(bigMap));
  const G=mGroups(),items=livePins().filter(p=>p.type==="Car").map(p=>({p})).concat(G.map(g=>({p:g.oneoff?{id:g.key,type:g.type,name:g.name,lat:g.lat,lon:g.lon}:g.pin,g})));
  lastSig=mSig();
  for(const {p,g} of items){
    const car=p.type==="Car",big=g&&g.open>0,el=document.createElement("div");el.draggable=false;el.className="pinw"+(car?" car":big?" big":" small");el.dataset.id=p.id;
    el.innerHTML=pinSVG(p.type,big?ACC:null)+`<div class="pl">${esc(p.name)}</div>`+(big&&g.open>1?`<span class="bd">${g.open}</span>`:"");
    let lp=0,lx=0,ly=0,held=false;const stop=()=>{clearTimeout(lp);lp=0};
    if(!car){
      el.addEventListener("pointerdown",ev=>{held=false;lx=ev.clientX;ly=ev.clientY;stop();if(g&&g.pin)lp=setTimeout(()=>{lp=0;held=true;if(moving)return;selPin=p.id;hideCard();openPinSheet(p.id);declutter()},600)});
      el.addEventListener("pointermove",ev=>{if(lp&&Math.hypot(ev.clientX-lx,ev.clientY-ly)>8)stop()});
      ["pointerup","pointercancel","pointerleave"].forEach(t=>el.addEventListener(t,stop));
    }
    el.addEventListener("click",ev=>{ev.stopPropagation();if(moving||held){held=false;return}
      if(car){selPin=p.id;openPinSheet(p.id);declutter();later(()=>panIntoClear(el));return}
      closeSheet();selPin=p.id;hideCard();
      showLoc(g);declutter();later(()=>panIntoClear(el))});
    const m=new maplibregl.Marker({element:el,anchor:car?"center":"bottom"}).setLngLat([p.lon,p.lat]).addTo(bigMap);m._p=p;m._big=big;markers.push(m);
  }
  updateRoute();declutter();
}
let lastSig="",sam=null;
function samInit(){if(sam!==null)return;sam=false;import("./sam3d.js").then(m=>m.ready()).then(m=>{sam=m;if(bigMap)buildMarkers();if(tab!=="character"&&q.get("wardrobe")==="1")m.wardrobe()}).catch(()=>{})}

const mSig=()=>JSON.stringify(mGroups().map(g=>[g.key,g.open,g.lat,g.lon,g.name,g.type]));
function panIntoClear(el){
  const f=$("#frame"),fr=f.getBoundingClientRect(),k=fr.width/f.offsetWidth||1,R=e=>{const r=e.getBoundingClientRect();return{l:(r.left-fr.left)/k,r:(r.right-fr.left)/k,t:(r.top-fr.top)/k,b:(r.bottom-fr.top)/k}};
  const W=mapwrap.clientWidth,H=mapwrap.clientHeight,cl=$("#cluster"),pill=$("#pill"),stars=$("#stars");
  const T=Math.max(cl.offsetTop+cl.offsetHeight,stars.offsetTop+stars.offsetHeight,pill.offsetTop+pill.offsetHeight)+8,Bm=H-$("#loc").offsetHeight-24,L=56,Rr=W-58;
  const s=R(el.querySelector("svg")),lb=R(el.querySelector(".pl"));const x0=s.l,x1=Math.max(s.r,lb.r),y0=s.t,y1=s.b;
  let dx=0,dy=0;if(x0<L)dx=L-x0;else if(x1>Rr)dx=Rr-x1;if(y0<T)dy=T-y0;else if(y1>Bm)dy=Bm-y1;
  if(Math.abs(dx)>1||Math.abs(dy)>1)bigMap.panBy([-dx,-dy],{duration:300});
}
function declutter(){
  if(!bigMap)return;const z=bigMap.getZoom();
  const it=markers.filter(m=>m._p).map(m=>{const pt=bigMap.project(m.getLngLat()),i=PRIO.indexOf(m._p.type);return{m,x:pt.x,y:pt.y,pr:m._big?-2:m._p.id===selPin?-1:(i<0?9:i)}}).sort((a,b)=>a.pr-b.pr);
  const placed=[];
  for(const a of it){let hide=false,dx=0;
    for(const b of placed){if(Math.hypot(a.x-b.x,a.y-b.y)<44){hide=true;dx=(a.x>=b.x?1:-1)*14}}
    const el=a.m.getElement(),sel=a.m._p.id===selPin;
    if(a.m._p.minor&&!a.m._big&&!sel&&z<14){el.style.display="none";continue}el.style.display="";
    el.style.setProperty("--dx",dx+"px");
    el.classList.toggle("lab",sel||(a.m._big&&!hide)||(z>=14.5&&!hide));
    el.style.zIndex=a.pr<0?5:3;placed.push(a)}
  samSpread();
}
/* when the player stands on a pin, the 3D Sam steps sideways so the pin stays readable and tappable (ring stays on the true spot) */
function samSpread(){
  const me=markers[0],c=sam&&me&&me.getElement().querySelector("canvas.sam3d");if(!c)return;
  const P=bigMap.project(me.getLngLat()),pins=markers.filter(m=>m._p&&m.getElement().style.display!=="none").map(m=>{const q=bigMap.project(m.getLngLat());return{x:q.x,y:q.y,w:m.getElement().classList.contains("lab")?140:0}});
  const hit=s=>pins.filter(p=>p.x-15<P.x+s+22&&p.x+15+p.w>P.x+s-22&&p.y-44<P.y&&p.y>P.y-84).length;
  const W=mapwrap.clientWidth,ok=v=>P.x+v-30>=56&&P.x+v+30<=W-8; // clear of the left rail and the map edge
  let s=0,best=hit(0);for(const v of [-44,44,-80,80,-116,116])if(ok(v)&&hit(v)<best){best=hit(v);s=v}
  c.style.left=(-30+s)+"px";
}
/* ---- sheet / pin editing ---- */
function toast(t){let e=$("#toast");if(!e){e=document.createElement("div");e.id="toast";e.className="glass";scr.appendChild(e)}e.textContent=t;e.style.display="block";clearTimeout(e._t);e._t=setTimeout(()=>e.style.display="none",2600)}
function closeSheet(){const s=$("#sheet");if(s)s.remove()}
function openAddSheet(lat,lon){
  closeSheet();let type="Coffee";const s=document.createElement("div");s.id="sheet";s.className="glass";
  s.innerHTML=`<h4>ADD PIN HERE</h4><div class="tp">${["Home","Work","Gym","Coffee","School","Other"].map(t=>`<button class="chip ${t===type?"on":""}" data-t="${t}">${t}</button>`).join("")}</div><input placeholder="Name" maxlength="40"><textarea placeholder="Description (optional)" rows="2" maxlength="240"></textarea><div class="br2"><button class="btn" data-a="x">Cancel</button><button class="btn" data-a="car">Park car here</button><button class="btn pk" data-a="ok">Save</button></div>`;
  scr.appendChild(s);
  s.onclick=e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.t){type=b.dataset.t;s.querySelectorAll(".chip").forEach(c=>c.classList.toggle("on",c===b))}
    else if(b.dataset.a==="x")closeSheet();
    else if(b.dataset.a==="car"){setParkedCar(lat,lon,Date.now());closeSheet();toast("Car parked here")}
    else{pst=pinsAdd(pst,{type,name:s.querySelector("input").value.trim().slice(0,40)||type,desc:s.querySelector("textarea").value.trim().slice(0,240),lat,lon});commitPins();closeSheet();buildMarkers()}};
}
function openEditSheet(p){
  closeSheet();const s=document.createElement("div");s.id="sheet";s.className="glass";
  s.innerHTML=`<h4>EDIT PIN</h4><input placeholder="Name" maxlength="40"><textarea placeholder="Description" rows="3" maxlength="240"></textarea><div class="br2"><button class="btn" data-a="x">Cancel</button><button class="btn pk" data-a="ok">Save</button></div>`;
  s.querySelector("input").value=p.name;s.querySelector("textarea").value=p.desc||"";scr.appendChild(s);
  s.onclick=e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.a==="x"){selPin=null;closeSheet();declutter()}
    else{pst=pinsEdit(pst,DATA.pins,p.id,s.querySelector("input").value.trim().slice(0,40)||p.type,s.querySelector("textarea").value.trim().slice(0,240));commitPins();selPin=null;closeSheet();buildMarkers()}};
}
function openPinSheet(id){
  const p=livePins().find(x=>x.id===id);if(!p)return;closeSheet();const s=document.createElement("div");s.id="sheet";s.className="glass";
  if(p.type==="Car"){
    s.innerHTML=`<h4>${esc(parkedText(p.c)).toUpperCase()}</h4><div class="br2"><button class="btn" data-a="x">Close</button><button class="btn pk" data-a="rmc">Remove</button></div>`;
  }else s.innerHTML=`<h4>${esc(p.name).toUpperCase()}</h4><div style="color:#aab2c4;font-size:12px">${esc(p.type)}</div><div class="br2"><button class="btn" data-a="x">Close</button><button class="btn" data-a="rm">Remove</button><button class="btn" data-a="ed">Edit</button><button class="btn pk" data-a="mv">Move</button></div>`;
  scr.appendChild(s);
  s.onclick=e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.a==="x"){selPin=null;closeSheet();declutter()}
    else if(b.dataset.a==="rmc"){carRemove(store);selPin=null;closeSheet();buildMarkers()}
    else if(b.dataset.a==="rm"){pst=pinsRemove(pst,id);commitPins();selPin=null;closeSheet();buildMarkers()}
    else if(b.dataset.a==="ed"){openEditSheet(p)}
    else if(b.dataset.a==="mv"){moving=id;closeSheet();toast("Tap the new spot for "+p.name)}};
}

/* ================= icons ================= */
const IC={
 heart:c=>`<svg viewBox="0 0 24 24"><path d="M12 21C5 15 2 11 2 7.500A5 5 0 0 1 12 6 5 5 0 0 1 22 7.500C22 11 19 15 12 21Z" fill="${c}"/></svg>`,
 bolt:c=>`<svg viewBox="0 0 24 24"><path d="M13.500 2L5 13.500H11L10 22L19 10H13Z" fill="${c}"/></svg>`,
 eye:c=>`<svg viewBox="0 0 24 24"><path d="M1.500 12C5 5.500 19 5.500 22.500 12 19 18.500 5 18.500 1.500 12Z" fill="${c}"/><circle cx="12" cy="12" r="3.800" fill="${INK}"/></svg>`,
 moon:c=>`<svg viewBox="0 0 24 24"><path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500Z" fill="${c}"/></svg>`,
 dumbbell:c=>`<svg viewBox="0 0 24 24"><path d="M2 9h2v6H2zM4 7h3v10H4zM7 11h10v2H7zM17 7h3v10h-3zM20 9h2v6h-2z" fill="${c}"/></svg>`,
 target:c=>`<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${c}"/><path d="M7 12.500l3.200 3.200L17 9" stroke="${INK}" fill="none" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
 wallet:c=>`<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="14" rx="3" fill="${c}"/><rect x="14" y="11" width="8" height="5" rx="2" fill="${INK}"/><circle cx="17.500" cy="13.500" r="1.200" fill="${c}"/></svg>`,
 people:c=>`<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.500" fill="${c}"/><path d="M2 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500z" fill="${c}"/><circle cx="17" cy="9" r="2.800" fill="${c}" opacity=".75"/><path d="M16 14c4 0 6 2 6 5h-5c0-2-.5-3.500-1-5z" fill="${c}" opacity=".75"/></svg>`
};
const RAIL={
 character:'<circle cx="12" cy="7" r="4.5"/><path d="M3 21v-2c0-4 4-6 9-6s9 2 9 6v2z"/>',
 map:'<path d="M12 2L21 22 12 17 3 22Z"/>',
 brief:'<path d="M3 5L11 7.500V21L3 18ZM13 7.500L21 5V18L13 21Z"/>',
 cash:'<path fill-rule="evenodd" d="M8 3H16L14 7C19 9 21 14 20 18 19 21 5 21 4 18 3 14 5 9 10 7ZM12 11.500m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z"/>',
 health:'<path d="M12 21C5 15.500 2.500 12.500 2.500 8.800A4.800 4.800 0 0 1 12 6.600 4.800 4.800 0 0 1 21.500 8.800C21.500 12.500 19 15.500 12 21Z"/>',
 stats:'<path d="M2 9h2v6H2zM4 7h3v10H4zM7 11h10v2H7zM17 7h3v10h-3zM20 9h2v6h-2z"/>'
};
const RAIL_DM={get brief(){return DATA.overdueTasks>0},cash:1,get health(){return !hNums(hRollover(HS,day0()),day0()).met}};
function ring(frac,color,icon){
  return `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="${INK}"/><circle cx="32" cy="32" r="24" fill="none" stroke="${INK2}" stroke-width="7"/>
  <circle cx="32" cy="32" r="24" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="${Math.max(2,Math.min(100,frac*100))} 100" transform="rotate(-90 32 32)" style="filter:drop-shadow(0 0 3px ${color})"/>
  <g transform="translate(32 32)" style="filter:drop-shadow(0 0 3px ${color})">${icon}</g></svg>`;
}
const WALLET=`<rect x="-12" y="-8" width="24" height="17" rx="4" fill="#7CF29A"/><rect x="2" y="-2" width="10" height="7" rx="2" fill="${INK}"/><circle cx="6.500" cy="1.500" r="1.600" fill="#7CF29A"/><rect x="-12" y="-8" width="24" height="3" rx="1.500" fill="#b6ffc9"/>`;
const COINS=[8,1,-6].map(y=>`<path d="M-11 ${y}v4a11 4 0 0 0 22 0v-4" fill="${INK}" stroke="#B9AEF8" stroke-width="2"/><ellipse cy="${y}" rx="11" ry="4" fill="#9B8CF0" stroke="#B9AEF8" stroke-width="1.500"/>`).join("");
/* money: net worth (left ring) + weekly budget left (right ring); MONEY=null keeps the placeholder numbers */
let MONEY=null;
const clamp01=x=>Math.max(0,Math.min(1,x)),mcash=n=>(n<0?"-":"")+cash(Math.abs(Math.round(n)));
const bLeft=()=>MONEY.weekLeft,bFrac=()=>MONEY.weekBudget>0?clamp01(MONEY.weekLeft/MONEY.weekBudget):0;
const ringCash=()=>MONEY?ring(bFrac(),"#7CF29A",WALLET):ring(DATA.cash/DATA.cashGoal,"#7CF29A",WALLET);
const ringSave=()=>MONEY?ring(clamp01(MONEY.netWorth/MONEY.netWorthGoal),"#B08CFF",COINS):ring(DATA.savings/DATA.savingsGoal,"#B08CFF",COINS);
function ago(iso){const m=Math.max(0,Math.round((Date.now()-new Date(iso))/6e4));return !iso?"":m<2?"just now":m<60?m+" min ago":m<2880?Math.round(m/60)+" hr ago":Math.round(m/1440)+" days ago"}
function moneyTx(){const upd=MONEY.updated?`<div class="tx mut"><span>Updated ${ago(MONEY.updated)}</span></div>`:"";
  if(!MONEY.transactions.length)return `<div class="tx"><span class="mut">No transactions this week</span></div>`+upd;
  return [...MONEY.transactions].sort((a,b)=>b.date.localeCompare(a.date)).map(t=>`<div class="tx"><span>${t.label}</span><span class="${t.amount>0?"pos":""}">${t.amount>0?"+":t.amount<0?"-":""}${cash(Math.abs(t.amount))}</span></div>`).join("")+upd}
function star(on){return `<svg viewBox="0 0 24 24" class="${on?"f":""}"><path d="M12 2l2.900 6.500 7.100.7-5.300 4.800 1.500 7L12 17.300 5.800 21l1.500-7L2 9.200l7.100-.7z" fill="${on?"#F08FB8":"rgba(255,255,255,.3)"}" stroke="${on?"#fff":"rgba(255,255,255,.8)"}" stroke-width="1.600" stroke-linejoin="round"/></svg>`}
const PAL3=[["#E8A9C4","#8c6577"],["#8FE8D2","#4f8478"],["#9B8CF0","#5c5580"]];
function bar(w,frac,col,dark,mid){return `<div class="bar ${mid===4?"seg4":mid?"mid":""} ${w==="fl"?"fl":""}" style="${w==="fl"?"":`width:${w}px;`}background:${dark}"><i style="width:${frac*100}%;background:${col}"></i></div>`}
function barRow(icon,[col,dark],frac,o={}){
  return `<div class="row ${o.label?"st":""}"><div class="badge ${o.sm?"sm":""}">${IC[icon](col)}</div>${o.lv?`<span class="lv">${o.lv}</span>`:""}${o.label?`<span class="n">${o.label}</span>`:""}${bar(o.w||"fl",frac,col,dark,o.mid)}${o.pct?`<span class="p">${o.pct}</span>`:""}</div>`;
}
const BTN_ARROW='<svg viewBox="0 0 24 24"><path d="M12 2L21 22 12 17 3 22Z"/></svg>';
const BTN_CAR=CAR_SVG(26,16);
const BTN_PLANE='<svg viewBox="-12 -13 24 26"><path d="M0-12 L2.2-2.6 L10.5-.6 L10.5 1.2 L2.2 2 L1.3 11 L-1.3 11 L-2.2 2 L-10.5 1.2 L-10.5-.6 L-2.2-2.6 Z"></path></svg>';

/* ---- health: hand-logged workouts; state lives in /api/health (or localStorage on the static copy). Pure rules are in lib.js ---- */
const HKEY="lifehud.health",day0=()=>hZone(Date.now()).day; // health, streaks and "sent today" stay on the Boise calendar
let HS=hNew(day0());
function hSaveLocal(){try{store.setItem(HKEY,JSON.stringify(HS))}catch(e){}}
function hSeen(){const k="lifehud.hlv",o=+store.getItem(k)||0;if(o&&o!==HS.level)toast(HS.level>o?"LEVEL UP: "+HS.level:"LEVEL DOWN: "+HS.level);try{store.setItem(k,String(HS.level))}catch(e){}}
async function loadHealth(){const t=day0();
  try{if(API){await flushQueue();const r=await fetch("api/health?day="+t,{cache:"no-store",credentials:"include"});if(!r.ok)throw 0;HS=hRollover(await r.json(),t);snapSave(store,{at:Date.now(),health:HS});clearDataOffline()}
  else{let o=null;try{o=JSON.parse(store.getItem(HKEY))}catch(e){}HS=hRollover(o,t);hSaveLocal()}}catch(e){const s=snapLoad(store);if(s&&s.health)HS=hRollover(s.health,t);else{let o=null;try{o=JSON.parse(store.getItem(HKEY))}catch(err){}HS=hRollover(o||hNew(t),t)}if(API)markOffline();hSeen();renderUI();return}
  hSeen();renderUI()}
const loadCar=pullCar;
function hAct(action,type){const t=day0(),prev=HS,nx=(action==="log"?hLog:hUndo)(hRollover(HS,t),type,t);if(!nx)return;HS=nx;renderUI();
  if(!API)return hSaveLocal();
  const op=qId();
  sendWrite({id:op,kind:"health",body:{action,type,day:t,op}}).then(s=>{if(s==="queued")snapSave(store,{health:HS})}).catch(()=>{HS=prev;renderUI();toast("Could not save")})}
/* glow cards: ring gauge left, condensed title + one light line right; colour via --c */
function gcard(col,frac,center,title,sub,o={}){
  return `<div class="gc${o.sm?" sm":""}${o.on?" on":""}${o.tap?" tap":""}" style="--c:${col}" ${o.attr||""}${o.tap?' role="button" tabindex="0"':""}><span class="gr"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="17" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="6"/><circle cx="22" cy="22" r="17" fill="none" stroke="${col}" stroke-width="6" stroke-linecap="round" pathLength="100" stroke-dasharray="${Math.max(0,Math.min(100,frac*100))} 100" transform="rotate(-90 22 22)"/></svg><i>${center}</i></span><span class="gt"><b>${title}</b><em>${sub}</em></span>${o.extra||""}</div>`}
const GI=(k,c="#fff")=>IC[k](c);
const td2=ty=>HS.log.some(e=>e.type===ty&&e.day===day0());
const hAll=()=>{const t=day0(),s=hRollover(HS,t),d=new Date();return{n:hNums(s,t),f:hFocus(s,t,String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"))}};
function healthBlock(){const t=day0(),s=hRollover(HS,t),n=hNums(s,t),td=ty=>HS.log.some(e=>e.type===ty&&e.day===t),
  und=ty=>td(ty)?`<button class="gu" data-u="${ty}">Undo</button>`:"",
  SV={protein:'<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 3C8 9 6 12 6 15a6 6 0 0 0 12 0c0-3-2-6-6-12z"/></svg>',creatine:'<svg viewBox="0 0 24 24"><path fill="#fff" d="M9 3h6v2l-1 .5V10l5 8a2 2 0 0 1-1.700 3H6.700A2 2 0 0 1 5 18l5-8V5.500L9 5z"/></svg>'},
  stk=td("creatine"),vac=hVac(s,t),P="Paused, vacation",sp=vac||n.paused||!n.strengthNeed,cp=vac||n.paused||!n.cardioNeed,
  sm=(ty,lab,col)=>gcard(col,td(ty)?1:0,SV[ty],lab,td(ty)?"Logged today":"Tap to log today",{sm:1,tap:1,on:td(ty),attr:`data-h="${ty}"`});
  return `<div class="gl">`+gcard("#FF6FB5",n.healthPct,`<u>${HS.level}</u>`,"LEVEL "+HS.level,n.paused?P:n.met?"Goal met, level up Sunday night":n.toGo+" to go, "+n.daysLeft+(n.daysLeft===1?" day":" days")+" left")
  +gcard("#C86BFF",Math.min(1,n.strength/(n.strengthNeed||3)),GI("dumbbell"),"STRENGTH",sp?P:n.strength>=n.strengthNeed?"Done for the week":n.strength+" of "+n.strengthNeed+" this week",{tap:1,on:!sp&&n.strength>=n.strengthNeed,attr:'data-s="strength"',extra:und("strength")})
  +gcard("#4FD8F0",n.cardioNeed?Math.min(1,n.cardio/n.cardioNeed):0,GI("heart"),"CARDIO",cp?P:n.cardio>=n.cardioNeed?"Done for the week":"0 of "+n.cardioNeed+" this week",{tap:1,on:!cp&&n.cardio>=n.cardioNeed,attr:'data-s="cardio"',extra:und("cardio")})
  +gcard("#8FE8D2",stk?1:0,SV.creatine,"MORNING STACK",stk?"Logged today":vac?P:"5 g creatine",{tap:1,on:stk,attr:'data-st="1"'})
  +`</div>`+(hHealthLine(s,t)?`<div class="hline">${hHealthLine(s,t).split(" · ").map(p=>`<span>${esc(p)}</span>`).join(" · ")}</div>`:"")}
/* ---- mission card (anchored to the mission's pin) ---- */
let cardMk=null,cardEl=null,cardWired=false;
function tyIcon(type,round){const T=TYPES[type]||TYPES.Other,g=(GLYPH[T.icon]||GLYPH.dot).replace(/\$\{C\}/g,round?T.color:"#1b1722");
  return `<svg viewBox="-10 -10 20 20">${round?`<circle r="10" fill="${T.color}"/>`:""}<g transform="scale(${round?.7:.95})" fill="${round?INK2:T.color}">${g}</g></svg>`}
/* category look: one colour + one small glyph per category (shown on a round badge, same style as the place badges) */
const CATS_UI={work:["#A6EBD9",'<path d="M-3-7h6L2-4h-4zM-2.500-3h5C6 0 7 3 7 5.500Q7 7.500 5 7.500h-10Q-7 7.500-7 5.500C-7 3-6 0-2.500-3Z"/>'],
 school:["#9B8CF0",GLYPH.cap],health:["#F08FB8",'<path d="M0 6.500C-8 1-7-5 -3.500-5 -1.500-5 0-3.500 0-3.500S1.500-5 3.500-5C7-5 8 1 0 6.500Z"/>'],home:["#F2B3CC",GLYPH.home],
 money:["#7CF29A",[8,1,-6].map(y=>`<ellipse cy="${y}" rx="6" ry="2.300"/>`).join("")],social:["#8FE8D2",'<circle cx="-3" cy="-3" r="2.600"/><circle cx="3.500" cy="-2.500" r="2.200"/><path d="M-7.500 6.500Q-7.500 0-3-.2 1.500 0 1.500 6.500ZM2 6.500Q2 1.500 4-.4 7.500 0 7.500 6.500Z"/>'],other:["#C9C3D6",GLYPH.dot]};
const catIcon=m=>{const[col,g]=CATS_UI[missionCat(m)];return `<svg viewBox="-10 -10 20 20"><circle r="10" fill="${col}"/><g transform="scale(.7)" fill="${INK2}" stroke="none">${g.replace(/\$\{C\}/g,col)}</g></svg>`};
const ckb=(x,i)=>`<b class="ck${x.done?" on":""}" data-k="${i}" role="button" aria-label="${x.done?"undo done":"mark done"}"></b>`;
/* Send to the owning bot. "Sent today" lives on this device (lifehud.sent) so the missions feed stays unchanged. */
const SENTK="lifehud.sent";
function sentDay(key){try{const o=JSON.parse(store.getItem(SENTK)||"{}");return o&&typeof o[key]==="string"?o[key]:""}catch(e){return""}}
function rememberSent(key,day){try{const o=JSON.parse(store.getItem(SENTK)||"{}");const n=o&&typeof o==="object"?o:{};if(day)n[key]=day;else delete n[key];store.setItem(SENTK,JSON.stringify(n))}catch(e){}}
function sendRow(m,i){if(!m||m.done||!m.canSend||!m.agent)return"";const name=m.agent.name;
  if(sentDay(m.key)===day0())return`<span class="snd"><span class="sent">Sent to ${name}</span><button type="button" class="rs" data-rs="${i}">Resend</button></span>`;
  return`<button type="button" class="sa" data-sa="${i}">Send to ${name}</button>`}
function wireSend(root){if(!root)return;root.querySelectorAll(".sa").forEach(e=>e.onclick=ev=>{ev.stopPropagation();sendToAgent(+e.dataset.sa,false)});
  root.querySelectorAll(".rs").forEach(e=>e.onclick=ev=>{ev.stopPropagation();sendToAgent(+e.dataset.rs,true)})}
function sendToAgent(i,resend){const m=DATA.missions[i];if(!m||m.done||!m.canSend||!m.agent)return;if(sentDay(m.key)===day0()&&!resend)return;
  const was=sentDay(m.key),op=qId();rememberSent(m.key,day0());if(cardEl&&!cardEl.querySelector(".lst"))showCard(i);if(!API)return;
  sendWrite({id:op,kind:"dispatch",body:{key:m.key,resend:!!resend,op}}).catch(()=>{rememberSent(m.key,was);if(cardEl&&!cardEl.querySelector(".lst"))showCard(i);toast("Could not send")})}
/* mark done: optimistic, saved via POST api/done (static copy without /api: session-only); reverts + toast on failure */
function setDone(i,v){const m=DATA.missions[i];if(!m||m.done===v)return;const was=[m.done,m.overdue,DATA.overdueTasks];
  if(v){m._od=m.overdue;m.done=true;m.overdue=false}else{m.done=false;m.overdue=!!m._od}
  DATA.overdueTasks=DATA.missions.filter(x=>x.overdue&&!x.done).length;
  const lst=cardEl&&cardEl.querySelector(".lst");if(lst)hideCard();else if(cardEl)showCard(i);
  renderUI();if(bigMap)updateRoute();
  if(API)sendWrite({id:qId(),kind:"done",body:{key:m.key,done:v}})
    .catch(()=>{[m.done,m.overdue,DATA.overdueTasks]=was;if(cardEl&&!lst)showCard(i);renderUI();toast("Could not save")})}
/* ---- stat detail card: every number shown comes from the same lib result the percent comes from ---- */
let statSel=null;const hhmm=()=>hZone(Date.now()).time; // routine clocks (wake by 06:45) are Boise, not the phone's zone
const stam=()=>hStamina(hRollover(HS,day0()),day0(),DATA.missions.filter(m=>m.done).length);
const dl=d=>(d<0?"-":"+")+hR1(Math.abs(d))+"%";
function statInfo(n){const s=hRollover(HS,day0()),t=day0();
  if(n==="Stamina"){const x=stam();return{frac:x.pct/100,rows:x.parts.map((p,i)=>[p.label,i?dl(p.delta):""]),hint:"Refills overnight"}}
  if(n==="Focus"){const x=hFocusParts(s,t,hhmm());return{frac:x.pct,rows:[["Last 7 days: "+x.hit+" of "+x.tot+" routine checks hit",""]].concat(x.parts.map(p=>[p.label,p.tot?p.hit+" of "+p.tot+(p.pending?", today pending":""):p.pending?"today pending":"none scheduled"])),hint:"Wake, Gym, Morning Stack and Bed over 7 days"}}
  if(n==="Strength"||n==="Recovery"){const x=(n==="Strength"?hStrengthParts:hRecoveryParts)(s,t);return{frac:x.pct,rows:x.parts.map(p=>[p.label,dl(p.delta)]),hint:n==="Strength"?"Resets every Monday":"Rolling 7 days"}}
  return{frac:bFrac(),rows:[[bLeft()<0?mcash(-bLeft())+" over "+cash(MONEY.weekBudget)+" this week":mcash(bLeft())+" left of "+cash(MONEY.weekBudget)+" this week",""]].concat(MONEY.updated?[["Updated "+ago(MONEY.updated),""]]:[]),hint:""}}
const STATS_UI=()=>[["Stamina","bolt"],["Focus","eye"],["Strength","dumbbell"],["Recovery","heart"]].concat(MONEY?[["Cash Flow","wallet"]]:[]);
function statCard(){const e=STATS_UI().find(x=>x[0]===statSel);if(!e)return"";const i=statInfo(statSel);
  return `<div id="sdet" class="mcard"><div class="mh"><i class="mt">${GI(e[1])}</i><h3>${statSel}</h3></div><div class="sbig">${pct(i.frac)}</div>`+i.rows.map(([a,b])=>`<div class="sr"><span>${a}</span>${b?`<b class="${b[0]==="-"?"n":""}">${b}</b>`:""}</div>`).join("")+(i.hint?`<span class="k">${i.hint}</span>`:"")+`</div>`}
function hideCard(){statSel=null;const sd=$("#sdet");if(sd)sd.remove();document.querySelectorAll(".gc.sel").forEach(e=>e.classList.remove("sel"));if(cardMk)cardMk.remove();if(cardEl)cardEl.remove();cardMk=cardEl=null}
/* location card: name, description, distance, then its open missions as compact rows */
function showLoc(g){
  hideCard();if(!bigMap)return;const ed=!!g.pin,d=ed?(g.pin.desc||""):g.ms.length?DATA.missions[g.ms[0]].note:"",mi=haversineMi(DATA.player,g),dist=mi<0.2?Math.round(mi*5280/50)*50+" ft":mi.toFixed(1)+" mi";
  mountCard(`<div class="mcard lst loc"><div class="mh"><i class="mt">${tyIcon(g.type)}</i><h3>${esc(g.name)}</h3></div><p class="ld${d?"":" nod"}">${d?esc(d):(ed?"Hold to add a description":"")}</p><span class="k">${dist} AWAY</span>`+
    (g.ms.length?`<div class="mlist">`+g.ms.map(i=>{const x=DATA.missions[i];return `<div class="m" data-i="${i}"><i class="ti">${catIcon(x)}</i><span class="nm">${x.title}</span>${ckb(x,i)}</div>`}).join("")+`</div>`:"")+`</div>`,g,false);
  cardEl.classList.add("locp");
  cardEl.querySelectorAll(".m").forEach(e=>e.onclick=ev=>{ev.stopPropagation();showCard(+e.dataset.i)});
  cardEl.querySelectorAll(".ck").forEach(e=>e.onclick=ev=>{ev.stopPropagation();setDone(+e.dataset.k,true)});
}
function showList(g){
  hideCard();if(!bigMap)return;
  mountCard(`<div class="mcard lst"><h3>${esc(g.name)}</h3><div class="mlist">`+g.ms.map(i=>{const x=DATA.missions[i];return `<div class="m ${i===selM&&selSet?"sel":""}" data-i="${i}"><i class="ti">${catIcon(x)}</i><span class="nm">${x.title}</span>${ckb(x,i)}</div>`}).join("")+`</div></div>`,g,false);
  cardEl.querySelectorAll(".m").forEach(e=>e.onclick=ev=>{ev.stopPropagation();showCard(+e.dataset.i)});
  cardEl.querySelectorAll(".ck").forEach(e=>e.onclick=ev=>{ev.stopPropagation();setDone(+e.dataset.k,true)});
}
function showCard(i){
  hideCard();const m=DATA.missions[i];if(!m||!bigMap)return;selM=i;selSet=true;if(carRoute){carRoute=false;updateRoute()}
  mountCard(`<div class="mcard"><div class="mh"><i class="mt">${catIcon(m)}</i><h3>${m.title}</h3></div><p>${m.note}</p><span class="k">DUE ${m.due}${m.overdue?" / OVERDUE":""}${m.done?" / DONE":""}</span>${sendRow(m,i)}<div class="mdw"><button class="md${m.done?" und":""}">${m.done?"UNDO":"MARK DONE"}</button></div></div>`,locOf(i),true);
  cardEl.querySelector(".md").onclick=ev=>{ev.stopPropagation();setDone(i,!m.done)};
  wireSend(cardEl);
  renderUI();
}
function mountCard(html,p,fit){
  let d="";if(p){const mi=haversineMi(DATA.player,p);d=mi<0.2?Math.round(mi*5280/50)*50+" ft":mi.toFixed(1)+" mi"}
  const el=document.createElement("div");el.className="mpin";
  el.innerHTML=html+(d?`<div class="mdist">${d}</div>`:"");
  if(p){cardMk=new maplibregl.Marker({element:el,anchor:"center"}).setLngLat([p.lon,p.lat]).addTo(bigMap);if(fit){userMoved=true;later(()=>fitPts([[p.lon,p.lat]],{animate:1}))}}
  else{el.classList.add("dock");el.firstChild.style.width=Math.min(250,mapwrap.clientWidth-16)+"px";scr.appendChild(el)}
  cardEl=el;if(!cardWired){cardWired=true;["move","resize"].forEach(t=>bigMap.on(t,layoutCard))}
  layoutCard();
}
function layoutCard(){
  if(!cardEl||!cardMk)return;const c=cardEl.querySelector(".mcard"),W=mapwrap.clientWidth,H=mapwrap.clientHeight,pt=bigMap.project(cardMk.getLngLat());
  c.style.width=Math.min(250,W-16)+"px";c.style.maxHeight=Math.floor(H*.5)+"px";
  const w=c.offsetWidth,h=c.offsetHeight,
   av=["#cluster","#rail","#btns","#pill","#stars","#loc"].map(s=>$(s)).filter(e=>e&&e.offsetWidth).map(e=>[e.offsetLeft,e.offsetTop,e.offsetLeft+e.offsetWidth,e.offsetTop+e.offsetHeight]),
   pin=[pt.x-16,pt.y-40,pt.x+16,pt.y+22],hit=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1],
   cl=(x,y)=>[Math.min(Math.max(x,8),W-8-w),Math.min(Math.max(y,8),H-8-h)];
  let best=[(W-w)/2,H-h-72];   // fallback: docked bottom-centre
  for(const [x,y] of [[pt.x+22,pt.y-h/2-18],[pt.x-22-w,pt.y-h/2-18],[pt.x-w/2,pt.y+26],[pt.x-w/2,pt.y-48-h]]){
    const [cx,cy]=cl(x,y),r=[cx,cy,cx+w,cy+h];if(!av.some(a=>hit(a,r))&&!hit(pin,r)){best=[cx,cy];break}}
  c.style.left=(best[0]-pt.x)+"px";c.style.top=(best[1]-pt.y)+"px";
}
/* ================= UI ================= */
function panelBody(){
  if(tab==="brief"){
    const secs=CATS.map(c=>({c,ix:DATA.missions.map((x,i)=>i).filter(i=>missionCat(DATA.missions[i])===c)})).filter(s=>s.ix.length),row=i=>{const x=DATA.missions[i];return `<div class="m ${x.done?"done":""} ${i===selM?"sel":""}" data-i="${i}"><i class="ti">${catIcon(x)}</i><span class="nm">${x.title}</span>${x.overdue?`<span class="du">${x.due}</span><b class="od"></b>`:""}${ckb(x,i)}</div>`};
    return `<div class="mlist">`+secs.map(s=>`<h4 class="sh">${s.c.toUpperCase()}</h4>`+[...s.ix.filter(i=>!DATA.missions[i].done),...s.ix.filter(i=>DATA.missions[i].done)].map(row).join("")).join("")+`</div>`}
  if(tab==="health")return healthBlock();
  if(tab==="stats"){const pal=["#E8A9C4","#8FE8D2","#9B8CF0"];return `<div class="gl">`+STATS_UI().map(([n,ic],k)=>gcard(pal[k%3],statInfo(n).frac,GI(ic),n.toUpperCase(),pct(statInfo(n).frac),{sm:1,tap:1,attr:`data-stat="${n}"`})).join("")+`</div>`}
  if(MONEY)return `<div class="big"><div class="bigr">${ringSave()}NET WORTH<b>${mcash(MONEY.netWorth)}</b>of ${cash(MONEY.netWorthGoal)} goal</div><div class="bigr">${ringCash()}WEEKLY BUDGET<b${bLeft()<0?' class="neg"':""}>${bLeft()<0?mcash(-bLeft())+" over":mcash(bLeft())+" left"}</b>of ${cash(MONEY.weekBudget)}</div></div>`+moneyTx();
  return `<div class="big"><div class="bigr">${ringSave()}SAVINGS<b>${cash(DATA.savings)}</b>of ${cash(DATA.savingsGoal)}</div><div class="bigr">${ringCash()}CASH<b>${cash(DATA.cash)}</b>of ${cash(DATA.cashGoal)} goal</div></div>`+
  DATA.transactions.map(([a,b])=>`<div class="tx"><span>${a}</span><span class="${b[0]==="+"?"pos":""}">${b}</span></div>`).join("");
}
let characterView;
function selectTab(next){
  hideCard();tab=next;renderUI();
  $("#rail .on")?.focus({preventScroll:true});
}
function syncCharacter(){
  const visible=tab==="character"&&!locked&&API!==null;
  mapwrap.inert=tab==="character";
  if(!visible){characterView?.abort();characterView=null;return}
  if(characterView){characterView.update?.();return}
  const controller=characterView=new AbortController();
  const host=document.createElement("div");
  host.id="character";host.textContent="Loading character…";scr.appendChild(host);
  controller.signal.addEventListener("abort",()=>host.remove(),{once:true});
  import("./character.js").then(({mountCharacter})=>{
    if(controller.signal.aborted)return;
    controller.update=mountCharacter(host,{
      signal:controller.signal,
      day:day0, api:()=>API,
      training:()=>hNums(hRollover(HS,day0()),day0()),
      openHealth:()=>selectTab("health"), exit:()=>selectTab("map"),
      onWear:()=>sam&&sam.refreshPortrait(),
      onLock:()=>showLock(true)
    });
  }).catch(()=>{
    if(controller.signal.aborted)return;
    host.innerHTML='<button type="button">Reload character</button>';
    host.firstChild.onclick=()=>location.reload();
  });
}
const TITLES={character:"Character",brief:"MISSIONS",cash:"CASH",health:"HEALTH",stats:"STATS"};
function renderUI(){
  if(bigMap&&mSig()!==lastSig)buildMarkers();
  const m=curM(),t=targetPin(),mi=t?haversineMi(DATA.player,t).toFixed(1):"0.0";
  const title=m.hl?m.title.replace(m.hl,`<b>${m.hl}</b>`):m.title;
  let stars="";for(let i=0;i<5;i++)stars+=star(i<DATA.overdueTasks);
  const rail=TABS.map(k=>`<button class="ri ${k===tab?"on":""}" data-t="${k}" title="${k}" aria-label="${k==="brief"?"Missions":k[0].toUpperCase()+k.slice(1)}" ${k===tab?'aria-current="page"':""}><svg viewBox="0 0 24 24" aria-hidden="true">${RAIL[k]}</svg>${RAIL_DM[k]&&k!==tab?'<span class="dm"></span>':""}</button>`).join("");
  let ui=$("#ui");if(!ui){ui=document.createElement("div");ui.id="ui";scr.appendChild(ui)}
  ui.dataset.t=tab;
  ui.innerHTML=`<nav id="rail" aria-label="Game">${rail}</nav>
   <div id="pill" class="glass">${title} before ${m.due}<span class="mi">${curRoute&&t&&lastR&&lastR.tid===t.id?esc(routeText(curRoute,t.name)):(t?"~"+mi+" mi to "+esc(t.name):(m&&m.done?"Done":""))}</span></div>
   <div id="stars"><div class="sr">${stars}</div>${DATA.overdueTasks?'<div class="sl">OVERDUE</div>':""}</div>
   <div id="cluster">${barRow("heart",PAL3[0],hNums(hRollover(HS,day0()),day0()).healthPct,{w:70,mid:4,lv:"LV "+HS.level})}${barRow("bolt",PAL3[1],stam().pct/100,{w:110})}${barRow("eye",PAL3[2],hAll().f.focusPct,{w:84})}
    <div class="rings"><div class="rg">${ringSave()}<span>${MONEY?mcash(MONEY.netWorth):cash(DATA.savings)}</span></div><div class="rg">${ringCash()}<span${MONEY&&bLeft()<0?' class="neg"':""}>${MONEY?mcash(bLeft()):cash(DATA.cash)}</span></div></div></div>
   <div id="loc"><div class="nb">N</div><div><div class="s">${nearestCityStatic(DATA.player.lat,DATA.player.lon)?"Treasure Valley":""}</div><div class="a">${esc(nearestCityStatic(DATA.player.lat,DATA.player.lon))}</div><div class="t">${DATA.weekday} ${DATA.time}</div></div></div>
   <div id="btns"><button id="plane" aria-label="plane view" aria-pressed="false">${BTN_PLANE}</button><button id="recentre" aria-label="recentre">${BTN_ARROW}</button><button id="park" aria-label="find my car">${BTN_CAR}</button></div>
   ${tab==="map"||tab==="character"?"":`<div id="panel" class="glass"><div class="ph"><h2>${TITLES[tab]}</h2></div><div class="pb">${panelBody()}</div></div>`}${tab==="stats"&&statSel?statCard():""}`;
  ui.querySelectorAll("[data-stat]").forEach(e=>{e.classList.toggle("sel",e.dataset.stat===statSel)});
  ui.querySelectorAll("[data-stat]").forEach(e=>e.onclick=()=>{statSel=statSel===e.dataset.stat?null:e.dataset.stat;renderUI()});
  ui.querySelectorAll(".ri").forEach(e=>e.onclick=()=>selectTab(e.dataset.t));
  ui.querySelectorAll(".m").forEach(e=>e.onclick=()=>{tab="map";renderUI();showCard(+e.dataset.i)});
  ui.querySelectorAll("[data-h]").forEach(e=>e.onclick=()=>hAct(e.classList.contains("on")?"undo":"log",e.dataset.h));
  ui.querySelectorAll("[data-u]").forEach(e=>e.onclick=ev=>{ev.stopPropagation();hAct("undo",e.dataset.u)});
  ui.querySelectorAll("[data-st]").forEach(e=>e.onclick=()=>hAct(td2("creatine")?"undo":"log","creatine"));
  ui.querySelectorAll("[data-s]").forEach(e=>e.onclick=()=>hAct("log",e.dataset.s));
  ui.querySelectorAll(".ck").forEach(e=>e.onclick=ev=>{ev.stopPropagation();const m=DATA.missions[+e.dataset.k];setDone(+e.dataset.k,!m.done)});
  $("#pill").onclick=()=>{hideCard();tab="map";renderUI();showCard(DATA.missions.indexOf(curM()))};
  ui.querySelector(".rings").onclick=()=>{hideCard();tab="cash";renderUI()};
  $("#recentre").onclick=()=>{userMoved=false;fitPts(curRoute?curRoute.coords:[[DATA.player.lon,DATA.player.lat]],{animate:1})};
  $("#park").onclick=findCar;
  $("#plane").onclick=()=>{planeManual=worldOn()?"off":"on";syncPlane()};
  syncCharacter();layoutUI();updateRoute();updateLoc();layoutCard();syncPlane();
}
function layoutUI(){
  const ui=$("#ui"),cl=$("#cluster"),pl=$("#pill"),st=$("#stars"),pn=$("#panel");
  st.style.top=(pl.offsetTop+pl.offsetHeight+6)+"px";
  if(pn)pn.style.setProperty("--ptop",Math.max(cl.offsetTop+cl.offsetHeight,st.offsetTop+st.offsetHeight,$("#rail").offsetTop+$("#rail").offsetHeight)+8+"px");
}
/* ================= frame / layout ================= */
function fitFrame(){
  if(isReal())return;
  const s=SIZES[mode],st=$("#stage"),W=rot?s.h:s.w,H=rot?s.w:s.h;
  frame.style.transform=`translateX(-50%) scale(${Math.min(1,(innerWidth-20)/(W+12),(st.clientHeight-4)/(H+12))})`;
}
function render(){
  const real=isReal();
  document.documentElement.classList.toggle("real",real);{const tc=document.querySelector('meta[name="theme-color"]');if(tc)tc.content=real?"#B4BCC6":"#000000"}
  if(real)mode=shortSide()<CLOSED_BELOW?"closed":"open";
  const s=SIZES[mode],land=isLand();
  if(real){frame.style.width=frame.style.height=""}else{frame.style.width=(land?s.h:s.w)+12+"px";frame.style.height=(land?s.w:s.h)+12+"px"}
  frame.className=mode+(land?" land":"");
  document.querySelectorAll("#toggle button[data-m]").forEach(b=>b.classList.toggle("on",b.dataset.m===mode));
  $("#rot").classList.toggle("on",land);
  fitFrame();renderUI();
  if(bigMap)scheduleFit();
}
$("#rot").onclick=()=>{rot=!rot;try{store.setItem("lifehud.rot",rot?"1":"0")}catch(e){}userMoved=false;render()};
document.querySelectorAll("#toggle button[data-m]").forEach(b=>b.onclick=()=>{mode=b.dataset.m;try{store.setItem("lifehud.mode",mode)}catch(e){}userMoved=false;render()});
const onSize=()=>{
  if(isReal()){const m=shortSide()<CLOSED_BELOW?"closed":"open";if(m!==mode||frame.classList.contains("land")!==isLand()||!document.documentElement.classList.contains("real")){render();return}}
  else document.documentElement.classList.remove("real");
  fitFrame();layoutUI();if(bigMap)scheduleFit();if(worldOn())drawWorld();
};
/* phones often fire resize before the new size is real (unfolding, rotating): re-check shortly after, and on every related signal */
const onSizeSoon=()=>{onSize();setTimeout(onSize,250);setTimeout(onSize,900)};
addEventListener("resize",onSizeSoon);addEventListener("orientationchange",onSizeSoon);addEventListener("pageshow",onSizeSoon);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){onSizeSoon();setTimeout(onSize,1000)}});
if(window.visualViewport)visualViewport.addEventListener("resize",onSizeSoon);
try{matchMedia("(orientation: landscape)").addEventListener("change",onSizeSoon)}catch(e){}
mapwrap=document.createElement("div");mapwrap.id="mapwrap";scr.prepend(mapwrap);
mountWorld();loadLand();
function loadPlayer(){if(q.has("lat"))return;try{const o=JSON.parse(store.getItem("lifehud.loc")||"null");if(o&&typeof o.lat==="number"&&typeof o.lon==="number"&&Math.abs(o.lat)<=90&&Math.abs(o.lon)<=180)DATA.player={lat:o.lat,lon:o.lon}}catch(e){}}
function savePlayer(p){DATA.player={lat:p.lat,lon:p.lon};try{store.setItem("lifehud.loc",JSON.stringify(DATA.player))}catch(e){}}
loadPlayer();
render();createMap();
/* Missions come from the bot. Two modes:
   - Static-only copy (no /api): reads the public missions.json, exactly as before.
   - Hosted copy (/api present): the private list lives on the server; a passkey lock screen guards it.
   HONEST NOTE: the lock screen only guards the private DATA on the server (GET /api/missions needs a session cookie).
   The static files (this code, the page) are public and contain no private data. */
/* API: null = not checked yet, false = absent, true = present */
/* a setup link may carry the code in the URL fragment (#setup=...): fragments are never sent to the server; strip it right away */
const SETUP=(/[#&]setup=([\w-]+)/.exec(location.hash)||[])[1]||"";if(SETUP)try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}
async function apiPost(path,body){const r=await fetch("api/"+path,{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify(body||{})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"failed");return j}
function showLock(registered){locked=true;syncCharacter();let L=document.getElementById("lock");if(L)L.remove();
  L=document.createElement("div");L.id="lock";L.className="glass";
  L.innerHTML='<h2>GTA:IRL</h2><p id="lockmsg"></p><button id="lockgo" class="lockbtn"></button><input id="lockcode" type="password" autocomplete="off" placeholder="Setup code"><button id="lockset" class="lockbtn alt">Set up this device</button><button id="lockadd" class="locklink">Add another device</button>';
  document.body.appendChild(L);
  const $=id=>L.querySelector("#"+id),msg=t=>{$("lockmsg").textContent=t||""};
  const go=$("lockgo"),code=$("lockcode"),set=$("lockset"),add=$("lockadd");
  go.textContent="Unlock";go.style.display=registered?"":"none";
  const showSetup=v=>{code.style.display=set.style.display=v?"":"none"};showSetup(!registered||!!SETUP);add.style.display=registered&&!SETUP?"":"none";if(SETUP)code.value=SETUP;
  add.onclick=()=>{showSetup(true);add.style.display="none"};
  const done=()=>{L.remove();locked=false;samInit();syncCharacter();loadMissions()};
  const login=async()=>{const o=await apiPost("passkey/login-options");
    const resp=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:o});await apiPost("passkey/login-verify",{response:resp});done()};
  go.onclick=async()=>{msg("");try{await login()}catch(e){msg("Could not unlock")}};
  set.onclick=async()=>{msg("");try{const o=await apiPost("passkey/register-options",{code:code.value});
    const resp=await SimpleWebAuthnBrowser.startRegistration({optionsJSON:o});await apiPost("passkey/register-verify",{response:resp});code.value="";await login()}
    catch(e){msg(/code|locked|closed/.test(e.message)?e.message:"Setup failed")}};
}
const QKEY="lifehud.outbox.v1",qId=()=>(Date.now().toString(36)+Math.random().toString(36).slice(2,8)).replace(/[^A-Za-z0-9_-]/g,"").slice(0,40);
function qRead(){try{return qNorm(JSON.parse(store.getItem(QKEY)||"[]"))}catch(e){return []}}
function qWrite(q){try{store.setItem(QKEY,JSON.stringify(qNorm(q)))}catch(e){}}
function markOffline(){dataOffline=true;const s=snapLoad(store);showOffline(syncLabel(s&&s.at))}
function clearDataOffline(){if(!dataOffline)return;dataOffline=false;const e=$("#offline");if(e)e.style.display="none"}
function pathFor(k){return k==="done"?"api/done":k==="dispatch"?"api/dispatch":"api/health"}
async function postItem(item){const r=await fetch(pathFor(item.kind),{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify(item.body)});
  if(r.ok)return "ok";if(item.kind==="dispatch"&&r.status===409)return "dup";if(r.status===401){showLock(true);return "stop"}if(r.status>=500||r.status===403)return "stop";return "drop"}
async function sendWrite(item){if(typeof navigator!=="undefined"&&navigator.onLine===false){qWrite(qPush(qRead(),item));markOffline();return "queued"}
  try{const code=await postItem(item);if(code==="ok"||code==="dup")return "ok";if(code==="stop"){qWrite(qPush(qRead(),item));markOffline();return "queued"}throw 0}catch(e){if(e===0)throw e;qWrite(qPush(qRead(),item));markOffline();return "queued"}}
let flushing=false;
async function flushQueue(){if(flushing||(typeof navigator!=="undefined"&&navigator.onLine===false))return;flushing=true;try{let n=0;while(n++<40){const q=qRead();if(!q.length)return;const id=q[0].id;let code;try{code=await postItem(q[0])}catch(e){code="stop"}qWrite(qSettle(qRead(),id,code));if(code==="stop"){markOffline();return}}}finally{flushing=false}}
function applySnap(s){if(!s)return;if(Array.isArray(s.missions)){DATA.missions=s.missions;DATA.overdueTasks=s.missions.filter(m=>m.overdue).length}if(s.money)MONEY=s.money;if(s.health)HS=hRollover(s.health,day0());renderUI()}
async function initGate(){if(typeof navigator!=="undefined"&&navigator.onLine===false){const s=snapLoad(store);if(s&&(s.missions||s.money||s.health)){API=true;applySnap(s);markOffline();return}API=false;return loadMissions()}
  try{const r=await fetch("api/session",{cache:"no-store",credentials:"include"});
  const j=r.ok?await r.json():null;if(!j||typeof j.session!=="boolean"){const s=snapLoad(store);if(s&&(s.missions||s.money||s.health)){API=true;applySnap(s);markOffline();return loadMissions()}API=false;return loadMissions()}
  API=true;if(j.session)loadMissions();else showLock(j.registered)}catch(e){const s=snapLoad(store);if(s&&(s.missions||s.money||s.health)){API=true;applySnap(s);markOffline()}else API=false;loadMissions()}}
/* ---- payday banner: queue + one at a time; only opaque hashes are remembered on the device ---- */
const PAYK="lifehud.paid",payQ=[];let paying=false;
function checkPayday(m){if(locked)return;let seen=null;try{seen=JSON.parse(store.getItem(PAYK))}catch(e){}
  const r=newPaydays(m.transactions,Array.isArray(seen)?seen:null);try{store.setItem(PAYK,JSON.stringify(r.seen))}catch(e){}
  if(r.items.length)payQ.push({amount:r.total,label:r.items.length>1?r.items.length+" payments":r.items[0].label});playPay()}
function playPay(){if(paying||locked||!payQ.length)return;const p=payQ.shift(),calm=matchMedia("(prefers-reduced-motion:reduce)").matches,el=document.createElement("div");paying=true;el.id="payday";
  el.innerHTML=`<small>PAYDAY</small><b>${cash(calm?p.amount:0)}</b><span>${p.label}</span>`+(calm?"":Array.from({length:10},(_,i)=>`<i class="pc" style="left:${8+i*9}%;animation-delay:${(i*.11).toFixed(2)}s">${i%2?"$":"+$"}</i>`).join(""));
  scr.appendChild(el);if(!calm)scr.classList.add("paying");
  let done=false;const end=()=>{if(done)return;done=true;el.remove();scr.classList.remove("paying");paying=false;playPay()};el.onclick=end;
  const b=el.querySelector("b"),t0=performance.now(),D=1200;
  if(!calm){const f=t=>{if(done)return;const k=Math.min(1,(t-t0)/D);b.textContent=cash(Math.round(p.amount*(1-(1-k)**3)*100)/100);if(k<1)requestAnimationFrame(f);else scr.classList.remove("paying")};requestAnimationFrame(f)}
  setTimeout(()=>el.classList.add("out"),calm?2600:D+2000);setTimeout(end,calm?3000:D+2400)}
async function loadMoney(){try{const r=await fetch(API?"api/money":"money.json",{cache:"no-store",credentials:"include"});if(!r.ok)throw 0;const m=cleanMoney(await r.json());if(m)checkPayday(m);if(API&&m)snapSave(store,{at:Date.now(),money:m});if(!m||JSON.stringify(m)===JSON.stringify(MONEY))return;MONEY=m;renderUI()}catch(e){const s=API&&snapLoad(store);if(s&&s.money&&!MONEY){MONEY=s.money;renderUI()}if(API)markOffline()}}
async function loadMissions(){if(API===null||locked)return;if(typeof navigator!=="undefined"&&navigator.onLine===false){const s=snapLoad(store);if(s)applySnap(s);if(API)markOffline();return}loadHealth();loadCar();loadMoney();if(API)loadPins().then(askHome);lastLoad=Date.now();try{const r=await fetch(API?"api/missions":"missions.json",{cache:"no-store",credentials:"include"});
  if(API&&r.status===401){showLock(true);return}if(!r.ok)throw 0;const l=cleanMissions(await r.json());if(!l)throw 0;gotNet=true;if(API)snapSave(store,{at:Date.now(),missions:l});clearDataOffline();
  if(JSON.stringify(l)===JSON.stringify(DATA.missions))return;
  DATA.missions=l;DATA.overdueTasks=l.filter(m=>m.overdue).length;selM=Math.min(selM,l.length-1);renderUI();if(bigMap)updateRoute()}catch(e){const s=!gotNet&&snapLoad(store);if(s&&Array.isArray(s.missions)){DATA.missions=s.missions;DATA.overdueTasks=s.missions.filter(m=>m.overdue).length;selM=Math.min(selM,s.missions.length-1);renderUI()}if(API)markOffline()}}
/* poll at most hourly and only while visible; refresh on becoming visible after 10+ minutes */
initGate().then(()=>{if(!locked)samInit();syncCharacter()});setInterval(()=>{if(document.visibilityState==="visible")loadMissions()},3600000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible")return;const t=$("#loc .t");if(t)t.textContent=DATA.weekday+" "+DATA.time;if(Date.now()-lastLoad>600000)loadMissions()});
/* live location. A denied or missing fix keeps the last saved spot, or the Work pin if this phone has never had one. No city is invented. */
function worldOn(){
  if(planeManual==="on")return true;
  if(planeManual==="off")return false;
  if(flight&&flight.air)return true;
  return !!(tileFail&&gotFix&&typeof navigator!=="undefined"&&navigator.onLine===false);
}
function syncPlane(){
  const on=worldOn(),el=$("#world"),b=$("#plane");
  if(el)el.classList.toggle("on",on);
  if(b){b.classList.toggle("on",on);b.setAttribute("aria-pressed",on?"true":"false")}
  if(on)requestAnimationFrame(drawWorld);
}
let drawTries=0;
function drawWorld(){
  const svg=$("#worldsvg");if(!svg)return;
  const w=svg.clientWidth,h=svg.clientHeight;if(w<2||h<2){if(worldOn()&&drawTries++<40)requestAnimationFrame(drawWorld);return}
  drawTries=0;
  const lat=DATA.player.lat,lon=DATA.player.lon,span=flight&&flight.phase==="landing"?flightSpan(flight):360;
  const view={lat,lon,span:span>0?span:360};
  svg.setAttribute("viewBox","0 0 "+w+" "+h);
  const sc=w/view.span,g=$("#landg");if(g)g.setAttribute("transform","translate("+(w/2-(lon+180)*sc)+" "+(h/2-(90-lat)*sc)+") scale("+sc+")");
  const pt=worldProject(lat,lon,w,h,view),pg=$("#planeg");
  if(pg&&pt)pg.setAttribute("transform","translate("+pt.x+" "+pt.y+") rotate("+(flight&&isFinite(flight.heading)?flight.heading:0)+") scale(1.45)");
  const tr=$("#trail");if(!tr)return;let d="",px=null,py=null;
  for(const p of trail){const q=worldProject(p.lat,p.lon,w,h,view);if(!q)continue;
    d+=(px==null||Math.hypot(q.x-px,q.y-py)>w*.45?"M":"L")+q.x.toFixed(1)+","+q.y.toFixed(1);px=q.x;py=q.y}
  tr.setAttribute("d",d);
}
function mountWorld(){
  if($("#world")||!mapwrap)return;
  const ns="http://www.w3.org/2000/svg",el=document.createElement("div");el.id="world";
  const svg=document.createElementNS(ns,"svg");svg.id="worldsvg";svg.setAttribute("aria-hidden","true");
  const g=document.createElementNS(ns,"g");g.id="landg";
  const tr=document.createElementNS(ns,"path");tr.id="trail";
  tr.setAttribute("fill","none");tr.setAttribute("stroke","#F4A9C8");tr.setAttribute("stroke-width","3");
  tr.setAttribute("stroke-linecap","round");tr.setAttribute("stroke-linejoin","round");tr.setAttribute("opacity","0.5");
  const pg=document.createElementNS(ns,"g");pg.id="planeg";
  const icon=document.createElementNS(ns,"path");
  icon.setAttribute("d","M0-14 L2.2-4 L12-1.2 L12 1.6 L2.3 2.6 L1.6 8 L4.2 10.5 L4.2 12.4 L0 10.2 L-4.2 12.4 L-4.2 10.5 L-1.6 8 L-2.3 2.6 L-12 1.6 L-12-1.2 L-2.2-4 Z");
  icon.setAttribute("fill","#1f2430");icon.setAttribute("stroke","#fff");icon.setAttribute("stroke-width","1.5");icon.setAttribute("stroke-linejoin","round");
  pg.appendChild(icon);svg.append(g,tr,pg);el.appendChild(svg);mapwrap.after(el);
}
function loadLand(){
  fetch("world.svg").then(r=>{if(!r.ok)throw 0;return r.text()}).then(t=>{
    const m=/d="([^"]+)"/.exec(t);if(!m)return;const g=$("#landg");if(!g)return;g.replaceChildren();
    const ns="http://www.w3.org/2000/svg";
    for(const dx of [-360,0,360]){const box=document.createElementNS(ns,"svg");
      box.setAttribute("x",String(dx));box.setAttribute("y","0");box.setAttribute("width","360");box.setAttribute("height","180");
      box.setAttribute("viewBox","0 0 360 180");box.setAttribute("overflow","hidden");
      const p=document.createElementNS(ns,"path");
      p.setAttribute("fill","#B4BCC6");p.setAttribute("stroke","#1f2430");p.setAttribute("stroke-width","1.15");
      p.setAttribute("vector-effect","non-scaling-stroke");p.setAttribute("stroke-linejoin","round");p.setAttribute("fill-rule","evenodd");
      p.setAttribute("d",m[1]);box.appendChild(p);g.appendChild(box)}
    if(worldOn())drawWorld();
  }).catch(()=>{});
}
function noteFlight(c,n,ts){
  gotFix=true;const was=!!flight.air,t=typeof ts==="number"&&isFinite(ts)?ts:Date.now();
  flight=flightStep(flight,{lat:n.lat,lon:n.lon,speed:c.speed,altitude:c.altitude,heading:c.heading,t},t);
  if(flight.air!==was){planeManual=null;if(!flight.air)trail.length=0}
  if(flight.air){const last=trail[trail.length-1];if(!last||haversineMi(last,n)>=.1){trail.push({lat:n.lat,lon:n.lon});if(trail.length>48)trail.shift()}}
  const show=worldOn(),el=$("#world");if(show||(el&&el.classList.contains("on")))syncPlane();
  return was&&!flight.air;
}
function onPos(p){
  const c=p&&p.coords;if(!c)return;
  const n={lat:+c.latitude,lon:+c.longitude};
  if(!isFinite(n.lat)||!isFinite(n.lon)||Math.abs(n.lat)>90||Math.abs(n.lon)>180)return;
  let landed=false;try{landed=noteFlight(c,n,p.timestamp)}catch(e){}
  const tiny=haversineMi(DATA.player,n)<0.015;
  if(tiny&&!landed&&!(flight&&flight.air))return;
  const far=haversineMi(DATA.player,n)>30;
  if(!tiny)savePlayer(n);
  if(bigMap){
    buildMarkers();
    if(!flight.air){
      updateRoute();
      if(landed){userMoved=false;later(()=>{if(bigMap)bigMap.jumpTo({center:[DATA.player.lon,DATA.player.lat],zoom:12,bearing:0})})}
      else if(far&&!userMoved)later(()=>fitAll());
    }
  }
  updateLoc();
}
try{if(navigator.geolocation&&!q.has("lat")){
  const keep=()=>{};
  navigator.geolocation.watchPosition(onPos,keep,{enableHighAccuracy:false,maximumAge:120000,timeout:10000});
  navigator.geolocation.watchPosition(onPos,keep,{enableHighAccuracy:true,maximumAge:60000,timeout:20000});
}}catch(e){}

{const pv=parseFloat(q.get("payday"));if(isFinite(pv)&&pv>0&&pv<1e8){payQ.push({amount:Math.round(pv*100)/100,label:"Test payday"});setTimeout(playPay,600)}}
addEventListener("online",()=>{tileFail=false;try{syncPlane()}catch(e){}if(API)flushQueue().then(()=>loadMissions())});
addEventListener("offline",()=>{try{syncPlane()}catch(e){}});
if("serviceWorker" in navigator&&location.protocol.startsWith("http")){const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(r=>r.update().catch(()=>{})).catch(()=>{});
  if(had)navigator.serviceWorker.addEventListener("controllerchange",()=>{try{if(sessionStorage.getItem("lh.sw"))return;sessionStorage.setItem("lh.sw","1")}catch(e){}location.reload()})}
