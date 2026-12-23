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

const bank = require('node:fs').readFileSync('questions.txt','utf8').trim().split(/\r?\n/)
  .filter(line => line && !line.startsWith('#')).map(line => {
    const [topic, q, a] = line.split(' | ');
    return { topic, q, a };
  });
function themedGame() {
  const g = createGame(bank, () => 1000);
  ROSTER.forEach((name, i) => g.addPlayer('p'+i, name, EMOJIS[i]));
  g.host.start();
  return g;
}
test('starter bank: complete, unique, nine balanced topics', () => {
  const groups = new Set(bank.map(x => x.topic));
  assert.equal(groups.size,9);
  for (const t of groups) assert.equal(bank.filter(x=>x.topic===t).length,36);
  assert.equal(new Set(bank.map(x=>x.q.toLowerCase())).size,bank.length);
  assert(bank.every(x=>x.a && x.topic && x.q.endsWith('?') && x.a.length<=100 && x.q.length<=300));
});
test('private ballot, changed vote, restore, reveal, no repeats, next offer', () => {
  const g=themedGame(), h=g.host, v=()=>g.view('host');
  assert.equal(v().options.length,3);
  assert.throws(()=>h.go(),/тему/);
  assert.throws(()=>g.vote('stranger',1));
  assert.throws(()=>g.vote('p0',3));
  g.vote('p0',2); g.vote('p0',0); g.vote('p1',0); g.vote('p2',1);
  assert.equal(v().voted,3);
  assert.deepEqual(g.view('tv').counts,[]);
  assert.equal(g.view('player','p0').myChoice,0);
  assert.equal(g.view('player','p4').myChoice,undefined);
  assert.throws(()=>h.revealTopic({index:2}));
  const saved=JSON.parse(JSON.stringify(g.dump()));
  g.load(saved);
  h.revealTopic();
  const t=v().topic;
  assert.equal(t,v().options[0]);
  assert.deepEqual(v().counts,[2,1,0]);
  assert.throws(()=>g.vote('p3',1));
  h.go();
  const got=new Set();
  for(let i=0;i<36;i++){
    assert.equal(v().q.topic,t);
    got.add(v().q.q);
    h.answer({ok:false});
  }
  assert.equal(got.size,36);
  h.endRound();h.chooseWinner({team:'blue'});h.openVoting();
  const removed=v().eligible[0];
  h.eliminate({id:removed});h.nextRound();
  assert.throws(()=>g.vote(removed,1));
  assert(!v().options.includes(t));
  h.revealTopic({index:2});assert.equal(v().topic,v().options[2]);
});
test('tie draw limited to leaders, no-phone random fallback',()=>{
  const g=themedGame();
  g.vote('p0',1);g.vote('p1',2);g.host.revealTopic();
  const v=g.view('tv');assert(v.draw && v.options.slice(1).includes(v.topic));
  const other=themedGame();other.host.revealTopic();assert(other.view('tv').topic);
});
