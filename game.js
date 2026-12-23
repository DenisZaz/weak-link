'use strict';
// Правила игры. Настройки можно менять прямо здесь.
const CHAIN = [1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000];
const MAX_BANK = CHAIN[CHAIN.length - 1];   // набрали столько в банк раунда: раунд заканчивается сам
const FIRST_ROUND_SEC = 150;   // длительность первого раунда
const STEP_SEC = 10;           // каждый следующий короче на столько
const MIN_SEC = 90;
const DUEL_PAIRS = 5;
const VOICE_WINDOW_MS = 8000;  // оставлено для совместимости экспорта; в voiceBank больше не используется
const ROSTER = ['Маша', 'Яна', 'Лиза', 'Данил', 'Степа', 'Андрей'];
const TEAMS = ['blue', 'red'];
const EMOJIS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐵', '🐧', '🦄', '🐙', '🦖', '🐶', '🐱', '🐰', '🐨',
  '🦉', '🐝', '🐢', '🐳', '🦔', '🐷', '🐻', '🦈', '🎅', '🤖', '👽', '🐺', '🦆', '🐮'];

function createGame(initial, now = () => Date.now()) {
  let questions = initial;
  let s;
  let history = [];            // для кнопки «Отменить»
  let order = shuffle(questions.map((_, i) => i));
  let qpos = 0;

  function blank(players) {
    return { version: 2, phase: 'lobby', players, round: 0, total: 0, chain: 0, bank: 0, turn: null,
      teams: { blue: { bank: 0, chain: 0 }, red: { bank: 0, chain: 0 } }, winningTeam: null,
      q: null, endsAt: 0, left: 0, paused: false, votes: {}, stronger: null, weaker: null,
      isFinal: false, duel: null, winner: null, last: null, via: null, out: null,
      reason: null, leftover: 0, turnSeq: 0, turnAt: 0, voiceSeq: -1, voiceN: 0, voicePhrase: '' };
  }
  function reset(keepPlayers) {
    s = blank(keepPlayers && s ? s.players.map(p => fresh(p.id, p.name, p.emoji)) : []);
    history = [];
  }
  function fresh(id, name, emoji) {
    return { id, name, emoji, active: true, team: null, right: 0, wrong: 0, banked: 0,
      totalRight: 0, totalWrong: 0, totalBanked: 0 };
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
    name = ROSTER.find(n => n.toLowerCase() === name.toLowerCase());
    need(name, 'Выберите имя из списка');
    need(s.phase === 'lobby', 'Игра уже идёт');
    need(!s.players.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Такое имя уже есть');
    need(s.players.length < ROSTER.length, 'Все участники уже в игре');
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
    s.chain = 0; s.bank = 0; s.teams = { blue: { bank: 0, chain: 0 }, red: { bank: 0, chain: 0 } };
    s.winningTeam = null; s.stronger = null; s.weaker = null; s.q = null; s.votes = {}; s.last = null; s.via = null; s.out = null;
    s.reason = null; s.leftover = 0; history = [];
    s.left = Math.max(MIN_SEC, FIRST_ROUND_SEC - STEP_SEC * (s.round - 1));
    if (s.isFinal) s.left = MIN_SEC;
    s.paused = false;
    // начинает сильное звено прошлого раунда (если выбыло, то следующее)
    let starter;
    if (s.round === 1) starter = active().slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'))[0];
    else starter = ranking()[0];
    s.turn = starter.id; newTurn();
    active().forEach((p, i) => {
      p.right = 0; p.wrong = 0; p.banked = 0;
      p.team = s.isFinal ? null : TEAMS[i % 2];
    });
    s.phase = 'ready';
  }

  // reason: 'time' (вышло время), 'max' (банк достиг максимума), 'manual'
  function endRound(reason) {
    s.leftover = s.phase === 'round' ? (s.paused ? s.left : Math.max(0, (s.endsAt - now()) / 1000)) : 0;
    if (s.isFinal) s.bank *= 3;
    else {
      const [a, b] = TEAMS;
      s.bank = s.teams[a].bank + s.teams[b].bank;
      s.winningTeam = s.teams[a].bank === s.teams[b].bank ? null
        : s.teams[a].bank > s.teams[b].bank ? a : b;
    }
    s.total += s.bank;
    s.phase = 'roundEnd'; s.reason = reason || 'time';
    s.paused = false; s.q = null; s.left = 0;
    const r = ranking();
    s.stronger = r[0].id; s.weaker = r[r.length - 1].id;
    if (s.reason !== 'max') history = [];   // после максимума ещё можно отменить последнее действие
  }

  function account(p = byId(s.turn)) {
    return s.isFinal ? s : s.teams[p.team];
  }

  function addToBank(p, sum) {
    const t = account(p);
    const add = Math.min(sum, MAX_BANK - t.bank);
    t.bank += add; p.banked += add; p.totalBanked += add;
    if (t.bank >= MAX_BANK) endRound('max');
  }

  function doBank(via) {
    const t = account();
    const sum = CHAIN[t.chain - 1];
    t.chain = 0; s.last = 'bank'; s.via = via;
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
      need(s.players.length === ROSTER.length, 'Нужны все шесть участников');
      s.round = 0; prepareRound();
    },
    assignTeam(a) {
      need(s.phase === 'ready' && !s.isFinal, 'Команды выбираются перед раундом');
      const p = byId(a.id);
      need(p && p.active && TEAMS.includes(a.team), 'Неверная команда');
      p.team = a.team;
    },
    go() {
      need(s.phase === 'ready', 'Раунд сейчас не начать');
      if (!s.isFinal) {
        const counts = TEAMS.map(t => active().filter(p => p.team === t).length);
        need(counts.every(n => n > 0) && Math.abs(counts[0] - counts[1]) <= 1,
          'Распределите игроков поровну (разница не больше одного)');
      }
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
      need(account().chain > 0, 'В цепочке этой команды пока пусто');
      snapshot(); doBank('button');
    },
    // «банк», сказанный вслух: принимается, пока ведущий не начал читать вопрос.
    // Окно закрывает клиент через Voice.analyze (closed: true) — по словам, а не по секундомеру.
    voiceBank(a) {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      need(a.seq === s.turnSeq, 'Ход уже сменился');
      need(s.voiceSeq !== s.turnSeq, 'На этом ходу уже банковали');
      need(account().chain > 0, 'В цепочке этой команды пока пусто');
      snapshot(); s.voiceSeq = s.turnSeq; s.voiceN++; s.voicePhrase = String(a.phrase || '').slice(0, 80); doBank('voice');
    },
    answer(a) {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      snapshot();
      const p = byId(s.turn), t = account(p);
      if (a.ok) {
        p.right++; p.totalRight++; t.chain++; s.last = 'right'; s.via = null;
        if (t.chain === CHAIN.length) {     // дошли до вершины цепочки: банк сам, раунд окончен
          t.chain = 0; addToBank(p, CHAIN[CHAIN.length - 1]); return;
        }
      } else { p.wrong++; p.totalWrong++; t.chain = 0; s.last = 'wrong'; s.via = null; }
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
    chooseWinner(a) {
      need(s.phase === 'roundEnd' && !s.isFinal && !s.winningTeam, 'Нет ничьей команд');
      need(TEAMS.includes(a.team), 'Неверная команда');
      s.winningTeam = a.team;
    },
    openVoting() {
      need(s.phase === 'roundEnd', 'Сначала доиграйте раунд');
      need(s.isFinal || s.winningTeam, 'При ничьей сначала определите победившую команду');
      history = [];
      if (s.isFinal) {
        const [a, b] = active();
        s.duel = { a: a.id, b: b.id, marks: { [a.id]: [], [b.id]: [] }, turn: null };
        s.phase = 'duelPick';
      } else s.phase = 'eliminatePick';
    },
    eliminate(a) {
      need(s.phase === 'eliminatePick', 'Сначала обсудите решение команды');
      const p = byId(a.id);
      need(p && p.active && p.team === s.winningTeam, 'Выбыть может только игрок победившей команды');
      p.active = false; s.out = a.id; s.phase = 'out';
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
      const p = byId(d.turn);
      if (a.ok) p.totalRight++; else p.totalWrong++;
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

  function vote() { throw new Error('Решение принимает победившая команда вслух'); }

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
      const open = ['roundEnd', 'eliminatePick', 'out', 'duelPick', 'winner'].includes(s.phase);
      const current = s.phase === 'round' ? account() : s;
      const out = {
        phase: s.phase, round: s.round, total: s.total, bank: current.bank, chain: current.chain,
        teams: s.teams, winningTeam: s.winningTeam, roster: ROSTER,
        teamSizes: Object.fromEntries(TEAMS.map(t => [t, active().filter(p => p.team === t).length])),
        CHAIN, MAX: MAX_BANK, turn: s.turn, turnSeq: s.turnSeq, isFinal: s.isFinal,
        paused: s.paused, last: s.last, via: s.via, reason: s.reason, voiceN: s.voiceN, voicePhrase: s.voicePhrase,
        emojis: EMOJIS, qCount: questions.length,
        leftMs: s.phase === 'round' && !s.paused ? Math.max(0, s.endsAt - now()) : s.left * 1000,
        players: s.players.map(p => ({ id: p.id, name: p.name, emoji: p.emoji, active: p.active,
          team: p.team,
          ...(role === 'host' || open || role === 'player' && p.id === pid ? {
            right: p.right, wrong: p.wrong, banked: p.banked,
            totalRight: p.totalRight, totalWrong: p.totalWrong, totalBanked: p.totalBanked } : {}) })),
        duel: s.duel, winner: s.winner, out: s.out,
        eligible: s.winningTeam ? active().filter(p => p.team === s.winningTeam).map(p => p.id) : [],
        stronger: open || role === 'host' ? s.stronger : null,
        weaker: open || role === 'host' ? s.weaker : null,
      };
      if (role === 'host') {
        out.q = s.q;
        out.canUndo = (s.phase === 'round' || (s.phase === 'roundEnd' && s.reason === 'max')) && history.length > 0;
      }
      if (role === 'player') out.me = pid;
      return out;
    },
    dump: () => ({ s, order, qpos }),
    load(d) {
      if (d.s.version !== 2) {
        // Сохранение старой одиночной версии несовместимо с командными раундами.
        s = blank(d.s.players.filter(p => ROSTER.includes(p.name)).map(p => fresh(p.id, p.name, p.emoji)));
        history = []; qpos = 0; return;
      }
      s = Object.assign(blank([]), d.s); qpos = d.qpos; history = [];
      if (d.order.every(i => i < questions.length)) order = d.order; else qpos = 0;
      s.players.forEach(p => { if (!p.emoji) p.emoji = freeEmojis()[0]; });
      if (s.phase === 'round' && !s.paused) { s.paused = true; s.left = Math.max(0, (s.endsAt - now()) / 1000) || 30; }
    },
  };
}
module.exports = { createGame, CHAIN, MAX_BANK, EMOJIS, ROSTER, VOICE_WINDOW_MS };
