import * as E from './engine.js';
import * as DB from './storage.js';
import qr from './qr.js';

export const escapeHTML=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export async function call(op,invite,data={}){
  const res=await fetch("./live.php",{method:"POST",cache:"no-store",credentials:"same-origin",
    headers:{"Content-Type":"application/json","X-Nightflow":"1"},
    body:JSON.stringify({op,invite,...data}),signal:AbortSignal.timeout(8500)});
  if(!res.ok)throw Object.assign(Error("Live"),{status:res.status});
  return res.json();
}
export function snapshot(g){
  // The host may still undo a private dawn or an unconfirmed verdict.
  if(["Day","Execution"].includes(g.phase))return null;
  return {phase:g.phase,turn:g.counters.nightNumber,mode:g.settings.votingMode,
    end:g.timer?.end||0,left:g.phase==="Discussion"&&!g.timer?g.settings.discussionTimerSec:g.timer?.left||0,winner:g.outcome?.winner,
    players:g.players.map(p=>({role:E.effectiveRoleId(p),alive:p.status==="Alive"})),
    history:g.bulletins||[]};
}
export function record(previous,next){
  if(!["Discussion","Night","Ended"].includes(next.phase))return;
  const out=next.players.filter(p=>p.status!=="Alive" && previous.players[p.seatIndex].status!=="Ghost").map(p=>p.seatIndex+1);
  next.bulletins=[...(previous.bulletins||[]),{phase:previous.phase==="Execution"?"Execution":"Day",
    turn:previous.counters.nightNumber,out}].slice(-60);
}
export function joinLink(invite,lang){
  return new URL('./play.html#'+invite+'.'+lang,location.href).href;
}
export function qrImage(link){
  const code=qr(0,'M');
  code.addData(link);
  code.make();
  return code.createSvgTag({cellSize:6,margin:24,scalable:true});
}
export async function create(g){
  if(g.players.some(p=>[...p.name].length>100))throw Error('name');
  const {invite}=await call('create',null,{players:g.players.map(p=>({name:p.name,role:p.roleId}))});
  await DB.setSetting('live:'+g.id,{invite,rev:0,lobby:true});
}
export async function attach(g,onStatus){
  const key='live:'+g.id;
  const saved=await DB.getSetting(key);
  if(!saved)return null;
  const room={...saved,roster:[],status:'syncing',stop,send,refresh,close,release,begin};
  let timer,stopped=false,pending,working=false,last='',blocked=false;
  const request=(op,data)=>call(op,room.invite,data);
  function stop(){stopped=true;clearTimeout(timer)}
  function show(status){
    room.status=status;
    if(!stopped)onStatus(room);
  }
  function persist(){
    return DB.setSetting(key,{invite:room.invite,rev:room.rev,lobby:room.lobby,registered:room.registered,opId:room.opId});
  }
  function fail(e){
    blocked=[403,409,410].includes(e.status);
    show(e.status===410?'expired':blocked?'staleLive':'offlineLive');
  }
  async function refresh(){
    if(stopped||working||blocked)return;
    clearTimeout(timer);
    working=true;
    try{
      const data=await request('manage');
      room.roster=data.roster;
      if(data.rev!==room.rev){
        if(data.last && data.last===room.opId){room.rev=data.rev;await persist()}
        else throw Object.assign(Error(),{status:409});
      }
      if(data.phase==='Ended')pending=null;
      show('onlineLive');
    }catch(e){fail(e)}
    finally{
      working=false;
      if(!stopped&&!blocked){
        if(pending&&room.status==="onlineLive")drain();
        else if(pending)timer=setTimeout(refresh,4000);
        else if(room.lobby)timer=setTimeout(refresh,document.hidden?10000:1800);
      }
    }
  }
  async function drain(){
    if(stopped||working||blocked||!pending)return;
    working=true;
    clearTimeout(timer);
    show('syncing');
    try{
      while(pending&&!stopped){
        const snap=pending;
        room.opId=snap.opId;
        await persist();
        const {rev}=await request('sync',{rev:room.rev,snapshot:snap.data,opId:snap.opId,sent:Date.now()});
        room.rev=rev;
        if(pending===snap)pending=null;
        await persist();
      }
      show('onlineLive');
    }catch(e){
      fail(e);
      if(!blocked&&!stopped)timer=setTimeout(drain,4500);
    }finally{working=false}
  }
  function send(game){
    if(room.lobby||stopped||blocked)return;
    const snap=snapshot(game);
    if(!snap||JSON.stringify(snap)===last)return;
    last=JSON.stringify(snap);
    pending={data:snap,opId:E.uid()};
    return drain();
  }
  async function begin(){
    room.lobby=false;
    clearTimeout(timer);
    await persist();
    send(g);
  }
  async function close(){
    try{await request('close')}catch(e){if(e.status!==410)throw e}
    stop();
    await DB.setSetting(key,null);
  }
  async function release(seat){
    room.roster=(await request('release',{seat})).roster;
    onStatus(room);
  }
  return room;
}
