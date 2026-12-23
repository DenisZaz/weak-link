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
  document.querySelectorAll('.clock').forEach(el => {
    el.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    el.classList.toggle('red', sec <= 10);
  });
}
setInterval(clock, 200);
// имя со смайликом (без экранирования: при выводе в HTML оборачивать в esc)
const nameOf = id => { const p = state.players.find(p => p.id === id); return p ? p.emoji + ' ' + p.name : ''; };
function votesCount(id) { return Object.values(state.votes || {}).filter(t => t === id).length; }

const teamName = t => t === 'blue' ? 'Синие' : t === 'red' ? 'Красные' : '';
const teamLabel = t => t === 'blue' ? '🔵 Синие' : t === 'red' ? '🔴 Красные' : '';
const teamOf = id => state.players.find(p => p.id === id)?.team;
const teamBanks = s => '<div class="row">' + ['blue', 'red'].map(t => {
  const b = s.teams[t];
  return '<div class="card team-' + t + ' center"><b>' + teamLabel(t) + '</b><h2>' + money(b.bank) +
    '</h2><p class="dim">Цепочка: ' + money(b.chain ? s.CHAIN[b.chain - 1] : 0) + '</p></div>';
}).join('') + '</div>';
