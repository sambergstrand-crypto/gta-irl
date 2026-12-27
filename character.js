import {createStylist} from "./stylist.js";
import {openWardrobe} from "./wardrobe.js";

// All day boundaries match both the training log and the scale feed.
const metrics = [
  ["weight_lb","Weight","lb","#80f6d3","M3 20V6Q3 3 6 3H18Q21 3 21 6V20ZM7 8Q12 4 17 8M12 11L15 8"],
  ["body_fat_pct","Body fat","%","#ffbf7d","M12 2C11 5 4 11 5 16a7 7 0 0014 0C20 11 13 5 12 2ZM9 15q0 3 3 3"],
  ["readiness","Readiness","/100","#7de5ef","M3 17a10 10 0 0118 0M12 16l5-7M10 17a2 2 0 104 0 2 2 0 10-4 0"],
  ["sleep","Sleep score","/100","#c2a5ff","M20 15A9 9 0 019 3a9.4 9.4 0 1011 12ZM17 3v5m-2.5-2.5h5"],
  ["steps","Steps","","#f7d97f","M4 14C1 5 6 1 9 5q2 3 0 9ZM5 17h4v2a2 2 0 01-4 0ZM15 10q-2-5 1-8 5-2 5 8ZM15 13h5v2a2.5 2.5 0 01-5 0Z"],
  ["lowest_hr_bpm","Low HR","bpm","#ff849c","M12 21C8 17 2 13 2 8a5.5 5.5 0 0110-3 5.5 5.5 0 0110 3c0 5-6 9-10 13M4 12h5l2-4 2 7 2-3h5"],
  ["avg_hrv_ms","HRV","ms","#79cfff","M2 12h4l3-8 5 16 3-12 2 4h3"]
];
const svg=d=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const fmt=(n,key)=>key==="steps" ? n.toLocaleString("en-US") : n.toFixed(key==="weight_lb"||key==="body_fat_pct"?1:0);
const stamp=day=>new Date(day+"T12:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});

// Fictional local illustration. Never sent to, cached with, or combined with the owner's readings.
function examples(today){
  const entries=[],weighIns=[];
  for(let i=0;i<30;i++){
    const day=hAdd(today,i-29),r=i%7;
    entries.push({day,time:"18:00",readiness:[81,88,73,78,84,76,83][r],sleep:[77,85,72,87,80,91,85][r],steps:[8512,10246,6420,9880,12540,7750,9344][r],
      lowest_hr_bpm:[56,54,60,57,59,55,53][r],avg_hrv_ms:[62,69,55,63,52,67,74][r]});
    weighIns.push({day,time:"07:20",weight_lb:176-i*.08+[.9,0,.2,.7,.1,.5,-.4][r],body_fat_pct:16.5-i*.043+[.2,0,.1,-.2,0,.1,.3][r]});
  }
  return {entries,weighIns,profile:{height_in:72,body_fat_goal_pct:14}};
}

function chart(points,days,today){
  if(!points.length)return '<div class="bio-empty">No readings in this period</div>';
  const values=points.map(p=>p.value),lo=Math.min(...values),hi=Math.max(...values);
  const coords=points.map(({day,value})=>{
    const ago=Math.round((Date.parse(today)-Date.parse(day))/86400000);
    return [5+190*(1-ago/(days-1)),hi===lo?31:51-40*(value-lo)/(hi-lo),ago];
  });
  let line="",fill="";
  coords.forEach(([x,y,ago],i)=>{
    const prev=coords[i-1],adjacent=prev&&prev[2]===ago+1;
    line+=(adjacent?"L":"M")+x+","+y;
    if(adjacent)fill+="M"+prev[0]+",61V"+prev[1]+"L"+x+","+y+"V61Z";
  });
  const description=points.length===1?`${values[0]} on ${stamp(points[0].day)}`:
    `${points.length} readings from ${stamp(points[0].day)} to ${stamp(points.at(-1).day)}, range ${lo} to ${hi}`;
  return `<svg class="bio-chart" viewBox="0 0 200 63" preserveAspectRatio="none" role="img" aria-label="${description}">
    <defs><linearGradient id="trendFill" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".38"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
    <path d="M0 11H200M0 31H200M0 51H200" stroke="#ffffff27" stroke-dasharray="3 4"/>
    <path d="${fill}" fill="url(#trendFill)"/><path d="${line}" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linejoin="round"/>
    ${coords.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i===coords.length-1?4:2}" fill="currentColor"/>`).join("")}</svg>`;
}

export function mountCharacter(host,{signal,training,day,api,onLock,openHealth,exit,initialView}){
  const fitness=document.createElement("aside");
  fitness.className="fitness";fitness.setAttribute("aria-label","Fitness");
  const local=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  let demo=local&&new URLSearchParams(location.search).get("demo")==="1";
  let selected=0,period=7,data=null,state="Loading",mode,request,lastCheck=0;
  function paint(){
    const today=day(),start=hAdd(today,1-period),stats=training();
    const series=metrics.map(([key],i)=>(data?.[i<2?"weighIns":"entries"]||[])
      .filter(row=>hValidDay(row?.day)&&row.day>=start&&row.day<=today&&Number.isFinite(row[key]))
      .map(row=>({day:row.day,value:row[key]})));
    // The hourly feed has scores. Only show overnight heart data if the bot supplies it.
    const lastFat=data?.latest_body_fat;
    const datedFat=hValidDay(lastFat?.day)&&lastFat.day<=today&&
      Number.isFinite(lastFat.body_fat_pct)&&lastFat.body_fat_pct>=1&&lastFat.body_fat_pct<=70
      ? {day:lastFat.day,value:lastFat.body_fat_pct} : null;
    const latestPoint=i=>{
      const point=series[i].at(-1);
      return i===1&&datedFat&&(!point||datedFat.day>=point.day)?datedFat:point;
    };
    const goal=data?.profile?.body_fat_goal_pct;
    const inches=Math.round(data?.profile?.height_in);
    const height=Number.isFinite(data?.profile?.height_in)&&inches>0?Math.floor(inches/12)+"′ "+inches%12+"″":"—";
    const goalText=Number.isFinite(goal)&&goal>=1&&goal<=70?goal+"%":"—";
    const available=i=>i<5||data?.entries.some(row=>Number.isFinite(row?.[metrics[i][0]]));
    if(!available(selected)&&state!=="Updating")selected=0;
    const rows=series[selected],latest=latestPoint(selected),[,label,,color]=metrics[selected];
    const focused=fitness.contains(document.activeElement)?document.activeElement.dataset.cmd:null;
    const reading=i=>{
      const [k,,u]=metrics[i],point=latestPoint(i);
      return point?`${fmt(point.value,k)}<small>${u}</small>`:"—";
    };
    const status=state==="Ready"?(latest?latest.day===today?"Today":stamp(latest.day):"No reading"):state;
    const preview=state==="Sample";
    const refreshButton=local&&mode===false
      ? `<button class="bio-sample" data-cmd="sample" aria-label="${preview?"Hide":"Show"} sample data">${preview?"Hide":"Show"} demo</button>`
      : `<button data-cmd="refresh" aria-label="Refresh measurements">${svg("M20 10A8 8 0 104 16M20 4v6h-6M4 20v-5h5")}</button>`;
    fitness.innerHTML=`
      <header><div class="bio-state" role="status">${preview?"Sample data":status}</div>${refreshButton}</header>
      <div class="bio-summary" style="--accent:${color}">
        <div class="bio-feature"><span>${label}</span><b>${reading(selected)}</b></div>
        ${chart(rows,period,today)}
        <div class="bio-dates"><span>${stamp(start)}</span><span>${stamp(today)}</span></div>
        <div class="periods">${[7,30].map(n=>`<button data-cmd="d${n}" aria-pressed="${period===n}">${n} days</button>`).join("")}</div>
      </div>
      <div class="bio-list">
        <div class="bio-profile"><span>Height<b>${height}</b></span><span>Body fat goal<b>${goalText}</b></span></div>${metrics.map(([k,name,u,tint,d],i)=>{
        if(!available(i))return "";
        const p=latestPoint(i),date=p&&(i===1||p.day!==today)?stamp(p.day):"";
        return `<button data-cmd="m${i}" aria-pressed="${i===selected}" style="--accent:${tint}">${svg(d)}<span>${name}${date?'<small>'+date+'</small>':""}</span><b>${reading(i)}</b></button>`;
      }).join("")}</div>
      <button class="bio-training" data-cmd="health"><span>Training ${svg("M9 5l7 7-7 7")}</span><small>${stats.paused?(stats.vacation?"Week paused":"No sessions due"):stats.strength+" lifts · "+stats.cardio+" cardio"}</small></button>`;
    if(focused)fitness.querySelector(`[data-cmd="${focused}"]`)?.focus({preventScroll:true});
  }
  async function refresh(){
    request?.abort();
    data=null;
    mode=api();
    if(mode!==true){
      if(mode===false&&demo){data=examples(day());state="Sample"}
      else state=mode===false?"No feed connected":"Loading";
      paint();return;
    }
    const controller=request=new AbortController();
    state="Updating";paint();
    const timer=setTimeout(()=>controller.abort(),12000);
    try{
      const res=await fetch("api/health?route=biometrics",{credentials:"same-origin",cache:"no-store",signal:controller.signal});
      if(signal.aborted||request!==controller)return;
      if(res.status===401){onLock();return}
      if(!res.ok)throw Error();
      const next=await res.json();
      if(signal.aborted||request!==controller)return;
      if(!Array.isArray(next.weighIns)||!Array.isArray(next.entries))throw Error();
      data=next;state=data.weighIns.length||data.entries.length||data.latest_body_fat?"Ready":"Awaiting readings";
      lastCheck=Date.now();
    }catch{
      if(signal.aborted||request!==controller)return;
      state="Unavailable · retry";
    }finally{clearTimeout(timer);if(request===controller)request=null}
    paint();
  }
  fitness.onclick=e=>{
    const cmd=e.target.closest("button")?.dataset.cmd;
    if(!cmd)return;
    if(cmd==="refresh")return refresh();
    if(cmd==="health")return openHealth();
    if(cmd==="sample"){demo=!demo;return refresh()}
    if(cmd.startsWith("m"))selected=Number(cmd.slice(1));
    if(cmd.startsWith("d"))period=Number(cmd.slice(1));
    paint();
  };
  const views=document.createElement("div");
  views.className="character-switch";
  views.setAttribute("role","group");
  views.setAttribute("aria-label","Character view");
  views.innerHTML='<button data-view="wardrobe">Wardrobe</button><button data-view="fitness">Fitness</button>';
  host.replaceChildren(views);
  openWardrobe(host,{signal,fitness,views,onClose:exit,
    stylist:config=>createStylist({...config,day,api,onLock,demo})
  });

  // Keep one animated preview and the in-progress outfit across both views.
  function switchView(view){
    host.dataset.view=view;
    for(const button of views.children)button.setAttribute("aria-pressed",button.dataset.view===view);
    if(view==="fitness")update();
  }
  views.onclick=e=>{
    const view=e.target.closest("button")?.dataset.view;
    if(view&&view!==host.dataset.view)switchView(view);
  };
  switchView(initialView==="fitness"?"fitness":"wardrobe");
  function update(){
    if(host.dataset.view!=="fitness")return;
    if(mode!==api()||(api()===true&&!request&&Date.now()-lastCheck>=300000))return refresh();
    paint();
  }
  function resume(){
    if(!document.hidden)update();
  }
  const poll=setInterval(resume,300000);
  document.addEventListener("visibilitychange",resume,{signal});
  signal.addEventListener("abort",()=>{request?.abort();clearInterval(poll);data=null},{once:true});
  return update;
}
