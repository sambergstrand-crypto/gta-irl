import {readMedia} from "./media.js";
// Photos share one camera and stance, so the cuts follow the actual garment edges.
// Photo indices also select a column of the video. Keep the original three
// indices stable for existing saved outfits, trousers and shoes.
const photos = [
  "assets/wardrobe/sunset.webp", "assets/wardrobe/coast.webp", "assets/wardrobe/midnight.webp",
  "assets/wardrobe/wagner.webp", "assets/wardrobe/mexico.webp", "assets/wardrobe/seattle.webp", "assets/wardrobe/boise.webp"
];
const presets=[[0,0,0],[1,1,1],[2,2,2],[3,0,0],[4,2,2],[5,0,2],[6,1,1]];
const names = [
  ["Sunset","Riviera","After hours","Wagner 54","México 11","Seattle","Boise State"],
  ["Vintage tee","Knit polo","Varsity","Seahawks","México","Seattle tee","Nike polo"],
  ["Indigo","Sand","Black"],["Low tops","Loafers","Classics"]
];
const rack=[3,4,5,6,0,1,2];
const choices=[rack,rack,[0,1,2],[0,1,2]];
const tabs = ["Looks","Tops","Pants","Shoes"];
const key = "sam.wardrobe.v1";
const readLook = () => {
  try {
    const look = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(look) && look.length === 3 && look.every((id,i)=>choices[i+1].includes(id))) return look;
  } catch {}
  return presets[rack[0]].slice();
};
const load = async url => {
  const im = new Image();
  im.src = url;
  await im.decode();
  return im;
};
let images;
function sources(){
  return images ||= Promise.all(photos.map(load)).catch(e=>{images=null;throw e});
}
const hems=[
  "M0 820H245L318 799Q409 830 534 804L612 787L630 820H941",
  "M0 820H245L315 797Q430 832 534 805L612 787L635 820H941",
  "M0 839H246L309 829L377 844L387 812Q466 823 529 806L546 792L612 786L638 842H941"
];
// The black jeans were photographed with a long jacket. Keep the selected
// shirt's wrist down to the hand, and take only denim below the waistband.
const blackHem="M0 877H305L312 849L320 805Q421 828 534 805L609 795L635 823H941";
const cuffs=[
  "M0 1485H282Q325 1516 386 1495L425 1460L456 1491L543 1478L558 1460H941",
  "M0 1485H285Q332 1524 390 1495L428 1465L454 1488L551 1476L569 1459H941",
  "M0 1485H284Q338 1518 388 1495L426 1463L455 1495L554 1476L571 1460H941"
];
export function dress(ctx,src,[top,pants,shoes]){
  const layer=(i,path)=>{
    ctx.save();
    if(path)ctx.clip(new Path2D(path+'V1672H0Z'));
    ctx.drawImage(src[i],0,0,941,1672);
    ctx.restore();
  };
  layer(top);
  const cut=top<3?top:top===6?1:0;
  if(pants===2 && cut!==2){
    layer(pants,blackHem);
    // The jacket pull crosses the waist. Continue the adjacent denim weave.
    ctx.drawImage(src[pants],403,817,19,22,378,814,19,22);
  }else if(pants!==cut) layer(pants,hems[cut]);
  if(shoes!==pants) layer(shoes,cuffs[pants]);
}
const icons={
  play:"M7 4l13 8-13 8Z",pause:"M8 5v14M16 5v14",
  plus:"M12 5v14M5 12h14",close:"M5 5l14 14M19 5L5 19",tick:"M4 12l5 5L20 6",
  camera:"M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  zoom:"M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  back:"M15 5l-7 7 7 7",next:"M9 5l7 7-7 7",
  hanger:"M9 6a3 3 0 1 1 3 3v2L2 17v2h20v-2l-10-6",
  save:"M5 3h14v18l-7-5-7 5z",cube:"M12 2l10 5v10l-10 5-10-5V7z M2 7l10 5 10-5M12 12v10",
  trash:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
const safe=text=>String(text).replace(/[&<>"']/g,k=>'&#'+k.charCodeAt(0)+';');
const which=look=>presets.findIndex(outfit=>outfit.every((id,i)=>id===look[i]));
const title=look=>names[0][which(look)]||"Custom mix";
const pieces=look=>look.map((n,i)=>names[i+1][n]).join(' · ');
const tokens=()=>typeof crypto.randomUUID==="function"?crypto.randomUUID():Date.now()+"-"+Math.random();

// Personal photos live only in this browser. Original camera metadata never enters the closet.
async function record(action){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open("sam-wardrobe",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("closet",{keyPath:"id"});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("closet","readwrite");
      const req=action(tx.objectStore("closet"));
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
async function decodeClip(url){
  const video=document.createElement("video");
  video.muted=true;video.playsInline=true;video.preload="auto";
  try{
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Video did not load")),12000);
      video.onloadeddata=()=>{clearTimeout(timer);resolve(video)};
      video.onerror=()=>{clearTimeout(timer);reject(video.error)};
      video.src=url;
    });
  }catch(error){
    video.removeAttribute("src");video.load();throw error;
  }
}
async function compress(file,movie=false){
  const url=URL.createObjectURL(file);
  try{
    const im=movie?await decodeClip(url):await load(url);
    const w=movie?im.videoWidth:im.width,h=movie?im.videoHeight:im.height;
    if(!w||!h)throw new Error("Missing picture");
    const scale=Math.min(1,1800/Math.max(w,h));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(im,0,0,canvas.width,canvas.height);
    if(movie){im.removeAttribute("src");im.load()}
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(), "image/jpeg",.92));
  }finally{URL.revokeObjectURL(url)}
}
// One synchronized clip holds the upper body for each top. A clothing change
// samples a different column of the same frame, so it never restarts a gesture.
function wardrobeMotion(stage,canvas,notice){
  const video=stage.querySelector("video"),button=stage.querySelector('[data-act="motion"]');
  const ctx=canvas.getContext("2d"),reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const edge=document.createElement("canvas");
  edge.width=560;edge.height=760;
  const border=edge.getContext("2d");
  const x=192,y=24,w=edge.width,h=edge.height;
  const horizontal=border.createLinearGradient(0,0,w,0),vertical=border.createLinearGradient(0,0,0,h);
  for(const [gradient,size] of [[horizontal,w],[vertical,h]]){
    gradient.addColorStop(0,"black");gradient.addColorStop(16/size,"transparent");
    gradient.addColorStop(1-16/size,"transparent");gradient.addColorStop(1,"black");
  }
  let enabled=!reduced.matches,clip=null,look,src,frame=null,fade=null,baseTime=-1;
  let failed=false,disposed=false;
  const native=!!video.requestVideoFrameCallback;
  function draw(){
    if(!src||clip||failed||video.readyState<2||video.videoWidth!==photos.length*w||video.videoHeight!==h)return;
    ctx.drawImage(video,look[0]*w,0,w,h,x,y,w,h);
    ctx.drawImage(edge,x,y);
  }
  function tick(){
    frame=null;
    if(disposed||clip||video.paused)return;
    if(!fade && (native||baseTime!==video.currentTime)){
      draw();baseTime=video.currentTime;
    }
    schedule();
  }
  function schedule(){
    if(!disposed&&!clip&&!video.paused&&frame===null)
      frame=native?video.requestVideoFrameCallback(tick):requestAnimationFrame(tick);
  }
  function cancelFrame(){
    if(frame!==null){
      if(native)video.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
      frame=null;
    }
  }
  function still(){
    if(fade!==null)cancelAnimationFrame(fade);
    fade=null;
    if(src){dress(ctx,src,look);draw()}
  }
  function select(images,selection){
    if(src===images&&look.join()===selection.join())return;
    let previous;
    if(src&&enabled&&!reduced.matches&&!clip&&!stage.inert){
      previous=document.createElement("canvas");
      previous.width=canvas.width;previous.height=canvas.height;
      previous.getContext("2d").drawImage(canvas,0,0);
    }
    const changedTop=!look||look[0]!==selection[0];
    src=images;look=selection.slice();
    if(changedTop){
      // Keep only the outer 16 pixels of the original photo, feathering the
      // video edge without softening facial detail or a custom waistband.
      border.clearRect(0,0,w,h);
      border.fillStyle=horizontal;border.fillRect(0,0,w,h);
      border.fillStyle=vertical;border.fillRect(0,0,w,h);
      border.globalCompositeOperation="source-in";
      border.drawImage(src[look[0]],x,y,w,h,0,0,w,h);
      border.globalCompositeOperation="source-over";
    }
    still();
    if(!previous)return;
    const start=performance.now();
    function blend(now){
      dress(ctx,src,look);draw();
      const amount=Math.max(0,1-(now-start)/160);
      ctx.globalAlpha=amount;ctx.drawImage(previous,0,0);ctx.globalAlpha=1;
      fade=amount?requestAnimationFrame(blend):null;
    }
    blend(start);
  }
  function control(){
    const name=video.paused?"Play":"Pause";
    button.innerHTML=icon(name.toLowerCase());
    button.title=name+" animation";
    button.setAttribute("aria-label",button.title);
    button.hidden=failed||!src;
  }
  function problem(){
    failed=true;cancelFrame();video.pause();video.hidden=true;still();control();
    notice("Animation unavailable. Showing the photo.");
  }
  function sync(){
    if(disposed)return;
    if(!enabled||document.hidden||stage.inert||failed||!src){
      cancelFrame();video.pause();if(fade!==null)still();
    }else if(video.paused){
      video.play().catch(error=>{
        if(disposed||error.name==="AbortError"||failed)return;
        if(error.name==="NotAllowedError"){enabled=false;control()}
        else problem();
      });
    }
    control();
  }
  const controller=new AbortController();
  let lineup,atlas,selection=0;
  async function change(movie,custom=false){
    const id=++selection;
    cancelFrame();video.pause();failed=false;
    clip=movie;video.hidden=false;
    video.className=movie?"wd-finished wd-movie":"wd-atlas";
    if(custom&&!movie){
      failed=true;video.hidden=true;video.removeAttribute("src");video.load();control();return;
    }
    if(!movie&&!atlas){
      video.removeAttribute("src");video.load();
      try{
        lineup ||= readMedia("assets/wardrobe/lineup.mp4","video/mp4",controller.signal);
        const file=await lineup;
        if(disposed||selection!==id)return;
        atlas=URL.createObjectURL(file);
      }catch{
        lineup=null;
        if(!disposed&&selection===id)problem();
        return;
      }
    }
    video.src=movie||atlas;
    video.muted=true;
    sync();
  }
  function preference(){enabled=!reduced.matches;sync()}
  video.onplaying=()=>{control();schedule()};
  video.onpause=control;
  video.onerror=()=>{if(!failed)problem()};
  video.onloadeddata=()=>{
    if(!clip&&(video.videoWidth!==photos.length*w||video.videoHeight!==h))problem();
    else if(enabled)draw();
  };
  reduced.addEventListener("change",preference);
  document.addEventListener("visibilitychange",sync);
  return {
    select,change,sync,
    toggle(){enabled=video.paused;sync()},
    dispose(){
      disposed=true;controller.abort();if(atlas)URL.revokeObjectURL(atlas);cancelFrame();if(fade!==null)cancelAnimationFrame(fade);
      document.removeEventListener("visibilitychange",sync);
      reduced.removeEventListener("change",preference);
      video.onplaying=video.onpause=video.onerror=video.onloadeddata=null;
      video.pause();video.removeAttribute("src");video.load();
    }
  };
}

const categories=["Top","Layer","Pants","Shoes","Accessory"];
export async function openWardrobe(host,{onClose=()=>{},onWear=()=>{},model,fitness,views,signal,stylist}={}){
  if(!host||host.querySelector(".wd"))return;
  const root=document.createElement("section"),previous=document.activeElement;
  root.className="wd";
  root.setAttribute("role",fitness?"region":"dialog");
  if(!fitness)root.setAttribute("aria-modal","true");
  root.setAttribute("aria-label",fitness?"Sam’s character":"Sam's wardrobe");
  root.innerHTML=`
  <div class="wd-stage">
    <div class="wd-scene"><canvas width="941" height="1672" aria-label="Sam wearing the selected outfit"></canvas></div>
    <div class="wd-bar"><b>${icon("hanger")} Wardrobe</b>
    ${model?`<button data-act="model" aria-label="Original 3D viewer">${icon("cube")}3D</button>`:""}
    <button data-act="close" aria-label="Close wardrobe">${icon("close")}</button></div>
    <button data-act="prev" aria-label="Previous option">${icon("back")}</button>
    <button data-act="next" aria-label="Next option">${icon("next")}</button>
    <video class="wd-atlas" muted loop playsinline preload="auto" aria-hidden="true"></video>
    <button data-act="motion" hidden aria-label="Play animation"></button>
    <button data-act="zoom" aria-label="Zoom in" aria-pressed="false">${icon("zoom")}</button>
    <span class="wd-load">Loading wardrobe…</span>
  </div>
  <div class="wd-panel"><div class="wd-title" aria-live="polite"></div>
    <nav aria-label="Clothes"></nav><div class="wd-items"></div>
    <div class="wd-actions"><button data-act="closet">${icon("hanger")} My closet</button><button data-act="wear"></button></div>
  </div>
  <div class="wd-drawer" hidden></div>
  <div class="wd-msg" role="status" hidden></div>`;
  if(fitness){
    root.querySelector(".wd-bar").remove();
    root.querySelector(".wd-stage").after(fitness);
  }
  host.appendChild(root);
  const $=s=>root.querySelector(s),canvas=$("canvas"),drawer=$(".wd-drawer");
  const stage=$(".wd-stage"),panel=$(".wd-panel");
  const inFitness=()=>host.dataset.view==="fitness";
  function setDrawerOpen(open){
    drawer.hidden=!open;
    stage.inert=panel.inert=open;
    if(fitness)fitness.inert=views.inert=open;
    if(advisor)advisor.panel.inert=open;
  }
  let worn=readLook(),look=[...worn],tab=0,src,items=[],urls=new Map(),chosen=[],filter="All",active=null,timer,loading=false,screen="";
  const url=blob=>{if(!urls.has(blob))urls.set(blob,URL.createObjectURL(blob));return urls.get(blob)};
  function message(text){
    const msg=$(".wd-msg");msg.textContent=text;msg.hidden=false;clearTimeout(timer);
    timer=setTimeout(()=>msg.hidden=true,4200);
  }
  const motion=wardrobeMotion(stage,canvas,message);
  function zoom(){
    const on=root.classList.toggle("wd-closeup"),b=$('[data-act="zoom"]');
    b.setAttribute("aria-pressed",on);b.setAttribute("aria-label",on?"Full outfit":"Zoom in");
  }
  function dispose(){
    motion.dispose();clearTimeout(timer);removeEventListener("keydown",keys);
    for(const u of urls.values())URL.revokeObjectURL(u);
    root.remove();
  }
  signal?.addEventListener("abort",dispose,{once:true});
  function close(){
    if(!fitness){dispose();previous?.focus({preventScroll:true})}
    onClose();
  }
  function closeSheet(){
    setDrawerOpen(false);screen="";motion.sync();
    $('[data-style="history"]')?.focus({preventScroll:true});
  }
  function back(){
    if(screen==="history"){closeSheet();return}
    pending=[];
    if(screen==="sheet"){outfit(active);return}
    if(screen==="closet"){
      setDrawerOpen(false);screen="";motion.sync();$('[data-act="closet"]').focus();
    }else if(screen)closet();else close();
  }
  function keys(e){
    if(e.key==="Escape"&&!loading){e.preventDefault();back();return}
    if(inFitness()||views?.contains(e.target)||e.target.tagName==="SELECT")return;
    if(!screen && !panel.hidden && ["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();step(e.key==="ArrowLeft"?-1:1)}
    if(e.key==="Tab"&&(!fitness||screen)){
      const controls=[...(screen?drawer:root).querySelectorAll("button:not(:disabled),input:not([hidden]),select,a")].filter(b=>b.getClientRects().length);
      if(!controls.length)return;
      if(!root.contains(document.activeElement)||document.activeElement===(e.shiftKey?controls[0]:controls.at(-1))){
        e.preventDefault();(e.shiftKey?controls.at(-1):controls[0]).focus();
      }
    }
  }
  function centerSelection(){
    const row=$(".wd-items"),picked=row.querySelector('[aria-pressed=true]');
    if(!row.clientWidth)return;
    if(!picked){row.scrollTo(0,0);return}
    row.scrollLeft=Math.max(0,picked.offsetLeft-(row.clientWidth-picked.offsetWidth)/2);
    row.scrollTop=Math.max(0,picked.offsetTop-(row.clientHeight-picked.offsetHeight)/2);
  }
  if(fitness){
    const resize=new ResizeObserver(centerSelection);
    resize.observe($(".wd-items"));
    signal.addEventListener("abort",()=>resize.disconnect(),{once:true});
  }
  const advisor=stylist?.({
    root,signal,names,pieces,safe,message,openSheet,closeSheet,look:()=>look,
    loadCloset:()=>record(s=>s.getAll()),
    preview:outfit=>{look=outfit.slice();tab=0;render()},
    draw:(c,outfit)=>{
      if(!src)return;
      const ctx=c.getContext("2d");ctx.scale(c.width/941,c.height/1672);dress(ctx,src,outfit);
    }
  });
  function render(){
    if(src)motion.select(src,look);
    const idx=tab?look[tab-1]:which(look);
    $(".wd-title").innerHTML='<div><h2>'+title(look)+'</h2><p>'+pieces(look)+'</p></div><span>SAM</span>';
    if(fitness){
      const number=choices[tab].indexOf(idx)+1;
      $(".wd-title span").textContent=number?[number,choices[tab].length].map(n=>String(n).padStart(2,"0")).join(" / "):"";
    }
    $("nav").innerHTML=tabs.map((t,i)=>'<button data-act="tab" data-i="'+i+'" aria-pressed="'+(i===tab)+'">'+t+'</button>').join('');
    const row=$(".wd-items");
    row.classList.toggle("wd-rack",tab<2);
    row.innerHTML=choices[tab].map(i=>'<button data-act="pick" data-i="'+i+'" aria-pressed="'+(i===idx)+'"><img alt="" class="cut'+tab+'" src="'+photos[i]+'"><span>'+names[tab][i]+'</span>'+(i===idx?icon("tick"):"")+'</button>').join('');
    if(fitness)centerSelection();
    const wear=$('[data-act="wear"]');
    const same=Array.isArray(worn)&&worn.join()===look.join();
    wear.disabled=same||!src;wear.innerHTML=same?icon("tick")+" Equipped":"Equip outfit "+icon("next");
    advisor?.render();
  }
  function pick(i){if(tab)look[tab-1]=i;else look=presets[i].slice();render()}
  function step(d){
    if(inFitness()||advisor?.step(d))return;
    const options=choices[tab],n=options.length;
    const current=options.indexOf(tab?look[tab-1]:which(look));
    const start=current<0&&d<0?0:current;
    pick(options[(start+d+n)%n]);
  }
  function openSheet(page,label,body){
    const y=page===screen&&page==="closet"?drawer.scrollTop:0;
    const x=drawer.querySelector(".wd-filters")?.scrollLeft||0;
    screen=page;setDrawerOpen(true);motion.sync();
    drawer.innerHTML='<header><button data-act="back" aria-label="Back">'+icon("back")+'</button><h2>'+safe(label)+'</h2></header>'+body;
    drawer.scrollTop=y;if(page==="closet"&&x)drawer.querySelector(".wd-filters")?.scrollTo(x,0);drawer.querySelector("button").focus({preventScroll:true});
  }
  function closet(){
    const saved=items.filter(x=>x.kind==="Outfit"),clothes=items.filter(x=>x.kind!=="Outfit");
    const subset=clothes.filter(x=>filter==="All"||x.kind===filter);
    const tiles=subset.map(x=>'<div class="wd-piece"><button data-act="select" data-id="'+x.id+'" aria-pressed="'+chosen.includes(x.id)+'"><img alt="" src="'+url(x.blob)+'"><span>'+safe(x.name)+'</span><small>'+safe(x.kind)+'</small>'+icon("tick")+'</button><button data-act="edit" data-id="'+x.id+'" aria-label="Edit '+safe(x.name)+'">•••</button></div>').join("");
    openSheet("closet","My closet",`
      <p>Photos and videos stay in this browser. Select one piece per category to build a look.</p>
      <div class="wd-actions"><button data-act="snap">${icon("camera")} Camera</button><button data-act="files">${icon("plus")} Add clothes</button></div>
      <input hidden type="file" data-file="camera" accept="image/*" capture="environment">
      <input hidden type="file" data-file="clothes" accept="image/*" multiple>
      ${saved.length?`<h3>Saved outfits</h3><div class="wd-saved">${saved.map(x=>`<button data-act="outfit" data-id="${x.id}"><img src="${url(x.preview||x.parts[0].blob)}" alt=""><span>${safe(x.name)}</span><small>${x.clip?"Video ready":x.preview?"Try-on ready":"Photo set"}</small></button>`).join("")}</div>`:""}
      <h3>Clothes · ${clothes.length}</h3>
      ${clothes.length?`<div class="wd-filters">${["All",...categories].map(k=>`<button data-act="filter" aria-pressed="${k===filter}">${k}</button>`).join("")}</div>`:""}
      <div class="wd-grid">${tiles}</div>
      ${clothes.length?"":`<div class="wd-empty">${icon("hanger")}<h3>Start with a favorite tee</h3><p>Lay it flat in even light and photograph the whole piece. Use one photo per item.</p></div>`}
      ${chosen.length?`<div class="wd-actions wd-sticky"><button data-act="clear">Clear</button><button data-act="build">Build outfit (${chosen.length})</button></div>`:""}`);
  }
  let pending=[];
  function edit(x){
    active=x;
    openSheet("item",pending.length?"Add clothing":"Edit clothing",`
      <img class="wd-photo" src="${url(x.blob)}" alt="Selected piece">
      ${!pending.length&&advisor?advisor.controls(x):""}
      <label>Name<input name="item" maxlength="38" value="${safe(x.name)}" placeholder="Black tee"></label>
      <label>Category<select>${categories.map(k=>`<option ${k===x.kind?"selected":""}>${k}</option>`).join("")}</select></label>
      <div class="wd-actions">${pending.length?'<button data-act="skip">Skip</button>':'<button data-act="remove">Remove</button>'}
        <button data-act="store">Save piece${pending.length>1?" · "+pending.length+" left":""}</button></div>`);
  }
  function outfit(x){
    active=x;
    const saved=!!x.id;
    openSheet("outfit",saved?x.name:"New outfit",`
      ${x.preview?`<img class="wd-photo" src="${url(x.preview)}" alt="Outfit preview">`:""}
      <div class="wd-grid">${x.parts.map(p=>`<div class="wd-part"><img src="${url(p.blob)}" alt=""><span>${safe(p.name)}</span><small>${safe(p.kind)}</small></div>`).join("")}</div>
      ${saved&&advisor?advisor.controls(x):""}
      ${saved?`<h3>Try it on Sam</h3><p>Export the reference sheet and attach it to a Codex chat to request a realistic try-on. Add a finished photo or a full-length MP4 loop here. Equip a video to play it muted.</p>
      <div class="wd-actions"><button data-act="sheet">Export sheet</button><button data-act="preview">${x.preview?"Change":"Add"} preview</button></div>
      <input hidden type="file" data-file="preview" accept="image/*,video/mp4,.mp4">
      <div class="wd-actions"><button data-act="remove">Remove outfit</button>${x.preview?'<button data-act="custom">Equip outfit</button>':""}</div>`:
      `<label>Outfit name<input name="item" maxlength="38" placeholder="Weekend" value="${safe(x.name)}"></label>
      <p>Save this set of clothing photos first. Then export it for a realistic try-on.</p>
      <div class="wd-actions"><button data-act="back">Cancel</button><button data-act="save">Save outfit</button></div>`}`);
  }
  async function sheet(){
    const c=document.createElement("canvas");c.width=2400;c.height=2400;
    const g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,c.width,c.height);
    g.drawImage((await sources())[0],0,0,1351,2400);
    const rows=Math.ceil(active.parts.length/2),h=Math.min(1120,2360/rows);
    for(const [i,p] of active.parts.entries()){
      const img=await load(url(p.blob)),x=1375+i%2*508,y=16+Math.floor(i/2)*h;
      const s=Math.min(482/img.width,(h-82)/img.height);
      g.drawImage(img,x+(482-img.width*s)/2,y+60,img.width*s,img.height*s);
      g.fillStyle="#171822";g.font="bold 34px sans-serif";g.fillText(p.kind,x,y+40);
    }
    const image=c.toDataURL("image/jpeg",.95);
    openSheet("sheet","Try-on sheet",`
      <img class="wd-sheet" alt="Sam and selected clothing photos">
      <a class="wd-download">Save reference sheet</a>
      <p>Save this image or press and hold it to copy it. Attach it to your chat with Codex and ask to see yourself wearing the pieces on the right.</p>
      <p>Return to this outfit and choose Add preview to use the finished picture.</p>`);
    $(".wd-sheet").src=image;
    const a=$(".wd-download");a.href=image;a.download="Sam - "+active.name+".jpg";
  }
  function update(item){
    items=[item,...items.filter(x=>x.id!==item.id)];
    filter="All";
  }
  async function nextFile(){
    pending.shift();
    while(pending.length){
      try{
        const blob=await compress(pending[0]);
        if(!root.isConnected||!pending.length)return;
        edit({id:tokens(),kind:"Top",name:"",blob});return;
      }catch{pending.shift();message("Couldn’t open that photo. Try JPEG or PNG.")}
    }
    closet();
  }
  drawer.onchange=async e=>{
    const field=e.target;
    if(!field.files?.length||loading)return;
    loading=true;
    const files=Array.from(field.files);field.value="";
    try{
      if(field.dataset.file==="preview"){
        // Keep a JPEG for the closet thumbnail and the small map portrait.
        const file=files[0],clip=file.type==="video/mp4"||/\.mp4$/i.test(file.name)?file:null;
        const item={...active,preview:await compress(file,!!clip),clip};
        await record(s=>s.put(item));update(item);if(worn===item.id)await onWear();outfit(item);
      }else{pending=[null,...files];await nextFile()}
    }catch{message("Couldn’t save this file. Check the format and browser storage.")}
    finally{loading=false}
  };
  async function equip(value){
    localStorage.setItem(key,JSON.stringify(value));
    worn=value;
    await onWear();
    if(Array.isArray(value)){
      render();message("Outfit equipped on the map");
    }else{showCustom(items.find(x=>x.id===value))}
  }
  function showCustom(item){
    screen="";setDrawerOpen(false);
    advisor?.browse();worn=item.id;panel.hidden=true;root.classList.add("wd-custom");
    const photo=document.createElement("img");photo.src=url(item.preview);photo.alt=item.name;
    photo.className="wd-finished";stage.appendChild(photo);
    motion.change(item.clip?url(item.clip):null,true);
    const btn=document.createElement("button");btn.dataset.act="samples";btn.textContent="Browse looks";stage.appendChild(btn);
    if(!inFitness())btn.focus();
  }
  root.onclick=async e=>{
    const b=e.target.closest("button");if(!b||loading||fitness?.contains(b))return;
    const {act,id,i}=b.dataset;
    loading=true;
    try{
      if(b.dataset.style&&advisor){await advisor.handle(b);return}
      if(act==="close")close();
      if(act==="back")back()
      if(act==="model"){close();model()}
      if(act==="samples"){
        root.classList.remove("wd-custom");$("img.wd-finished").remove();b.remove();panel.hidden=false;render();motion.change(null);
      }
      if(act==="tab"){tab=+i;render()}
      if(act==="pick")pick(+i);
      if(act==="zoom")zoom();
      if(act==="motion")motion.toggle();
      if(act==="prev"||act==="next")step(act==="next"?1:-1);
      if(act==="wear")await equip([...look]);
      if(act==="closet"){
        try{items=await record(s=>s.getAll());closet()}catch{message("Allow local browser storage to use your closet.")}
      }
      if(act==="filter"){filter=b.textContent;closet()}
      if(act==="snap"||act==="files"||act==="preview")$('[data-file="'+({snap:"camera",files:"clothes",preview:"preview"})[act]+'"]').click();
      if(act==="select"){
        const item=items.find(x=>x.id===id);
        chosen=chosen.includes(id)?chosen.filter(v=>v!==id):[...chosen.filter(v=>items.find(x=>x.id===v)?.kind!==item.kind),id];
        closet();
      }
      if(act==="clear"){chosen=[];closet()}
      if(act==="edit")edit(items.find(x=>x.id===id));
      if(act==="outfit")outfit(items.find(x=>x.id===id));
      if(act==="skip")await nextFile();
      if(act==="store"){
        const kind=drawer.querySelector("select").value,name=$('[name="item"]').value.trim()||kind;
        const item={...active,name,kind};
        await record(s=>s.put(item));update(item);chosen=chosen.filter(v=>v!==item.id);
        await nextFile();
      }
      if(act==="remove"){
        if(!confirm("Remove "+active.name+" from this browser? Saved sets keep their own copies."))return;
        await record(s=>s.delete(active.id));items=items.filter(x=>x.id!==active.id);chosen=chosen.filter(v=>v!==active.id);
        if(worn===active.id)await equip([...look]);
        closet();
      }
      if(act==="build")outfit({parts:chosen.map(id=>items.find(x=>x.id===id)),name:"Outfit "+(1+items.filter(x=>x.kind==="Outfit").length),kind:"Outfit"});
      if(act==="save"){
        const item={...active,id:tokens(),name:$('[name="item"]').value.trim()||active.name};
        await record(s=>s.put(item));update(item);chosen=[];outfit(item);
      }
      if(act==="sheet")await sheet();
      if(act==="custom")await equip(active.id);
      if(!b.isConnected&&i!==undefined)root.querySelector('[data-act="'+act+'"][data-i="'+i+'"]')?.focus({preventScroll:true});
    }catch{message("Couldn’t save that change. Check local storage and try again.")}
    finally{loading=false}
  };
  let start;
  stage.onpointerdown=e=>{if(e.target===canvas){start=e.clientX;stage.setPointerCapture(e.pointerId)}};
  stage.onpointercancel=()=>start=null;
  stage.onpointerup=e=>{if(start!=null){const dx=e.clientX-start;start=null;if(Math.abs(dx)>35)step(dx>0?-1:1);else zoom()}};
  addEventListener("keydown",keys);
  render();$('[data-act="close"]')?.focus({preventScroll:true});
  try{
    src=await sources();
    if(!root.isConnected)return;
    $(".wd-load").hidden=true;render();
    const custom=await currentCustom();
    if(root.isConnected&&custom?.preview&&!screen)showCustom(custom);
    else if(root.isConnected)motion.change(null);
  }catch{if(root.isConnected)$(".wd-load").textContent="Couldn’t load looks. Close and reopen."}
}
async function currentCustom(){
  try{
    const id=JSON.parse(localStorage.getItem(key));
    if(typeof id==="string")return await record(s=>s.get(id));
  }catch{}
}
export async function portraitMarker(){
  const custom=await currentCustom();
  if(!custom?.preview)return (await sources())[readLook()[0]];
  const url=URL.createObjectURL(custom.preview);
  try{return await load(url)}finally{URL.revokeObjectURL(url)}
}
