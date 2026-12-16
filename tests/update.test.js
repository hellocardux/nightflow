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

const toggleMaster=(u,checked)=>u.listeners.change({target:{dataset:{key:"masterMode"},checked}});
test("Master switches both ways without changing the vote, phase or global preference",async()=>{
  const u=ui();
  u.run("advance();selected=game.players[3].id;render()");
  assert.doesNotMatch(u.root.innerHTML,/roleBadge|pickRole/);
  const id=u.run("selected");
  await toggleMaster(u,true);
  assert.equal(u.run("prefs.masterMode"),false);
  assert.equal(u.root.innerHTML.match(/class="pickRole"/g).length,8);
  assert.match(u.root.innerHTML,/class="roleBadge"/);
  assert.equal((await DB.read(u.run("game.id"))).settings.masterMode,true);
  await toggleMaster(u,false);
  assert.doesNotMatch(u.root.innerHTML,/roleBadge|pickRole/);
  assert.equal(u.run("selected"),id);
  assert.equal(u.run("game.phase"),"Vote1");
  assert.equal(u.run("ballot().length"),0);
});
test("table marks both pending deaths and ghosts in both modes and escapes names",async()=>{
  const u=ui();
  u.run('game.players[0].name="<Alex>";game.players[1].status="Dead"');
  for(const on of [true,false]){
    await toggleMaster(u,on);
    const table=u.run('contents("table")');
    assert.match(table,/Vivi · 8/);
    assert.match(table,/Eliminati · 2/);
    assert.match(table,/<b class="fallen">01 · &lt;Alex&gt;<\/b><small>Fantasma/);
    assert.match(table,/<b class="fallen">02 · Seat 1<\/b><small>Eliminato/);
    assert.equal(table.match(/<b class="fallen">/g).length,2);
    assert.equal(table.match(/class="rolePick"/g).length,10);
    assert.doesNotMatch(table,/roleBadge/);
  }
});
test("Master keeps the public script clean, reports copied roles and hides on lock",async()=>{
  const u=ui();
  u.run('game.phase="Day";Object.assign(game.players[1],{roleId:"mythomaniac",copiedRoleId:"seer",status:"Dead"})');
  await toggleMaster(u,true);
  const script=u.root.innerHTML.match(/<blockquote>.*?<\/blockquote>/)[0];
  assert.match(script,/Seat 1/);
  assert.doesNotMatch(script,/Veggente|roleBadge/);
  assert.match(u.root.innerHTML,/Seat 1 · Veggente/);
  assert.match(u.root.innerHTML,/seer\.svg/);
  assert.doesNotMatch(u.root.innerHTML,/Mitomane|<option[^>]*>[^<]*<span/);
  u.run("lock(true)");
  assert.doesNotMatch(u.root.innerHTML,/Seat|Veggente|masterMode/);
});
test("Master labels night choices, ballots and verdicts without adding markup to attributes",async()=>{
  const u=ui();
  await toggleMaster(u,true);
  // This scenario needs a living actor even if the random deck put the seer in a ghost seat.
  u.run(`game.phase="Night";game.step=E.calls(game).indexOf("seer");
    const seer=game.players.find(p=>p.roleId==="seer");
    if(seer.status!=="Alive"){
      const other=game.players.find(p=>p.status==="Alive");
      seer.roleId=other.roleId;other.roleId="seer";
    }
    render()`);
  assert.match(u.root.innerHTML,/class="actors"/);
  assert.match(u.root.innerHTML,/class="pickRole"/);
  u.run('game.phase="Vote1";for(const p of game.players)E.cast(game,p.id,game.players[3].id);render()');
  assert.match(u.run('contents("all")'),/roleBadge/);
  u.run("advance()");
  assert.equal(u.run("game.phase"),"Defense");
  assert.equal(u.root.innerHTML.match(/class="roleBadge"/g).length,8);
  u.run("advance()");
  assert.doesNotMatch(u.root.innerHTML,/aria-label="[^"]*</);
  u.run("for(const p of E.finalVoters(game))E.adjustFinal(game,0,1);advance()");
  assert.equal(u.run("game.phase"),"Execution");
  assert.match(u.root.innerHTML,/roleBadge/);
  await toggleMaster(u,false);
  assert.doesNotMatch(u.root.innerHTML,/roleBadge|pickRole/);
});
test("legacy games and imported copies start with Master off, saved matches retain their choice",()=>{
  const g=start();
  delete g.settings.masterMode;
  assert.equal(DB.validate(g).settings.masterMode,false);
  g.settings.masterMode=true;
  assert.equal(DB.validate(g).settings.masterMode,true);
  assert.equal(DB.asCopy(g).settings.masterMode,false);
  g.settings.masterMode="false";
  assert.throws(()=>DB.validate(g));
});

test("Master icon size updates immediately, is global and has no effect in normal mode",async()=>{
  const u=ui(),change=value=>u.listeners.change({target:{dataset:{key:"masterIconSize"},value}});
  assert.equal(u.run("prefs.masterIconSize"),"normal");
  assert.match(u.run('contents("settings")'),/data-key="masterIconSize"/);
  assert.match(u.run('contents("settings")'),/value="normal" selected/);
  u.run("advance();selected=game.players[3].id;render()");
  const id=u.run("selected"),phase=u.run("game.phase");
  await change("small");
  assert.equal(u.run("document.body.dataset.masterIcons"),"normal");
  await toggleMaster(u,true);
  assert.equal(u.run("document.body.dataset.masterIcons"),"small");
  assert.equal(u.run("selected"),id);
  assert.equal(u.run("game.phase"),phase);
  assert.equal((await DB.getSetting("settings")).masterIconSize,"small");
  assert.equal(u.run("game.settings.masterIconSize"),undefined);
  await change("normal");
  assert.equal(u.run("document.body.dataset.masterIcons"),"normal");
  await change("small");
  await toggleMaster(u,false);
  assert.equal(u.run("document.body.dataset.masterIcons"),"normal");
  await toggleMaster(u,true);
  assert.equal(u.run("document.body.dataset.masterIcons"),"small");
  await change("invalid");
  assert.equal(u.run("prefs.masterIconSize"),"small");
  const css=readFileSync("styles.css","utf8");
  for(const selector of [".roleBadge .glyph",".withRoles .glyph",".rolePick .glyph",".console>.between .glyph",".reminder .glyph",".codex>summary .glyph",".codex[open]>summary .glyph"]){
    assert.ok(css.includes('body[data-master-icons="small"] '+selector),selector);
  }
});

test("frozen signup uses the final roster, escapes names and offers only the bound deal",async()=>{
  const u=ui();
  u.run(`game=null;applyRoster("room",{rev:5,phase:"Setup",roster:match.players.map((p,i)=>({
    seat:i+1,name:i?p.name:'<Alex "A">',claimed:i!==1
  }))})`);
  assert.match(u.root.innerHTML,/&lt;Alex &quot;A&quot;&gt;/);
  assert.doesNotMatch(u.root.innerHTML,/<Alex/);
  assert.equal(u.root.innerHTML.match(/data-position=/g).length,10);
  await u.run('action("verify")');
  assert.match(u.root.innerHTML,/data-a="deal"/);
  assert.doesNotMatch(u.root.innerHTML,/data-a="(start|newLive)"/);
  assert.equal(u.run('preview.assignments[0].name'),'<Alex "A">');
  await u.run('action("editNames")');
  assert.match(u.root.innerHTML,/data-a="reopen"/);
});

test("finished registered room offers a rematch, recruitment and explicit closure",()=>{
  const u=ui();
  u.run('game.phase="Ended";game.outcome={winner:"humans"};room={registered:true,status:"onlineLive"};render()');
  for(const key of ["rematch","regroup","closeLive"])assert.ok(u.root.innerHTML.includes('data-a="'+key+'"'));
});
