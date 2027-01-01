'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGame, ROSTER, EMOJIS, MAX_BANK } = require('../game');
const questions = Array.from({length: 50}, (_,i) => ({q:'Вопрос '+i,a:'Ответ '+i}));
function setup(count=ROSTER.length) {
  let now = 100000;
  const g = createGame(questions, () => now);
  const h = g.host, v = () => g.view('host');
  ROSTER.slice(0,count).forEach((name, i) => g.addPlayer('p'+i, name, EMOJIS[i]));
  return {g,h,v,advance:ms=>{now+=ms;return g.tick()}};
}
function vote(g,from,id,type='vote') {
  g.vote(from,{id,type,round:g.view('tv').round});
}
function finishBallot(g,target) {
  const {order}=g.view('tv').ballot;
  for (const id of order) vote(g,id,id===target?order.find(p=>p!==target):target);
  order.forEach((_,index)=>g.host.revealVote({index}));
  g.host.showResults();
  assert.equal(g.view('tv').ballot.choice,target);
  g.host.eliminate();
  assert.equal(g.view('tv').out,target);
}
function hidden(g) {
  for(const s of [g.view('host'),g.view('tv'),g.view('player','p0')]){
    assert.equal(s.stronger,null);
    assert.equal(s.weaker,null);
    for(const p of s.players) for(const key of ['right','wrong','banked','totalRight','totalWrong','totalBanked']) {
      assert(!Object.hasOwn(p,key));
    }
    if(s.ballot) {
      assert(!Object.hasOwn(s.ballot,'votes'));
      assert.deepEqual(s.ballot.tied,[]);
      assert.equal(s.ballot.choice,null);
    }
  }
}
test('only known names are accepted and aliases share one seat',()=>{
  const g = createGame(questions);
  for (const bad of [null, 1, ['Яна'], {}, '', '   ', 'Петя', 'Ма', 'Маша!', 'Лиза2', 'Яна Маша', 'Валерий']) {
    assert.throws(()=>g.addPlayer('x',bad,EMOJIS[0]),/Имя не найдено/);
  }
  assert.equal(g.view('tv').players.length,0);
  g.addPlayer('p','  мАрИя  ',EMOJIS[0]);
  assert.throws(()=>g.addPlayer('q','Машенька',EMOJIS[1]),/имя/);
  assert.throws(()=>g.addPlayer('q','Яна',EMOJIS[0]),/смайлик/);
  assert.throws(()=>g.host.start(),/два игрока/);
  assert.equal(g.view('tv').players[0].name,'Маша');
});
test('all seven names and their aliases remain available',()=>{
  const g = createGame(questions);
  const variants = [
    ['Яна','Яночка','Yana'], ['Маша','Маруся','Maria'], ['Лиза','Елизавета','Lisa'],
    ['Степа','СТЁПА','Степан','Сте\u0308пка','Styopa'], ['Андрей','Андрюша','Andrei'],
    ['Данил','Данила','Даниил','Даня','Danil'], ['Валя','Валентина','Валентин','Valya']
  ];
  assert.equal(ROSTER.length,variants.length);
  for (const [i,[name,first,...others]] of variants.entries()) {
    g.host.addPlayer({id:'p'+i, name:first, emoji:EMOJIS[i]});
    assert.equal(g.view('tv').players[i].name,name);
    for (const alias of [name,...others]) assert.throws(()=>g.addPlayer('x',alias),/имя уже есть/);
  }
  g.host.start();
  assert.equal(g.view('tv').phase,'ready');
});
test('lobby allows any two players, keeps registration open until start and closes it afterwards',()=>{
  const {h,g,v}=setup(0);
  assert.equal(v().canStart,false);
  assert.throws(()=>h.start(),/два игрока/);
  g.addPlayer('a','Лиза');
  g.addPlayer('b','Андрей');
  assert.equal(v().canStart,true);
  h.removePlayer({id:'a'});
  assert.equal(v().canStart,false);
  assert.throws(()=>h.start(),/два игрока/);
  h.addPlayer({id:'c',name:'Стёпа'});
  h.moveSeat({id:'c',to:0});
  h.start();
  assert.equal(v().canStart,false);
  assert.equal(v().turn,'c');
  assert.equal(v().isFinal,true);
  assert.throws(()=>g.addPlayer('d','Яна'),/уже идёт/);
});
test('skip replaces only the question, supports pause and undo, rejects stale commands',()=>{
  const {h,g,v,advance}=setup(6);
  const skip=()=>h.skip({seq:v().turnSeq});
  assert.throws(skip,/Нет вопроса/);
  h.start();h.go();h.answer({ok:true});h.bank();h.answer({ok:true});
  const before=v(), players=structuredClone(g.dump().s.players);
  advance(1250);
  skip();
  assert.notEqual(v().q.q,before.q.q);
  assert.equal(v().leftMs,before.leftMs-1250);
  for(const key of ['turn','nextTurn','bank','chain','total'])assert.equal(v()[key],before[key]);
  assert.deepEqual(g.dump().s.players,players);
  assert.throws(()=>h.skip({seq:before.turnSeq}),/сменился/);
  assert.throws(()=>h.voiceAnswer({seq:before.turnSeq,phrase:'да'}),/сменился/);
  h.undo();
  assert.deepEqual(v().q,before.q);
  h.pause();skip();advance(2000);
  assert(v().paused);
  assert.equal(v().leftMs,before.leftMs-1250);
  assert.notEqual(v().q.q,before.q.q);
  h.endRound();assert.throws(skip,/Нет вопроса/);
});
test('final and duel skips keep the player and marks, rematch continues the same deck',()=>{
  const {h,g,v}=setup(2);
  const skip=()=>h.skip({seq:v().turnSeq});
  h.start();h.go();const first=v().q.q;
  skip();assert.notEqual(v().q.q,first);assert.equal(v().turn,'p0');
  h.endRound();h.openVoting();h.duelStart({id:'p1'});h.duelAnswer({ok:true});
  const marks=structuredClone(v().duel), question=v().q.q;
  skip();assert.notEqual(v().q.q,question);
  assert.deepEqual(v().duel,marks);
  const used=g.dump().s.seen.slice();
  assert.equal(new Set(used).size,5);
  h.restart();
  g.load(structuredClone(g.dump()));
  h.start();h.go();
  assert(!used.includes(v().q.q));
  assert.deepEqual(g.dump().s.seen,[...used,v().q.q]);
  h.wipe();
  assert.deepEqual(g.dump().s.seen,[]);
});
test('one shared chain, voice, manual banking, undo and individual totals',()=>{
  const {h,v,g}=setup();
  h.start();h.go();
  h.answer({ok:true});h.answer({ok:true});
  assert.equal(v().turn,'p2');assert.equal(v().chain,2);
  h.answer({ok:false});assert.equal(v().chain,0);
  h.undo();assert.equal(v().chain,2);
  h.voiceBank({seq:v().turnSeq,phrase:'банк'});
  assert.equal(v().bank,2000);assert.equal(v().chain,0);
  h.undo();assert.equal(v().bank,0);assert.equal(v().chain,2);
  h.bank();h.answer({ok:false});h.answer({ok:true});
  hidden(g);
  h.endRound();
  assert.equal(v().bank,2000);assert.equal(v().total,2000);
  assert.equal(v().chain,0);assert.equal(g.view('tv').q,undefined);
  hidden(g);
  h.openVoting();
  finishBallot(g,'p0');
  assert.equal(v().players[0].totalRight,1);
  assert.equal(v().players[2].totalBanked,2000);
  assert.equal(v().players[2].wrong,1);
  assert.equal(v().stronger,'p0');assert.equal(v().weaker,'p2');
  h.nextRound();
  assert.equal(v().turn,'p1');
  assert.equal(v().ballot,null);assert.equal(v().bank,0);assert.equal(v().total,2000);
  h.go();h.endRound();h.openVoting();
  assert.throws(()=>vote(g,'p0','p1'));
  assert.throws(()=>vote(g,'p1','p0'));
  finishBallot(g,'p3');
  assert.equal(v().players[1].totalRight,1);
  assert.equal(v().players[1].right,0);
});
test('maximum caps credits, ends the round and can be undone until voting',()=>{
  const {h,v,g}=setup();h.start();h.go();
  h.answer({ok:true});h.bank();
  for(let i=0;i<8;i++)h.answer({ok:true});
  assert.equal(v().phase,'roundEnd');assert.equal(v().reason,'max');
  assert.equal(v().bank,MAX_BANK);assert.equal(v().total,MAX_BANK);
  h.undo();assert.equal(v().phase,'round');assert.equal(v().total,0);
  assert.equal(v().chain,7);assert.equal(v().bank,1000);
  h.answer({ok:true});h.openVoting();
  assert.throws(()=>h.undo());
  finishBallot(g,'p4');
  assert.equal(v().players.reduce((n,p)=>n+p.banked,0),MAX_BANK);
});
test('private ballots, manual reveal in seat order, reconnect and automatic plurality',()=>{
  const {h,v,g}=setup();
  h.moveSeat({id:'p2',to:0});h.start();h.go();h.answer({ok:true});h.endRound();
  assert.throws(()=>vote(g,'p0','p1'));
  h.openVoting();hidden(g);
  assert.throws(()=>vote(g,'p0','p0'));
  assert.throws(()=>vote(g,'p0','unknown'));
  assert.throws(()=>vote(g,'unknown','p1'));
  assert.throws(()=>g.vote('p0',{type:'vote',id:'p1',round:0}));
  vote(g,'p3','p2');
  assert.throws(()=>vote(g,'p3','p1'));
  assert.throws(()=>h.revealVote({index:0}));
  g.load(JSON.parse(JSON.stringify(g.dump())));
  assert.deepEqual(v().ballot.cast,['p3']);
  assert.throws(()=>vote(g,'p3','p1'));
  vote(g,'p0','p2'); vote(g,'p1','p2'); vote(g,'p2','p4');
  vote(g,'p4','p5'); vote(g,'p5','p4'); vote(g,'p6','p5');
  hidden(g);
  assert.deepEqual(v().ballot.revealed,[]);
  assert.throws(()=>h.showResults());
  assert.throws(()=>h.revealVote({index:2}));
  assert.throws(()=>h.eliminate());
  for(let index=0;index<ROSTER.length;index++){
    h.revealVote({index});
    assert.throws(()=>h.revealVote({index}));
    if(index===0)g.load(JSON.parse(JSON.stringify(g.dump())));
    const opened=g.view('tv').ballot.revealed;
    assert.equal(opened.length,index+1);
    assert.deepEqual(opened[0],{from:'p2',to:'p4'});
    assert.deepEqual(opened,v().ballot.revealed);
    hidden(g);
  }
  assert.throws(()=>h.revealVote({index:ROSTER.length}));
  h.showResults();
  assert.equal(v().phase,'results');
  assert.equal(v().ballot.choice,'p2');
  assert.equal(g.view('tv').stronger,'p2');
  assert.equal(g.view('player','p1').players[2].right,1);
  assert.throws(()=>vote(g,'p0','p1','decide'));
  h.eliminate({id:'p1'});
  assert.equal(v().out,'p2');
  assert.throws(()=>h.eliminate());
});
test('only strongest breaks a tie, may not choose self or a non-candidate',()=>{
  const {g,h,v}=setup();h.start();h.go();h.answer({ok:true});h.endRound();h.openVoting();
  ['p1','p0','p1','p0','p1','p0','p3'].forEach((id,i)=>vote(g,'p'+i,id));
  v().ballot.order.forEach((_,index)=>h.revealVote({index}));
  h.showResults();
  assert.equal(v().phase,'tieBreak');assert.equal(v().stronger,'p0');
  assert.deepEqual(v().ballot.tied,['p0','p1']);
  assert.throws(()=>h.eliminate());
  assert.throws(()=>vote(g,'p2','p1','decide'));
  assert.throws(()=>vote(g,'p0','p0','decide'));
  assert.throws(()=>vote(g,'p0','p2','decide'));
  g.load(JSON.parse(JSON.stringify(g.dump())));
  vote(g,'p0','p1','decide');
  assert.throws(()=>vote(g,'p0','p1','decide'));
  assert.equal(v().phase,'results');h.eliminate();
  assert.equal(v().out,'p1');
});
for(let count=2;count<=ROSTER.length;count++) test(`${count} players: ties, timer, final ×3, duel and restart`,()=>{
  const {h,v,g,advance}=setup(count);h.start();
  for(let n=count;n>2;n--){
    assert.equal(v().durationMs,150000-(count-n)*10000);
    h.go();assert.equal(advance(200000),true);
    h.openVoting();
    const ids=v().ballot.order;
    assert.equal(ids.length,n);
    ids.forEach((id,i)=>vote(g,id,ids[(i+1)%n]));
    ids.forEach((_,index)=>h.revealVote({index}));
    h.showResults();
    assert.deepEqual(v().ballot.tied,ids);
    assert.equal(v().stronger,ids[0]);
    vote(g,ids[0],ids.at(-1),'decide');
    h.eliminate();h.nextRound();
  }
  assert.equal(v().isFinal,true);
  assert.equal(v().round,count-1);
  assert.equal(v().durationMs,90000);
  h.go();h.answer({ok:true});h.bank();h.endRound();
  assert.equal(v().bank,3000);assert.equal(v().total,3000);
  h.openVoting();assert.equal(v().ballot,null);
  h.duelStart({id:v().duel.a});
  while(v().phase==='duel') {
    const seq=v().turnSeq;
    h.voiceAnswer({seq,phrase:v().duel.turn===v().duel.a?'да':'нет'});
    assert.throws(()=>h.voiceAnswer({seq,phrase:'нет'}));
  }
  assert.equal(v().phase,'winner');assert.equal(v().winner,v().duel.a);
  h.restart();assert.equal(v().phase,'lobby');assert.equal(v().players.length,count);
  assert.equal(v().canStart,true);
  assert(v().players.every(p=>p.active));
  assert.equal(v().total,0);
});
test('load pauses the clock, older saves only keep roster, emoji and seating',()=>{
  const {h,v,g}=setup();h.moveSeat({id:'p5',to:0});
  h.start();h.go();h.answer({ok:true});
  const copy=createGame(questions,()=>100000);copy.load(JSON.parse(JSON.stringify(g.dump())));
  assert.equal(copy.view('host').chain,1);
  assert.equal(copy.view('host').paused,true);
  const old=JSON.parse(JSON.stringify(g.dump()));
  old.s.version=2;old.s.players[1].active=false;
  old.s.teams={};old.s.players[1].team='blue';
  copy.load(old);
  const lobby=copy.view('host');
  assert.equal(lobby.phase,'lobby');
  assert.deepEqual(lobby.seatOrder,v().seatOrder);
  assert(lobby.players.every(p=>p.active && !('team' in p)));
  assert.equal(lobby.players[1].emoji,EMOJIS[1]);
  assert(!('teams' in copy.dump().s));
  copy.host.start();
  assert.equal(copy.view('host').turn,'p5');
});

const bank = require('node:fs').readFileSync('questions.txt','utf8').trim().split(/\r?\n/)
  .filter(line => line && !line.startsWith('#')).map(line => {
    const [topic, q, a] = line.split(' | ');
    return { topic, q, a };
  });
function bankGame() {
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
test('one mixed deck across rounds, the final and duel, even after reloading', () => {
  const g=bankGame(), h=g.host, v=()=>g.view('host');
  const seen=new Set();
  function record() {
    const {q}=v();
    assert(!('topic' in q));
    assert(!seen.has(q.q));
    seen.add(q.q);
  }
  assert.deepEqual(g.getQuestions(),bank);
  const rounds=ROSTER.length-1;
  for(let i=0;i<rounds;i++){
    assert.equal(v().phase,'ready');
    assert(!('options' in v()));
    h.go();
    // Distribute all but the last four questions across the rounds.
    const count=Math.floor((bank.length-4-seen.size)/(rounds-i));
    for(let n=0;n<count;n++){
      if(n)h.answer({ok:false});
      record();
    }
    h.endRound();
    h.openVoting();
    if(!v().isFinal){
      finishBallot(g,v().ballot.order[0]);
      h.nextRound();
      g.load(JSON.parse(JSON.stringify(g.dump())));
    }
  }
  h.duelStart({id:v().duel.a});
  for(let i=0;i<4;i++){
    record();
    const last=v().q.q;
    h.duelAnswer({ok:false});
    assert.notEqual(v().q.q,last);
  }
  assert.deepEqual(seen,new Set(bank.map(x=>x.q)));
});
test('old topic saves continue with unseen questions from any category',()=>{
  const g=bankGame();
  const old=JSON.parse(JSON.stringify(g.dump()));
  Object.assign(old.s,{topic:bank[0].topic,options:[bank[0].topic],votes:{p0:0},seen:bank.slice(0,-1).map(x=>x.q)});
  g.load(old);
  assert(!('topic' in g.dump().s));
  g.host.go();
  assert.equal(g.view('host').q.q,bank.at(-1).q);
  g.host.pause();
  g.setQuestions(bank.slice(0,5));
  g.host.pause();
  g.host.answer({ok:false});
  assert(bank.slice(0,5).some(x=>x.q===g.view('host').q.q));
});
test('rules on host and TV preserve lobby and ready state, never run over a timer',()=>{
  const {g,h,v}=setup();
  for(const phase of ['lobby','ready']){
    const before=v();
    h.rules({page:0});
    assert.equal(v().phase,phase);
    assert.equal(g.view('player','p0').rules,undefined);
    assert.throws(()=>h.rules({page:v().rules.count}));
    assert.throws(()=>h.rules({page:-1}));
    assert.throws(()=>h[phase==='lobby'?'start':'go'](),/правила/);
    h.rules({page:2});
    g.load(JSON.parse(JSON.stringify(g.dump())));
    assert.equal(v().rules.page,2);
    assert.deepEqual(v().rules,g.view('tv').rules);
    h.rules({page:null});
    assert.deepEqual(v(),before);
    if(phase==='lobby')h.start();
  }
  h.go();
  assert.throws(()=>h.rules({page:0}));
});

test('voice verdicts, pause, stale commands and undo',()=>{
  const {h,v}=setup(); h.start(); h.go();
  const say=(phrase,seq=v().turnSeq)=>h.voiceAnswer({phrase,seq});
  for (const phrase of ['да или нет','невероятно','это правильно?','банк']) assert.throws(()=>say(phrase));
  h.pause(); assert.throws(()=>say('да')); h.pause();
  for (const phrase of ['Да!', 'верно','правильно','нет','неверно','неправильно','не верно','не правильно']) {
    const seq=v().turnSeq;
    say(phrase);
    assert.equal(v().last,phrase.startsWith('н')?'wrong':'right');
    assert.throws(()=>say(phrase,seq));
    h.undo();
    assert.throws(()=>say(phrase,seq));
  }
});

test('seat order wraps, persists and skips eliminated seats',()=>{
  const {h,v,g}=setup();
  const ids=['p3','p1','p0','p2','p4','p5','p6'];
  ids.forEach((id,to)=>h.moveSeat({id,to}));
  assert.deepEqual(v().seatOrder,ids);
  assert.throws(()=>h.moveSeat({id:'p3',to:ids.length}));
  assert.throws(()=>h.moveSeat({id:'unknown',to:0}));
  g.load(JSON.parse(JSON.stringify(g.dump())));
  h.start();
  assert.throws(()=>h.moveSeat({id:'p1',to:0}));
  h.go();
  for(let i=0;i<ids.length;i++){
    assert.equal(v().turn,ids[i]);
    assert.equal(v().nextTurn,ids[(i+1)%ids.length]);
    h.answer({ok:i===1});
  }
  assert.equal(v().turn,ids[0]);
  h.endRound();h.openVoting();finishBallot(g,ids[2]);h.nextRound();
  assert.equal(v().turn,ids[1]);
  h.go();h.voiceAnswer({seq:v().turnSeq,phrase:'да'});
  assert.equal(v().turn,ids[3]);
  h.undo();assert.equal(v().turn,ids[1]);
  h.restart();assert.deepEqual(v().seatOrder,ids);
  h.removePlayer({id:'p1'});g.addPlayer('new',ROSTER[1],EMOJIS[1]);
  assert.deepEqual(v().seatOrder,['p3','p0','p2','p4','p5','p6','new']);
  const old=JSON.parse(JSON.stringify(g.dump()));
  delete old.s.seatOrder;
  g.load(old);
  assert.deepEqual(v().seatOrder,v().players.map(p=>p.id));
});
