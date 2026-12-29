'use strict';
// Запуск: node server.js   (внешние пакеты не нужны)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { createGame } = require('./game');

const PORT = Number(process.env.PORT) || 3000;
const SAVE = path.join(__dirname, 'save.json');
// questions.txt: стартовый набор, лежит в репозитории.
// questions.themes.local.txt: ваши вопросы из редактора, git их не трогает и обновления их не затирают.
const QDEFAULT = path.join(__dirname, 'questions.txt');
const QFILE = path.join(__dirname, 'questions.themes.local.txt');
const QBAK = path.join(__dirname, 'questions.themes.local.bak.txt');

function loadQuestions(file = fs.existsSync(QFILE) ? QFILE : QDEFAULT) {
  const list = fs.readFileSync(file, 'utf8')
    .replace(/^\uFEFF/, '').split(/\r?\n/)
    .filter(l => l.trim() && !l.startsWith('#') && l.includes('|'))
    .map(line => {
      const parts = line.split('|').map(v => v.trim());
      const a = parts.pop();
      const topic = parts.length > 1 ? parts.shift() : 'Микс';
      return { topic, q: parts.join(' '), a };
    });
  if (!list.length) throw new Error('В questions.txt нет вопросов');
  return list;
}

// проверка списка, пришедшего со страницы редактора
function cleanQuestions(list) {
  if (!Array.isArray(list)) throw new Error('Неверный формат');
  const out = [];
  for (const it of list) {
    const q = String((it && it.q) || '').replace(/\s+/g, ' ').replace(/^#+\s*/, '').trim().slice(0, 300);
    const a = String((it && it.a) || '').replace(/[|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!q && !a) continue;
    if (!q || !a) throw new Error('У каждого вопроса должны быть и вопрос, и ответ');
    const topic = String(it.topic || '').replace(/[|#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 36) || 'Микс';
    out.push({ topic, q: q.replace(/\|/g, ' '), a });
  }
  if (out.length < 5) throw new Error('Нужно минимум 5 вопросов');
  if (out.length > 3000) throw new Error('Слишком много вопросов');
  return out;
}

function saveQuestions(list) {
  const head = '# Формат: тема | вопрос | ответ. Одна строка на вопрос. Удобнее править на странице /questions\n';
  try { fs.copyFileSync(fs.existsSync(QFILE) ? QFILE : QDEFAULT, QBAK); } catch { /* копию сделать не вышло */ }
  const tmp = QFILE + '.tmp';
  fs.writeFileSync(tmp, head + list.map(x => `${x.topic} | ${x.q} | ${x.a}`).join('\n') + '\n');
  fs.renameSync(tmp, QFILE);
}

function lanIp() {
  if (process.env.IP) return process.env.IP;
  const found = [];
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const i of list || [])
      if (i.family === 'IPv4' && !i.internal) found.push({ name, ip: i.address });
  const score = f => (/virtual|vmware|vbox|vethernet|wsl|docker|vpn|tap|tun/i.test(f.name) ? 10 : 0)
    + (f.ip.startsWith('192.168.') ? 0 : f.ip.startsWith('10.') ? 1 : 2);
  found.sort((a, b) => score(a) - score(b));
  return found[0] ? found[0].ip : 'localhost';
}

const questions = loadQuestions();
const game = createGame(questions);
try { game.load(JSON.parse(fs.readFileSync(SAVE, 'utf8'))); console.log('Продолжаем сохранённую партию (сброс: удалить save.json)'); }
catch { /* новой партии сохранения нет */ }

const URL_BASE = `http://${lanIp()}:${PORT}`;
const clients = new Set();
// Текст в банке остаётся ключом для редактора и истории сыгранных вопросов.
const CLIPS = new Map([
  ['Какая программа с зелёным цветком сообщала о новом сообщении звуком «а-оу»?',
    { id:'1', file:'clip-icq.mp3', prompt:'Какая программа сообщала о новом сообщении вот таким звуком?' }],
  ['Из какого фильма про вампиров в осенние видео с туманом и дождём попала песня Eyes on Fire с протяжным «хоа-хоа-хоа»?',
    { id:'2', file:'clip-eyes.mp3', prompt:'Из какого фильма про вампиров эта песня?' }]
]);
function clipFor(view) {
  const clip = CLIPS.get(view.q?.q);
  return clip && fs.existsSync(path.join(__dirname, clip.file)) ? clip : null;
}

function send(c) {
  const view = game.view(c.role, c.pid);
  if (c.role === 'host') {
    const clip = clipFor(view);
    if (clip) view.q = { ...view.q, q:clip.prompt, audio:true };
  }
  view.url = URL_BASE;
  c.res.write(`data: ${JSON.stringify(view)}\n\n`);
}
function broadcast() {
  clients.forEach(send);
  try {
    fs.writeFileSync(SAVE + '.tmp', JSON.stringify(game.dump()));
    fs.renameSync(SAVE + '.tmp', SAVE);
  } catch (err) {
    console.error('Не удалось сохранить партию', err.message);
  }
}
setInterval(() => { if (game.tick()) broadcast(); }, 200);
setInterval(() => clients.forEach(c => c.res.write(': ping\n\n')), 15000);

const PAGES = { '/': 'index.html', '/tv': 'tv.html', '/host': 'host.html', '/questions': 'questions.html',
  '/common.css': 'common.css', '/common.js': 'common.js', '/qr.js': 'qr.js', '/voice.js': 'voice.js' };
for (const font of ['manrope','unbounded']) {
  for (const subset of ['latin','cyrillic']) {
    const file = 'fonts/' + font + '-' + subset + '.woff2';
    PAGES['/' + file] = file;
  }
}
PAGES['/studio.css'] = 'studio.css';
PAGES['/music.js'] = 'music.js';
PAGES['/arena.svg'] = 'arena.svg';
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2', svg: 'image/svg+xml' };
// Только разрешённые записи, без доступа к остальным файлам игры.
const MUSIC = new Map([
  ['/music/round', '180-seconds-round.mp3'],
  ['/music/final', 'final-round-sting-bed.mp3'],
  ['/music/voting', 'voting-bed.mp3']
]);
for (const {id,file} of CLIPS.values()) MUSIC.set('/clip/'+id,file);

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/music.json') {
    return json(res, 200, [...MUSIC].filter(([,name])=>fs.existsSync(path.join(__dirname,name))).map(([route])=>route));
  }
  if (MUSIC.has(url.pathname)) {
    const stream = fs.createReadStream(path.join(__dirname, MUSIC.get(url.pathname)));
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    });
    stream.on('open', () => {
      res.writeHead(200, {'Content-Type':'audio/mpeg','Cache-Control':'no-store'});
      stream.pipe(res);
    });
    res.on('close', () => stream.destroy());
    return;
  }
  // Пульт открыт для локальной игры. Не принимаем команды с чужих сайтов.
  if (req.method === 'POST' && req.headers.origin &&
      req.headers.origin !== 'http://' + req.headers.host) {
    return json(res, 403, { error: 'Откройте пульт на сервере игры' });
  }
  if (url.pathname === '/events') {
    const role = url.searchParams.get('role');
    if (!['tv', 'host', 'player'].includes(role)) return json(res, 400, { error: 'role' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const c = { res, role, pid: url.searchParams.get('pid'),
      clips: (url.searchParams.get('clips') || '').split(',') };
    clients.add(c); send(c);
    req.on('close', () => clients.delete(c));
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', d => { body += d; if (body.length > 2e6) req.destroy(); });
    req.on('end', () => {
      try {
        const a = JSON.parse(body);
        if (game.tick()) broadcast();
        if (a.type === 'playClip') {
          const v = game.view('host');
          const clip = clipFor(v);
          if (!clip || v.paused || !['round','duel'].includes(v.phase) || a.seq !== v.turnSeq)
            throw new Error('Вставка недоступна на этом ходу');
          const screens = [...clients].filter(c => c.role === 'tv' && c.clips.includes(clip.id));
          if (!screens.length) throw new Error('На ТВ нажмите «Включить звук» и дождитесь загрузки записи');
          // Одноразовая команда не меняет таймер и не повторяется при переподключении.
          const event = JSON.stringify({id:clip.id, seq:v.turnSeq});
          for (const screen of screens) screen.res.write(`event: clip\ndata: ${event}\n\n`);
          return json(res, 200, {ok:true});
        }
        if (a.type === 'join') {
          // тот же игрок вернулся с новой вкладки или телефона
          const name = String(a.name || '').trim().toLowerCase();
          const old = game.view('tv').players.find(p => p.name.toLowerCase() === name);
          if (old && ![...clients].some(c => c.pid === old.id)) return json(res, 200, { id: old.id });
          const id = crypto.randomUUID();
          game.addPlayer(id, a.name, a.emoji); broadcast();
          return json(res, 200, { id });
        }
        if (a.type === 'questionsDefault') {
          return json(res, 200, { questions: loadQuestions(QDEFAULT) });
        } else if (a.type === 'questionsGet') {
          return json(res, 200, { questions: game.getQuestions() });
        } else if (a.type === 'questionsSave') {
          const list = cleanQuestions(a.list);
          game.setQuestions(list);       // бросит ошибку, если сейчас идёт раунд
          saveQuestions(list);
          broadcast();
          return json(res, 200, { ok: true, count: list.length, questions: list });
        } else {
          if (!Object.hasOwn(game.host, a.type)) throw new Error('Неизвестное действие');
          if (a.type === 'addPlayer') a.id = crypto.randomUUID();
          game.host[a.type](a);
        }
        broadcast();
        json(res, 200, { ok: true });
      } catch (e) { json(res, 400, { error: e.message }); }
    });
    return;
  }
  const file = PAGES[url.pathname];
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] + '; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, 'public', file)).pipe(res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`\nСЛАБОЕ ЗВЕНО запущено. Вопросов: ${questions.length}\n`);
  console.log(`  Телевизор (на этом ноутбуке): http://localhost:${PORT}/tv`);
  console.log(`  Игроки (телефоны):            ${URL_BASE}`);
  console.log(`  Ведущий (телефон):            ${URL_BASE}/host`);
  console.log(`  Редактор вопросов:            ${URL_BASE}/questions   (на ноутбуке: http://localhost:${PORT}/questions)\n`);
});
