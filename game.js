'use strict';
// Правила игры. Настройки можно менять прямо здесь.
const CHAIN = [1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000];
const MAX_BANK = CHAIN[CHAIN.length - 1];   // набрали столько в банк раунда: раунд заканчивается сам
const FIRST_ROUND_SEC = 150;   // длительность первого раунда
const STEP_SEC = 10;           // каждый следующий короче на столько
const MIN_SEC = 90;
const DUEL_PAIRS = 5;
const VOICE_WINDOW_MS = 8000;  // оставлено для совместимости экспорта; в voiceBank больше не используется
const EMOJIS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐵', '🐧', '🦄', '🐙', '🦖', '🐶', '🐱', '🐰', '🐨',
  '🦉', '🐝', '🐢', '🐳', '🦔', '🐷', '🐻', '🦈', '🎅', '🤖', '👽', '🐺', '🦆', '🐮'];

function createGame(initial, now = () => Date.now()) {
  let questions = initial;
  let s;
  let history = [];            // для кнопки «Отменить»
  let order = shuffle(questions.map((_, i) => i));
  let qpos = 0;

  function blank(players) {
    return { phase: 'lobby', players, round: 0, total: 0, chain: 0, bank: 0, turn: null,
      q: null, endsAt: 0, left: 0, paused: false, votes: {}, stronger: null, weaker: null,
      isFinal: false, duel: null, winner: null, last: null, via: null, out: null,
      reason: null, leftover: 0, turnSeq: 0, turnAt: 0, voiceSeq: -1, voiceN: 0, voicePhrase: '' };
  }
  function reset(keepPlayers) {
    s = blank(keepPlayers && s ? s.players.map(p => fresh(p.id, p.name, p.emoji)) : []);
    history = [];
  }
  function fresh(id, name, emoji) {
    return { id, name, emoji, active: true, right: 0, wrong: 0, banked: 0 };
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function nextQuestion() {
    if (qpos >= order.length) { order = shuffle(order); qpos = 0; }
    s.q = questions[order[qpos++]];
  }
  const active = () => s.players.filter(p => p.active);
  const byId = id => s.players.find(p => p.id === id);
  const need = (cond, msg) => { if (!cond) throw new Error(msg); };
  const freeEmojis = () => EMOJIS.filter(e => !s.players.some(p => p.emoji === e));

  function addPlayer(id, name, emoji) {
    name = String(name || '').trim().slice(0, 20);
    need(name, 'Введите имя');
    need(s.phase === 'lobby', 'Игра уже идёт');
    need(!s.players.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Такое имя уже есть');
    need(s.players.length < 12, 'Максимум 12 игроков');
    if (!EMOJIS.includes(emoji)) emoji = null;
    need(!emoji || !s.players.some(p => p.emoji === emoji), 'Этот смайлик уже занят');
    if (!emoji) { const free = freeEmojis(); emoji = free[Math.floor(Math.random() * free.length)]; }
    s.players.push(fresh(id, name, emoji));
  }

  function ranking() {
    // от сильного к слабому: верные ответы, затем меньше ошибок, затем банк
    return active().slice().sort((a, b) =>
      b.right - a.right || a.wrong - b.wrong || b.banked - a.banked);
  }

  function newTurn() { s.turnSeq++; s.turnAt = now(); }

  function prepareRound() {
    s.round++;
    s.isFinal = active().length === 2;
    s.chain = 0; s.bank = 0; s.q = null; s.votes = {}; s.last = null; s.via = null; s.out = null;
    s.reason = null; s.leftover = 0; history = [];
    s.left = Math.max(MIN_SEC, FIRST_ROUND_SEC - STEP_SEC * (s.round - 1));
    if (s.isFinal) s.left = MIN_SEC;
    s.paused = false;
    // начинает сильное звено прошлого раунда (если выбыло, то следующее)
    let starter;
    if (s.round === 1) starter = active().slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'))[0];
    else starter = ranking()[0];
    s.turn = starter.id; newTurn();
    active().forEach(p => { p.right = 0; p.wrong = 0; p.banked = 0; });
    s.phase = 'ready';
  }

  // reason: 'time' (вышло время), 'max' (банк достиг максимума), 'manual'
  function endRound(reason) {
    s.leftover = s.phase === 'round' ? (s.paused ? s.left : Math.max(0, (s.endsAt - now()) / 1000)) : 0;
    if (s.isFinal) s.bank *= 3;
    s.total += s.bank;
    s.phase = 'roundEnd'; s.reason = reason || 'time';
    s.paused = false; s.q = null; s.left = 0;
    const r = ranking();
    s.stronger = r[0].id; s.weaker = r[r.length - 1].id;
    if (s.reason !== 'max') history = [];   // после максимума ещё можно отменить последнее действие
  }

  function addToBank(p, sum) {
    const add = Math.min(sum, MAX_BANK - s.bank);   // сверх максимума не начисляем
    s.bank += add; p.banked += add;
    if (s.bank >= MAX_BANK) endRound('max');
  }

  function doBank(via) {
    const sum = CHAIN[s.chain - 1];
    s.chain = 0; s.last = 'bank'; s.via = via;
    addToBank(byId(s.turn), sum);
  }

  function passTurn() {
    const list = s.players.filter(p => p.active);
    const i = list.findIndex(p => p.id === s.turn);
    s.turn = list[(i + 1) % list.length].id;
    newTurn();
  }

  const snapshot = () => history.push(JSON.stringify({ s, qpos }));

  function tick() {
    if (s.phase === 'round' && !s.paused && now() >= s.endsAt) { endRound('time'); return true; }
    return false;
  }

  const host = {
    addPlayer(a) { addPlayer(a.id, a.name, a.emoji); },
    removePlayer(a) {
      need(s.phase === 'lobby', 'Удалять можно только до начала');
      s.players = s.players.filter(p => p.id !== a.id);
    },
    start() {
      need(s.phase === 'lobby', 'Игра уже идёт');
      need(s.players.length >= 3, 'Нужно минимум 3 игрока');
      s.round = 0; prepareRound();
    },
    go() {
      need(s.phase === 'ready', 'Раунд сейчас не начать');
      s.phase = 'round'; s.endsAt = now() + s.left * 1000; history = [];
      newTurn(); nextQuestion();
    },
    pause() {
      need(s.phase === 'round', 'Нет активного раунда');
      if (s.paused) { s.endsAt = now() + s.left * 1000; s.paused = false; }
      else { s.left = Math.max(0, (s.endsAt - now()) / 1000); s.paused = true; }
    },
    bank() {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      need(s.chain > 0, 'В цепочке пока пусто');
      snapshot(); doBank('button');
    },
    // «банк», сказанный вслух: принимается, пока ведущий не начал читать вопрос.
    // Окно закрывает клиент через Voice.analyze (closed: true) — по словам, а не по секундомеру.
    voiceBank(a) {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      need(a.seq === s.turnSeq, 'Ход уже сменился');
      need(s.voiceSeq !== s.turnSeq, 'На этом ходу уже банковали');
      need(s.chain > 0, 'В цепочке пока пусто');
      snapshot(); s.voiceSeq = s.turnSeq; s.voiceN++; s.voicePhrase = String(a.phrase || '').slice(0, 80); doBank('voice');
    },
    answer(a) {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      snapshot();
      const p = byId(s.turn);
      if (a.ok) {
        p.right++; s.chain++; s.last = 'right'; s.via = null;
        if (s.chain === CHAIN.length) {     // дошли до вершины цепочки: банк сам, раунд окончен
          s.chain = 0; addToBank(p, CHAIN[CHAIN.length - 1]); return;
        }
      } else { p.wrong++; s.chain = 0; s.last = 'wrong'; s.via = null; }
      passTurn(); nextQuestion();
    },
    undo() {
      need(history.length, 'Отменять нечего');
      const ended = s.phase === 'roundEnd';
      need(s.phase === 'round' || (ended && s.reason === 'max'), 'Отменять нечего');
      // таймер назад не отматываем; если раунд закончился на максимуме, время продолжает идти с остатка
      const keep = ended ? { endsAt: now() + s.leftover * 1000, paused: false, left: s.leftover }
        : { endsAt: s.endsAt, paused: s.paused, left: s.left };
      const snap = JSON.parse(history.pop());
      s = snap.s; qpos = snap.qpos;
      Object.assign(s, keep);
    },
    endRound() { need(s.phase === 'round', 'Нет активного раунда'); endRound('manual'); },
    openVoting() {
      need(s.phase === 'roundEnd', 'Сначала доиграйте раунд');
      history = [];
      if (s.isFinal) {
        const [a, b] = active();
        s.duel = { a: a.id, b: b.id, marks: { [a.id]: [], [b.id]: [] }, turn: null };
        s.phase = 'duelPick';
      } else { s.votes = {}; s.phase = 'voting'; }
    },
    voteFor(a) { vote(a.voter, a.target); },
    reveal() {
      need(s.phase === 'voting', 'Голосование не идёт');
      need(Object.keys(s.votes).length, 'Ещё никто не проголосовал');
      s.phase = 'reveal';
    },
    eliminate(a) {
      need(s.phase === 'reveal', 'Сначала покажите голоса');
      need(leaders().includes(a.id), 'Можно выгнать только того, у кого больше всего голосов');
      byId(a.id).active = false; s.out = a.id; s.phase = 'out';
    },
    nextRound() { need(s.phase === 'out', 'Рано'); prepareRound(); },
    duelStart(a) {
      need(s.phase === 'duelPick', 'Дуэль не начата');
      need(a.id === s.duel.a || a.id === s.duel.b, 'Нет такого финалиста');
      s.duel.turn = a.id; s.phase = 'duel'; nextQuestion();
    },
    duelAnswer(a) {
      need(s.phase === 'duel', 'Дуэль не идёт');
      const d = s.duel;
      d.marks[d.turn].push(!!a.ok);
      const A = d.marks[d.a], B = d.marks[d.b];
      const score = m => m.filter(Boolean).length;
      let win = null;
      if (A.length <= DUEL_PAIRS && B.length <= DUEL_PAIRS) {
        if (score(A) > score(B) + (DUEL_PAIRS - B.length)) win = d.a;
        else if (score(B) > score(A) + (DUEL_PAIRS - A.length)) win = d.b;
      } else if (A.length === B.length && score(A) !== score(B)) {
        win = score(A) > score(B) ? d.a : d.b;
      }
      if (win) { s.winner = win; s.phase = 'winner'; s.q = null; return; }
      d.turn = d.turn === d.a ? d.b : d.a;
      nextQuestion();
    },
    restart() { reset(true); },
    wipe() { reset(false); },
  };

  function vote(voter, target) {
    need(s.phase === 'voting', 'Сейчас не голосуем');
    const v = byId(voter), t = byId(target);
    need(v && v.active && t && t.active, 'Выбывшие не участвуют');
    need(voter !== target, 'За себя нельзя');
    s.votes[voter] = target;
  }
  function leaders() {
    const n = {};
    Object.values(s.votes).forEach(t => n[t] = (n[t] || 0) + 1);
    const max = Math.max(0, ...Object.values(n));
    return Object.keys(n).filter(id => n[id] === max);
  }

  reset(false);
  return {
    host, addPlayer, vote, tick,
    getQuestions: () => questions.map(q => ({ ...q })),
    // новый список вопросов подхватывается сразу, без перезапуска
    setQuestions(list) {
      need(!(s.phase === 'round' && !s.paused) && s.phase !== 'duel',
        'Во время раунда вопросы не сохраняются: поставьте паузу или дождитесь конца раунда');
      questions = list; order = shuffle(list.map((_, i) => i)); qpos = 0; history = [];
    },
    // role: 'tv' | 'host' | 'player'
    view(role, pid) {
      const open = ['reveal', 'out'].includes(s.phase);
      const out = {
        phase: s.phase, round: s.round, total: s.total, bank: s.bank, chain: s.chain,
        CHAIN, MAX: MAX_BANK, turn: s.turn, turnSeq: s.turnSeq, isFinal: s.isFinal,
        paused: s.paused, last: s.last, via: s.via, reason: s.reason, voiceN: s.voiceN, voicePhrase: s.voicePhrase,
        emojis: EMOJIS, qCount: questions.length,
        leftMs: s.phase === 'round' && !s.paused ? Math.max(0, s.endsAt - now()) : s.left * 1000,
        players: s.players.map(p => ({ id: p.id, name: p.name, emoji: p.emoji, active: p.active,
          voted: !!s.votes[p.id],
          ...(role === 'host' || open ? { right: p.right, wrong: p.wrong, banked: p.banked } : {}) })),
        duel: s.duel, winner: s.winner, out: s.out,
        votes: open || role === 'host' ? s.votes : null,
        leaders: open ? leaders() : [],
        stronger: open || role === 'host' ? s.stronger : null,
        weaker: open || role === 'host' ? s.weaker : null,
      };
      if (role === 'host') {
        out.q = s.q;
        out.canUndo = (s.phase === 'round' || (s.phase === 'roundEnd' && s.reason === 'max')) && history.length > 0;
      }
      if (role === 'player') { out.me = pid; out.myVote = s.votes[pid] || null; }
      return out;
    },
    dump: () => ({ s, order, qpos }),
    load(d) {
      s = Object.assign(blank([]), d.s); qpos = d.qpos; history = [];
      if (d.order.every(i => i < questions.length)) order = d.order; else qpos = 0;
      s.players.forEach(p => { if (!p.emoji) p.emoji = freeEmojis()[0]; });
      if (s.phase === 'round' && !s.paused) { s.paused = true; s.left = Math.max(0, (s.endsAt - now()) / 1000) || 30; }
    },
  };
}
module.exports = { createGame, CHAIN, MAX_BANK, EMOJIS, VOICE_WINDOW_MS };