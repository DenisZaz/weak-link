const vm=require('node:vm');const fs=require('node:fs');const assert=require('node:assert/strict');
const {createGame,ROSTER,EMOJIS}=require(process.cwd()+'/game.js');
const q=Array.from({length:50},(_,i)=>({topic:'Topic'+i%9,q:'Test'+i,a:'Answer'+i}));
function ui(file, capture) {
 const els=new Map();
 function el(key){if(!els.has(key))els.set(key,{value:'',innerHTML:'',textContent:'',className:'',classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v},style:{},remove(){}});return els.get(key)}
 const context={console, setInterval(){},setTimeout(){},clearTimeout(){}, document:{querySelector:el,querySelectorAll:()=>[],body:el('body')}, window:{},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},location:{search:''},URLSearchParams, qrcode:()=>({addData(){},make(){},createSvgTag:()=>'<svg></svg>'}),Voice:require('../public/voice'),EventSource:class{},fetch:()=>new Promise(()=>{})};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('public/common.js','utf8'),context);
 if(file==='index') vm.runInContext(fs.readFileSync('public/names.js','utf8'),context);
 const src=fs.readFileSync('public/'+file+'.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 vm.runInContext(src,context);
 if(capture) capture(context);
 return (s,pid)=>{
   context.data=s;context.testPid=pid;
   vm.runInContext('state=data; '+(file==='index'?'pid=testPid; ':'')+'render(state)',context);
   return el('#app').innerHTML;
 }
}
let hostContext,playerContext;
const host=ui('host',ctx=>{hostContext=ctx}),tv=ui('tv'),player=ui('index',ctx=>{playerContext=ctx});
let g=createGame(q),h=g.host;
const v=()=>g.view('host'), pview=id=>g.view('player',id);
player(pview(null),null);
const field=playerContext.document.querySelector('#playerName');
const enter=playerContext.document.querySelector('#joinBtn');
const hint=playerContext.document.querySelector('#nameHint');
assert(enter.disabled);
field.value='Саша';field.oninput();field.onblur();
assert.equal(field['aria-invalid'],'true');
assert(enter.disabled);
field.value='  Мария ';field.oninput();
assert(hint.textContent.includes('Маша'));
assert(enter.disabled); // Still needs an avatar.
ROSTER.forEach((name,i)=>{
  const panel=host(v());
  assert.equal(panel.includes('Начать игру'),i>=2);
  assert.equal((panel.match(/data-seat="/g)||[]).length,i>=2?i:0);
  assert.equal((panel.match(/data-act="addPlayer"/g)||[]).length,ROSTER.length-i);
  assert(!tv(g.view('tv')).includes(name));
  if(i){
    const waiting=player(pview('p0'),'p0');
    assert(!waiting.includes(name));
    assert.equal(waiting.includes('Ждём старта игры'),i>=2);
  }
  g.addPlayer('p'+i,name,EMOJIS[i]);
});
player({...pview(null),offline:[]},null);
assert.equal(field.value,'  Мария ');
assert(enter.disabled && hint.textContent.includes('уже подключён'));
player({...pview(null),offline:['p0']},null);
assert(!enter.disabled && enter.textContent.includes('Вернуться'));
assert(hint.textContent.includes(EMOJIS[0]));
host(v());tv(g.view('tv'));player(pview('p0'),'p0');
const lobby=host(v());
assert(lobby.includes('Начать игру'));
assert.equal(lobby.match(/data-seat="/g).length,ROSTER.length);
assert(!lobby.includes('data-zone='));
assert(lobby.includes('Правила на ТВ'));
for(let page=0;page<5;page++){
  h.rules({page});
  const rules=v().rules;
  assert(host(v()).includes(rules.title));
  assert(tv(g.view('tv')).includes(rules.title));
  assert(!tv(g.view('tv')).includes('id="qr"'));
  for(const [,line] of rules.rows){
    assert(host(v()).includes(line));
    assert(tv(g.view('tv')).includes(line));
    assert(!player(pview('p0'),'p0').includes(line));
  }
}
h.rules({page:null});
assert(tv(g.view('tv')).includes('id="qr"'));
const seenQuips=new Set();
h.start();
let rounds=0;while(v().phase==='ready'){
 assert(host(v()).includes('Правила на ТВ'));
 assert(tv(g.view('tv')).includes('Начинает'));
 assert(player(pview(v().turn),v().turn).includes('Вы начинаете!'));
 assert(!host(v()).includes('revealTopic'));
 let a=host(v());assert(a.includes('Запустить таймер'));assert(!a.includes('Распределите команды'));
 assert(!a.includes('data-piece='));
 tv(g.view('tv'));g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 h.go();
 a=host(v());assert(a.includes('Верно'));assert(a.includes('БАНК'));
 assert(a.includes('data-act="skip"') && a.includes('Пропустить'));
 assert(!player(pview(v().turn),v().turn).includes('data-act="skip"'));
 assert(!tv(g.view('tv')).includes('data-act="skip"'));
 assert(!a.includes('data-act="playClip"'));
 const clipState={...v(),q:{...v().q,audio:true}};
 const withClip=host(clipState);
 assert(withClip.includes('Воспроизвести на ТВ'));
 assert(withClip.includes('&quot;seq&quot;:'+v().turnSeq));
 assert.match(host({...clipState,paused:true}),/data-act="playClip"[^>]+disabled/);
 a=tv(g.view('tv'));assert.equal(a.match(/class="ladder"/g).length,1);
 assert.equal(a.match(/class="step /g).length,v().CHAIN.length);
 assert(a.includes('Банк раунда') && a.includes('В цепочке'));
 assert(!a.includes('undefined'));
 assert(a.includes('class="dial"'));
 assert(!a.includes(v().q.a));
 assert(!player(pview(v().turn),v().turn).includes(v().q.a));
 g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 h.answer({ok:true});h.endRound();
 const results=host(v());
 const lines=v().quips||[];
 assert.equal(lines.length,[5,5,4,4,4,0][rounds]);
 assert.equal((results.match(/data-quip=/g)||[]).length,lines.length);
 assert.equal(g.view('tv').quips,undefined);
 assert.equal(pview(v().turn).quips,undefined);
 for(const line of lines){
   assert(results.includes(line));
   assert(!seenQuips.has(line));
   seenQuips.add(line);
 }
 assert(!results.includes('class="ticket '));
 tv(g.view('tv'));g.view('tv').players.forEach(p=>player(pview(p.id),p.id));
 if(!v().isFinal){
   assert(!results.includes('data-period="all"'));
   assert(!results.includes('Сильнейшее звено'));
   assert(results.includes('Открыть голосование'));
   h.openVoting();
   assert.equal(v().quips,undefined);
   const ids=v().ballot.order;
   assert(tv(g.view('tv')).includes('Тайное голосование'));
   assert(!host(v()).includes('data-act="revealVote"'));
   assert(host({...v(),offline:[ids[0]]}).includes('data-proxy="'+ids[0]+'"'));
   for(const p of v().players) {
     const screen=player(pview(p.id),p.id);
     assert(!screen.includes('data-vote="'+p.id+'"'));
     assert(!screen.includes('Мой счёт'));
     assert.equal((screen.match(/data-vote=/g)||[]).length,p.active?ids.length-1:0);
   }
   for(const [i,id] of ids.entries()){
     const target=rounds===0?ids[(i+1)%ids.length]:id===ids[0]?ids[1]:ids[0];
     g.vote(id,{round:v().round,id:target,type:'vote'});
     assert(player(pview(id),id).includes('Голос принят'));
   }
   for(const [index,id] of ids.entries()){
     assert(host(v()).includes('data-act="revealVote"'));
     h.revealVote({index});
     const reveal=tv(g.view('tv'));
     assert(reveal.includes('Голос '+(index+1)+' из '+ids.length));
     assert(reveal.includes(v().players.find(p=>p.id===id).name));
     assert(!reveal.includes('Сильнейшее'));
     assert(!host(v()).includes('data-period='));
   }
   assert(host(v()).includes('Показать статистику на ТВ'));
   h.showResults();
   if(rounds===0){
     assert(tv(g.view('tv')).includes('Голоса разделились'));
     assert(host(v()).includes('Решает'));
     for(const id of ids)assert.equal(player(pview(id),id).includes('data-vote='),id===v().stronger);
     g.vote(v().stronger,{type:'decide',round:v().round,id:ids[1]});
   }
   const table=tv(g.view('tv'));
   assert(table.includes('Сильнейшее')&&table.includes('Слабейшее'));
   assert(host(v()).includes('data-act="eliminate"'));
   assert(host(v()).includes('data-period="all"'));
   const current=hostContext.statsTable(v(),false);
   const total=hostContext.statsTable(v(),true);
   assert.equal(current.match(/scope="row"/g).length,ROSTER.length-rounds);
   assert.equal(total.match(/scope="row"/g).length,ROSTER.length);
   const names=v().players.filter(p=>p.active).map(p=>p.name);
   assert.equal(names.sort((x,y)=>current.indexOf(x)-current.indexOf(y))[0],v().players.find(p=>p.id===v().stronger).name);
   assert(current.includes('Сильнейшее звено') && current.includes('Слабейшее звено'));
   assert(!total.includes('Сильнейшее звено'));
   h.eliminate();
   assert(host(v()).includes('Прощайте'));
   assert(tv(g.view('tv')).includes('Прощайте'));
   assert(player(pview(v().out),v().out).includes('Вы выбыли'));
   h.nextRound();
 }else{h.openVoting();host(v());tv(g.view('tv'));h.duelStart({id:v().duel.a});while(v().phase==='duel'){host(v());tv(g.view('tv'));h.duelAnswer({ok:v().duel.turn===v().duel.a});}host(v());tv(g.view('tv'));g.view('tv').players.forEach(p=>player(pview(p.id),p.id));}
 rounds++;
}
assert.equal(seenQuips.size,22);
assert.equal(rounds,6);assert.equal(v().phase,'winner');console.log('All three client renderers exercised over six rounds, elimination and final duel; no JS exceptions.');


require('node:test')('topic gallery, search, edit, import, undo, restore one topic and save', async () => {
  const elements = new Map();
  function find(key) {
    if (!elements.has(key)) elements.set(key, {value:'',showModal(){},close(){},focus(){}});
    return elements.get(key);
  }
  let saved;
  const starter = [{topic:'Кино',q:'Кто?',a:'Ёжик'}, {topic:'Еда',q:'Что?',a:'Сыр'}];
  const ctx = vm.createContext({
    document:{querySelector:find,createElement:()=>({}),body:{appendChild(){}}},
    window:{scrollTo(){},addEventListener(){}},confirm:()=>true,setTimeout(){},setInterval(){},
    async fetch(url,{body}) {
      const {type,list} = JSON.parse(body);
      if (type==='questionsSave') saved=list;
      return {ok:true,json:async()=>({questions:list||starter})};
    }
  });
  vm.runInContext(fs.readFileSync('public/common.js','utf8'),ctx);
  vm.runInContext(fs.readFileSync('public/questions.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(find('#gallery').innerHTML.match(/data-open/g).length,2);
  assert.equal(find('#gallery').innerHTML.match(/<span class="art"><svg\b/g)?.length,2);
  find('#search').value='ежик';
  find('#search').oninput();
  assert.doesNotMatch(find('#gallery').innerHTML,/Еда/);
  const event = dataset=>({target:{closest:()=>({dataset})}});
  find('#gallery').onclick(event({open:'0',clear:'false'}));
  assert.match(find('#title').innerHTML,/^<svg\b/);
  assert.match(find('#rows').innerHTML,/Кто\?<\/span><strong>Ёжик/);
  const buttons=['replace','word'].map(mark=>({
    dataset:{mark,index:'0'},setAttribute(k,v){this.pressed=v},
    parentElement:{querySelectorAll:()=>buttons}
  }));
  const toggle=i=>find('#rows').onclick({target:{closest:()=>buttons[i]}});
  find('#reviewStorage').hidden=true;
  ctx.localStorage={setItem(){}};
  toggle(0);
  assert.deepEqual(buttons.map(b=>b.pressed),[true,false]);
  toggle(1);
  assert.deepEqual(buttons.map(b=>b.pressed),[false,true]);
  assert.equal(find('#reviewStart').textContent,'Ревизия · 1');
  find('#search').oninput();
  assert.match(find('#rows').innerHTML,/data-mark="word" aria-pressed="true"/);
  toggle(1);
  assert.deepEqual(buttons.map(b=>b.pressed),[false,false]);
  assert.equal(find('#reviewStart').textContent,'Ревизия');
  assert.equal(find('#savebar').hidden,true);
  find('#rows').onclick(event({edit:'0'}));
  find('#answer').value='<Кот>';
  const apply=()=>find('#edit').onsubmit({preventDefault(){}});
  apply();
  assert.match(find('#rows').innerHTML,/&lt;Кот&gt;/);
  find('#bulk').onclick();
  find('#lines').value='Где? | Дома';
  apply();
  assert.match(find('#rows').innerHTML,/Дома/);
  find('#undo').onclick();
  assert.doesNotMatch(find('#rows').innerHTML,/Дома/);
  find('#back').onclick();
  find('#gallery').onclick(event({open:'1',clear:'true'}));
  find('#new').onclick();
  find('#question').value='Как?';
  find('#answer').value='Вкусно';
  apply();
  await find('#defaults').onclick();
  await find('#save').onclick();
  assert.deepEqual(saved,[starter[1],{...starter[0],a:'<Кот>'}]);
  assert.equal(find('#savebar').hidden,true);

  // Review flags are local, and editing the wording must preserve the answer.
  const box=find('#review');
  box.querySelector=find;
  box.querySelectorAll=()=>[];
  const reviewClick = data=>box.onclick(event(data));
  find('#back').onclick();
  find('#reviewStart').onclick();
  reviewClick({act:'replace'});
  reviewClick({tab:'questions'});
  reviewClick({act:'word'});
  box.onkeydown({key:'ArrowLeft',target:{matches:()=>false},preventDefault(){}});
  reviewClick({tab:'pending'});
  assert.equal(find('#reviewBody').innerHTML.match(/data-fix/g).length,3);
  assert.equal(find('#savebar').hidden,true);
  reviewClick({fix:'1'});
  assert.equal(find('#reviewAnswer').disabled,true);
  find('#reviewText').value='Какой продукт делают из молока?';
  find('#reviewAnswer').value='Другой ответ';
  find('#reviewEdit').onsubmit({preventDefault(){}});
  assert.equal(find('#reviewBody').innerHTML.match(/data-fix/g).length,2);
  assert.equal(vm.runInContext('list[0].a',ctx),'Сыр');
  assert.equal(vm.runInContext('list[0].q',ctx),find('#reviewText').value);
  find('#undo').onclick();
  assert.match(find('#reviewStart').textContent,/3$/);
});

const calls=[];
let listen;
const screen=ui('tv',ctx=>{
  ctx.api=async body=>{calls.push(body);return {ok:true}};
  listen=(transcript,isFinal)=>ctx.onResult({resultIndex:0,results:[Object.assign([{transcript}],{isFinal})]});
});
screen({...g.view('tv'),phase:'duel',paused:false,chain:0});
listen('верно',false);
assert.equal(calls.length,0);
listen('неверно',true);
listen('неверно',true);
assert.equal(calls.length,1);
assert.equal(calls[0].type,'voiceAnswer');
assert.equal(calls[0].phrase,'неверно');

