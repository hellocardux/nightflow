import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../engine.js';
import {snapshot,record,qrImage,escapeHTML} from '../live.js';
const fresh=()=>E.createGameFromPreview(E.createPreview(Array.from({length:16},(_,i)=>'Seat '+i)));
test('QR is generated locally and names are escaped',()=>{
  const svg=qrImage('https://cardux.it/nightflow-preview/play.html#'+'0'.repeat(48)+'.it');
  assert.match(svg,/^<svg/);
  assert.doesNotMatch(svg,/cardux|<image/);
  assert.equal(escapeHTML('<b>&'), '&lt;b&gt;&amp;');
});
test('No notes, names, targets, log or votes in the state sync. Wait for the public announcement.',()=>{
  const g=fresh();
  const v=g.players.find(p=>p.roleId==='villager');
  g.current.night.notes='secret';
  g.current.night.wolfTargetId=v.id;
  assert(!JSON.stringify(snapshot(g)).match(/secret|Seat |wolfTargetId|vote1|eventLog/));
  const day=E.advance(g);
  assert.equal(snapshot(day),null);
  const d=E.advance(day);
  record(day,d);
  assert.deepEqual(snapshot(d).history,[{phase:'Day',turn:1,out:[v.seatIndex+1]}]);
  assert.equal(snapshot(d).players[v.seatIndex].alive,false);
  assert.equal(d.undo.snapshot.bulletins,undefined);
});
test('role changes are projected after the night',()=>{
  const g=fresh(),copy=g.players.find(p=>p.roleId==='mythomaniac');
  g.counters.nightNumber=2;
  g.current.night.mitomaniacTargetId=g.players.find(p=>p.roleId==='seer').id;
  const day=E.advance(g);
  assert.equal(snapshot(day),null);
  assert.equal(snapshot(E.advance(day)).players[copy.seatIndex].role,'seer');
});
