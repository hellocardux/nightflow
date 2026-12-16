import * as E from "./engine.js";

// Keep the 0.1.1 stores. The downloadable preview uses its own namespace.
const preview = typeof document !== "undefined" && document.documentElement.hasAttribute("data-preview");
const prefix=preview?"nightflow-preview":typeof location!=="undefined" && location.pathname.includes("nightflow-preview/")?"nightflow-stage":"cardux";
const memory={games:new Map(),kv:new Map()};
let db,mode="memory";
function storageMode(){return mode}
async function open(){
  try {
    db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open(prefix+"-db",1);
      req.onupgradeneeded=()=>{
        for(const [name,keyPath] of [["games","id"],["kv","key"]])
          if(!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name,{keyPath});
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(Error("blocked"));
    });
    mode="idb";
  } catch {
    try {
      localStorage.setItem(prefix+":probe","1");
      localStorage.removeItem(prefix+":probe");
      mode="local";
    } catch {mode="memory"}
  }
}
function access(store,op,key,value){
  if(mode==="idb") return new Promise((resolve,reject)=>{
    const tx=db.transaction(store,["put","delete"].includes(op)?"readwrite":"readonly");
    const table=tx.objectStore(store);
    const req=op==="put"?table.put(value):op==="getAll"?table.getAll():table[op](key);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error || Error("storage"));
    tx.onerror=()=>reject(tx.error || Error("storage"));
  });
  const start=prefix+":"+store+":", k=start+key;
  if(mode==="local"){
    if(op==="put") return localStorage.setItem(k,JSON.stringify(value));
    if(op==="delete") return localStorage.removeItem(k);
    if(op==="get") return JSON.parse(localStorage.getItem(k)||"null");
    return Object.keys(localStorage).filter(s=>s.startsWith(start)).flatMap(s=>{
      try{return [JSON.parse(localStorage.getItem(s))]}catch{return []}
    });
  }
  const map=memory[store];
  if(op==="put") return map.set(key,E.clone(value));
  if(op==="delete") return map.delete(key);
  if(op==="getAll") return E.clone([...map.values()]);
  return map.has(key)?E.clone(map.get(key)):null;
}
const getSetting=async key=>(await access("kv","get",key))?.value;
const setSetting=async (key,value)=>access("kv","put",key,{key,value});
const save=async g=>access("games","put",g.id,g);
const remove=async id=>access("games","delete",id);
const list=async ()=> (await access("games","getAll")).filter(g=>g && typeof g.id==="string").sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
const read=async id=>validate(await access("games","get",id),false);

function requireValid(ok){if(!ok) throw Error("invalid")}
const validId=id=>typeof id==="string" && /^[a-z0-9_-]{1,128}$/i.test(id);
function validate(data,strict=true){
  requireValid(data && validId(data.id) && Array.isArray(data.players) && data.settings && data.counters);
  const g=E.clone({...data,undo:null});
  const ids=new Set(g.players.map(p=>p.id));
  const seats=new Set(g.players.map(p=>p.seatIndex));
  requireValid(ids.size===g.players.length && seats.size===ids.size && ids.size>=8 && ids.size<=24);
  for(const p of g.players){
    if(p.roleId==="owl") p.roleId="villager";
    if(p.copiedRoleId==="owl")p.copiedRoleId=null;
    requireValid(validId(p.id) && Number.isInteger(p.seatIndex) && p.seatIndex>=0 && p.seatIndex<ids.size);
    requireValid(typeof p.name==="string" && p.name.trim() && !/[\r\n]/.test(p.name) && E.roles.includes(p.roleId));
    requireValid(["Alive","Dead","Ghost"].includes(p.status));
    requireValid(p.copiedRoleId==null || (p.roleId==="mythomaniac" && ["seer","werewolf"].includes(p.copiedRoleId)));
  }
  if(strict) requireValid(!E.assignmentWarnings(g.players).length);
  g.players.sort((a,b)=>a.seatIndex-b.seatIndex);
  if(["Clues","Vote2"].includes(g.phase)) g.phase=g.current?.vote1?.lynchedId?"Execution":"Vote1";
  requireValid(["Night","Day","Discussion","Vote1","Defense","Runoff","Execution","Ended"].includes(g.phase));
  requireValid(Number.isSafeInteger(g.counters.nightNumber) && g.counters.nightNumber>0 && Number.isSafeInteger(g.counters.dayNumber) && g.counters.dayNumber>=0);
  requireValid(Array.isArray(g.eventLog) && g.eventLog.every(ev=>ev && typeof ev.type==="string" && Number.isFinite(Date.parse(ev.timestamp))));
  requireValid(Number.isFinite(Date.parse(g.createdAt)) && Number.isFinite(Date.parse(g.updatedAt)));
  if(g.phase==="Ended") requireValid(["werehamster","humans","wolves"].includes(g.outcome?.winner));
  // Saves from 0.2.1 keep their original one-ballot rule, including mid-vote.
  g.settings={...E.defaults,votingMode:"single",...g.settings};
  requireValid(typeof g.settings.masterMode==="boolean");
  requireValid(["two","single"].includes(g.settings.votingMode));
  requireValid(typeof g.settings.protectedModeEnabled==="boolean" && typeof g.settings.firstNightModeratorKilledEnabled==="boolean");
  requireValid([30,60,300].includes(g.settings.lockTimeoutSec));
  const sec=Number(g.settings.discussionTimerSec);
  g.settings.discussionTimerSec=Number.isFinite(sec)?Math.max(30,Math.min(3600,Math.round(sec))):300;
  g.benvenutoPlayerId ||= g.players[0].id;
  requireValid(ids.has(g.benvenutoPlayerId));
  g.current ||= {};
  const night=g.current.night={...E.freshNight(),...g.current.night};
  requireValid(typeof night.notes==="string" && Array.isArray(night.pendingDeaths) && night.pendingDeaths.every(id=>ids.has(id)));
  requireValid(night.details==null || (Array.isArray(night.details) && night.details.every(d=>typeof d==="string")));
  for(const key of Object.values(E.fields)) requireValid(night[key]==="" || ids.has(night[key]));
  const ballot=g.current.vote1={...E.freshVote1(),...g.current.vote1};
  requireValid(Array.isArray(ballot.votes));
  ballot.votes=ballot.votes.filter(v=>v.targetId!=="");
  requireValid(new Set(ballot.votes.map(v=>v.voterId)).size===ballot.votes.length);
  for(const v of ballot.votes) requireValid(ids.has(v.voterId) && ids.has(v.targetId) && (g.phase!=="Vote1" || E.getPlayer(g,v.targetId).status==="Alive"));
  requireValid(!ballot.lynchedId || ids.has(ballot.lynchedId));
  if(["Defense","Runoff"].includes(g.phase)){
    const final=ballot.final;
    requireValid(g.settings.votingMode==="two" && !ballot.lynchedId && final);
    requireValid(Array.isArray(final.ids) && final.ids.length===2 && new Set(final.ids).size===2);
    requireValid(Array.isArray(final.counts) && final.counts.length===2 && final.counts.every(n=>Number.isSafeInteger(n) && n>=0));
    const voters=E.vote1Voters(g);
    requireValid(ballot.votes.length===voters.length && voters.every(p=>ballot.votes.some(v=>v.voterId===p.id)));
    requireValid(ballot.votes.every(v=>E.getPlayer(g,v.targetId)?.status==="Alive"));
    const ranked=E.rank(g);
    requireValid(final.ids.every((id,i)=>id===ranked[i]?.id));
    const total=final.counts[0]+final.counts[1];
    requireValid(total<=E.finalVoters(g).length && (g.phase==="Runoff" || total===0));
  }
  if(g.phase==="Execution")requireValid(E.getPlayer(g,ballot.lynchedId)?.status==="Dead");
  if(g.timer)requireValid((Number.isFinite(g.timer.end) && g.timer.end>0) || (Number.isFinite(g.timer.left) && g.timer.left>=0 && g.timer.left<=3600));
  g.step=Number.isInteger(g.step) && g.step>=0 && g.step<E.calls(g).length?g.step:0;
  if(data.undo?.snapshot && data.undo.snapshot.id===g.id){
    try{g.undo={label:String(data.undo.label),snapshot:validate({...data.undo.snapshot,undo:null},strict)}}catch{g.undo=null}
  }
  return g;
}
function asCopy(data){
  const game=validate(data);
  game.settings.masterMode=false;
  game.id=E.uid();
  game.updatedAt=E.isoNow();
  game.undo=null;
  return game;
}
export {open,storageMode,getSetting,setSetting,read,list,save,remove,validate,asCopy,preview};
