// IDs match the established wardrobe indices. Each recipe orders pieces by
// suitability. Combinations are assembled from the same cuts as the live preview.
export const occasions = {
  work:   ["Meeting",     [1,6,2],       [1,2,0], [1,0,2], "A clean collar or a structured layer for work."],
  campus: ["Campus",      [6,2,5,0,1],   [0,1,2], [0,2,1], "Easy layers and campus colors for class."],
  dinner: ["Dinner",      [1,2,0,6],     [2,1,0], [1,2,0], "Dark denim or warm neutrals for a night out."],
  game:   ["Game day",    [3,4,5,6],     [0,2,1], [0,2],   "Team colors up top, simple sneakers below."],
  casual: ["Everyday",    [5,0,2,6,4,3,1],[0,2,1],[0,2,1], "An easy everyday mix from your closet."],
  travel: ["Travel",      [2,0,5,6],     [2,0,1], [2,0],   "Low-key colors and sneakers for the trip."],
  formal: ["Dressy event",[1,6,2],       [2,1],   [1],     "Closest options in your closet. No formalwear yet."],
  active: ["Workout",     [6,5,4,3],     [2,0],   [0,2],   "For the trip to the gym. No workout bottoms yet."],
  studio: ["On camera",   [0,1,2,6],     [2,0,1], [2,0,1], "Simple layers keep the focus on your face."]
};
export const idOf=look=>look.join(".");
export const isLook=id=>typeof id==="string"&&/^[0-6]\.[0-2]\.[0-2]$/.test(id);
export const partsOf=look=>look.map((n,i)=>i+"."+n);

export function readProfile(text){
  if(!text)return {likes:[],passes:[],wears:[]};
  const p=JSON.parse(text);
  const valid=id=>isLook(id)||typeof id==="string"&&/^(saved|item):[a-zA-Z0-9-]+$/.test(id);
  if(!Array.isArray(p?.likes)||!p.likes.every(valid)||!Array.isArray(p.passes)||!p.passes.every(isLook)||
    !Array.isArray(p.wears)||!p.wears.every(w=>valid(w?.id)&&/^\d{4}-\d\d-\d\d$/.test(w.day)&&
      Array.isArray(w.parts)&&w.parts.every(k=>typeof k==="string"&&/^([0-2]\.[0-6]|item:[a-zA-Z0-9-]+)$/.test(k))))throw Error("Invalid wardrobe history");
  return p;
}

// A wear is an explicit confirmation, once per outfit per day. Shared pieces
// count once on the same day even when the rest of the outfit changed.
export function change(p,action,id,day,parts){
  if(action==="log"){
    const exists=p.wears.some(w=>w.id===id&&w.day===day);
    return {...p,wears:exists?p.wears.filter(w=>w.id!==id||w.day!==day):[{day,id,parts},...p.wears]};
  }
  const own=action==="like"?"likes":"passes",other=own==="likes"?"passes":"likes";
  return {...p,[own]:p[own].includes(id)?p[own].filter(k=>k!==id):[id,...p[own]],
    [other]:p[other].filter(k=>k!==id)};
}
export function counts(wears){
  const days=new Map();
  for(const w of wears)for(const part of w.parts){
    if(!days.has(part))days.set(part,new Set());
    days.get(part).add(w.day);
  }
  return [...days].map(([part,set])=>({part,count:set.size,last:[...set].sort().at(-1)}))
    .sort((a,b)=>b.count-a.count||b.last.localeCompare(a.last));
}

export function suggestions(kind,p,today){
  const [,tops,pants,shoes]=occasions[kind];
  const scores=new Map(),ranked=[];
  function learn(id,points){
    if(!isLook(id))return;
    partsOf(id.split(".")).forEach((part,i)=>scores.set(part,(scores.get(part)||0)+points*(i===0?1:.55)));
  }
  p.likes.forEach(id=>learn(id,3));
  p.passes.forEach(id=>learn(id,-1.2));
  p.wears.forEach(w=>learn(w.id,.45));
  const recent=new Set(p.wears.filter(w=>w.day===today).map(w=>w.id));
  for(const [a,top] of tops.entries())for(const [b,pant] of pants.entries())for(const [c,shoe] of shoes.entries()){
    const look=[top,pant,shoe],id=idOf(look);
    if(p.passes.includes(id))continue;
    // Favor a matching shoe and trouser combination. Bound the learned boost
    // so that a staple cannot replace the entire event-specific selection.
    const pairing=[[0,2,1],[1,0,2],[2,1,0]][pant].indexOf(shoe);
    const affinity=partsOf(look).reduce((sum,k)=>sum+Math.max(-3,Math.min(4,scores.get(k)||0)),0);
    const score=-a*1.55-b*1.25-c*.95-pairing*.65+affinity+(p.likes.includes(id)?8:0)-(recent.has(id)?5:0);
    ranked.push({look,score});
  }
  // Present three distinct outfits, not three shirts on the same base.
  const result=[];
  while(result.length<3){
    const candidates=ranked.filter(x=>!result.some(r=>r[0]===x.look[0]));
    if(!candidates.length)break;
    const best=candidates.sort((a,b)=>b.score-a.score)[0];
    result.push(best.look);
    for(const x of candidates){
      if(x.look[1]===best.look[1])x.score-=2.5;
      if(x.look[2]===best.look[2])x.score-=2;
    }
  }
  return result;
}

export function upcoming(events,day,time){
  if(!Array.isArray(events))return [];
  return events.filter(e=>typeof e?.day==="string"&&/^\d{4}-\d\d-\d\d$/.test(e.day)&&
    new Date(e.day+"T00:00Z").toJSON()?.slice(0,10)===e.day&&typeof e.time==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)&&
    typeof e.kind==="string"&&Object.hasOwn(occasions,e.kind)&&(e.day>day||e.day===day&&e.time>=time))
    .sort((a,b)=>(a.day+a.time).localeCompare(b.day+b.time));
}

// Calendar files are read on the phone. Only the time and a coarse dress
// context survive parsing. Don't expand recurring series or guess time zones.
function contextFor(title){
  const matches=[
    ["formal",/\b(wedding|gala|black tie|formal)\b/i],
    ["studio",/\b(film|filming|shoot|recording|podcast|studio|on camera)\b/i],
    ["active",/\b(gym|workout|training|fitness|run|lift|yoga)\b/i],
    ["game",/\b(game|kickoff|stadium|football|basketball|soccer|seahawks|tailgate)\b/i],
    ["campus",/\b(class|lecture|exam|campus|university|school)\b/i],
    ["dinner",/\b(date night|dinner|restaurant|party|concert|drinks)\b/i],
    ["travel",/\b(flight|airport|travel|trip)\b/i],
    ["work",/\b(meeting|standup|stand-up|interview|sync|office|work|client|call|demo|presentation|review)\b/i]
  ];
  return matches.find(([,pattern])=>pattern.test(title))?.[0]||"casual";
}
const zoneParts=(date,zone)=>Object.fromEntries(new Intl.DateTimeFormat("en-CA",{
  timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"
}).formatToParts(date).map(p=>[p.type,p.value]));
function startTime(line){
  const match=/^DTSTART(?:;[^:]*)?:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(?:\d\d)?(Z?)$/i.exec(line);
  if(!match)return null;
  const [,y,m,d,h,min,utc]=match,zone=utc?"UTC":line.match(/;TZID="?([^";:]+)"?/i)?.[1]||"America/Boise";
  const local=y+"-"+m+"-"+d+"T"+h+":"+min;
  const nominal=Date.parse(local+":00Z");
  if(!Number.isFinite(nominal)||new Date(nominal).toISOString().slice(0,16)!==local)return null;
  let stamp=nominal;
  for(let i=0;i<3;i++){
    const p=zoneParts(stamp,zone);
    const seen=p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute;
    if(seen===local){
      const b=zoneParts(stamp,"America/Boise");
      return {day:b.year+"-"+b.month+"-"+b.day,time:b.hour+":"+b.minute};
    }
    stamp+=nominal-Date.parse(seen+":00Z");
  }
  return null;
}
export function fromCalendar(text,day,time,last){
  const events=[];
  let skipped=0;
  for(const block of text.replace(/\r?\n[ \t]/g,"").split(/^BEGIN:VEVENT\s*$/im).slice(1)){
    const end=block.search(/^END:VEVENT\s*$/im);
    if(end<0){skipped++;continue}
    const lines=block.slice(0,end).split(/\r?\n/);
    if(lines.some(s=>/^STATUS:CANCELLED$/i.test(s)))continue;
    if(lines.some(s=>/^(RRULE|RDATE|RECURRENCE-ID)[:;]/i.test(s))){skipped++;continue}
    const title=lines.find(s=>/^SUMMARY[:;]/i.test(s))||"";
    try{
      const start=startTime(lines.find(s=>/^DTSTART[:;]/i.test(s))||"");
      if(!start){skipped++;continue}
      if(start.day>=day&&start.day<=last)events.push({...start,kind:contextFor(title.slice(title.indexOf(":")+1))});
    }catch{skipped++}
  }
  return {events:upcoming(events,day,time),skipped};
}
