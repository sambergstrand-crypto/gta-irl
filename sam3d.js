import {readMedia} from "./media.js";
// The map plays a small idle loop. Only the full-screen viewer loads Three.js and the rig.
const FILE="assets/sam.glb",H=1.8,still=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
const dpr=()=>Math.min(devicePixelRatio||1,2);
let gltfP=null;
// smooth cut-out hair edges (needs the renderer's antialias:true)
const smooth=g=>{g.scene.traverse(o=>{if(o.isMesh)for(const m of[].concat(o.material))if(m.alphaTest>0){m.alphaToCoverage=true;m.alphaTest=.3;
  // keep the canvas solid where hair overlaps, or the page background shows through as blue flecks
  m.blending=THREE.CustomBlending;m.blendSrc=THREE.OneFactor;m.blendDst=THREE.ZeroFactor;m.blendSrcAlpha=THREE.OneFactor;m.blendDstAlpha=THREE.OneFactor}});return g};
let THREE,RoomEnvironment;
async function load(){
  THREE=await import("three");
  const [{GLTFLoader},env]=await Promise.all([
    import("./vendor/three/examples/jsm/loaders/GLTFLoader.js"),
    import("./vendor/three/examples/jsm/environments/RoomEnvironment.js")
  ]);
  RoomEnvironment=env.RoomEnvironment;
  if(!gltfP)gltfP=readMedia(FILE,"model/gltf-binary").then(file=>file.arrayBuffer()).then(bytes=>new GLTFLoader().parseAsync(bytes,"")).then(smooth).catch(e=>{gltfP=null;throw e});
  return gltfP;
}
function rig(){ // fresh clone + mixer per view; geometry/materials stay shared
  return Promise.all([load(),import("./vendor/three/examples/jsm/utils/SkeletonUtils.js")]).then(([g,{clone}])=>{const root=clone(g.scene),box=new THREE.Box3().setFromObject(root),s=H/(box.max.y-box.min.y||H);root.scale.setScalar(s);
    const holder=new THREE.Group();holder.add(root);const mixer=new THREE.AnimationMixer(root),acts={};
    for(const n of["Idle","Walk"]){const c=THREE.AnimationClip.findByName(g.animations,n)||(n==="Idle"?g.animations[0]:null);if(c){acts[n]=mixer.clipAction(c,root).setLoop(THREE.LoopRepeat,Infinity)}}
    return{holder,mixer,acts,cur:null,play(n){const a=acts[n];if(!a||this.cur===a)return;a.reset().play();if(this.cur){if(still())this.cur.stop();else this.cur.crossFadeTo(a,.25,false)}this.cur=a}}});
}
function lights(scene,r){
  const pm=new THREE.PMREMGenerator(r),room=new RoomEnvironment(),rt=pm.fromScene(room,.04);
  scene.environment=rt.texture;scene.environmentIntensity=.28;
  pm.dispose();room.dispose();scene.userData.rt=rt;
  scene.add(new THREE.HemisphereLight(0xffede3,0xe59685,.54));
  const key=new THREE.DirectionalLight(0xffc7a3,1.75);
  key.position.set(-3.2,4.5,3.6);key.target.position.y=1;
  key.castShadow=true;key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-.86,right:.86,top:1.17,bottom:-1.17,near:.3,far:12});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.0018;key.shadow.bias=-.00016;key.shadow.radius=2;
  const rim=new THREE.DirectionalLight(0xffa150,5.8);rim.position.set(1.38,.71,-2.15);
  const edge=new THREE.DirectionalLight(0xffcf99,.7);edge.position.set(-2,1,-1.65);
  rim.position.y+=1;
  rim.target.position.y=1;
  rim.castShadow=true;
  rim.shadow.copy(key.shadow);
  rim.shadow.normalBias=.001;
  rim.shadow.bias=-.00008;
  scene.add(key,key.target,rim,rim.target,edge);
  return [key,rim];
}
function mkRenderer(cv){const r=new THREE.WebGLRenderer({canvas:cv,alpha:true,antialias:true,powerPreference:"default"});r.outputColorSpace=THREE.SRGBColorSpace;r.toneMapping=THREE.ACESFilmicToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFShadowMap;r.toneMappingExposure=1.02;r.setClearColor(0,0);r.setPixelRatio(dpr());return r}
function shadowMesh(){
  const c=document.createElement("canvas");c.width=c.height=128;const x=c.getContext("2d"),g=x.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,"rgba(0,0,0,.55)");g.addColorStop(1,"rgba(0,0,0,0)");x.fillStyle=g;x.fillRect(0,0,128,128);
  const t=new THREE.CanvasTexture(c),m=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1.3),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.y=.003;return m;
}

import {openWardrobe,portraitMarker} from "./wardrobe.js";
let marker, sheet, timer, sel, portrait;
async function refreshPortrait(){
  try{portrait=await portraitMarker()}catch{portrait=null}
  paintMarker();
}
function wardrobe(){
  openWardrobe(document.getElementById("scr"),{onWear:refreshPortrait,model:openSelect});
}
function paintMarker(){
  clearTimeout(timer);
  if(!marker?.isConnected||document.hidden||sel)return;
  const ctx=marker.getContext("2d"),frame=still()?0:Math.floor(performance.now()*.012)%48;
  ctx.clearRect(0,0,120,168);
  if(portrait){
    const side=Math.min(portrait.width*.72,portrait.height*.56);
    ctx.save();
    ctx.beginPath();ctx.arc(60,101,54,0,Math.PI*2);
    ctx.shadowColor="#20162e99";ctx.shadowBlur=9;ctx.fill();ctx.shadowBlur=0;
    ctx.clip();ctx.drawImage(portrait,(portrait.width-side)/2,0,side,side,6,47,108,108);
    ctx.lineWidth=11;ctx.strokeStyle="#181722";ctx.stroke();
    ctx.lineWidth=6;ctx.strokeStyle="#93f5d5";ctx.stroke();ctx.restore();
    return;
  }
  if(!sheet)return;
  ctx.drawImage(sheet,frame%8*120,Math.floor(frame/8)*168,120,168,0,0,120,168);
  if(!still())timer=setTimeout(paintMarker,1000/12);
}
document.addEventListener("visibilitychange",paintMarker);
export async function ready(){
  sheet=new Image();sheet.src="assets/sam-idle.webp";try{await sheet.decode()}catch{sheet=null}
  marker=document.createElement("canvas");marker.className="sam3d";
  marker.width=120;marker.height=168;marker.style.width="60px";marker.style.height="84px";
  marker.tabIndex=0;marker.setAttribute("role","button");marker.setAttribute("aria-label","View Sam");
  let down;
  marker.onpointerdown=e=>{e.stopPropagation();down=[e.clientX,e.clientY]};
  marker.onclick=e=>{
    e.stopPropagation();
    if(!e.detail||(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<8))wardrobe();
  };
  marker.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();wardrobe()}};
  refreshPortrait();
  return {attach,openSelect,wardrobe,refreshPortrait};
}
function attach(el){
  if(!marker)return false;
  el.appendChild(marker);requestAnimationFrame(paintMarker);return true;
}

function portraitControls(rg){
  const head=rg.holder.getObjectByName("Head"),q=head?.quaternion.clone(),rest=new THREE.Quaternion(),tilt=new THREE.Vector3(0,0,1);
  const neutral={Smirk:.09,LookLeft:.95},grin={Grin:1},channels=[];
  rg.holder.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    // Reduce glare on the eyes and leather in the warm backlight.
    const mat=o.material;
    if(mat.name==="Eyes"){
      mat.roughness=.24;
      mat.color.setRGB(.33,.244,.212);
    }else if(mat.name.startsWith("Cognac")){
      mat.roughness=.74;
      mat.color.setRGB(.32,.27,.23);
    }else if(mat.name.startsWith("Skin")){
      mat.color.setRGB(.68,.495,.45);
      mat.normalScale.set(.6,.6);
    }
    for(const [name,i] of Object.entries(o.morphTargetDictionary||{})){
      if(name==="Blink")continue;
      const weights=o.morphTargetInfluences;
      channels.push({weights,i,live:weights[i],neutral:neutral[name]||0,grin:grin[name]||0});
    }
  });
  // Restore unmodified clip values before each tick. Three skips tracks with unchanged samples.
  return (dt,close,smile)=>{
    if(head)head.quaternion.copy(q);
    for(const c of channels)c.weights[c.i]=c.live;
    rg.mixer.update(dt);
    if(head){q.copy(head.quaternion);head.quaternion.slerp(rest.setFromAxisAngle(tilt,.094*smile),.83*close)}
    for(const c of channels){
      c.live=c.weights[c.i];
      c.weights[c.i]=c.live*(1-close)+close*(c.neutral*(1-smile)+c.grin*smile);
    }
  };
}

export async function openSelect(){
  const host=document.getElementById("scr");
  if(sel||!host)return;
  const ov=document.createElement("div"),previous=document.activeElement;
  ov.id="samsel";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");
  ov.setAttribute("aria-label","Sam");ov.setAttribute("aria-busy","true");
  ov.innerHTML=`<canvas></canvas><h2>SAM</h2><div class="sh">Drag to turn · Pinch or scroll to zoom</div>
    <div class="sb glass"><button data-a="Portrait" class="chip on">Portrait</button><button data-a="Smile" class="chip">Smile</button><button data-a="Idle" class="chip">Idle</button><button data-a="Walk" class="chip">Walk</button></div>
    <button class="sx glass" aria-label="Close">&#10005;</button><div class="glass" role="status">Loading Sam…</div>`;
  sel=ov;host.appendChild(ov);paintMarker();
  const cv=ov.querySelector("canvas"),status=ov.querySelector("[role=status]"),exit=ov.querySelector(".sx");
  let r,sc,cam,rg,sh,ro,keyLight,raf=0,last=0;
  const key=e=>{if(e.key==="Escape")close()};
  function close(){
    if(sel!==ov)return;
    cancelAnimationFrame(raf);removeEventListener("keydown",key);
    document.removeEventListener("visibilitychange",kick);ro?.disconnect();
    sc?.userData.rt?.dispose();keyLight?.forEach(light=>light.shadow.dispose());
    if(sh){sh.material.map.dispose();sh.material.dispose();sh.geometry.dispose()}
    if(r){r.dispose();r.forceContextLoss()}
    ov.remove();sel=null;paintMarker();previous?.focus();
  }
  addEventListener("keydown",key);exit.onclick=close;exit.focus();
  try{
    rg=await rig();if(sel!==ov)return;
    r=mkRenderer(cv);sc=new THREE.Scene();keyLight=lights(sc,r);
    sh=shadowMesh();sc.add(sh,rg.holder);cam=new THREE.PerspectiveCamera(21,1,.03,30);
  }catch(e){console.error("Sam viewer",e);status.textContent="Couldn’t load the character. Close and try again.";return}
  const update=portraitControls(rg);
  rg.play("Idle");
  const views={Portrait:[-.563,1,0],Smile:[-.065,1,1],Idle:[-.15,0,0],Walk:[-.39,0,0]};
  let [yaw,zoom,smile]=views.Portrait,angle=yaw,z=zoom,grin=smile,portrait=1,face=1;
  let bodyHeight,bodyY,faceHeight,faceY;
  function fit(){
    const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
    const top=exit.offsetTop+exit.offsetHeight+6,bottom=h-ov.querySelector(".sh").offsetTop+10;
    bodyHeight=Math.max(1.93*h/Math.max(120,h-top-bottom),.92*h/w);
    bodyY=.9+(top-bottom)*bodyHeight/(2*h);
    faceHeight=Math.max(.445,.252*h/w,.30*h/Math.max(110,h-top-bottom));
    faceY=1.8-(.5-Math.max(.12,top/h))*faceHeight;
    r.setPixelRatio(dpr());r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();kick();
  }
  function tick(t){
    raf=0;if(sel!==ov||document.hidden)return;
    const dt=last?Math.min((t-last)*.001,.06):0;last=t;
    const a=still()?1:1-Math.exp(-13*dt);
    angle+=(yaw-angle)*a;z+=(zoom-z)*a;grin+=(smile-grin)*a;face+=(portrait-face)*a;
    const height=bodyHeight*Math.pow(faceHeight*(1+.295*grin)/bodyHeight,z);
    // Keep the hair in frame as the perspective camera travels from feet to face.
    const ratio=(bodyHeight-height)/(bodyHeight-faceHeight);
    const y=bodyY+(faceY-bodyY)*ratio;
    cam.position.set(((.012-.016*grin)*Math.cos(angle)+.077*Math.sin(angle))*z,y,.085+height/(2*Math.tan(cam.fov*Math.PI/360)));
    rg.holder.rotation.y=angle;
    const animate=!still()||rg.cur===rg.acts.Walk;
    update(animate?dt:0,face,grin);
    try{r.render(sc,cam)}catch(e){
      console.error("Sam render",e);
      ov.setAttribute("aria-busy","true");status.textContent="Couldn’t display Sam. Close and try again.";ov.appendChild(status);
      return;
    }
    if(status.isConnected){status.remove();ov.setAttribute("aria-busy","false")}
    if(animate)kick();
  }
  function kick(){if(!raf&&sel===ov&&!document.hidden)raf=requestAnimationFrame(tick)}
  fit();ro=new ResizeObserver(fit);ro.observe(cv);
  document.addEventListener("visibilitychange",kick);cv.addEventListener("webglcontextlost",close);
  const pointers=new Map();let distance;
  const zoomTo=value=>{zoom=THREE.MathUtils.clamp(value,0,1.24);kick()};
  cv.onpointerdown=e=>{pointers.set(e.pointerId,e);cv.setPointerCapture(e.pointerId)};
  cv.onpointermove=e=>{
    const old=pointers.get(e.pointerId);if(!old)return;
    pointers.set(e.pointerId,e);
    if(pointers.size===2){
      const [a,b]=pointers.values(),d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
      if(distance&&d)zoomTo(zoom+Math.log(d/distance)/Math.log(bodyHeight/faceHeight));
      distance=d;
    }else if(pointers.size===1){yaw+=(e.clientX-old.clientX)*.012;kick()}
  };
  cv.onpointerup=cv.onpointercancel=cv.onlostpointercapture=e=>{pointers.delete(e.pointerId);distance=0};
  cv.addEventListener("wheel",e=>{e.preventDefault();zoomTo(zoom-e.deltaY*.0014)},{passive:false});
  const buttons=ov.querySelectorAll(".sb button");
  for(const b of buttons){
    b.setAttribute("aria-pressed",String(b.classList.contains("on")));
    b.onclick=()=>{
      for(const x of buttons){x.classList.toggle("on",x===b);x.setAttribute("aria-pressed",String(x===b))}
      const mode=b.dataset.a;
      [yaw,portrait,smile]=views[mode];zoom=portrait;
      angle=yaw+Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw));
      rg.play(mode==="Walk"?"Walk":"Idle");kick();
    };
  }
}
