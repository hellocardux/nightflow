import {call,escapeHTML as h} from './live.js';
import {translate,handbook} from './i18n.js';
import {formatTime} from './engine.js';

const root=document.querySelector('#app');
const [invite,initialLang]=location.hash.slice(1).split('.');
let lang=initialLang==='en'?'en':'it', data, tab='card', hidden=true, busy=false, offline=false;
let queued=false,choice=0,job,skew=0,done=false,notice='',ack=false,failures=0;
const t=k=>translate(lang,k);
const tr=(a,b)=>lang==='en'?b:a;
const pad=n=>String(n).padStart(2,'0');
const glyph=id=>`<img alt="" src="./assets/roles/${id}.svg">`;
const name=p=>`<span class="place">${pad(p.seat)}</span> ${h(p.name)}`;
const button=(act,txt,cls='quiet',disabled=false)=>`<button data-act="${act}" class="${cls}" ${disabled?'disabled':''}>${txt}</button>`;
const tabs=()=>({card:tr('Carta','Card'),village:tr('Villaggio','Village'),history:tr('Cronaca','History')});
function phase(){
  const s=data.state;
  if(s.phase==='Lobby')return tr('In attesa della notte','Waiting for nightfall');
  if(s.phase==='Ended')return t(s.winner==='werehamster'?'hamsterWins':s.winner);
  return t(s.phase)+' · '+s.turn;
}
let draftName='',registering=false;
function waitingView(){
  const mine=data.registered;
  const open=data.waiting==='Registration',canJoin=!mine&&open&&data.count<24;
  const title=mine?h(mine):canJoin?tr('Entra nel villaggio','Join the village'):open?tr('Stanza piena','Room full'):tr('Iscrizioni chiuse','Registration closed');
  return `<article class="panel stack center gate">
    <div class="eyebrow">Nightflow　/　Live</div>
    <div class="sigil">${glyph('hidden')}</div>
    <h1>${title}</h1>
    ${canJoin?`<form id="signup" class="stack">
      <label for="nickname">${tr('Come ti chiami?','Your name')}</label>
      <input id="nickname" value="${h(draftName)}" maxlength="60" required autocomplete="nickname" enterkeyhint="go">
      <button class="primary" ${registering?'disabled':''}>${tr('Conferma e partecipa','Confirm and join')}</button></form>`:
      `<p>${mine?(open?tr('Ci sei! Aspettiamo gli altri.','You’re in! Waiting for the others.'):tr('Il narratore sta preparando i ruoli.','The host is preparing the roles.')):tr('Chiedi al narratore di riaprire le iscrizioni.','Ask the host to reopen registration.')}</p>`}
    <small id="population" aria-live="polite">${data.count} / 24 · ${t('players')}</small>
    ${mine?`<small>${tr('Resta qui. La tua carta arriverà coperta.','Stay here. Your card will arrive face down.')}</small>`:''}</article>`;
}
root.addEventListener('input',e=>{if(e.target.id==='nickname')draftName=e.target.value});
root.addEventListener('submit',e=>{
  if(e.target.id!=='signup')return;
  e.preventDefault();
  if(registering||!draftName.trim())return;
  notice='';registering=true;
  e.target.querySelector('button').disabled=true;
  if(!busy)update();
});
function entrance(){
  if(data?.waiting)return waitingView();
  if(!data)return `<h1>${done?t('expired'):offline?t('offlineLive'):t('syncing')}</h1>`;
  if(data.locked)return `<h1>${tr('Ingressi chiusi','Entry closed')}</h1><p>${tr('Chiedi al narratore di liberare il tuo posto.','Ask the narrator to release your seat.')}</p>`;
  const selected=data.roster.find(p=>p.seat===choice&&p.free);
  if(selected)return `<article class="panel stack center"><div class="sigil">${glyph('hidden')}</div>
    <h1>${tr('Sei','Are you')} ${h(selected.name)}?</h1>
    <b>${tr('Posto','Seat')} ${pad(choice)}</b>
    <p>${tr('Assicurati che solo tu possa vedere lo schermo. La scelta è definitiva.','Keep your screen private. You cannot switch seats after joining.')}</p>
    ${button('confirm',tr('Conferma e scopri il ruolo','Confirm and reveal'),'primary')}
    ${button('back',tr('Cambia nome','Change name'),'link')}</article>`;
  return `<div class="gate"><div class="eyebrow">Nightflow　/　Live</div>
    <h1>${tr('Chi sei?','Who are you?')}</h1>
    <p>${tr('Scegli il tuo nome. Il numero indica il posto al tavolo.','Choose your name. The number is your seat.')}</p></div>
    <div class="seatsLive">${data.roster.map(p=>button(p.seat,name(p)+(p.free?'':' · '+tr('Preso','Taken')),'',!p.free)).join('')}</div>`;
}
const tint={villager:'#f9ce87',werewolf:'#fa8068',seer:'#74d6fd',mason:'#daba7e',bodyguard:'#74ddba',medium:'#c0aaff',possessed:'#ef85ba',werehamster:'#ffa66c',mythomaniac:'#d4e272'};
function card(me){
  const role=data.role,s=data.state;
  const ghost=!me.alive?`<aside class="notice">${glyph('ghost')}<b>${t('ghost')}</b><p>${t('ghostRules')} ${t(s.mode+'Help')}</p></aside>`:'';
  if(hidden)return ghost+`<article class="tarot back stack center">
    <div class="eyebrow">${name(me)}</div><div class="sigil">${glyph('hidden')}</div><h1>${tr('Carta coperta','Hidden card')}</h1>
    ${button('reveal',tr('Mostra la mia carta','Reveal my card'),'primary')}</article>`;
  const team=role==='werehamster'?tr('Solitario','Solo'):['werewolf','possessed'].includes(role)?tr('Lupi','Wolves'):tr('Villaggio','Village');
  const sections=handbook[role].map(pair=>pair[lang==='en'?1:0]);
  if(role==='seer')sections[1]=tr('Ogni notte indica una persona viva. Il narratore ti comunica in segreto se è un Lupo.','Each night point to a living player. The narrator secretly tells you if they are a wolf.');
  if(role==='medium')sections[1]=tr('Dalla seconda notte il narratore ti indica se la persona eliminata al voto era un Lupo.','From night two the narrator tells you if the player voted out was a wolf.');
  if(role==='mythomaniac')sections[1]+=tr(' Se scegli un Lupo o il Veggente, ne assumi il ruolo. Altrimenti resti umano senza poteri.',' Copy a wolf or the Seer to gain their role. Otherwise you remain human with no power.');
  return ghost+`<article class="tarot stack" style="--accent:${tint[role]}">
    <div class="between"><b>${name(me)}</b>${button('hide',t('hide'),'quiet')}</div>
    <div class="face center"><div class="sigil">${glyph(role)}</div>
    <div class="eyebrow">✦　${team}　✦</div><h1>${t(role)}</h1></div>
    <div class="rune">◆</div>
    ${[t('objective'),t('timing')].map((k,i)=>`<section><h2>${k}</h2><p>${sections[i]}</p></section>`).join('')}
    </article>`;
}
function village(){
  const alive=data.roster.filter(p=>p.alive).length;
  return `<article class="panel stack"><h1>${tabs().village}</h1>
    <small>${alive} ${t("living")} · ${data.roster.length-alive} ${t('eliminated')}</small>
    ${data.roster.map(p=>`<div class="row ${p.alive?'':'red'}"><b>${name(p)}</b>
    <span>${p.role?t(p.role):p.alive?t('Alive'):t('ghost')}</span></div>`).join('')}</article>`;
}
function historyView(){
  const list=data.state.history||[];
  return `<article class="panel stack"><h1>${tabs().history}</h1>${[...list].reverse().map(e=>
    `<section><div class="eyebrow">${t(e.phase)} · ${e.turn}</div><p>${e.out.length?e.out.map(n=>name(data.roster[n-1])).join(', ')+' · '+t('ghost'):tr('Nessuna vittima','No casualties')}</p></section>`).join('')||tr('La prima notte deve ancora finire.','The first night has yet to end.')}</article>`;
}
function render(){
  document.documentElement.lang=lang;
  const me=data?.seat?data.roster[data.seat-1]:null;
  const state=data?.state;
  const warn=notice||(!done&&offline&&data?t('offlineLive'):'');
  root.innerHTML=`<div class="pocket stack">
    <div class="between"><div class="brand"><img src="./icons/icon.svg" alt="">Nightflow</div>
    ${button('lang',tr('EN','IT'),'link')}</div>
    ${warn?`<p role="alert" class="notice">${warn}</p>`:''}
    ${!me?entrance():`<div class="phase" role="status"><span>✦　${phase()}</span>
    ${state.phase==='Discussion'?`<b id="countdown"></b>`:''}</div>
    ${state.phase==='Night'?`<small class="center">${t('startNight')}</small>`:''}
    ${tab==='card'?card(me):tab==='village'?village():historyView()}
    <nav>${Object.entries(tabs()).map(([k,v])=>button(k,v,k===tab?'active':'link')).join('')}</nav>`}
    </div>`;
  tick();
}
function tick(){
  const target=document.querySelector('#countdown'),s=data?.state;
  if(target)target.textContent=formatTime(s.end?Math.max(0,Math.ceil((s.end-Date.now()-skew)/1000)):s.left);
}
async function update(join=false){
  if(done||busy||document.hidden)return;
  clearTimeout(job);busy=true;
  const start=Date.now(),sign=registering;
  try{
    const before=data,wasOffline=offline;
    const next=await call(sign?'register':join?'join':ack?'seen':'poll',invite,sign?{name:draftName.trim()}:{seat:choice,rev:data?.rev});
    skew=next.now-(Date.now()+start)/2;
    offline=false;failures=0;ack=false;
    delete next.now;
    if(!next.same){
      data=next;
      if(sign)registering=false;
      if(data.waiting){
        hidden=true;choice=0;tab='card';
        if(data.registered){draftName='';notice=''}
        else if(before?.registered)notice=tr('Il narratore ha rimosso la tua iscrizione.','The host removed your registration.');
      }else if(join && data.seat && data.seat===choice){
        hidden=document.hidden;choice=0;notice='';ack=!hidden;
      }else if(!data.seat){
        hidden=true;tab='card';
        if(choice&&!data.roster.some(p=>p.seat===choice&&p.free))choice=0;
        if(before?.seat)notice=tr('Il narratore ha liberato il posto.','The narrator released this seat.');
      }else if(data.state.phase!==before?.state?.phase||data.state.round!==before?.state?.round){
        notice='';tab='card';choice=0;
        hidden=true;
        if(data.state.phase==='Ended')tab='village';
      }
    }
    // Preserve the keyboard, caret and composition while other players join.
    const input=root.querySelector('#nickname');
    if(!sign && !wasOffline && input && !data.registered && data.waiting==='Registration' && data.count<24){
      root.querySelector('#population').textContent=data.count+' / 24 · '+t('players');
    }else if(sign||join||wasOffline||JSON.stringify(data)!==JSON.stringify(before))render();
  }catch(e){
    if(e.status===410||e.status===400){data=null;done=true;notice=''}
    else if(sign&&e.status===422)notice=tr('Scegli un nome valido.','Choose a valid name.');
    else if(sign&&e.status===409)notice=tr('Iscrizioni sospese.','Registration paused.');
    else if(e.status===409){choice=0;notice=tr('Posto già occupato. Scegli di nuovo.','That seat is taken. Choose again.')}
    else if(e.status===403){notice=tr('Abilita i cookie e ricarica.','Enable cookies and reload.');done=true}
    else{offline=true;failures++}
    if(sign)registering=false;
    render();
  }finally{
    busy=false;
    if(sign)registering=false;
    else if(registering){
      if(!done&&!document.hidden&&data?.waiting==='Registration'&&!data.registered){update();return}
      registering=false;
    }
    if(queued){queued=false;if(choice&&!data?.seat&&!document.hidden){update(true);return}}
    if(!done&&!document.hidden)job=setTimeout(()=>update(),failures?Math.min(20000,2000*failures):
      ack?100:!data?.seat?1800:data.state.phase==='Ended'?3000:data.state.phase==='Discussion'?4000:2800);
  }
}
root.addEventListener('click',e=>{
  const a=e.target.closest('button')?.dataset.act;
  if(!a)return;
  notice='';
  if(a==='lang')lang=tr('en','it');
  else if(a==='confirm'){
    if(busy){queued=true;return}
    e.target.disabled=true;return update(true);
  }
  else if(a==='back')choice=0;
  else if(a==='reveal'){hidden=false;ack=true;update()}
  else if(a==='hide')hidden=true;
  else if(Object.hasOwn(tabs(),a)){tab=a;hidden=true;scrollTo(0,0)}
  else choice=Number(a);
  render();
});
function cover(){clearTimeout(job);queued=false;hidden=true;render()}
document.addEventListener('visibilitychange',()=>document.hidden?cover():update());
window.addEventListener('pagehide',cover);
window.addEventListener('pageshow',()=>update());
window.addEventListener('online',()=>update());
setInterval(tick,400);
done=!/^[a-f0-9]{48}$/.test(invite);
render();
update();
