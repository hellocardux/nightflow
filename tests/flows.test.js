import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../engine.js";
import * as DB from "../storage.js";
import {text,handbook} from "../i18n.js";
import {readFileSync,existsSync} from "node:fs";
import {runInNewContext} from "node:vm";

const names=n=>Array.from({length:n},(_,i)=>"Seat "+i);
const start=(n=12,options={})=>E.createGameFromPreview(E.createPreview(names(n)),options);
const by=(g,id)=>g.players.find(p=>p.roleId===id);

test("reject a late addition, rename or seat change",()=>{
  const draft=E.createPreview(names(8));
  for(const list of [names(9),names(8).reverse(),["Alba",...names(8).slice(1)]]){
    assert.throws(()=>E.createGameFromPreview(draft,{},list),/stale/);
  }
});
test("all 51 presets pass the same checks as a manual deck",()=>{
  for(let n=8;n<=24;n++)for(const opt of E.setupOptions(n)){
    const g=E.createGameFromPreview(E.createPreview(names(n),opt.id));
    assert.deepEqual(E.assignmentWarnings(g.players),[]);
    assert.deepEqual(DB.validate(g),g);
  }
});
test("the first night option only spares players on night one",()=>{
  const g=start(12,{firstNightModeratorKilledEnabled:true});
  g.current.night.wolfTargetId=by(g,"villager").id;
  assert.equal(E.targets(g,"werewolf").length,0);
  assert.deepEqual(E.advance(g).current.night.pendingDeaths,[]);
  g.counters.nightNumber=2;
  assert.equal(E.advance(g).current.night.pendingDeaths.length,1);
});
test("hamster sighting alone is not lethal when the guard saves a player",()=>{
  const g=start(16);
  g.counters.nightNumber=2;
  g.current.night.seerTargetId=by(g,"werehamster").id;
  g.current.night.guardTargetId=g.current.night.wolfTargetId=by(g,"villager").id;
  assert.equal(E.advance(g).current.night.pendingDeaths.length,0);
  g.current.night.guardTargetId="";
  assert.equal(E.advance(g).current.night.pendingDeaths.length,2);
});
test("copied Seer still acts after the original becomes a ghost",()=>{
  const g=start(16);
  by(g,"seer").status="Ghost";
  by(g,"mythomaniac").copiedRoleId="seer";
  g.counters.nightNumber=3;
  g.current.night.seerTargetId=by(g,"werewolf").id;
  assert.equal(E.advance(g).current.night.seerSawWolf,true);
});
test("inactive guard is called but has no selectable target",()=>{
  const g=start();
  g.counters.nightNumber=2;
  const guard=by(g,"bodyguard");
  assert.ok(!E.targets(g,"bodyguard").includes(guard));
  guard.status="Ghost";
  assert.ok(E.calls(g).includes("bodyguard"));
  assert.equal(E.targets(g,"bodyguard").length,0);
});
test("single ballot - two cycles preserve saved state for small, standard and large groups",()=>{
  for(const n of [8,12,24]){
    let g=start(n,{votingMode:"single"});
    for(let i=1;i<=2;i++){
      g=E.advance(E.advance(E.advance(g)));
      for(const voter of E.vote1Voters(g)) E.cast(g,voter.id,E.active(g,"villager")[0].id);
      g=DB.validate(E.advance(g));
      assert.equal(g.phase,"Execution");
      assert.equal(g.undo.snapshot.undo,null);
      g=E.advance(g);
      assert.equal(g.counters.nightNumber,i+1);
      assert.equal(g.phase,"Night");
    }
  }
});
test("correcting a vote changes the tally without adding a voter",()=>{
  const g=E.advance(E.advance(E.advance(start())));
  const [a,b,c]=g.players;
  E.cast(g,a.id,b.id); E.cast(g,a.id,c.id);
  assert.equal(E.rank(g).filter(r=>r.count).length,1);assert.equal(E.rank(g)[0].id,c.id);
  c.status="Ghost";assert.throws(()=>E.cast(g,b.id,c.id));
});
test("timer uses a deadline, leaves discussion paused on undo",()=>{
  const g=E.advance(E.advance(start()));
  g.timer={end:Date.now()+10000};
  assert.equal(E.remaining(g,g.timer.end-1200),2);
  assert.equal(E.remaining(g,g.timer.end+1),0);
  assert.equal(g.phase,"Discussion");
  const next=E.advance(g);
  assert.equal(next.timer,null);
  assert.equal(next.undo.snapshot.timer.end,undefined);
  assert.ok(next.undo.snapshot.timer.left>0);
});
test("old games are normalized and nested history is bounded",()=>{
  const g=start();
  delete g.step;delete g.settings.firstNightModeratorKilledEnabled;
  const before=structuredClone(g);
  g.undo={label:"DayAnnounced",snapshot:{...before,undo:{snapshot:before}}};
  const fixed=DB.validate(g);
  assert.equal(fixed.step,0);
  assert.equal(fixed.settings.firstNightModeratorKilledEnabled,false);
  assert.equal(fixed.undo.snapshot.undo,null);
});
test("corrupt imports are rejected before writes",()=>{
  for(const change of [g=>g.phase="Other",g=>g.players[0].roleId="unknown",g=>g.players[0].id=g.players[1].id,
    g=>g.players[0].status="?",g=>g.current.night.wolfTargetId="missing",g=>g.current.vote1.votes=[{voterId:g.players[0].id,targetId:"missing"}],
    g=>g.phase="Execution",g=>g.settings.lockTimeoutSec=1]){
    const g=start();change(g);assert.throws(()=>DB.asCopy(g));
  }
});
test("an archive import never overwrites the original",async()=>{
  await DB.open();
  const g=start(),copy=DB.asCopy(g);
  assert.notEqual(copy.id,g.id);
  await DB.save(g);await DB.save(copy);
  assert.equal((await DB.list()).length,2);
  await DB.remove(copy.id);
  assert.equal((await DB.read(g.id)).id,g.id);
});
test("UI translations cover both languages and all night calls",()=>{
  for(const [key,pair] of Object.entries(text))assert.ok(pair.length===2 && pair.every(s=>s.trim()),key);
  for(const id of E.roles){
    assert.ok(text[id]);
    assert.equal(handbook[id].length,4,id);
    for(const section of handbook[id])assert.ok(section.length===2 && section.every(s=>s.trim()),id);
  }
  const g=start(16);
  for(const n of [1,2,3]){
    g.counters.nightNumber=n;
    for(const id of E.calls(g))assert.ok(text["call_"+id]);
  }
  for(const m of readFileSync("app.js","utf8").matchAll(/\bt\("([A-Za-z0-9]+)"\)/g))assert.ok(text[m[1]],m[1]);
});
test("offline bundle and cache cleanup are scoped to this app",async()=>{
  const listeners={},scope="https://example.test/nightflow/",removed=[];
  const cache={addAll:async reqs=>{
    assert.ok(reqs.length>=25);
    for(const item of reqs)assert.ok(existsSync(item.path),item.path);
  },match:async r=>r==="./index.html"?"shell":null};
  const self={registration:{scope},clients:{claim(){}},addEventListener:(name,fn)=>listeners[name]=fn};
  const caches={open:async()=>cache,keys:async()=>["cardux-v3","another","nightflow:"+scope+":old"],delete:async key=>removed.push(key)};
  runInNewContext(readFileSync("sw.js","utf8"),{caches,self,Request:class {constructor(path){this.path=path}},fetch:async()=>{throw Error("offline")}});
  for(const name of ["install","activate"])await new Promise(resolve=>listeners[name]({waitUntil:resolve}));
  assert.deepEqual(removed,["nightflow:"+scope+":old"]);
  const request=mode=>new Promise(resolve=>listeners.fetch({request:{mode,method:"GET",url:scope+"missing"},respondWith:resolve}));
  assert.equal(await request("navigate"),"shell");
  await assert.rejects(request("cors"),/offline/);
});
