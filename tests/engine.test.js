import * as engineModule from '../engine.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const engine=()=>engineModule;
function build(e,n=11){
  return e.createGameFromPreview(e.createPreview(Array.from({length:n},(_,i)=>'Posto '+(i+1))));
}
function role(g,r){return g.players.find(p=>p.roleId===r)}
test('51 mazzi dei tre modelli, da 8 a 24, con numero corretto di carte e Massoni in coppia',()=>{
  const e=engine();
  for(let n=8;n<=24;n++)for(const opt of e.setupOptions(n)){
    assert.equal(e.compositionToDeck(opt.composition).length,n);
    assert.ok([0,2].includes(opt.composition.mason));
  }
});
test('Guardia viva dalla notte 2 salva la vittima',()=>{
  const e=engine(),g=build(e); g.counters.nightNumber=2;
  g.current.night.wolfTargetId=g.current.night.guardTargetId=role(g,'villager').id;
  e.resolveNight(g); assert.equal(g.current.night.pendingDeaths.length,0);
});
test('Guardia fantasma non può salvare la vittima',()=>{
  const e=engine(),g=build(e);g.counters.nightNumber=2;
  role(g,'bodyguard').status='Ghost';
  g.current.night.wolfTargetId=g.current.night.guardTargetId=role(g,'villager').id;
  e.resolveNight(g);assert.equal(g.current.night.pendingDeaths.length,1);
});
test('Veggente fantasma non può provocare una seconda morte',()=>{
  const e=engine(),g=build(e,15);g.counters.nightNumber=2;
  role(g,'seer').status='Ghost';
  g.current.night.seerTargetId=role(g,'werehamster').id;
  g.current.night.wolfTargetId=role(g,'villager').id;
  e.resolveNight(g);assert.equal(g.current.night.pendingDeaths.length,1);
});
test('A parità fra due lupi e due umani il Criceto vivo vince da solo secondo la guida',()=>{
  const e=engine(),g=build(e,15);
  g.players.forEach(p=>p.status='Ghost');
  for(const p of [...g.players.filter(p=>p.roleId==='werewolf'),...g.players.filter(p=>p.roleId==='villager').slice(0,2),role(g,'werehamster')])p.status='Alive';
  e.checkWin(g);assert.equal(g.outcome?.winner,'werehamster');
});
test('Il Criceto non può essere sbranato',()=>{
  const e=engine(),g=build(e,15);g.current.night.wolfTargetId=role(g,'werehamster').id;
  e.resolveNight(g);assert.equal(g.current.night.pendingDeaths.length,0);
});
test('Il Mitomane che copia un Lupo è contato da isWolf',()=>{
  const e=engine(),g=build(e,16);g.counters.nightNumber=2;
  g.current.night.mitomaniacTargetId=role(g,'werewolf').id;e.resolveNight(g);
  assert.ok(e.isWolf(role(g,'mythomaniac')));
});
test('Lo spareggio sceglie il più vicino in senso orario',()=>{
  const e=engine(),g=build(e,8);g.benvenutoPlayerId=g.players[6].id;
  const m=new Map([[g.players[1].id,4],[g.players[7].id,4]]);
  assert.equal(e.sortByVoteAndTie(g,m)[0].id,g.players[7].id);
});
test('Il voto incompleto resta aperto. I fantasmi votano e non sono bersagli',()=>{
  const e=engine(),g=build(e,8);e.resolveNight(g);e.announceDay(g);Object.assign(g,e.advance(g));g.players[0].status='Ghost';
  assert.equal(e.vote1Voters(g).length,8);assert.equal(e.vote1Targets(g).length,7);
  assert.throws(()=>e.closeVote1(g));assert.equal(g.phase,'Vote1');
});
test('Ciclo con voto completo fino alla seconda notte',()=>{
  const e=engine(),g=build(e,8);e.resolveNight(g);e.announceDay(g);Object.assign(g,e.advance(g));
  g.current.vote1.votes=g.players.map(p=>({voterId:p.id,targetId:g.players[(p.seatIndex+1)%8].id}));
  e.closeVote1(g);assert.equal(g.phase,'Defense');
  const final=e.advance(g);
  for(const voter of e.finalVoters(final))e.adjustFinal(final,0,1);
  Object.assign(g,e.advance(final));assert.equal(g.phase,'Execution');e.confirmExecution(g);
  assert.equal(g.phase,'Night');assert.equal(g.counters.nightNumber,2);
});
test('Il modello standard avvisa prima di avviare un mazzo senza Lupi',()=>{
  const e=engine(),g=build(e,8);g.players.forEach(p=>p.roleId='villager');
  assert.ok(e.assignmentWarnings(g.players).length>0);
});
test('I lupi vincono alla parità senza Criceto',()=>{
  const e=engine(),g=build(e,8);g.players.filter(p=>p.roleId==='villager').slice(0,4).forEach(p=>p.status='Ghost');
  e.checkWin(g);assert.equal(g.outcome.winner,'wolves');
});
