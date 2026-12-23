const vm=require('node:vm');const fs=require('node:fs');const assert=require('node:assert/strict');
const {createGame,ROSTER,EMOJIS}=require(process.cwd()+'/game.js');
const q=Array.from({length:50},(_,i)=>({topic:'Topic'+i%9,q:'Test'+i,a:'Answer'+i}));
function ui(file) {
 const els=new Map();
 function el(key){if(!els.has(key))els.set(key,{innerHTML:'',textContent:'',className:'',classList:{add(){},remove(){},toggle(){}},style:{},remove(){}});return els.get(key)}
 const context={console, setInterval(){},setTimeout(){}, document:{querySelector:el,querySelectorAll:()=>[],body:el('body')}, window:{},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},location:{search:''},URLSearchParams, qrcode:()=>({addData(){},make(){},createSvgTag:()=>'<svg></svg>'}),Voice:{tokens:()=>[]},EventSource:class{},fetch:()=>new Promise(()=>{})};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('public/common.js','utf8'),context);
 const src=fs.readFileSync('public/'+file+'.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 vm.runInContext(src,context);
 return (s,pid)=>{
   context.data=s;context.testPid=pid;
   vm.runInContext('state=data; '+(file==='index'?'pid=testPid; ':'')+'render(state)',context);
   return el('#app').innerHTML;
 }
}
const host=ui('host'),tv=ui('tv'),player=ui('index');
let g=createGame(q),h=g.host;
const v=()=>g.view('host'), pview=id=>g.view('player',id);
player(pview(null),null);
ROSTER.forEach((name,i)=>g.addPlayer('p'+i,name,EMOJIS[i]));
host(v());tv(g.view('tv'));player(pview('p0'),'p0');
h.start();
let rounds=0;while(v().phase==='ready'){
 if(!v().isFinal){
   assert(host(v()).includes('revealTopic'));
   assert(tv(g.view('tv')).includes('ticket'));
   assert(player(pview(v().turn),v().turn).includes('data-topic'));
   g.vote(v().turn,0);h.revealTopic();
   assert(tv(g.view('tv')).includes('won'));
 } else assert.equal(v().topic,null);
 let a=host(v());assert(a.includes('Запустить таймер'));if(!v().isFinal)assert(a.includes('Распределите команды'));
 tv(g.view('tv'));g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 h.go();
 a=host(v());assert(a.includes('Верно'));assert(a.includes('БАНК'));
 a=tv(g.view('tv'));if(!v().isFinal)assert(a.includes('team-stage'));
 g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 h.answer({ok:true});h.endRound();
 host(v());tv(g.view('tv'));g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 if(!v().isFinal){h.chooseWinner({team:'red'});h.openVoting();
 a=host(v());assert(a.includes('Выгнать:'));tv(g.view('tv'));
 g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 h.eliminate({id:v().eligible[0]});host(v());tv(g.view('tv'));h.nextRound();
 }else{h.openVoting();host(v());tv(g.view('tv'));h.duelStart({id:v().duel.a});while(v().phase==='duel'){host(v());tv(g.view('tv'));h.duelAnswer({ok:v().duel.turn===v().duel.a});}host(v());tv(g.view('tv'));g.view('tv').players.forEach(p=>player(pview(p.id),p.id));}
 rounds++;
}
assert.equal(rounds,5);assert.equal(v().phase,'winner');console.log('All three client renderers exercised over five rounds, elimination and final duel; no JS exceptions.');
