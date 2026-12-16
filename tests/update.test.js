import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createContext,runInContext} from "node:vm";
import * as E from "../engine.js";
import * as DB from "../storage.js";
import * as I from "../i18n.js";

function start(){
  return E.createGameFromPreview(E.createPreview(Array.from({length:10},(_,i)=>"Seat "+i)));
}
function discussion(){
  const g=E.advance(start());
  g.players[0].status="Ghost";
  g.players[1].status="Dead";
  return E.advance(g);
}
function defense(unanimous=false){
  const g=E.advance(discussion());
  for(const [i,p] of g.players.entries()){
    E.cast(g,p.id,g.players[unanimous||i<6?4:2].id);
  }
  return DB.validate(E.advance(g));
}

test("debate cannot record votes, both ghosts can nominate but cannot be nominated",()=>{
  const g=discussion();
  assert.equal(g.phase,"Discussion");
  assert.equal(g.settings.votingMode,"two");
  assert.throws(()=>E.cast(g,g.players[0].id,g.players[3].id));
  const next=E.advance(g);
  assert.equal(E.vote1Voters(next).length,10);
  assert.equal(E.vote1Targets(next).length,8);
  assert.throws(()=>E.cast(next,next.players[2].id,next.players[0].id));
  for(const ghost of next.players.slice(0,2))E.cast(next,ghost.id,next.players[2].id);
  assert.equal(E.rank(next)[0].count,2);
  assert.throws(()=>E.advance(next),/missing/);
});
test("8 living and 2 ghosts yield 10 nominations, two defenses and 6 anonymous votes",()=>{
  const d=defense();
  assert.equal(d.phase,"Defense");
  assert.equal(d.current.vote1.votes.length,10);
  assert.equal(E.alivePlayers(d).length,8);
  assert.throws(()=>E.adjustFinal(d,0,1));
  const g=E.advance(d);
  assert.equal(g.phase,"Runoff");
  assert.deepEqual(E.finalVoters(g).map(p=>p.seatIndex),[3,5,6,7,8,9]);
  assert.throws(()=>E.adjustFinal(g,1,-1));
  for(let i=0;i<5;i++)E.adjustFinal(g,i%2,1);
  assert.throws(()=>E.advance(g),/missing/);
  const resumed=DB.validate(g);
  E.adjustFinal(resumed,1,1);
  assert.throws(()=>E.adjustFinal(resumed,0,1));
  assert.deepEqual(resumed.current.vote1.final,{ids:[g.players[4].id,g.players[2].id],counts:[3,3]});
  assert.equal(E.finalResult(resumed),g.players[2].id);
  const done=DB.validate(E.advance(resumed));
  assert.equal(done.phase,"Execution");
  assert.equal(done.players[2].status,"Dead");
  const undo=done.undo.snapshot;
  E.adjustFinal(undo,1,-1);
  E.adjustFinal(undo,0,1);
  assert.equal(E.finalResult(undo),g.players[4].id);
});
test("a unanimous nomination uses clockwise order to choose a second living suspect",()=>{
  const g=defense(true);
  assert.deepEqual(g.current.vote1.final.ids,[g.players[4].id,g.players[2].id]);
});
test("invalid ballot imports are refused and existing 0.2.1 matches retain the single vote",()=>{
  const d=defense(),g=E.advance(d);
  for(const change of [{counts:[-1,2]},{counts:[7,0]},{counts:[2.5,1]},{ids:[g.players[0].id,g.players[2].id]}]){
    const bad=E.clone(g);
    Object.assign(bad.current.vote1.final,change);
    assert.throws(()=>DB.asCopy(bad),/invalid/);
  }
  d.current.vote1.final.counts=[1,0];
  assert.throws(()=>DB.validate(d));
  const old=E.advance(discussion());
  delete old.settings.votingMode;
  for(const p of old.players)E.cast(old,p.id,old.players[2].id);
  const migrated=DB.validate(old);
  assert.equal(migrated.settings.votingMode,"single");
  assert.equal(E.advance(migrated).phase,"Execution");
});

// Use the actual UI listeners with a deterministic clock and in-memory storage.
function ui(){
  let now=0;
  const jobs=new Map(), listeners={};
  const root={querySelector:()=>null};
  const dialog={addEventListener(){}};
  const document={
    documentElement:{},body:{dataset:{}},hidden:false,
    querySelector:key=>({"#app":root,dialog})[key],querySelectorAll:()=>[],
    addEventListener:(key,handler)=>{listeners[key]=handler}
  };
  const ctx=createContext({
    E,I,DB,document,window:{addEventListener(){},scrollTo(){}},innerWidth:390,confirm:()=>true,
    Date:class extends Date{static now(){return now}},
    setTimeout(fn,ms){jobs.set(fn,now+ms);return fn},
    clearTimeout(fn){jobs.delete(fn)},clearInterval(){},match:discussion()
  });
  const run=code=>runInContext(code,ctx);
  const source=readFileSync("app.js","utf8").replace(/^import .*?;$/gm,"");
  run(source.slice(0,source.lastIndexOf("init().catch")));
  run("game=match;arm();render()");
  return {run,root,listeners,tick(ms){
    now+=ms;
    for(const [fn,deadline] of jobs)if(deadline<=now){jobs.delete(fn);fn()}
  },toggle:checked=>listeners.change({target:{dataset:{key:"protectedModeEnabled"},checked}})};
}
test("manual mode survives inactivity and backgrounding, manual lock remains available",async()=>{
  const u=ui();
  u.tick(301000);u.run("background()");
  assert.equal(u.run("covered"),false);
  await u.run('action("hide")');
  assert.equal(u.run("covered && game.manualCover"),true);
  u.run("unlock()");
  assert.equal(u.run("covered"),false);
  assert.equal(u.run("game.manualCover"),undefined);
});
test("activity restarts auto-hide, switching it off cancels the deadline even after undo",async()=>{
  const u=ui();
  await u.toggle(true);
  u.tick(59000);u.listeners.pointerdown();u.tick(59000);
  assert.equal(u.run("covered"),false);
  u.tick(1000);
  assert.equal(u.run("covered"),true);
  u.run("unlock();background()");
  assert.equal(u.run("covered"),true);
  u.run("unlock();advance()");
  await u.toggle(false);
  await u.run('action("undo")');
  u.tick(61000);u.run("background()");
  assert.equal(u.run("game.settings.protectedModeEnabled || covered"),false);
  assert.equal(u.run("prefs.protectedModeEnabled"),false);
});
test("discussion has no voter picker, the handbook opens on ghost rules in both languages",()=>{
  const u=ui();
  assert.doesNotMatch(u.root.innerHTML,/data-a="choose"/);
  for(const lang of ["en","it"]){
    const html=u.run('prefs.lang="'+lang+'"; guide()');
    assert.match(html,/ghostRules" open/);
    assert.equal(html.match(/<dd>/g).length,36);
  }
  u.run("advance()");
  assert.match(u.root.innerHTML,/data-a="choose"/);
});
