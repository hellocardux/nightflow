import * as Live from "./live.js";
import * as E from "./engine.js";
import * as DB from "./storage.js";
import * as I from "./i18n.js";

const root=document.querySelector("#app"), dialog=document.querySelector("dialog");
const prefs={lang:"it",themeId:"moon-ops",masterIconSize:"normal",...E.defaults};
let choosing=false,room=null;
async function connectLive(g){
  room?.stop();
  room=null;
  if(!g||DB.preview||typeof Live==="undefined")return;
  room=await Live.attach(g,updateRoom);
  if(room){
    room.refresh();
    if(!room.lobby)room.send(g);
  }
}
function roomRows(){
  const joined=room.roster.filter(p=>p.claimed).length;
  return `<div class="between"><b>${joined} / ${game.players.length} ${t("joined")}</b>
    <small data-sync>${t(room.status)}</small></div>
    <progress max="${game.players.length}" value="${joined}"></progress>`+
    room.roster.map(p=>line(pad(p.seat)+" · "+esc(p.name),
    (room.registered&&!p.claimed&&!p.free&&game.phase!=="Ended"
      ?btn("privateCard",t("manualCard"),"quiet",p.seat)
      :`<small>${t(p.revealed?"seen":p.claimed?"joinedOne":"waiting")}</small>`)+
    (p.claimed&&game.phase!=="Ended"?btn("release",t("freeSeat"),"link",p.seat):""))).join("");
}
function updateRoom(r){
  if(room!==r||covered)return;
  for(const node of document.querySelectorAll("[data-sync]"))node.textContent=t(room.status);
  const start=document.querySelector('[data-a="beginLive"]');
  if(start&&room.registered)start.disabled=!room.roster.length;
  const list=document.querySelector("#liveList");
  if(list){
    const html=roomRows();
    if(list.innerHTML!==html)list.innerHTML=html;
  }
}
function lobby(){
  const url=Live.joinLink(room.invite,prefs.lang);
  const inviteBox=`<div class="invite">${Live.qrImage(url)}</div>${btn("invite",t("copyInvite"),"quiet")}`;
  return `<section class="panel stack lobby"><div class="center stack">
    ${eyebrow("Nightflow　/　Live")}<h1>${t("lobbyTitle")}</h1>
    ${room.registered?`<p>${t("sentCards")}</p><small>${t("manualHint")}</small>
      <details class="reentry"><summary>${t("showInvite")}</summary>${inviteBox}</details>`:
      `${inviteBox}<p>${t("joinHint")}</p><small>${t("safety")}</small>`}</div>
    <div class="stack"><div id="liveList">${roomRows()}</div>
    ${room.lobby?primary("beginLive",t("start"),room.registered&&!room.roster.length)+btn(room.registered?"rematch":"redeal",t("redeal"),"quiet"):""}
    ${btn("closeLive",t("closeLive"),"link red")}</div></section>`;
}

let game=null, preview=null, names="", covered=false, revealed=false, archive=[], error="", ready=false;
let remainingLock=0,lockJob,holdJob,notesJob,clockJob,editing="",selected="",menu="",busy=false;
const t=k=>I.translate(prefs.lang,k);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const master=()=>game?.settings.masterMode===true;
const seat=p=>pad(p.seatIndex+1)+" · "+esc(p.name);
const roleOf=p=>t(E.effectiveRoleId(p));
const roleSuffix=p=>master()?" · "+roleOf(p):"";
const plainLabel=p=>seat(p)+roleSuffix(p);
function badge(p){
  if(!master())return "";
  return `<span class="roleBadge">${glyph(E.effectiveRoleId(p))}${roleOf(p)}</span>`;
}
const label=p=>p?seat(p)+badge(p):"—";
const named=p=>esc(p.name)+badge(p);
const player=id=>E.getPlayer(game,id);
const stamp=d=>new Date(d).toLocaleString(prefs.lang==="it"?"it-IT":"en-GB",{dateStyle:"medium",timeStyle:"short"});
const iconPaths={
  menu:"M4 6h16M4 12h16M4 18h16",back:"M20 12H4m7-7-7 7 7 7",next:"M4 12h16m-7-7 7 7-7 7",
  archive:"M3 4h18v5H3zM5 9v11h14V9M10 13h4",close:"M6 6l12 12M6 18 18 6",
  players:"M16 21v-2a6 6 0 0 0-6-6H8a6 6 0 0 0-6 6v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4q6 3 0 7m0 3q5 1 5 7",
  guide:"M12 6Q6 3 2 5v14q4-2 10 1 6-3 10-1V5q-5-2-10 1v14",
  settings:"M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3",moon:"M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z",
  shuffle:"M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3",
  undo:"M9 4 3 10l6 6M3 10h11q7 0 7 9",download:"M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  check:"M4 12l5 5L20 6",clock:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2"
};
const icon=k=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${iconPaths[k]}"/></svg>`;
const glyph=id=>`<img class="glyph" src="./assets/roles/${id}.svg" alt="">`;
const btn=(a,html,cl="",data="",extra="")=>`<button type="button" class="${cl}" data-a="${a}" data-id="${esc(data)}" ${extra}>${html}</button>`;
const tool=(key,img=key)=>btn(key,icon(img)+`<span>${t(key)}</span>`,"tool","",`aria-label="${t(key)}" title="${t(key)}"`);
const opt=(v,text,chosen)=>`<option value="${esc(v)}" ${chosen===v?"selected":""}>${text}</option>`;
const field=(key,content)=>`<label class="field"><span>${t(key)}</span>${content}</label>`;
const select=(key,options)=>`<select data-key="${key}">${options.join("")}</select>`;
const eyebrow=s=>`<div class="eyebrow">${s}</div>`;
const notice=s=>`<p class="notice" role="alert">${s}</p>`;
const line=(s,content)=>`<div class="row"><span>${s}</span>${content}</div>`;
const primary=(a,html,disabled=false)=>btn(a,html+icon("next"),"primary wide","",disabled?"disabled":"");
const script=s=>`<section class="script">${eyebrow(t("read"))}<blockquote>«${s}»</blockquote></section>`;
const secret=s=>`<section class="secret">${eyebrow(t("private"))}<strong>${s}</strong></section>`;
const roster=()=>E.parseNames(names);
const count=()=>roster().length;
const canStart=()=>count()>=8 && count()<=24;
const duplicate=()=>new Set(roster().map(n=>n.toLowerCase())).size<count();
const ordered=()=>E.vote1Voters(game);
const ballot=()=>game.current.vote1.votes;
const pending=()=>ordered().find(p=>!ballot().some(v=>v.voterId===p.id));
const currentVoter=()=>player(editing)||pending();
const screen=()=>game?.phase || (preview?"roles":"home");
function masterControl(compact=false){
  const on=game?master():prefs.masterMode;
  return `<label class="switchLine masterSwitch${compact?" compact":""}" title="${t("masterHint")}">
    <span>${t(compact?"masterShort":"masterMode")}${compact?"":`<small>${t("masterHint")}</small>`}</span>
    <input type="checkbox" role="switch" aria-label="${t("masterMode")}" data-key="masterMode" ${on?"checked":""}>
  </label>`;
}
function masterSizeControl(){
  return field("masterIconSize",select("masterIconSize",["small","normal"].map(size=>opt(size,t("icons_"+size),prefs.masterIconSize))));
}
function syncMasterIconSize(){
  document.body.dataset.masterIcons=master() && prefs.masterIconSize==="small"?"small":"normal";
}
function header(){
  return `<header class="${game?"inGame":""}"><div class="brand"><img src="./icons/icon.svg" alt=""><span>Nightflow</span></div>
    ${game&&!room?.lobby?masterControl(true):""}
    <nav>${game||preview?tool("hide","lock"):signup?"":tool("archive")}${tool("guide")}${game?tool("menu"):tool("settings")}</nav></header>`;
}
function visibilityControls(cfg){
  const enabled=cfg.protectedModeEnabled;
  return `<div class="visibility">
    <label class="switchLine"><span>${t("autoHide")}</span>
      <input type="checkbox" role="switch" aria-label="${t("autoHide")}" data-key="protectedModeEnabled" ${enabled?"checked":""}>
    </label>
    <small data-hint>${t(enabled?"autoOn":"autoOff")}</small>
    <div data-delay ${enabled?"":"hidden"}>${field("idle", select("lockTimeoutSec",[30,60,300].map(n=>opt(n,n+" s",cfg.lockTimeoutSec))))}</div>
  </div>`;
}
function guide(){
  const mode=game?.settings.votingMode||prefs.votingMode;
  const lang=prefs.lang==="en"?1:0;
  const parts=["objective","timing","moderatorGuide","example"];
  const cards=E.roles.map(id=>`<details class="codex">
    <summary>${glyph(id)}<span>${t(id)}<small>${E.ROLE_DEFS[id].min}+ · ${t("players")}</small></span></summary>
    <dl>${parts.map((key,i)=>`<dt>${t(key)}</dt><dd>${I.handbook[id][i][lang]}</dd>`).join("")}</dl>
  </details>`).join("");
  return `<details class="codex ghostRules" ${game && ["Day","Discussion","Vote1","Defense","Runoff"].includes(game.phase)?"open":""}>
    <summary>${glyph("ghost")}<span>${t("ghostTitle")}</span></summary>
    <p>${t("ghostRules")}</p><p><strong>${t(mode)}</strong> · ${t(mode+"Help")}</p>
    ${mode==="two"?`<p>${t("twoExample")}</p>`:""}</details>
    <details class="codex"><summary>${icon("guide")}${t("dayGuide")}</summary>
    <p>${t("ruleFlow")}</p><p>${t("ruleWin")}</p><p>${t("manual")}</p></details>
    ${eyebrow(t("roleGuide"))}<div class="book">${cards}</div>`;
}
// The server owns the roster until the moderator freezes it. The game engine
// receives the final seat order, never the temporary registration order.
let signup=null,signupJob,dragging=null;
function signupView(){
  const {invite,phase,roster:list,warning}=signup;
  const open=phase==="Registration";
  const close=btn("cancelSignup",t("closeLive"),"link red");
  if(!phase)return `<section class="panel stack">${notice(t(warning||"syncing"))}${warning?btn("refreshSignup",t("retrySignup"))+close:""}</section>`;
  const total=`<div class="between"><b>${t("players")}</b><span role="status" class="count">${list.length} / 24</span></div>`;
  const info=warning?notice(t(warning)):"";
  if(open)return `<section class="panel stack lobby">
    <div class="center stack">${eyebrow("Nightflow　/　Live")}<h1>${t("registration")}</h1>
    <div class="invite">${Live.qrImage(Live.joinLink(invite,prefs.lang))}</div>
    <p>${t("signupHint")}</p>${btn("invite",t("copyInvite"),"quiet")}</div>
    <div class="stack">${info}${total}
    ${primary("freeze",t("freeze"))}<small>${t("freezeHint")}</small>
    <div>${list.map(p=>line(esc(p.name),p.claimed?icon("check"):t("manualSeat"))).join("")||`<small>${t("awaitPlayers")}</small>`}</div>${close}</div></section>`;
  return `<section class="stack seating">
    <div class="panel stack">
      ${eyebrow("Nightflow　/　Live")}<h1>${t("arrangeTitle")}</h1>
      <p class="hint">${t("arrangeHint")}</p>${info}${total}
      ${duplicate()?notice(t("duplicate")):""}
      <div>${list.map((p,i)=>`<div class="member" data-index="${i}">
        <span class="grip" aria-hidden="true">⠿</span>
        <select data-position="${i}" aria-label="${t("seats")} · ${esc(p.name)}">${list.map((_,j)=>opt(j,pad(j+1),i)).join("")}</select>
        ${btn("renameMember",esc(p.name)+(p.claimed?"":`<small>${t("manualSeat")}</small>`),"link memberName",i,`aria-label="${t("renameMember")} · ${esc(p.name)}"`)}
        ${btn("removeMember",icon("close"),"link red",i,`aria-label="${t("removeMember")} · ${esc(p.name)}"`)}
      </div>`).join("")}</div>
      ${list.length<24?btn("addMember","+ "+t("addMember"),"quiet"):""}
      ${btn("reopen",t("reopen"),"link")}
    </div>
    ${optionsView()}
    <div class="startDock">${primary("verify",t("verify"),!canStart())}${canStart()?"":`<p class="hint center">${t("range")}</p>`}</div>
    ${close}</section>`;
}
function applyRoster(invite,data,reset=false){
  clearTimeout(signupJob);
  signup={invite,rev:data.rev,phase:data.phase,roster:data.roster};
  names=data.roster.map(p=>p.name).join("\n");
  preview=null;revealed=false;arm();render(reset);
  if(data.phase==="Registration")signupJob=setTimeout(refreshSignup,1800);
}
async function leaveSignup(){
  clearTimeout(signupJob);
  signup=null;preview=null;names="";revealed=false;
  await DB.setSetting("signup",null);
  arm();render(true);
}
async function refreshSignup(){
  const current=signup;
  clearTimeout(signupJob);
  if(!current)return;
  try{
    const data=await Live.call("manage",current.invite);
    if(signup!==current)return;
    if(data.phase==="Lobby"){
      // A connection can drop after the deal commits but before its reply.
      const saved=await DB.getSetting("signup");
      if(saved?.draft && saved.draft.id===data.round && signup===current)
        return finishDeal(saved.draft,current.invite,data.rev);
    }
    if(!["Registration","Setup"].includes(data.phase)){
      await leaveSignup();alert(t("staleLive"));return;
    }
    if(data.rev!==current.rev||current.warning)return applyRoster(current.invite,data);
  }catch(e){
    if(signup!==current)return;
    if([403,410].includes(e.status)){await leaveSignup();alert(t("expired"));return}
    if(!current.warning){current.warning="offlineLive";render()}
  }
  if(signup===current&&(current.phase==="Registration"||current.warning))
    signupJob=setTimeout(refreshSignup,document.hidden?10000:current.warning?4500:1800);
}
async function changeSignup(op,body={}){
  const current=signup;
  try{
    const data=await Live.call(op,current.invite,{rev:current.rev,...body});
    if(signup?.invite===current.invite)applyRoster(current.invite,data,op!=="arrange");
  }catch(e){
    alert(t(e.status===422?"badName":e.status===409?"listChanged":"syncFailed"));
    await refreshSignup();
  }
}
function editRoster(a,i){
  const order=signup.roster.map(({name,seat})=>({name,seat}));
  if(a==="removeMember"){
    if(!confirm(t("removeMember")+" · "+order[i].name+"?"))return;
    order.splice(i,1);
  }else{
    const add=a==="addMember";
    const name=prompt(t(a),add?"":order[i].name)?.trim();
    if(!name)return;
    if(add)order.push({name,seat:0});else order[i].name=name;
  }
  return changeSignup("arrange",{order});
}
async function moveMember(from,to){
  if(busy||!signup||from===to||!signup.roster[to])return;
  busy=true;
  const order=signup.roster.map(({seat,name})=>({seat,name}));
  order.splice(to,0,order.splice(from,1)[0]);
  try{await changeSignup("arrange",{order})}finally{busy=false}
}
function moveGrip(ev){
  const drag=dragging;
  if(!drag||drag.pointer!==ev.pointerId)return;
  if(ev.type==="pointermove"){
    drag.y=ev.clientY;
    drag.x=ev.clientX;
    return;
  }
  cancelAnimationFrame(drag.frame);
  dragging=null;
  drag.row.classList.remove("moving");
  drag.target?.classList.remove("drop");
  if(ev.type==="pointerup"&&drag.target)moveMember(+drag.row.dataset.index,+drag.target.dataset.index);
}
function dragFrame(){
  const drag=dragging;
  if(!drag)return;
  if(!drag.row.isConnected){dragging=null;return}
  if(drag.y<106||drag.y>innerHeight-82)window.scrollBy(0,drag.y<106?-8:8);
  const target=document.elementFromPoint(drag.x,drag.y)?.closest(".member");
  drag.target?.classList.remove("drop");
  drag.target=target;
  target?.classList.add("drop");
  drag.frame=requestAnimationFrame(dragFrame);
}
async function finishDeal(g,invite,rev){
  await DB.setSetting("live:"+g.id,{invite,rev,lobby:true,registered:true});
  clearTimeout(signupJob);signup=null;
  await setGame(g);
  await DB.setSetting("signup",null);
}
async function dealSignup(g){
  const {invite,rev}=signup;
  await DB.setSetting("signup",{invite,draft:g});
  try{
    const data=await Live.call("deal",invite,{rev,deal:g.id,roles:g.players.map(p=>p.roleId)});
    await finishDeal(g,invite,data.rev);
  }catch{
    await refreshSignup();
    if(signup){alert(t("syncFailed"));render()}
  }
}
async function nextGroup(op){
  if(room.status!=="onlineLive"){room.refresh();alert(t("syncing"));return}
  if(room.lobby&&!confirm(t("resetDeal")))return;
  const {invite,rev}=room,previous=game;
  let data;
  try{data=await Live.call(op,invite,{rev})}
  catch{
    // Recover a successful reset whose response never reached the moderator.
    try{data=await Live.call("manage",invite)}catch{return alert(t("syncFailed"))}
    if(data.rev<=rev||!["Registration","Setup"].includes(data.phase))return alert(t("syncFailed"));
  }
  room.stop();
  await DB.setSetting("signup",{invite});
  await DB.setSetting("live:"+previous.id,null);
  if(previous.phase==="Ended"){previous.undo=null;await DB.save(previous)}
  else await DB.remove(previous.id);
  await setGame(null);
  applyRoster(invite,data,true);
}

function optionsView(){return `<details class="panel" id="options"><summary>${icon("settings")}${t("options")}</summary><div class="fields">
      ${masterControl()}${masterSizeControl()}${visibilityControls(prefs)}
      ${field("votingMode",select("votingMode",["two","single"].map(mode=>opt(mode,t(mode),prefs.votingMode))))}
      <small id="voteHint">${t(prefs.votingMode+"Help")}</small>
      ${field("time",`<input type="number" min="30" max="3600" value="${prefs.discussionTimerSec}" data-key="discussionTimerSec">`)}
      <label class="check"><input type="checkbox" data-key="firstNightModeratorKilledEnabled" ${prefs.firstNightModeratorKilledEnabled?"checked":""}><span>${t("first")}<small>${t("firstHint")}</small></span></label>
      </div></details>`}
function setup(){
  return `<section class="hero"><div>${eyebrow(t("intro"))}<h1>${t("hero")}</h1></div></section>
  ${DB.preview?"":`<section class="panel signupEntry">
    <div>${eyebrow("Nightflow　/　Live")}<p>${t("invitePitch")}</p></div>
    ${btn("openSignup",icon("players")+t("openSignup"),"primary")}</section>
    <div class="manualDivider">${t("orManual")}</div>`}
  <div class="setup">
    <section class="panel names">
      <div class="between"><h2><label for="names">${t("players")}</label></h2><b class="count" id="count" aria-live="polite">${count()} / 24</b></div>
      <p class="hint" id="n-hint">${t("names")} <b>8–24</b></p>
      <div class="entry"><div id="seats" aria-hidden="true"></div><textarea id="names" rows="8" spellcheck="false" aria-describedby="n-hint" placeholder="Massimo&#10;Alex&#10;Kenan">${esc(names)}</textarea></div>
      <div id="duplicate"></div>${btn("demo",icon("players")+t("demo"),"link")}
    </section>
    <div class="stack options">
      ${optionsView()}
      <div>${primary("verify",t("verify"),!canStart())}<p class="hint center" id="range">${t("range")}</p></div>
    </div>
  </div>`;
}
function syncNames(){
  const area=document.querySelector("#names");
  if(!area)return;
  const lines=area.value.split("\n");
  let next=1;
  document.querySelector("#seats").innerHTML=Array.from({length:Math.max(8,lines.length)},(_,i)=>
    i<lines.length-1 && !lines[i].trim()?" ":pad(next++)).join("<br>");
  document.querySelector("#seats").style.transform=`translateY(-${area.scrollTop}px)`;
  document.querySelector("#count").textContent=count()+" / 24";
  document.querySelector("#duplicate").innerHTML=duplicate()?notice(t("duplicate")):"";
  document.querySelector('[data-a="verify"]').disabled=!canStart();
  document.querySelector("#range").hidden=canStart();
}
function seatsView(){
  const list=preview.assignments,errors=E.assignmentWarnings(list);
  return `<section class="panel stack">
    <div class="between"><h1>${t("roles")}</h1>${btn("editNames",icon("back")+t("seats"),"quiet")}</div>
    ${field("preset",select("preset",Object.keys({recommended:1,classic:1,smooth:1}).map(k=>opt(k,t(k),preview.preset))))}
    <div class="chips">${E.roles.map(id=>{
      const n=list.filter(p=>p.roleId===id).length;
      return n?`<span>${glyph(id)}${t(id)} × ${n}</span>`:"";
    }).join("")}</div>
    <div class="between flip">${btn("flip",icon("lock")+t(revealed?"hide":"reveal"),"quiet")}${btn("shuffle",icon("shuffle")+t("shuffle"),"link")}</div>
    <p class="hint">${t("confirmSeats")}</p>
    <div class="assignments">${list.map(p=>line(label(p),revealed?
      `<div class="rolePick">${glyph(p.roleId)}<select data-seat="${p.seatIndex}" aria-label="${t("roles")} ${seat(p)}">${E.roles.map(k=>opt(k,t(k),p.roleId)).join("")}</select></div>`:glyph("hidden"))).join("")}</div>
    <div class="startDock">${errors.map(e=>notice(t(e))).join("")}${signup?primary("deal",t("dealCards"),errors.length>0):DB.preview?primary("start",t("start"),errors.length>0):`<div class="modeChoice">${btn("start",t("classicStart"),"quiet","",errors.length?"disabled":"")}${primary("newLive",t("liveStart"),errors.length>0)}</div>`}</div>
  </section>`;
}
function picker(players,chosen,action){
  return `<div class="grid${master()?" withRoles":""}">${players.map(p=>{
    const num=`<small>${pad(p.seatIndex+1)}</small>`;
    const person=master()
      ? `${glyph(E.effectiveRoleId(p))}<span class="pickText">${num} ${esc(p.name)}<span class="pickRole">${roleOf(p)}</span></span>`
      : `${num}<span>${esc(p.name)}</span>`;
    return btn(action,person+(chosen===p.id?icon("check"):""),"pick",p.id,`aria-pressed="${chosen===p.id}"`);
  }).join("")}</div>`;
}
function night(){
  const calls=E.calls(game),k=game.step,id=calls[k],turn=game.counters.nightNumber;
  const alive=E.active(game,id),choices=E.targets(game,id),picked=E.target(game,id),n=game.current.night;
  const answered=!!picked || n.skipped?.[id]===true;
  const mod=id==="werewolf" && E.moderatorVictim(game);
  let reply="";
  if(!alive.length)reply=t("inactive");
  else if(mod)reply=t("moderator");
  else if(id==="medium")reply=game.current.lastLynchedWasWolf==null?"—":t(game.current.lastLynchedWasWolf?"yes":"no");
  else if(id==="seer" && picked) reply=t(E.isWolf(picked)?"yes":"no");
  else if(id==="mason"&&!master()) reply=alive.map(label).join(" · ");
  return `<div class="between"><div>${eyebrow(t("Night")+" "+turn+"　 / 　"+(k+1)+" "+t("of")+" "+calls.length)}<h1>${t(id)}</h1></div>${glyph(id)}</div>
  ${master()&&alive.length?`<div class="actors">${alive.map(label).join(" · ")}</div>`:""}
  ${script((k===0?t("startNight")+" ":"")+t(mod?"callMod":"call_"+id))}
  ${choices.length?`<div>
    ${answered && !choosing ? line(`<small>${t("target")}</small><b>${picked?label(picked):t("skip")}</b>`,btn("change",t("change"),"link"))
    : `<div class="between"><b>${t("target")}</b>${btn("skip",t("skip"),"link")}</div>${picker(choices,picked?.id,"target")}`}
  </div>`:""}
  ${reply&&!choosing?secret(reply):""}
  <p class="hint">${t("sleep")}</p>
  <div class="dock">${k?btn("prev",icon("back")+t("back"),"quiet"):""}${primary("next",k===calls.length-1?t("resolve"):t("next")+" · "+t(calls[k+1]),choices.length>0 && (!answered || choosing))}</div>
  <div class="between">${btn("quick",t("review"),"link")}${btn("notes",t("notes"),"link")}</div>`;
}
function benOptions(list,chosen){
  return field("pass",select("ben",[opt("",t("auto"),chosen),...list.map(p=>opt(p.id,plainLabel(p),chosen))]));
}
function day(){
  const dead=game.players.filter(p=>p.status==="Dead");
  return `<h1>${t("Day")} ${game.counters.dayNumber}</h1>
    ${script(t("wake")+" "+(dead.length?t("lost")+" "+dead.map(p=>esc(p.name)).join(", ")+".":t("nobody")))}
    ${master()&&dead.length?secret(dead.map(label).join(" · ")):""}
    <aside class="reminder">${glyph("ghost")}<div><b>${t("ghostTitle")}</b><p>${t("ghostRead")}</p></div></aside>
    ${dead.length?benOptions(dead,game.ben||""):""}
    ${primary("advance",t("discuss"))}${btn("details",icon("lock")+t("why"),"link")}`;
}
function timer(){
  const on=!!game.timer?.end && E.remaining(game)>0;
  return `<div class="timer"><span>${icon("clock")}<output id="time">${E.formatTime(E.remaining(game))}</output></span>
    <div>${btn("play",t(on?"pause":"play"),"quiet")}${btn("reset",t("reset"),"link")}</div></div>`;
}
function voting(){
  const votes=ballot(),p=currentVoter(),last=votes.at(-1),rank=E.rank(game);
  const two=game.settings.votingMode==="two";
  const title=eyebrow(t(two?"nominations":"single")+"　/　"+votes.length+" "+t("of")+" "+ordered().length+" "+t("votes"));
  if(!p){
    const tie=two ? rank[1].count===rank[2]?.count : rank[0].count===rank[1]?.count;
    const rows=rank.filter((r,i)=>r.count || (two && i<2)).map((r,i)=>
      line(`<span class="${two && i<2?"nominee":""}">${label(player(r.id))}</span>`,`<b>${r.count}</b>`)).join("");
    return `${title}<h1>${t(two?"suspects":"result")}</h1><div>${rows}</div>
      ${tie?notice(t("tie")+" · "+label(player(game.benvenutoPlayerId))):""}
      ${btn("all",t("all"),"quiet")}${two?primary("advance",t("Defense")):btn("finish",t("eliminate")+" · "+label(player(rank[0].id)),"danger wide")}`;
  }
  return `<div>${title}<h1>${t("turn")} ${named(p)}</h1></div>
    <progress max="${ordered().length}" value="${votes.length}" aria-label="${t("votes")}"></progress>
    ${p.status==="Ghost"?`<div class="reminder">${glyph("ghost")}${t("ghostTurn")}</div>`:""}
    <div><p>${t("who")} <b>${label(p)}</b>?</p>${picker(E.vote1Targets(game),selected,"choose")}</div>
    ${editing?btn("cancel",t("cancel"),"link"):last?line(t("last")+" · "+label(player(last.voterId))+" → "+label(player(last.targetId)),btn("edit",t("edit"),"link",last.voterId)):""}
    <div class="dock">${primary("cast",t("vote")+(selected?" "+t("for")+" "+named(player(selected)):""),!selected)}</div>
    ${btn("all",t("all"),"link")}`;
}
function finalBallot(){
  const {ids,counts}=game.current.vote1.final;
  const voters=E.finalVoters(game);
  const suspect=(id,i)=>`<small>${t(i?"tuft":"paw")}</small>${label(player(id))}`;
  const allowed=`<details class="codex"><summary>${t("eligible")} · ${voters.length}</summary>
    <p>${voters.map(label).join("　/　")}</p></details>`;
  if(game.phase==="Defense")return `${eyebrow(t("Defense"))}
    <h1>${ids.map(suspect).join("<br>")}</h1>
    ${script(t("defend"))}${allowed}${primary("advance",t("beginFinal"))}`;
  const out=E.finalResult(game), total=counts[0]+counts[1];
  const counter=(i,delta)=>btn("tally",delta>0?"+":"−","quiet",i+","+delta,
    `aria-label="${t(delta>0?"plus":"minus")} · ${plainLabel(player(ids[i]))}" ${(delta>0?total>=voters.length:!counts[i])?"disabled":""}`);
  return `${eyebrow(t("Runoff")+"　/　"+total+" "+t("of")+" "+voters.length+" "+t("votes"))}
    <h1>${t("finalTitle")}</h1>${script(t("finalRead"))}${allowed}<p class="hint">${t("finalHint")}</p>
    <div>${ids.map((id,i)=>line(suspect(id,i),`<div class="stepper">${counter(i,-1)}<output>${counts[i]}</output>${counter(i,1)}</div>`)).join("")}</div>
    ${out && counts[0]===counts[1]?notice(t("tie")+" · "+label(player(game.benvenutoPlayerId))):""}
    ${out?btn("finish",t("eliminate")+" · "+label(player(out)),"danger wide"):btn("finish",t("missing"),"quiet wide","","disabled")}`;
}
function narrative(){
  switch(game.phase){
    case "Night":return night();
    case "Day":return day();
    case "Discussion":return `${eyebrow(t("Day")+" "+game.counters.dayNumber)}
      <h1>${t("Discussion")}</h1>${script(t("debateRead"))}${timer()}
      <aside class="reminder">${glyph("ghost")}<div><b>${t("ghostTitle")}</b><p>${t(game.settings.votingMode+"Help")}</p></div></aside>
      ${primary("advance",t(game.settings.votingMode==="two"?"beginNomination":"beginSingle"))}`;
    case "Vote1":return voting();
    case "Defense":case "Runoff":return finalBallot();
    case "Execution":return `${eyebrow(t("out"))}<h1>${label(player(game.current.vote1.lynchedId))}</h1>${script(t("silent"))}${benOptions(game.players,game.ben??game.current.vote1.lynchedId)}${primary("advance",t("confirm"))}`;
    case "Ended":return `${eyebrow(t("Ended"))}<h1>${t(game.outcome.winner==="werehamster"?"hamsterWins":game.outcome.winner)}</h1>${room?.registered?primary("rematch",t("rematch"))+btn("regroup",t("regroup"),"quiet")+btn("closeLive",t("closeLive"),"link red"):primary("again",t("again"))}${btn("home",t("leave"),"quiet")}`;
  }
}
function consoleView(){
  if(room?.lobby)return lobby();
  return `<section class="panel stack console">${room?`<button data-a="live" class="liveBar">Live <small data-sync>${t(room.status)}</small></button>`:""}${narrative()}</section>
    <div class="between controls">${btn("table",icon("players")+t("table"),"link")}${game.undo&&!(room&&game.phase==="Ended")?btn("undo",icon("undo")+t("undo")+" · "+esc(t(game.undo.label)),"link"):""}</div>`;
}

function contents(key){
  switch(key){
    case "live":return lobby();
    case "settings": return masterControl()+masterSizeControl()+visibilityControls(game?.settings||prefs)+field("language",select("lang",[opt("it","Italiano",prefs.lang),opt("en","English",prefs.lang)]))+
      field("theme",select("themeId",[opt("moon-ops",t("moon"),prefs.themeId),opt("blood-fog",t("blood"),prefs.themeId)]));
    case "guide":return guide();
    case "archive":return btn("import",t("import"),"quiet")+(archive.length?archive.map((g,i)=>`<article>
      <b>${esc(g.title || stamp(g.createdAt))}</b><p>${esc(t(g.phase))} · ${g.players?.length||0} ${t("players").toLowerCase()}</p>
      <div class="actions">${btn("resume",t("resume"),"primary",i)}${btn("export",t("export"),"quiet",i)}${btn("delete",t("remove"),"link red",i)}</div></article>`).join(""):t("empty"));
    case "import":return `<input type="file" id="file" accept=".json,application/json" aria-label="JSON">${field("paste",'<textarea id="json" rows="5"></textarea>')}${primary("copy",t("copy"))}`;
    case "menu":if(room?.lobby)return btn("home",t("leave"),"quiet");return masterControl()+visibilityControls(game.settings)+["table","log","settings","export","home"].map(a=>btn(a,t(a==="home"?"leave":a),"quiet")).join("");
    case "notes":return `<textarea aria-label="${t("notes")}" id="notes" rows="5">${esc(game.current.night.notes)}</textarea>`;
    case "details":return secret((game.current.night.details||[]).map(k=>esc(t(k))).join(" ")||esc(game.current.night.outcomeText)||"—");
    case "log":return [...game.eventLog].reverse().map(e=>line(esc(t(e.type)),`<small>${esc(stamp(e.timestamp))}</small>`)).join("");
    case "table":{
      const live=E.alivePlayers(game).length;
      const totals=`<div class="tableStats"><span>${t("living")} · ${live}</span><span class="fallen">${t("eliminated")} · ${game.players.length-live}</span></div>`;
      return totals+game.players.map(p=>{
        const lost=p.status!=="Alive";
        const name=`<b class="${lost?"fallen":""}">${seat(p)}</b>`;
        const status=`<small>${t(p.status)}${game.benvenutoPlayerId===p.id?" · Benvenuto":""}</small>`;
        return line(name+status,`<div class="rolePick">${glyph(E.effectiveRoleId(p))}${roleOf(p)}</div>`);
      }).join("");
    }
    case "all":return ordered().map(p=>{
      const v=ballot().find(v=>v.voterId===p.id);
      return line(label(p)+" → "+label(player(v?.targetId)),btn("edit",t("edit"),"link",p.id));
    }).join("");
    case "quick":return E.calls(game).map((id,i)=>line(t(id)+" · "+label(E.target(game,id)),btn("jump",t("edit"),"link",i))).join("");
  }
}
function closeModal(){
  if(dialog.open)dialog.close();
  dialog.innerHTML="";menu="";
}
function show(key){
  menu=key;
  dialog.innerHTML=`<div class="between"><h2 id="modal-title">${t(key)}</h2>${tool("close")}</div><div class="stack">${contents(key)}</div>`;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
function render(reset=false){
  document.documentElement.lang=prefs.lang;
  document.body.dataset.theme=prefs.themeId;
  syncMasterIconSize();
  clearInterval(clockJob);
  if(covered){
    closeModal();
    root.innerHTML=`<section class="covered stack">${glyph("hidden")}<h1>${t("hidden")}</h1>${btn("hold",t("hold"),"primary")}${btn("unlock",t("unlock"),"link")}</section>`;
    return;
  }
  root.innerHTML=`<div class="shell ${screen()==="home"?"landing":"playing"}">${header()}
    <main>${error?notice(t(error)):""}${DB.storageMode()==="memory"?notice(t("memory")):""}${game?consoleView():preview?seatsView():signup?signupView():setup()}</main>
    <footer><span>${DB.preview?"Preview · ":""}v0.6.0　/　<a href="https://cardux.it" target="_blank" rel="noopener noreferrer">cardux.it</a></span><span id="status">${ready?t("ready"):DB.storageMode()==="memory"?"":t("local")}</span></footer></div>`;
  syncNames();
  if(innerWidth>=760 && document.querySelector("#options"))document.querySelector("#options").open=true;
  if(game?.phase==="Discussion" && game.timer?.end && document.querySelector("#time")){
    clockJob=setInterval(()=>{
      const left=E.remaining(game);
      document.querySelector("#time").textContent=E.formatTime(left);
      if(!left){
        clearInterval(clockJob);
        document.querySelector('[data-a="play"]').textContent=t("play");
        game.timer={left:0};saveGame();
      }
    },250);
  }
  if(reset){
    window.scrollTo(0,0);
    const heading=root.querySelector("h1");
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
  }
}
function lock(manual=false){
  if(!(game||preview)||covered)return;
  clearTimeout(lockJob);clearTimeout(holdJob);
  if(manual && game){game.manualCover=true;saveGame()}
  flush();covered=true;remainingLock=0;revealed=false;render();
}
function arm(){
  clearTimeout(lockJob);
  remainingLock=0;
  const cfg=game?.settings||prefs;
  if((game||preview) && cfg.protectedModeEnabled && !covered){
    remainingLock=Date.now()+cfg.lockTimeoutSec*1000;
    lockJob=setTimeout(lock,cfg.lockTimeoutSec*1000);
  }
}
function unlock(){
  if(!covered || document.hidden)return;
  if(game?.manualCover){delete game.manualCover;saveGame()}
  covered=false;arm();render(true);
}
function expired(){
  if(remainingLock && Date.now()>=remainingLock)lock();
  return covered;
}
function failed(){
  error="storage";
  if(!covered && !root.querySelector("#failure"))root.insertAdjacentHTML("afterbegin",`<div id="failure">${notice(t(error))}</div>`);
}
function saveGame(){
  clearTimeout(notesJob);notesJob=null;
  if(!game)return;
  game.updatedAt=E.isoNow();
  room?.send(game);
  return DB.save(game).catch(failed);
}
function flush(){if(notesJob && game)saveGame()}
function resetSelection(){editing="";selected="";choosing=false}
async function setGame(g){
  closeModal();clearTimeout(lockJob);clearTimeout(holdJob);clearTimeout(notesJob);
  await connectLive(g);
  game=g;preview=null;revealed=false;covered=!!game?.manualCover;
  resetSelection();arm();render(true);
  if(g)await saveGame();
  await DB.setSetting("currentGameId",game?.id||null).catch(failed);
}
function advance(){
  const last=game;
  game=E.advance(game,game.ben);
  if(room)Live.record(last,game);
  delete game.ben;
  resetSelection();saveGame();render(true);
}
async function action(a,id,el){
  if(covered){
    if(a==="unlock" && confirm(t("confirmUnlock")))unlock();
    return;
  }
  if(expired())return;
  if(["guide","settings","menu","table","details","notes","quick","all","log","import"].includes(a))return show(a);
  switch(a){
    case "close":return closeModal();
    case "hide":return lock(true);
    case "archive":archive=await DB.list();return show("archive");
    case "delete":
      if(confirm(t("sure"))){await DB.remove(archive[+id].id);archive=await DB.list();show("archive")}
      return;
    case "export":{
      if(!confirm(t("privateFile")))return;
      const data=game || archive[+id];
      const link=document.createElement("a");
      link.download="nightflow-"+data.id+".json";
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);return;
    }
    case "copy":{
      let copy;
      try{copy=DB.asCopy(JSON.parse(document.querySelector("#json").value))}catch{return alert(t("invalid"))}
      await DB.save(copy);archive=await DB.list();show("archive");return;
    }
    case "resume":{
      let g;
      try{g=await DB.read(archive[+id].id)}catch{return alert(t("invalid"))}
      names=g.players.map(p=>p.name).join("\n");return setGame(g);
    }
    case "openSignup":{
      if(names.trim()&&!confirm(t("newRoster")))return;
      let invite;
      try{({invite}=await Live.call("open"))}catch{return alert(t("syncFailed"))}
      await DB.setSetting("signup",{invite});
      names="";signup={invite};render(true);
      return refreshSignup();
    }
    case "cancelSignup":
      if(!confirm(t("cancelSignup")))return;
      try{await Live.call("close",signup.invite)}catch(e){if(![403,410].includes(e.status))return alert(t("syncFailed"))}
      return leaveSignup();
    case "refreshSignup":return refreshSignup();
    case "freeze":case "reopen":return changeSignup(a);
    case "addMember":case "renameMember":case "removeMember":return editRoster(a,+id);
    case "rematch":case "regroup":return nextGroup(a);
    case "demo":
      if(names.trim()&&!confirm(t("startOver")))return;
      names="Massimo Alex Kenan Maria Viola Marta Luca Paolo Dario Sofia Elia Alba".split(" ").join("\n");
      render();return;
    case "verify":
      if(!canStart())return;
      preview=E.createPreview(roster());revealed=false;arm();break;
    case "editNames":preview=null;revealed=false;arm();break;
    case "flip":revealed=!revealed;arm();return render();
    case "shuffle":preview=E.createPreview(roster(),preview.preset);return render();
    case "live":room.refresh();return show("live");
    case "invite":{
      const url=Live.joinLink(signup?.invite||room.invite,prefs.lang);
      try{await navigator.clipboard.writeText(url);el.textContent=t("copiedLink")}catch{prompt(t("copyInvite"),url)}
      return;
    }
    case "privateCard":{
      const p=game.players[+id-1];
      if(confirm(t("privateAsk")+" · "+p.name+"?"))alert(p.name+" · "+roleOf(p));
      return;
    }
    case "release":
      if(confirm(t("releaseAsk")))try{await room.release(+id)}catch{alert(t("syncFailed"))}
      return;
    case "beginLive":
      if(room.roster.filter(p=>p.claimed).length!==game.players.length&&!confirm(t(room.registered?"partialSignup":"partial")))return;
      await room.begin();return render(true);
    case "closeLive":case "redeal":{
      if(!confirm(t(a==="redeal"?"redealAsk":"closeAsk")))return;
      try{await room.close()}catch{return alert(t("syncFailed"))}
      if(game.phase==="Ended"){game.undo=null;await DB.save(game)}
      room=null;closeModal();
      if(a==="redeal"){
        const g=game;
        await setGame(null);
        await DB.remove(g.id);
        preview=E.createPreview(roster());
        const ids=E.shuffle(g.players.map(p=>p.roleId));
        preview.assignments.forEach((p,i)=>p.roleId=ids[i]);
      }
      return render(true);
    }
    case "deal":case "newLive":case "start":{
      if(!E.matchesRoster(preview,roster())){preview=null;arm();error="stale";break}
      if(preview.assignments.some(p=>E.ROLE_DEFS[p.roleId].min>count()) && !confirm(t("variant")))return;
      const settings=Object.fromEntries(Object.keys(E.defaults).map(k=>[k,prefs[k]]));
      const g=E.createGameFromPreview(preview,settings,roster());
      if(a==="deal"){
        el.disabled=true;el.textContent=t("syncing");
        return dealSignup(g);
      }
      if(a==="newLive"){
        el.disabled=true;el.textContent=t("syncing");
        try{await Live.create(g)}catch(e){alert(t(e.message==="name"?"longLive":"syncFailed"));return render()}
      }
      return setGame(g);
    }
    case "change":choosing=true;return render();
    case "target":case "skip":{
      const role=E.calls(game)[game.step];
      game.current.night[E.fields[role]]=id;
      game.current.night.skipped={...game.current.night.skipped,[role]:!id};
      choosing=false;saveGame();render(true);
      root.querySelector('[data-a="next"]')?.focus({preventScroll:true});
      return;
    }
    case "next":{
      const order=E.calls(game);
      if(game.step===order.length-1){
        const missing=order.findIndex(id=>E.targets(game,id).length && !E.target(game,id) && !game.current.night.skipped?.[id]);
        if(missing<0)return advance();
        game.step=missing;saveGame();break;
      }
      game.step++;saveGame();break;
    }
    case "jump":choosing=false;closeModal();game.step=+id;saveGame();break;
    case "prev":choosing=false;game.step--;saveGame();break;
    case "tally":{
      const [index,delta]=id.split(",").map(Number);
      E.adjustFinal(game,index,delta);
      saveGame();render();
      const last=root.querySelector('[data-a="tally"][data-id="'+id+'"]');
      (last.disabled?root.querySelector('[data-a="tally"]:not(:disabled)'):last)?.focus({preventScroll:true});
      return;
    }
    case "finish":{
      const out=game.phase==="Runoff"?E.finalResult(game):E.rank(game)[0]?.id;
      if(!out || !confirm(t("eliminate")+" · "+player(out).name+roleSuffix(player(out))+"?"))return;
      return advance();
    }
    case "advance":return advance();
    case "play":case "reset":{
      const left=E.remaining(game);
      if(a==="reset")game.timer=null;
      else game.timer=game.timer?.end && left?{left}:{end:Date.now()+1000*(left||game.settings.discussionTimerSec)};
      saveGame();render();root.querySelector('[data-a="'+a+'"]').focus({preventScroll:true});return;
    }
    case "choose":{
      selected=id;
      for(const b of root.querySelectorAll('[data-a="choose"]')){
        b.setAttribute("aria-pressed",String(b===el));b.querySelector("svg")?.remove();
      }
      el.insertAdjacentHTML("beforeend",icon("check"));
      const button=root.querySelector('[data-a="cast"]');
      button.disabled=false;button.innerHTML=t("vote")+" "+t("for")+" "+named(player(id))+icon("next");return;
    }
    case "cast":E.cast(game,currentVoter().id,selected);resetSelection();saveGame();break;
    case "cancel":resetSelection();break;
    case "edit":closeModal();editing=id;selected=ballot().find(v=>v.voterId===id)?.targetId||"";break;
    case "undo":{
      if(room&&game.phase==="Ended")return alert(t("noUndoLive"));
      if(!game.undo || !confirm(t("undo")+" · "+t(game.undo.label)+"?"))return;
      const settings=game.settings;
      game=game.undo.snapshot;
      game.settings=settings;
      resetSelection();arm();saveGame();break;
    }
    case "home":case "again":
      if(room&&room.status!=="onlineLive"&&!confirm(t("unsent")))return;
      await saveGame();
      names=game.players.map(p=>p.name).join("\n");
      if(a==="again")for(const key of Object.keys(E.defaults))if(key!=="masterMode")prefs[key]=game.settings[key];
      return setGame(null);
    default:return;
  }
  render(true);
}
document.addEventListener("click",async ev=>{
  const el=ev.target.closest("[data-a]");
  if(busy||!el||el.disabled)return;
  busy=true;
  try{await action(el.dataset.a,el.dataset.id,el)}catch(err){console.error(err);failed()}finally{busy=false}
});
document.addEventListener("input",ev=>{
  const el=ev.target;
  if(el.id==="names"){names=el.value;preview=null;syncNames()}
  if(el.id==="notes" && !expired()){
    game.current.night.notes=el.value;
    clearTimeout(notesJob);notesJob=setTimeout(saveGame,350);
  }
});
document.addEventListener("scroll",ev=>{
  if(ev.target.id==="names")document.querySelector("#seats").style.transform="translateY(-"+ev.target.scrollTop+"px)";
},true);
document.addEventListener("change",async ev=>{
  if(expired())return;
  const el=ev.target,k=el.dataset.key;
  if(el.id==="file" && el.files[0]){
    const area=document.querySelector("#json");
    try{area.value=await el.files[0].text()}catch{alert(t("invalid"))}
    return;
  }
  if(el.dataset.position!=null)return moveMember(+el.dataset.position,+el.value);
  if(el.dataset.seat!=null){
    preview.assignments[+el.dataset.seat].roleId=el.value;
    render();root.querySelector('[data-seat="'+el.dataset.seat+'"]').focus({preventScroll:true});return;
  }
  if(k==="ben"){game.ben=el.value;saveGame();return}
  if(k==="preset"){preview=E.createPreview(roster(),el.value);revealed=false;render();return}
  if(!k || !Object.hasOwn(prefs,k))return;
  if(k==="masterIconSize"){
    if(!["small","normal"].includes(el.value))return;
    prefs.masterIconSize=el.value;
    syncMasterIconSize();
    for(const input of document.querySelectorAll('[data-key="masterIconSize"]'))input.value=el.value;
    await DB.setSetting("settings",prefs).catch(failed);
    return;
  }
  if(k==="masterMode"){
    if(game){
      game.settings.masterMode=el.checked;
      saveGame();
      const grid=root.querySelector(".grid");
      const scroll=grid?.scrollTop||0;
      const expanded=root.querySelector(".codex[open]");
      render();
      if(grid)root.querySelector(".grid").scrollTop=scroll;
      if(expanded)root.querySelector(".codex").open=true;
      if(!menu)root.querySelector('[data-key="masterMode"]')?.focus({preventScroll:true});
    }else{
      prefs.masterMode=el.checked;
      DB.setSetting("settings",prefs).catch(failed);
    }
    for(const input of document.querySelectorAll('[data-key="masterMode"]'))input.checked=el.checked;
    return;
  }
  if(k==="lockTimeoutSec" || k==="protectedModeEnabled"){
    const cfg=game?.settings||prefs;
    if(k==="protectedModeEnabled")cfg.protectedModeEnabled=el.checked;
    else cfg.lockTimeoutSec=Number(el.value);
    for(const group of document.querySelectorAll(".visibility")){
      group.querySelector("[role=switch]").checked=cfg.protectedModeEnabled;
      group.querySelector("select").value=String(cfg.lockTimeoutSec);
      group.querySelector("[data-delay]").hidden=!cfg.protectedModeEnabled;
      group.querySelector("[data-hint]").textContent=t(cfg.protectedModeEnabled?"autoOn":"autoOff");
    }
    arm();
    if(game)saveGame();
    else DB.setSetting("settings",prefs).catch(failed);
    return;
  }else if(k==="votingMode"){
    prefs.votingMode=el.value;
    document.querySelector("#voteHint").textContent=t(el.value+"Help");
  }else if(k==="discussionTimerSec"){
    prefs[k]=Math.max(30,Math.min(3600,Math.round(Number(el.value)||300)));el.value=prefs[k];
  }else prefs[k]=el.type==="checkbox"?el.checked:el.value;
  DB.setSetting("settings",prefs).catch(failed);
  if(menu==="settings"){render();show("settings");dialog.querySelector('[data-key="'+k+'"]').focus()}
});
document.addEventListener("pointerdown",ev=>{
  if(ev.target.closest(".grip")&&!busy&&!dragging&&ev.isPrimary&&ev.button===0){
    ev.preventDefault();
    ev.target.setPointerCapture(ev.pointerId);
    dragging={row:ev.target.closest(".member"),pointer:ev.pointerId,x:ev.clientX,y:ev.clientY};
    dragging.row.classList.add("moving");
    dragFrame();
  }
  if(ev.target.closest('[data-a="hold"]')){
    clearTimeout(holdJob);holdJob=setTimeout(unlock,900);
  }
});
for(const event of ["pointerup","pointercancel","pointermove"])document.addEventListener(event,ev=>{
  moveGrip(ev);
  if(event!=="pointermove"||!ev.target.closest('[data-a="hold"]'))clearTimeout(holdJob);
});
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape" && !dialog.open)lock(true);
  if(["Enter"," "].includes(ev.key) && ev.target.closest('[data-a="hold"]') && !ev.repeat){
    ev.preventDefault();holdJob=setTimeout(unlock,900);
  }
});
document.addEventListener("keyup",()=>clearTimeout(holdJob));
dialog.addEventListener("cancel",ev=>{ev.preventDefault();closeModal()});
dialog.addEventListener("close",()=>{if(!dialog.open){menu="";flush()}});
function background(){
  clearTimeout(holdJob);
  flush();
  if((game?.settings||prefs).protectedModeEnabled)lock();
}
// Only inactivity counts. A timer repaint must not reset the deadline.
function activity(){
  if(!document.hidden && !expired() && (game || preview))arm();
}
for(const type of ["pointerdown","keydown","input","scroll"])
  document.addEventListener(type,activity,{capture:true,passive:true});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden)background();else expired();
});
window.addEventListener("pagehide",background);
window.addEventListener("pageshow",expired);
async function init(){
  await DB.open();
  try{
    const saved=await DB.getSetting("settings");
    if(saved) for(const key of Object.keys(prefs))if(typeof saved[key]===typeof prefs[key])prefs[key]=saved[key];
    if(!["small","normal"].includes(prefs.masterIconSize))prefs.masterIconSize="normal";
    if(!["two","single"].includes(prefs.votingMode))prefs.votingMode="two";
    // Old defaults used a forced 60 s cover. New games start in manual mode.
    if(!saved?.votingMode)prefs.protectedModeEnabled=false;
    const current=await DB.getSetting("currentGameId");
    if(current)game=await DB.read(current);
    if(game){names=game.players.map(p=>p.name).join("\n");covered=!!game.manualCover || game.settings.protectedModeEnabled}
  }catch{error="invalid"}
  await connectLive(game);
  if(!game&&!DB.preview&&typeof Live!=="undefined"){
    const pending=await DB.getSetting("signup");
    if(pending?.invite){signup={invite:pending.invite};refreshSignup()}
  }
  arm();render();
  if(!DB.preview && "serviceWorker" in navigator && location.protocol!=="file:"){
    try{
      await navigator.serviceWorker.register("./sw.js");
      await navigator.serviceWorker.ready;
      ready=true;
      const node=document.querySelector("#status");if(node)node.textContent=t("ready");
    }catch(err){console.warn("Offline unavailable",err)}
  }
}
init().catch(err=>{console.error(err);error="storage";render()});
