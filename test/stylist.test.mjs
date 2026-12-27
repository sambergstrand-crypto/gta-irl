import test from "node:test";
import assert from "node:assert/strict";
import {readProfile,change,suggestions,counts,upcoming,occasions,idOf,partsOf,isLook} from "../style-engine.mjs";
const today="2026-12-27", yesterday="2026-12-26", empty=readProfile(null);

test("occasion changes all three previews without logging a wear",()=>{
  for(const kind of Object.keys(occasions)){
    const choices=suggestions(kind,empty,today);
    assert.equal(new Set(choices.map(l=>l[0])).size,3);
    assert.ok(choices.every(l=>isLook(idOf(l))));
    assert.ok(new Set(choices.map(l=>l[1])).size>1);
  }
  assert.equal(suggestions("game",empty,today)[0][0],3);
  assert.equal(suggestions("work",empty,today)[0][0],1);
  assert.deepEqual(empty.wears,[]);
});
test("a favorite rises, a pass hides that exact outfit, and restoring makes it eligible again",()=>{
  const look=suggestions("dinner",empty,today)[1],id=idOf(look);
  const liked=readProfile(JSON.stringify(change(empty,"like",id)));
  assert.deepEqual(suggestions("dinner",liked,today)[0],look);
  const passed=change(liked,"pass",id);
  assert.equal(passed.likes.length,0);
  assert.ok(!suggestions("dinner",passed,today).some(l=>idOf(l)===id));
  assert.deepEqual(change(passed,"pass",id),empty);
  assert.notEqual(suggestions("game",liked,today)[0][0],look[0]);
});
test("wearing two looks on the same day counts shared pieces once, across days twice, with reversible history",()=>{
  const a=[3,0,0],b=[4,0,0];
  let p=change(empty,"log",idOf(a),today,partsOf(a));
  assert.notDeepEqual(suggestions("game",p,today)[0],a);
  p=change(p,"log",idOf(b),today,partsOf(b));
  assert.equal(counts(p.wears).length,4);
  assert.ok(counts(p.wears).every(e=>e.count===1));
  p=change(p,"log",idOf(b),yesterday,partsOf(b));
  assert.equal(counts(p.wears)[0].count,2);
  p=change(p,"log",idOf(b),today);
  assert.equal(counts(p.wears).find(e=>e.part==="0.4").count,1);
  assert.equal(counts(p.wears).find(e=>e.part==="1.0").count,2);
});
test("individual uploads and photo sets share item counts, and corrupt profiles fail closed",()=>{
  let p=change(empty,"log","saved:one",today,["item:tee","item:shoes"]);
  p=change(p,"log","item:tee",today,["item:tee"]);
  assert.equal(counts(readProfile(JSON.stringify(p)).wears).length,2);
  assert.throws(()=>readProfile('{"likes":["bad"]}'));
  assert.throws(()=>readProfile(JSON.stringify({...p,passes:["9.9.9"]})));
});
test("planned occasions use Boise day and time, skip past or malformed rows and sort chronologically",()=>{
  const now={day:today,time:"18:00",kind:"dinner"},later={...now,time:"20:00"};
  assert.deepEqual(upcoming([later,{...now,time:"17:59"},{...now,day:yesterday},null,{...now,kind:"constructor"},
    {...now,day:"2027-02-30"},now],today,"18:00"),[now,later]);
});

import {fromCalendar} from "../style-engine.mjs";
test("calendar file keeps only supported future times in Boise and coarse occasion types",()=>{
  const file=[
    "SUMMARY:Client meeting\nDTSTART:20261228T023000Z\nLOCATION:private",
    "SUMMARY:Team din\n ner\nDTSTART;TZID=America/New_York:20261227T233000",
    "SUMMARY:Weekly\nRRULE:FREQ=WEEKLY\nDTSTART:20261227T210000",
    "SUMMARY:Cancelled\nSTATUS:CANCELLED\nDTSTART:20261227T210000",
    "SUMMARY:Gym\nDTSTART:20261227T130000",
    "SUMMARY:All day\nDTSTART;VALUE=DATE:20261228",
    "SUMMARY:Game\nDTSTART;TZID=Invalid/Zone:20261228T120000",
    "SUMMARY:Far away\nDTSTART:20270227T120000"
  ].map(x=>"BEGIN:VEVENT\n"+x+"\nEND:VEVENT").join("\n").replaceAll("\n","\r\n");
  assert.deepEqual(fromCalendar(file,today,"18:00","2027-01-26"),{skipped:3,events:[
    {day:today,time:"19:30",kind:"work"},{day:today,time:"21:30",kind:"dinner"}]});
});
