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

const timeLabel = seconds => Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2, '0');
const RULES = [
  { title: 'Как играем', rows: [
    ['Две команды', 'В каждой по три игрока. За четыре раунда вы соберёте общий приз. Заберёт его только один.'],
    ['По кругу', 'Начинает игрок на месте № 1. Дальше отвечаете по кругу, в порядке рассадки.'],
    ['Подсказки', 'Своим можно подсказывать. Окончательный ответ даёт тот, чей сейчас ход.']
  ] },
  { title: 'Когда сказать «Банк»?', rows: [
    ['Верно', 'У каждой команды своя цепочка. Каждый верный ответ поднимает сумму на одну ступень.'],
    ['«Банк!»', 'Услышали своё имя? Скажите «Банк» до начала вопроса. Сумма сохранится, цепочка начнётся заново.'],
    ['Ошибка', 'Сгорает вся цепочка вашей команды. Деньги, которые уже в банке, остаются.']
  ] },
  { title: 'Как выиграть раунд', rows: [
    ['Время', `Первый раунд длится ${timeLabel(FIRST_ROUND_SEC)}. Каждый следующий командный раунд короче на ${STEP_SEC} секунд.`],
    [MAX_BANK.toLocaleString('ru-RU'), `Столько нужно собрать в банке для досрочной победы. ${CHAIN.length} верных ответов подряд дают эту сумму сразу.`],
    ['По сигналу', 'Побеждает тот, у кого в банке больше. Оба банка идут в общий приз. Всё, что осталось в цепочках, сгорает.']
  ] },
  { title: 'Кто выбывает?', rows: [
    ['3 на 3 или 2 на 2', 'Победители выбирают, кто из них уйдёт. При равных банках победителя определяет ведущий.'],
    ['3 на 2 или 2 на 1', 'Выбирает команда, в которой больше игроков. Один из них выбывает независимо от счёта.'],
    ['Новый раунд', 'Решение обсуждаете вслух. Следующий раунд начинает сильнейший из тех, кто остался.']
  ] },
  { title: 'Финал и дуэль', rows: [
    ['Банк ×3', `По одному игроку от каждой команды. За ${timeLabel(MIN_SEC)} вы строите общую цепочку. Банк раунда утроим и добавим к призу.`],
    ['Дуэль', `Сильнейший в финале выбирает, кто начнёт. Отвечаете по очереди, до ${DUEL_PAIRS} вопросов каждому.`],
    ['Весь приз', 'Выигрывает тот, у кого больше верных ответов. При ничьей играем по паре вопросов до первой разницы.']
  ] }
];

// Реплики для ведущего перед четырьмя исключениями. Парные фразы идут подряд.
const QUIPS = [
  [
    'Кто напрасно надеялся, что ему хватит знаний, полученных в школе?',
    'Кто провалился на первом же испытании?',
    'Кого, как недоучку, не допустят к следующему экзамену?',
    'Кто хотел прокатиться в автобусе удачи зайцем?',
    'Для кого первый же раунд стал последним?'
  ],
  [
    'Чьи медные трубы сфальшивили на простенькой гамме?',
    'Чей мозг напоминает пыльные антресоли?',
    'Кто лишний груз для команды?',
    'Чей мяч прилетел в свои же ворота?',
    'Кому команда в ответ покажет красную карточку?'
  ],
  [
    'Кто забыл свой багаж знаний на антресолях?',
    'Кто стал пятым колесом в телеге?',
    'Кто захлебнулся в море, которое другим по колено?',
    'Кто не выплывет в следующем раунде?'
  ],
  [
    'Кто стоял у источника знаний, но побоялся сделать даже глоток?',
    'Чей мешок знаний забит фальшивыми монетами?',
    'Кто воздвиг памятник собственному величию?',
    'Кого пора свалить с постамента?'
  ]
];

function createGame(initial, now = () => Date.now()) {
  let questions = initial;
  let s;
  let history = [];            // для кнопки «Отменить»

  function blank(players) {
    return { version: 2, seen: [], rulePage: null,
      phase: 'lobby', players, round: 0, total: 0, chain: 0, bank: 0, turn: null,
      seatOrder: players.map(p=>p.id),
      teams: { blue: { bank: 0, chain: 0 }, red: { bank: 0, chain: 0 } }, winningTeam: null,
      q: null, endsAt: 0, left: 0, paused: false, stronger: null, weaker: null,
      isFinal: false, duel: null, winner: null, last: null, via: null, out: null,
      reason: null, leftover: 0, turnSeq: 0, turnAt: 0, voiceSeq: -1, voiceN: 0, voicePhrase: '' };
  }
  function reset(keepPlayers) {
    const seats = keepPlayers && s ? s.seatOrder.slice() : [];
    s = blank(keepPlayers && s ? s.players.map(p => fresh(p.id, p.name, p.emoji)) : []);
    s.seatOrder = seats;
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
    const used = new Set(s.seen);
    let pool = questions.filter(x => !used.has(x.q));
    if (!pool.length) {
      const last = s.seen.at(-1);
      s.seen = [];
      pool = questions.filter(x => x.q !== last);
      if (!pool.length) pool = questions;
    }
    const {q, a} = pool[Math.floor(Math.random() * pool.length)];
    s.q = {q, a};
    s.seen.push(q);
  }
  const active = () => s.players.filter(p => p.active);
  function teamSizes() {
    const sizes = { blue: 0, red: 0 };
    for (const p of active()) if (p.team) sizes[p.team]++;
    return sizes;
  }

  // При равном составе исключает победитель раунда, иначе — большая команда.
  function eliminationTeam(sizes = teamSizes()) {
    if (s.isFinal || !['roundEnd', 'eliminatePick'].includes(s.phase)) return null;
    if (sizes.blue === sizes.red) return s.winningTeam;
    return sizes.blue > sizes.red ? 'blue' : 'red';
  }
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
    s.seatOrder.push(id);
  }

  function ranking() {
    // от сильного к слабому: верные ответы, затем меньше ошибок, затем банк
    return active().slice().sort((a, b) =>
      b.right - a.right || a.wrong - b.wrong || b.banked - a.banked);
  }

  function newTurn() { s.turnSeq++; s.turnAt = now(); }

  const duration = () => s.isFinal ? MIN_SEC : Math.max(MIN_SEC, FIRST_ROUND_SEC - STEP_SEC * (s.round - 1));
  function prepareRound() {
    s.round++;
    s.isFinal = active().length === 2;
    s.chain = 0; s.bank = 0; s.teams = { blue: { bank: 0, chain: 0 }, red: { bank: 0, chain: 0 } };
    s.winningTeam = null; s.stronger = null; s.weaker = null; s.q = null; s.last = null; s.via = null; s.out = null;
    s.reason = null; s.leftover = 0; history = [];
    s.left = duration();
    s.paused = false;
    // В первом раунде начинает место №1, затем сильнейший из оставшихся.
    s.turn = s.round === 1 ? s.seatOrder[0] : ranking()[0].id;
    newTurn();
    active().forEach(p => {
      p.right = 0; p.wrong = 0; p.banked = 0;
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
      // При 3:0 даже с нулевым банком исключение обсуждает оставшаяся команда.
      const remainingTeams = new Set(active().map(p=>p.team));
      if (remainingTeams.size === 1) s.winningTeam = active()[0].team;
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

  function nextSeat() {
    const ids = s.seatOrder.filter(id=>byId(id).active);
    return ids[(ids.indexOf(s.turn)+1) % ids.length];
  }
  function passTurn() {
    s.turn = nextSeat();
    newTurn();
  }

  const snapshot = () => history.push(JSON.stringify({ s }));

  function tick() {
    if (s.phase === 'round' && !s.paused && now() >= s.endsAt) { endRound('time'); return true; }
    return false;
  }

  function requireDraft() {
    need(s.phase === 'lobby', 'После начала игры составы команд зафиксированы');
    need(s.players.length === ROSTER.length, 'Нужны все шесть участников');
  }

  const host = {
    addPlayer(a) { addPlayer(a.id, a.name, a.emoji); },
    removePlayer(a) {
      need(s.phase === 'lobby', 'Удалять можно только до начала');
      s.players = s.players.filter(p => p.id !== a.id);
      s.seatOrder = s.seatOrder.filter(id=>id!==a.id);
    },
    moveSeat(a) {
      requireDraft();
      const from=s.seatOrder.indexOf(a.id);
      need(from>=0 && Number.isInteger(a.to) && a.to>=0 && a.to<s.seatOrder.length, 'Неверное место');
      s.seatOrder.splice(from,1);
      s.seatOrder.splice(a.to,0,a.id);
    },
    start() {
      requireDraft();
      need(s.rulePage === null, 'Сначала закройте правила');
      need(active().every(p => TEAMS.includes(p.team)), 'Распределите всех игроков');
      need(TEAMS.every(t=>active().filter(p=>p.team===t).length===ROSTER.length/2),
        'Распределите игроков поровну — по три в каждую команду');
      s.round = 0; prepareRound();
    },
    assignTeam(a) {
      requireDraft();
      const p = byId(a.id);
      need(p && p.active && (a.team === null || TEAMS.includes(a.team)), 'Неверная команда');
      p.team = a.team;
    },
    autoTeams() {
      requireDraft();
      shuffle(active()).forEach((p,i) => { p.team = TEAMS[i % 2]; });
    },
    clearTeams() {
      requireDraft();
      active().forEach(p=>{p.team=null;});
    },
    rules({page}) {
      need(s.phase === 'lobby' || s.phase === 'ready', 'Правила доступны до запуска таймера');
      need(page === null || (Number.isInteger(page) && RULES[page]), 'Нет такой страницы');
      s.rulePage = page;
    },
    go() {
      need(s.phase === 'ready', 'Раунд сейчас не начать');
      need(s.rulePage === null, 'Сначала закройте правила');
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
    voiceAnswer(a) {
      need(a.seq === s.turnSeq, 'Ход уже сменился');
      const ok = require('./public/voice').verdict(a.phrase);
      need(ok !== null, 'Неизвестная оценка');
      if (s.phase === 'duel') host.duelAnswer({ ok });
      else host.answer({ ok });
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
      const seq = s.turnSeq;
      s = snap.s;
      s.turnSeq = seq;
      newTurn();
      Object.assign(s, keep);
    },
    endRound() { need(s.phase === 'round', 'Нет активного раунда'); endRound('manual'); },
    chooseWinner(a) {
      need(s.phase === 'roundEnd' && !s.isFinal && !s.winningTeam, 'Нет ничьей команд');
      need(TEAMS.includes(a.team) && active().some(p=>p.team===a.team), 'Неверная команда');
      s.winningTeam = a.team;
    },
    openVoting() {
      need(s.phase === 'roundEnd', 'Сначала доиграйте раунд');
      need(s.isFinal || eliminationTeam(), 'При ничьей сначала определите победившую команду');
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
      need(p && p.active && p.team === eliminationTeam(), 'Этот игрок не участвует в исключении');
      p.active = false; s.out = a.id; s.phase = 'out';
    },
    nextRound() { need(s.phase === 'out', 'Рано'); prepareRound(); },
    duelStart(a) {
      need(s.phase === 'duelPick', 'Дуэль не начата');
      need(a.id === s.duel.a || a.id === s.duel.b, 'Нет такого финалиста');
      s.duel.turn = a.id; s.phase = 'duel'; newTurn(); nextQuestion();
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
      newTurn(); nextQuestion();
    },
    restart() { reset(true); },
    wipe() { reset(false); },
  };



  reset(false);
  return {
    host, addPlayer, tick,
    getQuestions: () => questions.map(q => ({ ...q })),
    // новый список вопросов подхватывается сразу, без перезапуска
    setQuestions(list) {
      need(!(s.phase === 'round' && !s.paused) && s.phase !== 'duel',
        'Во время раунда вопросы не сохраняются: поставьте паузу или дождитесь конца раунда');
      questions = list;
      history = [];
    },
    // role: 'tv' | 'host' | 'player'
    view(role, pid) {
      const open = ['roundEnd', 'eliminatePick', 'out', 'duelPick', 'winner'].includes(s.phase);
      const current = s.phase === 'round' ? account() : s;
      const sizes = teamSizes();
      const target = eliminationTeam(sizes);
      const out = {
        phase: s.phase, round: s.round, total: s.total, bank: current.bank, chain: current.chain,
        teams: s.teams, winningTeam: s.winningTeam, roster: ROSTER,
        teamSizes: sizes, eliminationTeam: target,
        CHAIN, MAX: MAX_BANK, turn: s.turn, turnSeq: s.turnSeq, isFinal: s.isFinal,
        seatOrder: s.seatOrder.slice(),
        nextTurn: s.phase==='round' || s.phase==='ready' ? nextSeat() : null,
        durationMs: duration() * 1000,
        paused: s.paused, last: s.last, via: s.via, reason: s.reason, voiceN: s.voiceN, voicePhrase: s.voicePhrase,
        emojis: EMOJIS, qCount: questions.length,
        leftMs: s.phase === 'round' && !s.paused ? Math.max(0, s.endsAt - now()) : s.left * 1000,
        players: s.players.map(p => ({ id: p.id, name: p.name, emoji: p.emoji, active: p.active,
          team: p.team,
          ...(role === 'host' || open || role === 'player' && p.id === pid ? {
            right: p.right, wrong: p.wrong, banked: p.banked,
            totalRight: p.totalRight, totalWrong: p.totalWrong, totalBanked: p.totalBanked } : {}) })),
        duel: s.duel, winner: s.winner, out: s.out,
        eligible: target ? active().filter(p => p.team === target).map(p => p.id) : [],
        stronger: open || role === 'host' ? s.stronger : null,
        weaker: open || role === 'host' ? s.weaker : null,
      };
      if (role !== 'player' && s.rulePage !== null) {
        out.rules = { page: s.rulePage, count: RULES.length, ...RULES[s.rulePage] };
      }
      if (role === 'host') {
        if (s.phase === 'roundEnd' && !s.isFinal) out.quips = QUIPS[s.round - 1];
        out.q = s.q;
        out.canUndo = (s.phase === 'round' || (s.phase === 'roundEnd' && s.reason === 'max')) && history.length > 0;
      }
      if (role === 'player') out.me = pid;
      return out;
    },
    dump: () => ({ s }),
    load(d) {
      if (d.s.version !== 2) {
        // Сохранение старой одиночной версии несовместимо с командными раундами.
        s = blank(d.s.players.filter(p => ROSTER.includes(p.name)).map(p => fresh(p.id, p.name, p.emoji)));
        history = []; return;
      }
      s = Object.assign(blank([]), d.s); history = [];
      // В сохранениях до появления рассадки ход шёл по порядку регистрации.
      if (!Array.isArray(s.seatOrder) || s.seatOrder.length!==s.players.length ||
          new Set(s.seatOrder).size!==s.players.length || !s.seatOrder.every(byId)) {
        s.seatOrder=s.players.map(p=>p.id);
      }
      // Старые сохранения между раундами могли быть без составов.
      // Сохраняем назначенные команды и заполняем только пропуски.
      if (s.phase === 'ready' && !s.isFinal) {
        for (const p of active().filter(p=>!p.team)) {
          const blue=active().filter(x=>x.team==='blue').length;
          const red=active().filter(x=>x.team==='red').length;
          p.team=blue<=red?'blue':'red';
        }
      }
      // В старых партиях сохранялись голоса и ограничение вопросов одной темой.
      for (const key of ['topic', 'options', 'played', 'votes', 'draw']) delete s[key];
      if (s.q) s.q = {q:s.q.q, a:s.q.a};
      s.players.forEach(p => { if (!p.emoji) p.emoji = freeEmojis()[0]; });
      if (s.phase === 'round' && !s.paused) { s.paused = true; s.left = Math.max(0, (s.endsAt - now()) / 1000) || 30; }
    },
  };
}
module.exports = { createGame, CHAIN, MAX_BANK, EMOJIS, ROSTER, VOICE_WINDOW_MS };
