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
  const {h,v,g}=setup();
  v().players.forEach((p,i)=>h.assignTeam({id:p.id,team:i%2?'red':'blue'}));
  assert.deepEqual(v().teamSizes,{blue:3,red:3});
  const selected=v().players.find(p=>p.team==='blue');
  h.assignTeam({id:selected.id,team:'red'});
  assert.throws(()=>h.start(),/поровну/);
  h.assignTeam({id:selected.id,team:'blue'});
  h.start();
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
  assert.throws(()=>h.eliminate({id:v().players.find(p=>p.team===other).id}),/не участвует/);
  h.eliminate({id:banker}); h.nextRound();
  assert.equal(v().players.find(p=>p.id===who).totalRight,1);
  assert.equal(v().players.find(p=>p.id===who).right,0);
  assert.equal(v().teamSizes[t],2);
  assert.equal(v().teamSizes[other],3);
  assert.equal(teamOf(v(),banker),t);
});
test('maximum of either team ends round and is undoable, both banks go to prize',()=>{
  const {h,v}=setup(); h.autoTeams(); h.start();h.go();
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
  const {h,v,advance}=setup(); h.autoTeams(); h.start();
  for(let n=6;n>2;n--){

    h.go(); assert.equal(advance(200000),true);
    assert.equal(v().winningTeam,null);
    if(n%2===0) {
      assert.throws(()=>h.openVoting(),/ничьей/);
      h.chooseWinner({team:'red'});
    }
    h.openVoting();
    assert.equal(v().eliminationTeam,n%2?'blue':'red');
    assert(v().eligible.length);
    h.eliminate({id:v().eligible[0]});h.nextRound();
  }
  assert.equal(v().isFinal,true);
  h.go();h.answer({ok:true});h.bank();h.endRound();
  assert.equal(v().bank,3000);assert.equal(v().total,3000);
  h.openVoting();h.duelStart({id:v().duel.a});
  while(v().phase==='duel') {
    const seq=v().turnSeq;
    h.voiceAnswer({seq,phrase:v().duel.turn===v().duel.a?'да':'нет'});
    assert.throws(()=>h.voiceAnswer({seq,phrase:'нет'}));
  }
  assert.equal(v().phase,'winner');assert.equal(v().winner,v().duel.a);
  h.restart();assert.equal(v().phase,'lobby');assert.equal(v().players.length,6);
  assert(v().players.every(p=>p.active&&p.totalRight===0));
});
test('save and load team state',()=>{
  const {h,v,g}=setup();h.autoTeams(); h.start();h.go();h.answer({ok:true});
  const copy=createGame(questions,()=>100000);copy.load(g.dump());
  assert.deepEqual(copy.view('host').teams,v().teams);
  assert.equal(copy.view('host').paused,true);
});

const bank = require('node:fs').readFileSync('questions.txt','utf8').trim().split(/\r?\n/)
  .filter(line => line && !line.startsWith('#')).map(line => {
    const [topic, q, a] = line.split(' | ');
    return { topic, q, a };
  });
function bankGame() {
  const g = createGame(bank, () => 1000);
  ROSTER.forEach((name, i) => g.addPlayer('p'+i, name, EMOJIS[i]));
  g.host.autoTeams(); g.host.start();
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
  for(let i=0;i<5;i++){
    assert.equal(v().phase,'ready');
    assert(!('options' in v()));
    h.go();
    // 64 questions per round leave four for the duel.
    for(let n=0;n<64;n++){
      if(n)h.answer({ok:false});
      record();
    }
    h.endRound();
    if(!v().isFinal && !v().eliminationTeam)h.chooseWinner({team:'blue'});
    h.openVoting();
    if(i<4){
      h.eliminate({id:v().eligible[0]});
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
  h.autoTeams();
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
  const {h,v}=setup(); h.autoTeams(); h.start(); h.go();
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

test('manual draft requires all players, supports reassignment and persists',()=>{
  const {h,v,g}=setup();
  assert.equal(v().players.filter(p=>!p.team).length,6);
  h.autoTeams(); h.clearTeams();
  assert.deepEqual(v().teamSizes,{blue:0,red:0});
  assert.throws(()=>h.assignTeam({id:'p0',team:'other'}));
  for(let i=0;i<6;i++)h.assignTeam({id:'p'+i,team:i%2?'red':'blue'});
  h.assignTeam({id:'p0',team:null});
  assert.throws(()=>h.start(),/всех/);
  g.load(JSON.parse(JSON.stringify(g.dump())));
  assert.equal(v().players[0].team,null);
  h.assignTeam({id:'p0',team:'red'});
  assert.throws(()=>h.start(),/поровну/);
  h.assignTeam({id:'p0',team:'blue'});
  h.start();
  assert.throws(()=>h.assignTeam({id:'p0',team:'red'}));
  assert.throws(()=>h.clearTeams());
  assert.throws(()=>h.autoTeams());
  h.go();
  assert.throws(()=>h.autoTeams());
  assert.throws(()=>h.assignTeam({id:'p0',team:null}));
});

test('all 16 team win sequences leave one finalist per team, including after reload',()=>{
  for(let mask=0;mask<16;mask++){
    const {h,v,g}=setup();
    h.autoTeams();
    const original=v().players.map(p=>p.team);
    h.start();
    for(let i=0;i<4;i++){
      const win=mask & (1<<i)?'blue':'red';
      const {blue,red}=v().teamSizes;
      const target=blue===red?win:blue>red?'blue':'red';
      assert.deepEqual(v().players.map(p=>p.team),original);
      assert.throws(()=>h.autoTeams());
      assert.throws(()=>h.clearTeams());
      assert.throws(()=>h.assignTeam({id:v().turn,team:null}));
      h.go();
      cycleTo(h,v,win);h.answer({ok:true});cycleTo(h,v,win);h.bank();
      h.endRound();
      assert.equal(v().winningTeam,win);
      assert.equal(v().eliminationTeam,target);
      h.openVoting();
      g.load(JSON.parse(JSON.stringify(g.dump())));
      const players=v().players.filter(p=>p.active);
      assert.deepEqual(v().eligible,players.filter(p=>p.team===target).map(p=>p.id));
      assert.throws(()=>h.eliminate({id:players.find(p=>p.team!==target).id}));
      h.eliminate({id:v().eligible[0]});
      assert.deepEqual(v().eligible,[]);
      h.nextRound();
    }
    assert(v().isFinal);
    assert.deepEqual(v().teamSizes,{blue:1,red:1});
    assert.equal(v().eliminationTeam,null);
    assert.deepEqual(v().players.map(p=>p.team),original);
    h.restart();
    assert(v().players.every(p=>!p.team));
  }
});

test('seat order is independent of teams, wraps, persists and skips eliminated seats',()=>{
  const {h,v,g}=setup();
  const ids=['p3','p1','p0','p2','p4','p5'];
  for(let i=0;i<6;i++)h.assignTeam({id:'p'+i,team:i%2?'red':'blue'});
  ids.forEach((id,to)=>h.moveSeat({id,to}));
  assert.deepEqual(v().seatOrder,ids);
  assert.deepEqual(ids.map(id=>teamOf(v(),id)),['red','red','blue','blue','blue','red']);
  assert.throws(()=>h.moveSeat({id:'p3',to:6}));
  assert.throws(()=>h.moveSeat({id:'unknown',to:0}));
  g.load(JSON.parse(JSON.stringify(g.dump())));
  h.start();
  assert.throws(()=>h.moveSeat({id:'p1',to:0}));
  h.go();
  for(let i=0;i<6;i++){
    assert.equal(v().turn,ids[i]);
    assert.equal(v().nextTurn,ids[(i+1)%6]);
    h.answer({ok:i===1});
  }
  assert.equal(v().turn,ids[0]);
  h.endRound();h.chooseWinner({team:'blue'});h.openVoting();
  h.eliminate({id:ids[2]});h.nextRound();
  assert.equal(v().turn,ids[1]);
  h.go();h.voiceAnswer({seq:v().turnSeq,phrase:'да'});
  assert.equal(v().turn,ids[3]);
  h.undo();assert.equal(v().turn,ids[1]);
  h.restart();assert.deepEqual(v().seatOrder,ids);
  h.autoTeams();assert.deepEqual(v().seatOrder,ids);
  h.removePlayer({id:'p1'});g.addPlayer('new',ROSTER[1],EMOJIS[1]);
  assert.deepEqual(v().seatOrder,['p3','p0','p2','p4','p5','new']);
  const old=JSON.parse(JSON.stringify(g.dump()));
  delete old.s.seatOrder;
  g.load(old);
  assert.deepEqual(v().seatOrder,v().players.map(p=>p.id));
});
