'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => Number(n).toLocaleString('ru-RU');
let state = null, deadline = 0;

function connect(query, render) {
  const es = new EventSource('/events?' + query);
  es.onmessage = e => { state = JSON.parse(e.data); deadline = Date.now() + state.leftMs; render(state); clock(); };
  return es;
}
async function api(body) {
  try {
    const r = await fetch('/api', { method: 'POST', body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    return d;
  } catch (e) { toast(e.message); return null; }
}
function toast(msg, ok) {
  const t = document.createElement('div'); t.className = 'toast' + (ok ? ' ok' : ''); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2500);
}
function clock() {
  if (!state) return;
  const running = state.phase === 'round' && !state.paused;
  const ms = running ? Math.max(0, deadline - Date.now()) : state.leftMs;
  const sec = Math.ceil(ms / 1000);
  document.querySelectorAll('.dial').forEach(el => {
    el.style.setProperty('--time', Math.min(1, ms / (state.durationMs || 150000)));
    el.classList.toggle('urgent', sec <= 10);
  });
  document.querySelectorAll('.clock').forEach(el => {
    el.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    el.classList.toggle('red', sec <= 10);
  });
}
setInterval(clock, 200);
// имя со смайликом (без экранирования: при выводе в HTML оборачивать в esc)
const nameOf = id => { const p = state.players.find(p => p.id === id); return p ? p.emoji + ' ' + p.name : ''; };
const paths = {
  check:'M4 12l5 5L20 6', cross:'M6 6l12 12M6 18L18 6',
  arrow:'M4 12h16m-7-7 7 7-7 7', undo:'M9 5l-6 6 6 6M3 11h11a6 6 0 0 1 6 6v2',
  play:'M6 4l13 8-13 8z', pause:'M8 5v14M16 5v14', plus:'M4 12h16M12 4v16',
  cup:'M6 3h12v5a6 6 0 0 1-12 0zM6 5H2v1q0 6 6 6m10-7h4v1q0 6-6 6m-4 2v4m-5 3h10m-8 0 1-3h4l1 3',
  coin:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7l4 5-4 5-4-5z',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  edit:'M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4', sound:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6m3-9q6 6 0 12',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v3',
  up:'M5 16l7-8 7 8', down:'M5 8l7 8 7-8', chart:'M5 20V10m7 10V4m7 16v-6',
  tv:'M2 5h20v13H2zM8 21h8', full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'
};
const icon = key => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
const mark = `<svg class="mark" aria-hidden="true" viewBox="0 0 48 36" fill="none" stroke="currentColor" stroke-width="6">
  <path d="M22 8H16Q12 8 10 12L4 23Q1 29 8 29H20L31 8"/>
  <path d="M26 28H32Q36 28 38 24L44 13Q47 7 40 7H28L17 28" stroke="var(--link,#3985ff)"/></svg>`;
const brand = `<div class="brand">${mark}<span>Слабое звено</span></div>`;
const teamName = t => t === 'blue' ? 'Синие' : t === 'red' ? 'Красные' : '';
function eliminationNote(s) {
  if (!s.eliminationTeam) return 'Ведущий определит победителя';
  const {blue, red} = s.teamSizes;
  const team = teamName(s.eliminationTeam);
  if (blue === red) return team + ' выбирают одного из своих как победители раунда';
  return team + ' выбирают одного из своих — их больше (' + Math.max(blue,red) + ' против ' + Math.min(blue,red) + ')';
}
const teamLabel = t => `<span class="team team-${t}">${teamName(t)}</span>`;
const teamOf = id => state.players.find(p => p.id === id)?.team;
const face = p => `<span class="avatar" aria-hidden="true">${p.emoji}</span>${esc(p.name)}`;
const who = id => face(state.players.find(p => p.id === id));
const amount = (s,b) => money(b.chain ? s.CHAIN[b.chain-1] : 0);
const teamBanks = s => `<div class="banks">` + ['blue','red'].map(t => {
  const b = s.teams[t], turn = s.phase === 'round' && teamOf(s.turn) === t;
  return `<section class="team-${t} ${turn?'active':''}">${teamLabel(t)}<strong>${money(b.bank)}</strong>
    <small>Цепочка <b>${amount(s,b)}</b></small></section>`;
}).join('') + '</div>';

function duelBoard(s) {
  const d = s.duel;
  // В дополнительных парах оставляем в кадре последние пять вопросов обоих игроков.
  const first = Math.max(0, d.marks[d.a].length-5, d.marks[d.b].length-5);
  return '<div class="duel">' + [d.a,d.b].map(id=>{
    const a = d.marks[id];
    const marks = Array.from({length:5},(_,offset)=>first+offset).map(i=> i>=a.length?'<i></i>':
      `<i class="${a[i]?'yes':'miss'}" aria-label="${a[i]?'Верно':'Ошибка'}">${icon(a[i]?'check':'cross')}</i>`).join('');
    return `<section class="${d.turn===id?'active':''}"><b>${who(id)}</b><strong>${a.filter(Boolean).length}</strong>
      ${first ? '<small>Вопросы '+(first+1)+'–'+(first+5)+'</small>' : ''}<div>${marks}</div></section>`;
  }).join('') + '</div>';
}

// Одни и те же знаки на телевизоре и в пультах, независимо от набора эмодзи ОС.
const topicArt = new Map([
  ["Опять 31-е","M12 2 6 10h3l-5 5h4l-5 5h18l-5-5h4l-5-5h3ZM12 20v2"],
  ["Что за год вообще?","M2 5q0-2 2-2h16q2 0 2 2v12q0 2-2 2h-9l-6 3v-3H4q-2 0-2-2ZM7 9l2-1 1 1m4 0 1-1 2 1m-9 4q4 5 8 0"],
  ["Верните мой 2007-й","M2 6q0-2 2-2h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2ZM7 8h10a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4ZM5 20l2-4h10l2 4M8 10h.1m7.9 0h.1"],
  ["Батя разберётся","M21 5a6 6 0 0 1-7.5 8L6 20.5a2.1 2.1 0 0 1-3-3L10.5 10A6 6 0 0 1 18 2.5L14 6.5 17 9.5Z"],
  ["Девочки поймут","M5 22V12h9v10zM6 12V8h7v4M7 8V3q0-2 2-1l3 2v4M16 7q3 0 3-4 0 4 3 4-3 0-3 4 0-4-3-4ZM5 16h9"],
  ["Ящик","M2 9q0-2 2-2h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM7 2l5 5 5-5M6 11h8v5H6zM18 11v.2m0 4v.2M6 20v2m12-2v2"],
  ['Кино за минуту','M3 9h18v12H3zM3 9 2 5l18-3 1 4zM7 5l2 3m4-4 2 3m-5 5 5 3-5 3z'],
  ['Звучит знакомо','M3 15v-3a9 9 0 1 1 18 0v3M3 13h5v8H6a3 3 0 0 1-3-3zM21 13h-5v8h2a3 3 0 0 0 3-3z'],
  ['На перекус','M3 6q9-7 18 0l-9 16zM5 9q7-5 14 0M10 11h.3M14 13h.3M12 16h.3'],
  ['Где я?','M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20Z'],
  ['Дикие соседи','M12 11c-2 0-7 5-7 8 0 4 5 1 7 1s7 3 7-1c0-3-5-8-7-8ZM9 8a1.7 2.5 0 1 1 .01 0M15 8a1.7 2.5 0 1 1 .01 0M4 13a1.5 2 0 1 1 .01 0M20 13a1.5 2 0 1 1 .01 0'],
  ['Вечно онлайн','M8 6h8c4 0 4 2 6 11 0 3-3 3-6-1H8c-3 4-6 4-6 1C4 8 4 6 8 6ZM6 11h4m-2-2v4m7-1h.1m2-2h.1'],
  ['На языке','M21 11a9 8 0 0 1-9 8H9l-6 3 1.5-6A9 8 0 1 1 21 11ZM8 11h.1m3.9 0h.1m3.9 0h.1'],
  ['Включи логику','M9 17c0-3-4-3-4-8a7 7 0 0 1 14 0c0 5-4 5-4 8zm1 4h4m-2-4v-5l-2-2m2 2 2-2'],
  ['Вне игры',paths.cup]
]);
function pictogram(t) {
  const d=topicArt.get(t)||'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z';
  return `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
const topicLabel = t => pictogram(t)+' '+esc(t);
function topicCards(s, role) {
  const tv = role === 'tv';
  const n = s.players.filter(p => p.active).length;
  const title = s.topic ? (s.draw ? 'Выбор жребия' : 'Тема раунда') : 'Выберите тему';
  const cards = s.options.map((t, i) => {
    const mine = s.myChoice === i;
    const clickable = !s.topic && (role === 'player' || (role === 'host' && !s.voted));
    const tag = clickable ? 'button' : 'div';
    const mark = s.topic ? (s.voted ? s.counts[i] + ' из ' + s.voted : '') : mine ? '✓' : '';
    return `<${tag} class="ticket ${s.topic === t ? 'won' : mine && !s.topic ? 'picked' : ''}"
      ${clickable ? 'data-topic="' + i + '" aria-pressed="' + mine + '"' : ''}>
      <small>0${i + 1}</small><span>${pictogram(t)}</span><b>${esc(t)}</b><strong>${mark}</strong></${tag}>`;
  }).join('');
  return `<section class="ballot ${tv ? 'wall' : 'card'} ${s.topic ? 'revealed' : ''}">
    <h2>${title}</h2><div class="tickets">${cards}</div>
    ${s.topic ? '' : `<div class="meter"><div style="width:${100*s.voted/n}%"></div></div>
    <p>Проголосовали · ${s.voted} / ${n}</p><p class="dim">${tv ? 'Выберите тему на телефоне' : role === 'player' ? 'Выбор можно изменить до конца голосования' : s.voted ? 'При равенстве голосов решит жребий' : 'Дождитесь голосов или выберите тему'}</p>`}</section>`;
}
