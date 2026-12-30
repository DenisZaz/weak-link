// Записи из папки игры доступны только по известным адресам.
// Дополнительные файлы ведущего хранятся в браузере экрана ТВ.
const roundMusic = (() => {
  const panel=$('#music-panel'), files=$('#tracks'), status=$('#music-state');
  const volume=$('#volume'), toggle=$('#music-enabled'), clear=$('#forget');
  let context=null, gain=null, source=null, playlist=[], generation=0, activeCue=null;
  let background=null, playingClip=null, clipsReady;
  const clips={
    '1':{start:0, end:.8},
    '2':{start:1.15, end:6.4}
  };
  // Границы звучащих фрагментов в секундах. Сами MP3 остаются без изменений.
  const cues={
    round:{name:'Обычные раунды',start:1.1,end:184.4},
    final:{name:'Финал и дуэль',start:2,end:253.4,loopStart:9,loopEnd:245,level:.72},
    voting:{name:'Голосование и исключение',start:1.1,loopStart:3,loopEnd:25.7}
  };
  let available=[], loading=0;
  function phaseCue(s){
    if(!s)return null;
    if(['voting','reveal','tieBreak','results'].includes(s.phase))return 'voting';
    if(s.phase==='duelPick'||s.phase==='duel')return 'final';
    if(s.phase==='round')return s.isFinal?'final':'round';
    return null;
  }
  const announce=text=>{status.textContent=text;};
  function showList(){
    const names=available.filter(k=>k!=='round'||!playlist.length).map(k=>cues[k].name+(cues[k].failed?' · ошибка чтения':''));
    $('#track-list').textContent=names.concat(playlist.map(t=>t.name+' · '+Math.round(t.buffer.duration)+' с')).join('\n');
    clear.hidden=!playlist.length;
    toggle.disabled=!playlist.length&&!available.length;
    $('#music-open').setAttribute('aria-pressed',String(!toggle.disabled&&toggle.checked&&!!context));
  }
  function stop(){
    if(!source)return;
    const node=source;
    source=null;activeCue=null;
    const now=context.currentTime;
    node.envelope.gain.cancelScheduledValues(now);
    node.envelope.gain.setTargetAtTime(0,now,.04);
    node.stop(now+.2);
    node.onended=()=>{node.disconnect();node.envelope.disconnect();};
  }
  function endClip(){
    if(!playingClip)return;
    const node=playingClip.node;
    playingClip=null;
    node.onended=null;
    node.stop();
    node.disconnect();
    node.envelope.disconnect();
    background.gain.setTargetAtTime(1,context.currentTime,.09);
  }
  function playClip({id,seq}){
    const clip=clips[id];
    if(!clip?.buffer || context.state!=='running' || state.turnSeq!==seq ||
        state.paused || !['round','duel'].includes(state.phase))return;
    endClip();
    const node=context.createBufferSource(), envelope=context.createGain();
    node.buffer=clip.buffer;
    node.envelope=envelope;
    node.connect(envelope).connect(context.destination);
    const now=context.currentTime, start=now+.06;
    const duration=Math.min(clip.end,clip.buffer.duration)-clip.start;
    background.gain.setTargetAtTime(.12,now,.018);
    envelope.gain.setValueAtTime(0,start);
    envelope.gain.linearRampToValueAtTime(.74,start+.015);
    envelope.gain.setValueAtTime(.74,start+duration-.1);
    envelope.gain.linearRampToValueAtTime(0,start+duration);
    playingClip={node,seq};
    node.onended=()=>{if(playingClip?.node===node)endClip();};
    node.start(start,clip.start,duration);
  }
  function sync(s) {
    if(!context)return;
    if(playingClip && (s.turnSeq!==playingClip.seq || s.paused || !['round','duel'].includes(s.phase)))endClip();
    const cue=phaseCue(s);
    const timed=s?.phase==='round';
    if(!toggle.checked||!cue||(timed&&(s.paused||s.leftMs<=0))){
      stop();
      announce(!toggle.checked?'Музыка выключена':timed&&s.paused?'На паузе':loading?'Загружаем музыку…':'Музыка готова к раунду');
      return;
    }
    const key=[s.round,timed?'timer':cue].join(':');
    if(activeCue===key)return;
    stop();
    if(context.state!=='running'){
      announce('Нажмите «Включить звук» на экране ТВ');
      return;
    }
    const length=s.durationMs/1000;
    const custom=playlist.find(t=>t.buffer.duration>=length-.15)||playlist[playlist.length-1];
    const track=cue==='round'&&custom?custom:cues[cue];
    if(!track.buffer){
      if(loading)announce('Загружаем музыку…');
      else if(cue==='final'&&timed&&(custom||cues.round.buffer)){
        // Если нет отдельного финала, используем обычную музыку.
        return play(custom||cues.round,key,timed);
      }else announce('Для этого этапа нет записи');
      return;
    }
    play(track,key,timed);
  }
  function play(track,key,timed){
    const remaining=timed?Math.max(0,(deadline-Date.now())/1000):Infinity;
    if(!remaining)return;
    const duration=track.buffer.duration;
    const first=duration>(track.start||0)?track.start||0:0;
    const last=Math.min(track.end||duration,duration);
    const span=last-first;
    const node=context.createBufferSource(), envelope=context.createGain();
    node.buffer=track.buffer;
    node.loop=span<remaining;
    node.loopStart=!timed&&track.loopStart<duration?track.loopStart:first;
    node.loopEnd=!timed&&track.loopEnd<duration?track.loopEnd:last;
    node.envelope=envelope;
    node.connect(envelope).connect(gain);
    const now=context.currentTime;
    envelope.gain.setValueAtTime(0,now);
    envelope.gain.linearRampToValueAtTime(track.level||1,now+Math.min(.4,remaining/2));
    // Пересчитываем позицию после паузы и при подключении посреди раунда.
    const offset=timed?first+(span-remaining%span)%span:first;
    node.start(now,offset);
    if(timed){
      envelope.gain.setValueAtTime(track.level||1,now+Math.max(remaining/2,remaining-.24));
      envelope.gain.linearRampToValueAtTime(0,now+remaining);
      node.stop(now+remaining);
    }
    source=node;activeCue=key;
    announce('Играет · '+track.name);
  }
  const catalog=fetch('/music.json',{cache:'no-store'}).then(r=>r.ok?r.json():[]).then(routes=>{
    available=Object.keys(cues).filter(k=>routes.includes('/music/'+k));
    showList();
    return routes;
  }).catch(()=>[]);
  async function loadClips(){
    const routes=await catalog;
    const ids=Object.keys(clips).filter(id=>routes.includes('/clip/'+id));
    await Promise.all(ids.map(async id=>{
      try{
        const r=await fetch('/clip/'+id);
        if(!r.ok)throw Error();
        const buffer=await context.decodeAudioData(await r.arrayBuffer());
        if(buffer.duration<clips[id].start+.15)throw Error();
        clips[id].buffer=buffer;
      }catch{toast('Не удалось загрузить звук для вопроса');}
    }));
    return ids.filter(id=>clips[id].buffer);
  }
  async function loadFolder(){
    await catalog;
    loading=available.length;
    if(!loading)return;
    announce('Загружаем музыку…');
    for(const key of available.sort((a,b)=>Number(b===phaseCue(state))-Number(a===phaseCue(state)))){
      try{
        const r=await fetch('/music/'+key);
        if(!r.ok)throw Error();
        cues[key].buffer=await context.decodeAudioData(await r.arrayBuffer());
      }catch{cues[key].failed=true;}
      loading--;showList();sync(state);
    }
  }
  function unlock(audioContext){
    if(!context){
      context=audioContext;
      gain=context.createGain();
      gain.gain.value=volume.valueAsNumber/100;
      background=context.createGain();
      gain.connect(background).connect(context.destination);
      clipsReady=loadClips();
      showList();loadFolder();
    }
    context.resume().then(()=>sync(state)).catch(()=>announce('Разрешите звук в браузере'));
  }
  function store(data){
    return new Promise((resolve,reject)=>{
      const db=indexedDB.open('round-music',1);
      db.onupgradeneeded=()=>db.result.createObjectStore('local');
      db.onerror=()=>reject(db.error);
      db.onsuccess=()=>{
        const tx=db.result.transaction('local',data===undefined?'readonly':'readwrite');
        const items=tx.objectStore('local');
        const req=data===undefined?items.get('tracks'):data.length?items.put(data,'tracks'):items.delete('tracks');
        tx.oncomplete=()=>{db.result.close();resolve(req.result);};
        tx.onabort=()=>{db.result.close();reject(tx.error);};
      };
    });
  }
  let saved=null;
  async function load(list,persist){
    const token=++generation;
    announce('Загружаем музыку…');
    const decoded=[];
    for(const file of list){
      try{
        const buffer=await context.decodeAudioData(await file.arrayBuffer());
        decoded.push({buffer,name:file.name,file});
      }catch{}
      if(token!==generation)return;
    }
    if(!decoded.length){announce('Не удалось открыть аудио. Выберите MP3 или WAV.');return;}
    if(state?.phase==='round')stop();
    playlist=decoded.sort((a,b)=>a.buffer.duration-b.buffer.duration);
    showList();sync(state);
    if(persist){
      try{await store(playlist.map(t=>t.file));}
      catch{announce('Записи доступны до закрытия страницы');}
    }
    if(decoded.length!==list.length)announce('Загружено записей: '+decoded.length+' из '+list.length);
  }
  $('#music-open').onclick=()=>panel.showModal();
  $('#music-close').onclick=()=>panel.close();
  files.onchange=()=>{
    if(!files.files.length)return;
    const list=Array.from(files.files);
    files.value='';
    if(list.length>4){announce('Выберите до четырёх записей');return;}
    saved=null;toggle.checked=true;
    try{localStorage.setItem('music-muted','0');}catch{}
    enableSound();load(list,true);
  };
  volume.oninput=()=>{
    $('#volume-label').textContent=volume.value+'%';
    if(gain)gain.gain.setTargetAtTime(volume.valueAsNumber/100,context.currentTime,.03);
    try{localStorage.setItem('round-volume',volume.value);}catch{}
  };
  toggle.onchange=()=>{
    showList();sync(state);
    try{localStorage.setItem('music-muted',toggle.checked?'0':'1');}catch{}
  };
  clear.onclick=async()=>{
    generation++;stop();saved=null;playlist=[];showList();
    sync(state);
    try{await store([]);}catch{announce('Не удалось очистить хранилище браузера');}
  };
  try{
    volume.value=localStorage.getItem('round-volume')||'22';
    toggle.checked=localStorage.getItem('music-muted')!=='1';
  }catch{}
  volume.oninput();showList();
  store().then(list=>{
    if(!list?.length||generation)return;
    if(context)load(list,false);
    else{
      saved=list;
      $('#track-list').textContent=list.map(f=>f.name).join('\n');
      clear.hidden=false;
      announce('Для запуска музыки нажмите «Включить звук» на ТВ');
    }
  }).catch(()=>{});
  return {sync,playClip,enable(ctx){
    unlock(ctx);
    if(saved){const list=saved;saved=null;load(list,false);}
    return clipsReady;
  }};
})();
