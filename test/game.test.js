'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGame, ROSTER, EMOJIS, MAX_BANK } = require('../game');
const questions = Array.from({length: 50}, (_,i) => ({q:'Вопрос '+i,a:'Ответ '+i}));
function setup() {
  let now = 100000;
  const g = createGame(questions, () => now);
  const h = g.host, v = () => g.view('host');
  ROSTER.forEach((name, i) => g.addPlayer('p'+i, name, EMOJIS[i]));
  return {g,h,v,advance:ms=>{now+=ms;return g.tick()}};
}
const teamOf = (s,id) => s.players.find(p=>p.id===id).team;
function cycleTo(h,v,team) {
  while(teamOf(v(),v().turn)!==team) h.answer({ok:false});
}
test('fixed roster, unique names and avatars, six players required',()=>{
  let g = createGame(questions);
  assert.throws(()=>g.addPlayer('x','Петя',EMOJIS[0]),/списка/);
  g.addPlayer('p','маша',EMOJIS[0]);
  assert.throws(()=>g.addPlayer('q','Маша',EMOJIS[1]),/имя/);
  assert.throws(()=>g.addPlayer('q','Яна',EMOJIS[0]),/смайлик/);
  assert.throws(()=>g.host.start(),/шесть/);
  assert.equal(g.view('tv').players[0].name,'Маша');
});
test('separate chains, turns, bank with voice, undo and individual totals',()=>{
  const {h,v,g}=setup(); h.start();
  assert.deepEqual(v().teamSizes,{blue:3,red:3});
  const selected=v().players.find(p=>p.team==='blue');
  h.assignTeam({id:selected.id,team:'red'});
  assert.throws(()=>h.go(),/поровну/);
  h.assignTeam({id:selected.id,team:'blue'});
  h.go();
  const t=teamOf(v(),v().turn), other=t==='blue'?'red':'blue', who=v().turn;
  h.answer({ok:true});
  assert.equal(v().teams[t].chain,1);
  // opponent loses only its own chain
  assert.equal(teamOf(v(),v().turn),other);
  h.answer({ok:false});
  assert.equal(v().teams[t].chain,1);
  assert.equal(v().teams[other].chain,0);
  assert.equal(teamOf(v(),v().turn),t);
  const banker=v().turn, seq=v().turnSeq;
  h.voiceBank({seq,phrase:'банк'});
  assert.equal(v().teams[t].bank,1000);
  assert.equal(v().teams[other].bank,0);
  assert.equal(v().players.find(p=>p.id===banker).totalBanked,1000);
  assert.equal(v().players.find(p=>p.id===who).totalRight,1);
  h.undo();
  assert.equal(v().teams[t].bank,0);
  assert.equal(v().teams[t].chain,1);
  h.bank(); h.endRound();
  assert.equal(v().total,1000);
  assert.equal(v().winningTeam,t);
  assert.equal(g.view('tv').q,undefined);
  assert.equal(g.view('player',who).players.find(p=>p.id===who).totalRight,1);
  h.openVoting();
  assert.throws(()=>h.eliminate({id:v().players.find(p=>p.team===other).id}),/победившей/);
  assert.throws(()=>g.vote(who,banker),/вслух/);
  h.eliminate({id:banker}); h.nextRound();
  assert.equal(v().players.find(p=>p.id===who).totalRight,1);
  assert.equal(v().players.find(p=>p.id===who).right,0);
  assert.deepEqual(v().teamSizes,{blue:3,red:2});
});
test('maximum of either team ends round and is undoable, both banks go to prize',()=>{
  const {h,v}=setup(); h.start();h.go();
  const t=teamOf(v(),v().turn), other=t==='blue'?'red':'blue';
  // bank the opponent's one correct answer
  cycleTo(h,v,other);h.answer({ok:true});cycleTo(h,v,other);h.bank();
  cycleTo(h,v,t);
  for(let i=0;i<8;i++){cycleTo(h,v,t);h.answer({ok:true});}
  assert.equal(v().phase,'roundEnd');
  assert.equal(v().reason,'max');
  assert.equal(v().teams[t].bank,MAX_BANK);
  assert.equal(v().bank,MAX_BANK+1000);
  assert.equal(v().total,MAX_BANK+1000);
  h.undo();assert.equal(v().phase,'round');assert.equal(v().total,0);
});
test('ties, 6→5→4→3→2, old final bank x3 and duel',()=>{
  const {h,v,advance}=setup(); h.start();
  for(let n=6;n>2;n--){
    h.go(); assert.equal(advance(200000),true);
    assert.equal(v().winningTeam,null);
    assert.throws(()=>h.openVoting(),/ничьей/);
    h.chooseWinner({team:'red'});h.openVoting();
    if(n===3) assert.equal(v().eligible.length,1);
    h.eliminate({id:v().eligible[0]});h.nextRound();
  }
  assert.equal(v().isFinal,true);
  h.go();h.answer({ok:true});h.bank();h.endRound();
  assert.equal(v().bank,3000);assert.equal(v().total,3000);
  h.openVoting();h.duelStart({id:v().duel.a});
  while(v().phase==='duel') h.duelAnswer({ok:v().duel.turn===v().duel.a});
  assert.equal(v().phase,'winner');assert.equal(v().winner,v().duel.a);
  h.restart();assert.equal(v().phase,'lobby');assert.equal(v().players.length,6);
  assert(v().players.every(p=>p.active&&p.totalRight===0));
});
test('save and load team state',()=>{
  const {h,v,g}=setup();h.start();h.go();h.answer({ok:true});
  const copy=createGame(questions,()=>100000);copy.load(g.dump());
  assert.deepEqual(copy.view('host').teams,v().teams);
  assert.equal(copy.view('host').paused,true);
});
