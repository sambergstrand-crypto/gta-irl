/* Pure helpers (browser globals + node require). No DOM. */
(function(root){
const PKEY="lifehud.pins.v1", CKEY="lifehud.car";
function pinsLoad(store){try{const o=JSON.parse(store.getItem(PKEY)||"{}");return{saved:Array.isArray(o.saved)?o.saved:[],hidden:Array.isArray(o.hidden)?o.hidden:[],updated:Number.isFinite(o.updated)?o.updated:0}}catch(e){return{saved:[],hidden:[],updated:0}}}
function pinsSave(store,st){try{store.setItem(PKEY,JSON.stringify(st))}catch(e){}}
function pinsEffective(defs,st){return defs.filter(d=>d.lat!=null&&!st.hidden.includes(d.id)).concat(st.saved)}
function pinsAdd(st,p){st.saved.push({id:"u"+Date.now().toString(36)+Math.floor(Math.random()*1e4),type:p.type,name:p.name,lat:p.lat,lon:p.lon,desc:p.desc||""});return st}
function pinsRemove(st,id){const n=st.saved.length;st.saved=st.saved.filter(p=>p.id!==id);if(st.saved.length===n&&!st.hidden.includes(id))st.hidden.push(id);return st}
function pinsMove(st,defs,id,lat,lon){const s=st.saved.find(p=>p.id===id);if(s){s.lat=lat;s.lon=lon}else{const d=defs.find(p=>p.id===id);if(d){st.hidden.push(id);st.saved.push({id:"m"+id,type:d.type,name:d.name,lat,lon,desc:d.desc||""})}}return st}
/* rename / describe a pin; a built-in pin becomes an editable copy (same trick as moving it) */
function pinsEdit(st,defs,id,name,desc){const s=st.saved.find(p=>p.id===id);if(s){s.name=name;s.desc=desc}else{const d=defs.find(p=>p.id===id);if(d){st.hidden.push(id);st.saved.push({id:"m"+id,type:d.type,name,lat:d.lat,lon:d.lon,desc})}}return st}
/* validate a pin overlay from outside (server POST, server copy on the device): unknown fields dropped, bad pins dropped */
const PTYPES=["Home","Work","Gym","Coffee","School","Other"],PID=/^[A-Za-z0-9_-]{1,40}$/,pfin=(v,l)=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=l,pstr=(v,n)=>typeof v==="string"?v.slice(0,n):"";
function pinsClean(j){if(!j||typeof j!=="object"||Array.isArray(j)||!Array.isArray(j.saved)||!Array.isArray(j.hidden))return{error:"bad shape"};
  if(j.saved.length>40||j.hidden.length>40)return{error:"too many"};const u=Number(j.updated);if(!(typeof j.updated==="number"&&Number.isFinite(u)&&u>=0))return{error:"bad updated"};
  const seen=Object.create(null),saved=[],hidden=[];
  for(const p of j.saved){if(!p||typeof p!=="object"||typeof p.id!=="string"||!PID.test(p.id)||Object.hasOwn(seen,p.id)||!PTYPES.includes(p.type)||!pfin(p.lat,90)||!pfin(p.lon,180))continue;seen[p.id]=1;saved.push({id:p.id,type:p.type,name:pstr(p.name,40).trim()||p.type,lat:p.lat,lon:p.lon,desc:pstr(p.desc,240)})}
  const hs=Object.create(null);for(const h of j.hidden)if(typeof h==="string"&&PID.test(h)&&!Object.hasOwn(hs,h)){hs[h]=1;hidden.push(h)}
  return{value:{saved,hidden,updated:Math.floor(u)}}}
/* car: stored {lat,lon,time(ms)} or {removed:true}; a real one replaces the DATA.car sample */
function carLoad(store){try{const o=JSON.parse(store.getItem(CKEY)||"null");return o&&typeof o==="object"?o:null}catch(e){return null}}
function carSave(store,lat,lon,time){const c={lat:+lat,lon:+lon,time:time==null?Date.now():+time};if(!isFinite(c.lat)||!isFinite(c.lon))return null;try{store.setItem(CKEY,JSON.stringify(c))}catch(e){}return c}
function carRemove(store){try{store.setItem(CKEY,JSON.stringify({removed:true,v:2,time:Date.now()}))}catch(e){}}
/* server car {lat,lon,at} vs local: returns {lat,lon,time} to adopt when the server one is newer, else null. A removal only blocks it if made by this version (v:2) and newer; older removals (the old button re-parked/removed by accident) never hide the real car. */
function carPick(mine,srv){const t=srv&&Date.parse(srv.at);if(!srv||typeof srv.lat!=="number"||typeof srv.lon!=="number"||!isFinite(t))return null;
  if(mine&&(mine.removed?mine.v===2:isFinite(mine.lat))&&t<=(mine.time||0))return null;return{lat:srv.lat,lon:srv.lon,time:t}}
function carEffective(seed,saved){if(saved&&saved.removed)return null;if(saved&&isFinite(saved.lat))return saved;return seed&&!saved?seed:null}
function parkedText(c){if(!c)return"";if(c.text)return"Parked "+c.text;return"Parked "+new Date(c.time).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})}
function simplifyStreet(n){
  if(!n)return"";const o=String(n).trim();
  if(/^(I|US|SR|ID|Hwy|Highway|State Highway|Interstate)[ -]?\d+/i.test(o))return o;
  const dir="(?:north|south|east|west|northeast|northwest|southeast|southwest|n|s|e|w|ne|nw|se|sw)";
  let t=o;for(let i=0;i<3;i++){const u=t.replace(new RegExp("^"+dir+"\\.?\\s+","i"),"");if(u===t||!u)break;t=u}
  const typ="(?:street|st|road|rd|drive|dr|avenue|ave|boulevard|blvd|lane|ln|way|court|ct|place|pl|parkway|pkwy|circle|cir)";
  const v=t.replace(new RegExp("\\s+"+typ+"\\.?$","i"),"");
  return v||t||o;
}
const rad=d=>d*Math.PI/180;
function haversineMi(a,b){const R=3958.8,dl=rad(b.lat-a.lat),dn=rad(b.lon-a.lon),x=Math.sin(dl/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
function bearingTo(a,b){const y=Math.sin(rad(b.lon-a.lon))*Math.cos(rad(b.lat)),x=Math.cos(rad(a.lat))*Math.sin(rad(b.lat))-Math.sin(rad(a.lat))*Math.cos(rad(b.lat))*Math.cos(rad(b.lon-a.lon));return(Math.atan2(y,x)*180/Math.PI+360)%360}
/* pitch 0 up to zoom 13, linear to 55 at 16.5 */
function pitchFor(z){return Math.max(0,Math.min(55,(z-13)/3.5*55))}
/* ---- route helpers ---- */
const dayStamp=d=>{d=d||new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const RT_PREFIX="lifehud.rt.";
function routeKey(a,b,day){const f=p=>(+p.lat).toFixed(4)+","+(+p.lon).toFixed(4);return RT_PREFIX+(day||dayStamp())+"|"+f(a)+"|"+f(b)}
const metersToMiles=m=>m/1609.344;
const secondsToMin=s=>Math.max(1,Math.round(s/60));
function routeText(r,name){return r.approx?"~"+metersToMiles(r.dist).toFixed(1)+" mi to "+name:metersToMiles(r.dist).toFixed(1)+" mi \u00b7 "+secondsToMin(r.dur)+" min to "+name}
/* nearest point-to-segment distance; pts = [[x,y],...] in any planar units */
function distToSeg(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;let t=l?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
function distToLine(p,pts){let b=Infinity;for(let i=0;i<pts.length-1;i++)b=Math.min(b,distToSeg(p,pts[i],pts[i+1]));if(pts.length===1)b=Math.hypot(p[0]-pts[0][0],p[1]-pts[0][1]);return b}
function tileOf(lat,lon,z){const n=2**z,x=(lon+180)/360*n,s=Math.sin(rad(lat)),y=(0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n;return{x:Math.floor(x),y:Math.floor(y),fx:x-Math.floor(x),fy:y-Math.floor(y)}}
/* missions.json comes from outside the app: escape everything, clamp, never trust shape */
const esc=v=>String(v??"").slice(0,200).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const MPINS=["Work","Home","Gym","School","Coffee"];
/* optional own location for a mission: only kept when both numbers are real coordinates */
function mLoc(m){const la=m.lat,lo=m.lon;return typeof la==="number"&&typeof lo==="number"&&isFinite(la)&&isFinite(lo)&&Math.abs(la)<=90&&Math.abs(lo)<=180?{lat:la,lon:lo,place:String(m.place??"").slice(0,60) /* raw: every display site escapes it */}:{}}
function clientAgent(a){if(!a||typeof a!=="object")return null;const id=typeof a.id==="string"?a.id.trim().slice(0,80):"",name=esc(typeof a.name==="string"?a.name.trim():"").trim();
  if(!id||!name||/[\u0000-\u001f\s]/.test(id))return null;return{id,name}}
function cleanMissions(j){const l=j&&Array.isArray(j.missions)?j.missions:null;if(!l)return null;
  const out=l.filter(m=>m&&typeof m.title==="string"&&m.title.trim()).slice(0,12).map(m=>{const title=esc(m.title),hl=esc(m.hl),id=typeof m.id==="string"&&/^[A-Za-z0-9_.:-]{1,64}$/.test(m.id)?m.id:"";
    const agent=clientAgent(m.agent),canSend=!!(agent&&typeof m.goal==="string"&&m.goal.trim());
    return{...(id?{id}:{}),key:id||m.title.toLowerCase().trim(),title,hl:hl&&title.includes(hl)?hl:"",due:esc(m.due),done:m.done===true,overdue:m.overdue===true&&m.done!==true,pin:MPINS.includes(m.pin)?m.pin:"Work",cat:missionCat({cat:m.cat,pin:MPINS.includes(m.pin)?m.pin:"Work"}),note:esc(m.note),...mLoc(m),...(agent?{agent}:{}),...(canSend?{canSend:true}:{})}});
  return out.length?out:null}
/* mission category: explicit valid cat wins (case-insensitive), else derived from the pin. Shared by server and client. */
const CATS=["work","school","health","home","money","social","other"],PINCAT={Work:"work",School:"school",Gym:"health",Home:"home",Coffee:"social"};
function missionCat(m){const c=typeof(m&&m.cat)==="string"?m.cat.trim().toLowerCase():"";return CATS.includes(c)?c:PINCAT[m&&m.pin]||"other"}
/* money.json comes from outside the app: escape labels, clamp, format numbers only */
function cleanMoney(j){if(!j||typeof j!=="object")return null;const n=(v,lo,hi)=>typeof v==="number"&&isFinite(v)&&v>=lo&&v<=hi;
  if(!n(j.netWorth,-1e8,1e8)||!n(j.weekBudget,0,1e5)||!n(j.weekSpent,0,1e6))return null;
  const nw=j.netWorth,goal=n(j.netWorthGoal,1e-9,1e10)?j.netWorthGoal:Math.max(5000,(Math.floor(Math.max(nw,0)/5000)+1)*5000);
  const tx=(Array.isArray(j.transactions)?j.transactions:[]).filter(t=>t&&typeof t.label==="string"&&n(t.amount,-1e6,1e6)).slice(0,20)
    .map(t=>({label:String(t.label).slice(0,60).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";"),amount:t.amount,date:typeof t.date==="string"&&DAYRE.test(t.date)?t.date:""}));
  const u=new Date(j.updated);
  return{netWorth:nw,netWorthGoal:goal,weekBudget:j.weekBudget,weekSpent:j.weekSpent,weekLeft:j.weekBudget-j.weekSpent,weekStart:typeof j.weekStart==="string"&&DAYRE.test(j.weekStart)?j.weekStart:"",transactions:tx,updated:isNaN(u)?"":u.toISOString()}}
/* payday = money-in of PAYDAY_MIN ($200). seen = opaque hashes only (never labels or amounts). seen null = first run on this device: seed, play nothing. */
const PAYDAY_MIN=200;
const payHash=t=>{let h=5381;for(const c of t.date+"|"+t.amount+"|"+t.label)h=(h*33^c.charCodeAt(0))>>>0;return h.toString(36)};
function newPaydays(tx,seen){const ok=(Array.isArray(tx)?tx:[]).filter(t=>t&&typeof t.amount==="number"&&t.amount>=PAYDAY_MIN),first=!Array.isArray(seen),old=first?[]:seen,
  items=first?[]:ok.filter(t=>!old.includes(payHash(t)));
  return{items,total:Math.round(items.reduce((s,t)=>s+t.amount,0)*100)/100,seen:old.concat((first?ok:items).map(payHash)).filter((h,i,l)=>l.indexOf(h)===i).slice(-60)}}
/* ---- health: weeks run Monday..Sunday on "YYYY-MM-DD" local-day strings (UTC math, so no DST drift). Shared by client and server. ---- */
const HTYPES=["strength","cardio","protein","creatine"],DAYRE=/^\d{4}-\d{2}-\d{2}$/;
const hUtc=d=>{const[y,m,x]=d.split("-").map(Number);return Date.UTC(y,m-1,x)};
const hStr=ms=>new Date(ms).toISOString().slice(0,10);
const hAdd=(d,n)=>hStr(hUtc(d)+n*864e5);
const hMonday=d=>hAdd(d,-((new Date(hUtc(d)).getUTCDay()+6)%7));
const hDow=d=>(new Date(hUtc(d)).getUTCDay()+6)%7;
const hValidDay=d=>typeof d==="string"&&DAYRE.test(d)&&hStr(hUtc(d))===d;
/* the client's "today" is trusted only within 2 days of the server's UTC date */
// Streaks, vacation and done-days use America/Boise. A phone an hour ahead (Mexico) must not open tomorrow.
function hToday(param,nowMs){const s=hZone(nowMs==null?Date.now():nowMs).day;return hValidDay(param)&&param===s?param:s}
const hNew=today=>({level:1,weekStart:hMonday(today),log:[],history:[]});
const hCount=(log,type,from,to)=>log.filter(e=>e.type===type&&e.day>=from&&e.day<=to).length;
function hVac(st,day){const v=st&&st.vacation;return !!(v&&hValidDay(day)&&hValidDay(v.start)&&hValidDay(v.end)&&v.start<=v.end&&day>=v.start&&day<=v.end)}
/* null clears. Inclusive range, 400 days max. null return = refused. */
function hVacSet(st,v){if(!st||typeof st.level!=="number"||!Array.isArray(st.log))return null;
  if(v==null){if(!st.vacation)return st;const n={...st};delete n.vacation;return n}
  if(typeof v!=="object"||Array.isArray(v)||!hValidDay(v.start)||!hValidDay(v.end)||v.start>v.end||(hUtc(v.end)-hUtc(v.start))/864e5>400)return null;
  if(st.vacation&&st.vacation.start===v.start&&st.vacation.end===v.end&&Object.keys(st.vacation).length===2)return st;
  return{...st,vacation:{start:v.start,end:v.end}}}
function hWeek(st){const e=hAdd(st.weekStart,6);return{strength:hCount(st.log,"strength",st.weekStart,e),cardio:hCount(st.log,"cardio",st.weekStart,e)}}
/* strength slots are the Focus gym days (Mon/Wed/Fri). Saturday is the cardio slot. A slot on a vacation day is waived; a week with none left does not move level. */
function hWeekNeed(st,ws){const strengthNeed=hCfg(st&&st.routine).gymDays.filter(d=>!hVac(st,hAdd(ws,d))).length,cardioNeed=hVac(st,hAdd(ws,5))?0:1;
  return{strengthNeed,cardioNeed,paused:!strengthNeed&&!cardioNeed}}
/* close every finished week: goal met = +1 level, else -1 (min 1). A paused week stays put. Pure: returns a new state. */
function hRollover(st,today){
  if(!st||typeof st.level!=="number")return hNew(today);
  let s={level:st.level,weekStart:st.weekStart,log:st.log.slice(),history:st.history.slice()};if(st.routine)s.routine=st.routine;
  if(st.vacation&&hValidDay(st.vacation.start)&&hValidDay(st.vacation.end))s.vacation={start:st.vacation.start,end:st.vacation.end};
  if(st.oura&&typeof st.oura==="object"&&!Array.isArray(st.oura))s.oura=st.oura;
  if(st.scale&&typeof st.scale==="object"&&!Array.isArray(st.scale))s.scale=st.scale;
  const cur=hMonday(today);
  while(s.weekStart<cur){const e=hAdd(s.weekStart,6),str=hCount(s.log,"strength",s.weekStart,e),car=hCount(s.log,"cardio",s.weekStart,e),need=hWeekNeed(s,s.weekStart),met=str>=need.strengthNeed&&car>=need.cardioNeed;
    if(!need.paused)s.level=met?s.level+1:Math.max(1,s.level-1);
    const row={weekStart:s.weekStart,strength:Math.min(3,str),cardio:Math.min(1,car),met:need.paused?false:met,levelAfter:s.level};if(need.paused)row.paused=true;
    s.history.push(row);s.weekStart=hAdd(s.weekStart,7)}
  s.history=s.history.slice(-26);const keep=hAdd(today,-35);s.log=s.log.filter(e=>e.day>=keep);
  if(s.routine&&s.routine.days)s.routine={...s.routine,days:Object.fromEntries(Object.entries(s.routine.days).filter(([d])=>d>=keep))};
  if(Array.isArray(st.ops)){const ops=[];for(const x of st.ops)if(typeof x==="string"&&/^[A-Za-z0-9_-]{8,40}$/.test(x)&&!ops.includes(x))ops.push(x);if(ops.length)s.ops=ops.slice(-40)}
  return s}
/* ---- routine (phone events) + FOCUS. Events live in st.routine.days[day]={wake,gym,bed:"HH:MM"}; a bed event after midnight (before 04:00) belongs to the previous day and is stored as "24:MM" (late). ---- */
const HCFG={wakeBy:"06:45",wakeDays:[0,1,2,3,4],gymDays:[0,2,4],bedBy:"22:30",bedDays:[6,0,1,2,3]}; /* day numbers: 0=Mon..6=Sun */
const hCfg=r=>({...HCFG,...(r&&r.cfg)});
/* Focus wake cutoff for the day being scored. A later schedule change must not rescore earlier days. */
function hWakeBy(day){if(day>="2026-12-28"&&day<="2026-12-31")return"07:45";if(day==="2027-01-01")return"07:30";return"06:45"}
/* Scheduled wake that day's weigh-in window starts from. Weekends stay unscored; the window still follows that morning's wake. */
function hWakeAt(day){if(day>="2026-12-28"&&day<="2026-12-31")return"07:30";if(day==="2027-01-01")return"07:15";if(day==="2027-01-02")return"06:45";if(day==="2027-01-03")return"06:15";return"06:00"}
function hAddMin(t,n){const m=+t.slice(0,2)*60+(+t.slice(3))+n;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")}
function hWakeWin(day){const from=hWakeAt(day);return{from,to:hAddMin(from,15)}}
function hZone(ms,tz){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:tz||"America/Boise",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).formatToParts(ms).map(x=>[x.type,x.value]));return{day:p.year+"-"+p.month+"-"+p.day,time:p.hour+":"+p.minute}}
/* ev: wake|gym|bed|stack. Returns {st,day,time} (st unchanged when already recorded) or null for a bad event */
function hRecord(st,ev,ms,tz){if(!["wake","gym","bed","stack"].includes(ev))return null;
  const z=hZone(ms,tz);let day=z.day,time=z.time;if(ev==="bed"&&time<"04:00"){day=hAdd(day,-1);time=String(+time.slice(0,2)+24)+time.slice(2)}
  const iso=new Date(ms).toISOString();let s=st;
  if(ev==="stack"){s=hLog(s,"creatine",day,iso)||s;return{st:s,day,time}} // 5 g creatine in morning water; protein (135–150 g) stays its own log
  const days={...(s.routine&&s.routine.days)},d={...days[day]};
  if(d[ev])return{st:s,day,time:d[ev]};
  d[ev]=time;days[day]=d;s={...s,routine:{...s.routine,days}};
  if(ev==="gym"&&!(s.log||[]).some(x=>x.day===day&&(x.type==="strength"||x.type==="cardio"))){const w=hWeek(s);/* skipped when a workout was already logged by hand that day */
    const ty=hDow(day)===5?"cardio":w.strength<3?"strength":w.cardio===0?"cardio":null;if(ty)s=hLog(s,ty,day,iso)||s} // Saturday (the stamped day's weekday; the hook uses America/Boise) is Zone 2: cardio. Any other day, including Sunday: strength until 3 this week, then cardio once
  return{st:s,day,time}}
/* FOCUS: share of scheduled routine checks hit over the last 7 days; today's pending checks do not count. now = local "HH:MM". */
const ISO_TZ=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
function hIsoLocal(iso){if(typeof iso!=="string"||!ISO_TZ.test(iso))return null;const ms=Date.parse(iso);return isFinite(ms)?hZone(ms):null}
function hOuraDays(st){return st&&st.oura&&Array.isArray(st.oura.days)?st.oura.days:[]}
function hOuraOn(st){return !!(st&&st.oura&&typeof st.oura==="object")}
/* Wake clock from the overnight sleep that ended that morning. Bed clock from bedtimeStart on that night; after midnight is late ("24:MM"). Daytime starts before 18:00 are ignored. */
function hOuraWake(st,day){let best="";for(const d of hOuraDays(st)){const z=hIsoLocal(d&&d.bedtimeEnd);if(z&&z.day===day&&z.time<"12:00"&&(!best||z.time<best))best=z.time}return best}
function hOuraBed(st,day){let best="";for(const d of hOuraDays(st)){const z=hIsoLocal(d&&d.bedtimeStart);if(!z)continue;
    let night=z.day,time=z.time;if(time<"04:00"){night=hAdd(night,-1);time=String(+time.slice(0,2)+24)+time.slice(2)}
    else if(time<"18:00")continue;
    if(night===day&&(!best||time<best))best=time}return best}
function hFocus(st,today,now){const c=hCfg(st.routine),D=(st.routine&&st.routine.days)||{};let hit=0,tot=0,list=[];const bt={wake:{hit:0,tot:0},gym:{hit:0,tot:0},stack:{hit:0,tot:0},bed:{hit:0,tot:0}};
  for(let k=6;k>=0;k--){const day=hAdd(today,-k),dw=hDow(day),ev=D[day]||{},isT=k===0,has=ty=>st.log.some(e=>e.type===ty&&e.day===day);
    const ow=hOuraWake(st,day),ob=hOuraBed(st,day),wake=ow||ev.wake,bed=ob||ev.bed;
    const chk=(id,label,sched,ok,exists,by,time)=>{let s="off";if(sched){s=ok?"hit":(!isT||exists||(by&&now>by))?"missed":"pending";if(s!=="pending"){tot++;bt[id].tot++}if(s==="hit"){hit++;bt[id].hit++}}
      if(isT)list.push({id,label,state:s,...(time?{time}:{})})};
    const vac=hVac(st,day),pause=vac&&hOuraOn(st); // gym and Morning Stack pause on vacation; Oura wake/bed pause too so a trip does not score the ring
    const wakeBy=hWakeBy(day);
    chk("wake","Wake",!pause&&c.wakeDays.includes(dw),wake&&wake<=wakeBy,!!wake,wakeBy,wake);
    chk("gym","Gym",!vac&&c.gymDays.includes(dw),ev.gym||has("strength"),false,null,ev.gym); // any arrival time counts; today stays pending until the day ends
    chk("stack","Stack",!vac,has("creatine"),false,null,null); // Morning Stack is the creatine log, not the protein target
    chk("bed","Bed",!pause&&c.bedDays.includes(dw),bed&&bed<=c.bedBy,!!bed,c.bedBy,bed)}
  return{focusPct:tot?hit/tot:.5,hit,tot,list,by:bt}}
/* returns the new state, or null when refused (bad type/day, per-day cap) */
function hLog(st,type,day,nowIso){if(!HTYPES.includes(type)||!hValidDay(day))return null;
  const n=st.log.filter(e=>e.type===type&&e.day===day).length;if(n>=(type==="protein"||type==="creatine"?1:3))return null;
  return{...st,log:st.log.concat([{t:nowIso||new Date().toISOString(),type,day}])}}
function hUndo(st,type,day){if(!HTYPES.includes(type)||!hValidDay(day))return null;
  let k=-1;st.log.forEach((e,i)=>{if(e.type===type&&e.day===day)k=i});if(k<0)return null;return{...st,log:st.log.filter((_,i)=>i!==k)}}
/* set one day's total for one type (0 clears). The cap is whatever hLog already enforces. Same count returns st, so a repeat cannot add rows. */
function hSet(st,type,day,n,nowIso){if(!HTYPES.includes(type)||!hValidDay(day)||!Number.isInteger(n)||n<0||!st||!Array.isArray(st.log))return null;
  let have=st.log.filter(e=>e.type===type&&e.day===day).length,s=st;if(have===n)return s;
  while(have<n){const nx=hLog(s,type,day,nowIso);if(!nx)return s;s=nx;have++}
  while(have>n){const nx=hUndo(s,type,day);if(!nx)return null;s=nx;have--}
  return s}
/* one wake "HH:MM" on routine.days[day], the same field a Shortcut wake writes. A time already stored stays if it is earlier. */
function hWake(st,day,time){if(!hValidDay(day)||typeof time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!st)return null;
  const days={...(st.routine&&st.routine.days)},d={...days[day]};if(d.wake&&d.wake<=time)return st;
  d.wake=time;days[day]=d;return{...st,routine:{...st.routine,days}}}
const hDays7=(st,today,ty)=>{const from=hAdd(today,-6);return new Set(st.log.filter(e=>e.type===ty&&e.day>=from&&e.day<=today).map(e=>e.day)).size};
/* vacation days leave the window. All 7 paused = full credit, so a paused day is not a miss. */
function hOpen(st,today,ty){let hit=0,open=0;for(let k=0;k<7;k++){const d=hAdd(today,-k);if(hVac(st,d))continue;open++;if(st.log.some(e=>e.type===ty&&e.day===d))hit++}
  const full=!open;return{frac:full?1:hit/open,days:full?7:hit*7/open,label:full?"Creatine paused":open===7?"Creatine "+hit+" of the last 7 days":"Creatine "+hit+" of "+open+" days"}}
const hR1=n=>Math.round(n*10)/10;
/* each stat returns {pct (0..1), parts:[{label,delta}]} where delta is in percentage points and the parts add up to pct*100 (a final "Capped" part covers any clamp) */
function hStrengthParts(st,today){const w=hWeek(st),need=hWeekNeed(st,st.weekStart),s=Math.min(need.strengthNeed,w.strength),cr=hOpen(st,today,"creatine"),
  workout=need.strengthNeed?s/need.strengthNeed*80:0,parts=[{label:need.strengthNeed?s+" of "+need.strengthNeed+" strength workouts this week":hVac(st,today)?"Strength paused":"No sessions due this week",delta:workout},{label:cr.label,delta:cr.frac*20}];
  return{pct:(workout+cr.frac*20)/100,parts}}
/* protein days are the separate 135–150 g target. Creatine days are Morning Stack. Neither replaces the other. Protein is not paused. */
function hOuraAvg(st,today){const from=hAdd(today,-6),vals=[];
  for(const d of hOuraDays(st)){if(!d||d.day<from||d.day>today)continue;
    if(typeof d.sleep==="number"&&isFinite(d.sleep))vals.push(d.sleep);
    if(typeof d.readiness==="number"&&isFinite(d.readiness))vals.push(d.readiness)}
  return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null}
function hRecoveryParts(st,today){const pr=hDays7(st,today,"protein"),cr=hOpen(st,today,"creatine"),avg=hOuraAvg(st,today);
  if(avg==null){const parts=[{label:"Base",delta:40},{label:"Protein "+pr+" of the last 7 days",delta:pr*5},{label:cr.label,delta:cr.days*3.5}],sum=40+pr*5+cr.days*3.5;
    if(sum>100)parts.push({label:"Capped",delta:100-sum});return{pct:Math.min(100,sum)/100,parts}}
  const pFrac=pr/7,cFrac=cr.frac,oura=avg/100*50,protein=pFrac*35,creat=cFrac*15,sum=oura+protein+creat;
  return{pct:Math.min(100,sum)/100,parts:[{label:"Oura sleep and readiness "+hR1(avg),delta:oura},{label:"Protein "+pr+" of the last 7 days",delta:protein},{label:cr.label,delta:creat}]}}
function hFocusParts(st,today,now){const f=hFocus(st,today,now),N={wake:"Wake",gym:"Gym",stack:"Morning Stack",bed:"Bed"};
  return{pct:f.focusPct,hit:f.hit,tot:f.tot,parts:["wake","gym","stack","bed"].map(id=>({label:N[id],hit:f.by[id].hit,tot:f.by[id].tot,pending:f.list.some(x=>x.id===id&&x.state==="pending")}))}}
/* daily energy: Oura readiness when today has a score (clamped 10..100), else 100 (90 if yesterday's Morning Stack — creatine — was missed), -8 per done mission, -20 per strength/cardio workout logged today, floor 10 */
function hReady(st,today){const d=hOuraDays(st).find(x=>x&&x.day===today);return d&&typeof d.readiness==="number"&&isFinite(d.readiness)?Math.max(10,Math.min(100,d.readiness)):null}
function hStamina(st,today,doneMissions){const y=hAdd(today,-1),has=(ty,d)=>st.log.some(e=>e.type===ty&&e.day===d),ready=hReady(st,today),
  start=ready!=null?ready:(hVac(st,y)||has("creatine",y)?100:90),
  missions=Math.max(0,doneMissions|0),workouts=st.log.filter(e=>e.day===today&&(e.type==="strength"||e.type==="cardio")).length,
  parts=[{label:ready!=null?"Started the day at "+hR1(start)+"%":start===100?"Started the day at 100%":"Started the day at 90% (no Morning Stack yesterday)",delta:start}];
  if(missions)parts.push({label:missions+(missions===1?" mission done":" missions done"),delta:-8*missions});
  if(workouts)parts.push({label:workouts+(workouts===1?" workout":" workouts"),delta:-20*workouts});
  const raw=start-8*missions-20*workouts,pct=Math.max(10,Math.min(100,raw));if(pct!==raw)parts.push({label:"Floor",delta:pct-raw});
  return{pct,start,missions,workouts,parts}}
function hNums(st,today){const w=hWeek(st),need=hWeekNeed(st,st.weekStart),s=Math.min(3,w.strength),c=Math.min(1,w.cardio),
  ps=need.strengthNeed?Math.min(need.strengthNeed,w.strength):0,pc=need.cardioNeed?Math.min(need.cardioNeed,w.cardio):0,denom=need.strengthNeed+need.cardioNeed;
  return{xp:(s+c)*25,strength:w.strength,cardio:w.cardio,healthPct:need.paused?(s+c)/4:denom?(ps+pc)/denom:0,strengthPct:hStrengthParts(st,today).pct,recoveryPct:hRecoveryParts(st,today).pct,
    met:!!need.paused||(w.strength>=need.strengthNeed&&w.cardio>=need.cardioNeed),toGo:need.paused?0:Math.max(0,need.strengthNeed-w.strength)+Math.max(0,need.cardioNeed-w.cardio),daysLeft:7-hDow(today),
    paused:need.paused,vacation:hVac(st,today),strengthNeed:need.strengthNeed,cardioNeed:need.cardioNeed}}
function hLb(n){return (Math.round(n*10)/10).toFixed(1)}
function hSigned(n){const v=Math.round(n*10)/10;return (v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(1)}
function hWeightOf(st){const w=st&&st.oura&&st.oura.weight;if(w&&typeof w.latestLb==="number"&&isFinite(w.latestLb))return w;
  const s=st&&st.scale;return s&&typeof s.latestLb==="number"&&isFinite(s.latestLb)?s:null}
function hStepsAvg(st,today){const from=hAdd(today,-6),vals=[];
  for(const d of hOuraDays(st))if(d&&d.day>=from&&d.day<=today&&typeof d.steps==="number"&&d.steps>0)vals.push(d.steps);
  return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null}
function hHealthLine(st,today){const w=hWeightOf(st),steps=hStepsAvg(st,today),parts=[];
  if(w){let t=hLb(w.latestLb)+" lb";if(typeof w.delta7dLb==="number"&&isFinite(w.delta7dLb))t+=" ("+hSigned(w.delta7dLb)+" / 7d)";parts.push(t)}
  if(steps!=null)parts.push(hLb(steps/1000)+"k / 8k steps");
  return parts.join(" · ")}
/* nearest named place, or "" when every candidate is farther than maxMi (so a trip does not get labelled as a home city) */
function nearCity(lat,lon,cities,maxMi){let best="",bd=Infinity;if(!Array.isArray(cities))return"";
  for(const c of cities){if(!c||c.length<3)continue;const d=haversineMi({lat:+lat,lon:+lon},{lat:+c[1],lon:+c[2]});if(d<bd){bd=d;best=String(c[0])}}
  return bd<=maxMi?best:""}
/* [lon,lat] points within mi of origin. Far pins stay on the map but do not force a continent-wide camera. */
function pointsNear(origin,pts,mi){const near=[];for(const p of pts||[]){if(!p||p.length<2||!isFinite(+p[0])||!isFinite(+p[1]))continue;
  if(haversineMi(origin,{lat:+p[1],lon:+p[0]})<=mi)near.push([+p[0],+p[1]])}return near.length?near:[[+origin.lon,+origin.lat]]}
const SKEY="lifehud.snap.v1";
function snapLoad(store){try{const o=JSON.parse(store.getItem(SKEY)||"null");if(!o||typeof o!=="object"||typeof o.at!=="number")return null;
  const n={at:o.at};if(Array.isArray(o.missions))n.missions=o.missions;if(o.money&&typeof o.money==="object")n.money=o.money;if(o.health&&typeof o.health==="object")n.health=o.health;return n}catch(e){return null}}
function snapSave(store,snap){const prev=snapLoad(store)||{},o={at:typeof snap.at==="number"?snap.at:typeof prev.at==="number"?prev.at:Date.now()};
  const missions=snap.missions!==undefined?snap.missions:prev.missions,money=snap.money!==undefined?snap.money:prev.money,health=snap.health!==undefined?snap.health:prev.health;
  if(Array.isArray(missions))o.missions=missions;if(money&&typeof money==="object")o.money=money;if(health&&typeof health==="object")o.health=health;
  try{store.setItem(SKEY,JSON.stringify(o))}catch(e){}return o}
function syncLabel(at,tz){if(!at)return "Offline";const t=new Date(at).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",...(tz?{timeZone:tz}:{})});return "Offline, last synced "+t}
/* Outbox. done/dispatch collapse to the latest body per key. health stays one row per tap; the server drops a repeated op. */
function qNorm(q){const out=[];if(!Array.isArray(q))return out;for(const x of q){if(!x||typeof x!=="object"||typeof x.id!=="string"||!/^[A-Za-z0-9_-]{8,40}$/.test(x.id))continue;
  if(x.kind!=="done"&&x.kind!=="dispatch"&&x.kind!=="health")continue;if(!x.body||typeof x.body!=="object"||Array.isArray(x.body))continue;out.push({id:x.id,kind:x.kind,body:x.body})}return out.slice(-40)}
function qPush(q,item){const list=qNorm(q).filter(x=>!(item.kind==="done"&&x.kind==="done"&&x.body.key===item.body.key)&&!(item.kind==="dispatch"&&x.kind==="dispatch"&&x.body.key===item.body.key)&&x.id!==item.id);
  list.push({id:item.id,kind:item.kind,body:item.body});return qNorm(list)}
function qSettle(q,id,code){if(code==="stop")return qNorm(q);return qNorm(q).filter(x=>x.id!==id)}
function qRun(q,send){let cur=qNorm(q);const log=[];for(const item of cur.slice()){const code=send(item);log.push({id:item.id,code});if(code==="stop")break;cur=qSettle(cur,item.id,code)}return{q:cur,log}}
/* Plane mode. speed is m/s and altitude is meters; either one may be null (iOS often omits both).
   Enter after two qualifying fixes so one bad sample cannot flip the map. Exit only after speed
   has stayed under 30 m/s for a minute. Still being above 3,000 m keeps the wide view. */
const FLIGHT_FAST=70,FLIGHT_SLOW=30,FLIGHT_ALT=3000,FLIGHT_EXIT_MS=60000,FLIGHT_DUP_MS=800,FLIGHT_IMPLIED_MIN_MS=1000,FLIGHT_IMPLIED_MAX_MS=180000,FLIGHT_SPAN_TIGHT=18;
function flightBlank(){return{air:false,hot:0,slowSince:null,prev:null,phase:"ground",heading:0,speed:null,alt:null}}
function flightNum(v,neg){return typeof v==="number"&&isFinite(v)&&(neg||v>=0)?v:null}
function flightPhase(air,speed,alt,implied,slowSince){
  if(!air)return"ground";
  if(alt!=null&&alt>=FLIGHT_ALT)return"cruise";
  if(slowSince!=null)return"landing";
  if(speed!=null)return speed>=FLIGHT_FAST?"cruise":"landing";
  if(implied!=null)return implied>=FLIGHT_FAST?"cruise":"landing";
  if(alt!=null)return"landing";
  return"cruise";
}
function flightStep(state,fix,now){
  const s=state&&typeof state.air==="boolean"?state:flightBlank();
  const base={air:!!s.air,hot:s.hot||0,slowSince:s.slowSince==null?null:s.slowSince,prev:s.prev||null,phase:s.phase||(s.air?"cruise":"ground"),heading:typeof s.heading==="number"&&isFinite(s.heading)?s.heading:0,speed:s.speed==null?null:s.speed,alt:s.alt==null?null:s.alt};
  try{
    if(!fix||typeof fix!=="object")return base;
    const lat=+fix.lat,lon=+fix.lon;
    if(!isFinite(lat)||!isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return base;
    const t=typeof now==="number"&&isFinite(now)?now:(typeof fix.t==="number"&&isFinite(fix.t)?fix.t:NaN);
    if(!isFinite(t))return base;
    const speed=flightNum(fix.speed,false),alt=flightNum(fix.altitude,true),prev=base.prev,dt=prev?t-prev.t:Infinity;
    if(prev&&dt<0)return base;
    const dist=prev?haversineMi(prev,{lat,lon})*1609.344:0;
    if(prev&&dt<FLIGHT_DUP_MS&&dist<100)return base;
    let implied=null;
    if(prev&&dt>=FLIGHT_IMPLIED_MIN_MS&&dt<=FLIGHT_IMPLIED_MAX_MS)implied=dist/(dt/1000);
    const fast=(speed!=null&&speed>=FLIGHT_FAST)||(alt!=null&&alt>=FLIGHT_ALT)||(speed==null&&implied!=null&&implied>=FLIGHT_FAST);
    const known=speed!=null||alt!=null||implied!=null;
    let air=base.air,hot=base.hot,slowSince=base.slowSince;
    if(!air){
      if(fast)hot+=1;else if(known)hot=0;
      if(hot>=2){air=true;slowSince=null}
    }else if(alt!=null&&alt>=FLIGHT_ALT)slowSince=null;
    else{
      const slow=(speed!=null&&speed<FLIGHT_SLOW)||(speed==null&&implied!=null&&implied<FLIGHT_SLOW);
      const moving=(speed!=null&&speed>=FLIGHT_SLOW)||(speed==null&&implied!=null&&implied>=FLIGHT_SLOW);
      if(slow){if(slowSince==null)slowSince=t;else if(t-slowSince>=FLIGHT_EXIT_MS){air=false;slowSince=null;hot=0}}
      else if(moving)slowSince=null;
    }
    let heading=base.heading;
    if(typeof fix.heading==="number"&&isFinite(fix.heading)&&fix.heading>=0&&fix.heading<=360)heading=fix.heading%360;
    else if(prev&&dist>=200)heading=bearingTo(prev,{lat,lon});
    return{air,hot,slowSince,prev:{lat,lon,t},phase:flightPhase(air,speed,alt,implied,slowSince),heading,speed,alt};
  }catch(e){return base}
}
function flightSpan(state){
  if(!state||state.phase!=="landing")return 360;
  const speed=typeof state.speed==="number"&&isFinite(state.speed)?state.speed:null,alt=typeof state.alt==="number"&&isFinite(state.alt)?state.alt:null;
  let k=0;
  if(speed!=null)k=Math.max(k,Math.max(0,Math.min(1,(FLIGHT_FAST-speed)/(FLIGHT_FAST-FLIGHT_SLOW))));
  if(alt!=null)k=Math.max(k,Math.max(0,Math.min(1,(FLIGHT_ALT-alt)/(FLIGHT_ALT-400))));
  if(speed==null&&alt==null)k=.5;
  return 360-k*(360-FLIGHT_SPAN_TIGHT);
}
/* Equirectangular pixel for a view centered on view.lat/view.lon. span is degrees of longitude across width. */
function worldProject(lat,lon,width,height,view){
  if(typeof lat!=="number"||typeof lon!=="number"||typeof width!=="number"||typeof height!=="number")return null;
  if(!isFinite(lat)||!isFinite(lon)||!isFinite(width)||!isFinite(height))return null;
  if(Math.abs(lat)>90||Math.abs(lon)>180||width<=0||height<=0||!view||typeof view!=="object")return null;
  const span=typeof view.span==="number"&&isFinite(view.span)&&view.span>0?view.span:360;
  const clon=typeof view.lon==="number"&&isFinite(view.lon)?view.lon:0,clat=typeof view.lat==="number"&&isFinite(view.lat)?view.lat:0;
  let dlon=lon-clon;if(dlon>180)dlon-=360;if(dlon<-180)dlon+=360;
  return{x:width/2+dlon*(width/span),y:height/2-(lat-clat)*(height/(span*height/width))};
}
const api={pinsEdit,pinsClean,hCfg,hWakeBy,hWakeAt,hWakeWin,hZone,hRecord,hFocus,hTYPES:HTYPES,hMonday,hAdd,hValidDay,hToday,hNew,hRollover,hLog,hUndo,hSet,hWake,hVac,hVacSet,hNums,hWeek,hWeekNeed,hStamina,hStrengthParts,hRecoveryParts,hFocusParts,hHealthLine,hR1,cleanMissions,cleanMoney,newPaydays,PAYDAY_MIN,missionCat,CATS,dayStamp,routeKey,metersToMiles,secondsToMin,routeText,distToSeg,distToLine,tileOf,PKEY,CKEY,pinsLoad,pinsSave,pinsEffective,pinsAdd,pinsRemove,pinsMove,carLoad,carSave,carRemove,carEffective,carPick,parkedText,simplifyStreet,haversineMi,bearingTo,pitchFor,nearCity,pointsNear,snapLoad,snapSave,syncLabel,qNorm,qPush,qSettle,qRun,flightBlank,flightStep,flightSpan,worldProject};
if(typeof module!=="undefined")module.exports=api;else Object.assign(root,api);
})(typeof window!=="undefined"?window:globalThis);
