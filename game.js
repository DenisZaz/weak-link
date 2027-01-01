'use strict';
// Правила игры. Настройки можно менять прямо здесь.
const CHAIN = [1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000];
const MAX_BANK = CHAIN[CHAIN.length - 1];   // набрали столько в банк раунда: раунд заканчивается сам
const FIRST_ROUND_SEC = 150;   // длительность первого раунда
const STEP_SEC = 10;           // каждый следующий короче на столько
const MIN_SEC = 90;
const DUEL_PAIRS = 5;
const VOICE_WINDOW_MS = 8000;  // оставлено для совместимости экспорта; в voiceBank больше не используется
const { roster: ROSTER, resolve: playerName } = require('./public/names');
const EMOJIS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐵', '🐧', '🦄', '🐙', '🦖', '🐶', '🐱', '🐰', '🐨',
  '🦉', '🐝', '🐢', '🐳', '🦔', '🐷', '🐻', '🦈', '🎅', '🤖', '👽', '🐺', '🦆', '🐮'];

const timeLabel = seconds => Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2, '0');
const RULES = [
  { title: 'Игра за общий приз', rows: [
    ['Общий банк', 'Вы вместе копите приз. После каждого обычного раунда один игрок выбывает. Вдвоём вы сразу играете в финале.'],
    ['По кругу', 'Начинает игрок на первом месте. Отвечайте по очереди, без подсказок.'],
    ['Следующий раунд', 'Начинает лучший из оставшихся. Выше тот, у кого больше верных ответов, меньше ошибок, больше вклад в банк.']
  ] },
  { title: 'Когда сказать «Банк»?', rows: [
    ['Верный ответ', 'Общая цепочка растёт на одну ступень. Чем длиннее серия, тем больше можно забрать.'],
    ['«Банк!»', 'Скажите это после своего имени, до вопроса. Сумма уйдёт в банк, цепочка начнётся заново.'],
    ['Ошибка', 'Вся цепочка сгорает. Деньги, которые вы уже положили в банк, остаются.']
  ] },
  { title: 'Сколько успеете собрать?', rows: [
    ['Таймер', `Первый обычный раунд длится ${timeLabel(FIRST_ROUND_SEC)}. Каждый следующий до финала короче на ${STEP_SEC} секунд.`],
    [MAX_BANK.toLocaleString('ru-RU'), `Это максимум за раунд. При ${CHAIN.length} верных ответах подряд банк заполнится автоматически.`],
    ['Конец раунда', 'Время вышло или банк полон? Банк раунда идёт в приз. Остаток цепочки сгорает.']
  ] },
  { title: 'Кто покинет игру?', rows: [
    ['Тайный выбор', 'Выберите соперника на телефоне. Голосовать за себя и менять выбор после подтверждения нельзя.'],
    ['Вскрытие', 'Ведущий по очереди покажет на ТВ, кто за кого голосовал. Затем откроется статистика.'],
    ['Исключение', 'Выбывает игрок с наибольшим числом голосов против него. При ничьей решает сильнейший в раунде.']
  ] },
  { title: 'Финал и дуэль', rows: [
    ['Банк ×3', `Двое финалистов за ${timeLabel(MIN_SEC)} пополняют банк. Утроим сумму этого раунда и добавим к призу.`],
    ['Дуэль', `Сильнейший в финале выбирает, кто начнёт. Отвечайте по очереди, до ${DUEL_PAIRS} вопросов каждому.`],
    ['Весь приз', 'Выигрывает тот, у кого больше верных ответов. При ничьей играем по паре вопросов до первой разницы.']
  ] }
];

// Реплики для ведущего перед исключениями. Парные фразы идут подряд.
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
    'Кто принял общий банк за благотворительный фонд?',
    'Чей мяч прилетел в свои же ворота?',
    'Кому вы покажете красную карточку?'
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
  ],
  [
    'Кто уже придумал, на что потратит выигрыш?',
    'А кому придётся отменить заказ?',
    'Кто дошёл до самого финала и остановился у двери?',
    'Кто из троих сейчас узнает, что третий лишний?'
  ]
];

function createGame(initial, now = () => Date.now()) {
  let questions = initial;
  let s;
  let history = [];            // для кнопки «Отменить»

  function blank(players) {
    return { version: 3, seen: [], rulePage: null,
      phase: 'lobby', players, round: 0, total: 0, chain: 0, bank: 0, turn: null,
      seatOrder: players.map(p=>p.id),
      ballot: null,
      q: null, endsAt: 0, left: 0, paused: false, stronger: null, weaker: null,
      isFinal: false, duel: null, winner: null, last: null, via: null, out: null,
      reason: null, leftover: 0, turnSeq: 0, turnAt: 0, voiceSeq: -1, voiceN: 0, voicePhrase: '' };
  }
  function reset(keepPlayers) {
    const seats = keepPlayers && s ? s.seatOrder.slice() : [];
    const seen = keepPlayers && s ? s.seen.slice() : [];
    s = blank(keepPlayers && s ? s.players.map(p => fresh(p.id, p.name, p.emoji)) : []);
    s.seatOrder = seats;
    s.seen = seen;
    history = [];
  }
  function fresh(id, name, emoji) {
    return { id, name, emoji, active: true, right: 0, wrong: 0, banked: 0,
      totalRight: 0, totalWrong: 0, totalBanked: 0 };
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
  const byId = id => s.players.find(p => p.id === id);
  const need = (cond, msg) => { if (!cond) throw new Error(msg); };
  const freeEmojis = () => EMOJIS.filter(e => !s.players.some(p => p.emoji === e));

  function addPlayer(id, name, emoji) {
    name = playerName(name);
    need(name, 'Имя не найдено. Проверьте написание.');
    need(s.phase === 'lobby', 'Игра уже идёт');
    need(!s.players.some(p => p.name === name), 'Такое имя уже есть');
    need(s.players.length < ROSTER.length, 'Все участники уже в игре');
    if (!EMOJIS.includes(emoji)) emoji = null;
    need(!emoji || !s.players.some(p => p.emoji === emoji), 'Этот смайлик уже занят');
    if (!emoji) { const free = freeEmojis(); emoji = free[Math.floor(Math.random() * free.length)]; }
    s.players.push(fresh(id, name, emoji));
    s.seatOrder.push(id);
  }

  function ranking() {
    // При полном равенстве сохраняем порядок рассадки.
    return s.seatOrder.map(byId).filter(p => p.active).sort((a, b) =>
      b.right - a.right || a.wrong - b.wrong || b.banked - a.banked);
  }

  function newTurn() { s.turnSeq++; s.turnAt = now(); }

  const duration = () => s.isFinal ? MIN_SEC : Math.max(MIN_SEC, FIRST_ROUND_SEC - STEP_SEC * (s.round - 1));
  function prepareRound() {
    s.round++;
    s.isFinal = active().length === 2;
    s.chain = 0; s.bank = 0; s.ballot = null;
    s.stronger = null; s.weaker = null; s.q = null; s.last = null; s.via = null; s.out = null;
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
    s.chain = 0;
    s.total += s.bank;
    s.phase = 'roundEnd'; s.reason = reason || 'time';
    s.paused = false; s.q = null; s.left = 0;
    const r = ranking();
    s.stronger = r[0].id; s.weaker = r[r.length - 1].id;
    if (s.reason !== 'max') history = [];   // после максимума ещё можно отменить последнее действие
  }

  function addToBank(p, sum) {
    const add = Math.min(sum, MAX_BANK - s.bank);
    s.bank += add; p.banked += add; p.totalBanked += add;
    if (s.bank >= MAX_BANK) endRound('max');
  }

  function doBank(via) {
    const sum = CHAIN[s.chain - 1];
    s.chain = 0; s.last = 'bank'; s.via = via;
    addToBank(byId(s.turn), sum);
  }

  // Участник определяется сервером. В обычном голосовании и при ничьей
  // принимаем только решения текущего раунда, каждое ровно один раз.
  function vote(pid, { round, id, type }) {
    need(round === s.round, 'Раунд уже сменился');
    need(byId(pid)?.active, 'Голосуют только участники раунда');
    need(id !== pid && byId(id)?.active, 'Выберите одного из оставшихся соперников');
    const b = s.ballot;
    if (type === 'decide') {
      need(s.phase === 'tieBreak' && pid === s.stronger, 'Решает сильнейший игрок раунда');
      need(b.tied.includes(id), 'Выберите одного из игроков с равным числом голосов');
      b.choice = id;
      s.phase = 'results';
      return;
    }
    need(type === 'vote' && s.phase === 'voting', 'Голосование закрыто');
    need(!Object.hasOwn(b.votes, pid), 'Ваш голос уже принят');
    b.votes[pid] = id;
  }

  function publicBallot() {
    const b = s.ballot;
    if (!b) return null;
    // Порядок отправки и закрытые бюллетени не попадают даже на пульт.
    return {
      order: b.order,
      cast: b.order.filter(id => Object.hasOwn(b.votes, id)),
      revealed: b.order.slice(0, b.shown).map(from => ({from, to:b.votes[from]})),
      tied: b.tied, choice: b.choice
    };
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

  const enoughPlayers = () => s.players.length >= 2;
  function requireLobby() {
    need(s.phase === 'lobby', 'Игра уже началась');
    need(enoughPlayers(), 'Для старта нужны хотя бы два игрока');
  }

  const host = {
    addPlayer(a) { addPlayer(a.id, a.name, a.emoji); },
    removePlayer(a) {
      need(s.phase === 'lobby', 'Удалять можно только до начала');
      s.players = s.players.filter(p => p.id !== a.id);
      s.seatOrder = s.seatOrder.filter(id=>id!==a.id);
    },
    moveSeat(a) {
      requireLobby();
      const from=s.seatOrder.indexOf(a.id);
      need(from>=0 && Number.isInteger(a.to) && a.to>=0 && a.to<s.seatOrder.length, 'Неверное место');
      s.seatOrder.splice(from,1);
      s.seatOrder.splice(a.to,0,a.id);
    },
    start() {
      requireLobby();
      need(s.rulePage === null, 'Сначала закройте правила');
      s.round = 0; prepareRound();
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
      need(s.chain > 0, 'Цепочка пока пуста');
      snapshot(); doBank('button');
    },
    // «банк», сказанный вслух: принимается, пока ведущий не начал читать вопрос.
    // Окно закрывает клиент через Voice.analyze (closed: true) — по словам, а не по секундомеру.
    voiceBank(a) {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      need(a.seq === s.turnSeq, 'Ход уже сменился');
      need(s.voiceSeq !== s.turnSeq, 'На этом ходу уже банковали');
      need(s.chain > 0, 'Цепочка пока пуста');
      snapshot(); s.voiceSeq = s.turnSeq; s.voiceN++; s.voicePhrase = String(a.phrase || '').slice(0, 80); doBank('voice');
    },
    voiceAnswer(a) {
      need(a.seq === s.turnSeq, 'Ход уже сменился');
      const ok = require('./public/voice').verdict(a.phrase);
      need(ok !== null, 'Неизвестная оценка');
      if (s.phase === 'duel') host.duelAnswer({ ok });
      else host.answer({ ok });
    },
    skip({seq}) {
      need((s.phase === 'round' || s.phase === 'duel') && s.q, 'Нет вопроса для пропуска');
      need(seq === s.turnSeq, 'Вопрос уже сменился');
      need(questions.some(x => x.q !== s.q.q), 'В банке нет другого вопроса');
      if (s.phase === 'round') snapshot();
      // Тот же игрок и таймер. Запоздалые голосовые команды и звук относятся к старому вопросу.
      newTurn();
      nextQuestion();
    },
    answer(a) {
      need(s.phase === 'round' && !s.paused, 'Нет активного раунда');
      snapshot();
      const p = byId(s.turn);
      if (a.ok) {
        p.right++; p.totalRight++; s.chain++; s.last = 'right'; s.via = null;
        if (s.chain === CHAIN.length) {     // дошли до вершины цепочки: банк сам, раунд окончен
          s.chain = 0; addToBank(p, CHAIN[CHAIN.length - 1]); return;
        }
      } else { p.wrong++; p.totalWrong++; s.chain = 0; s.last = 'wrong'; s.via = null; }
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
    openVoting() {
      need(s.phase === 'roundEnd', 'Сначала доиграйте раунд');
      history = [];
      if (s.isFinal) {
        const [a, b] = active();
        s.duel = { a: a.id, b: b.id, marks: { [a.id]: [], [b.id]: [] }, turn: null };
        s.phase = 'duelPick';
        return;
      }
      const order = s.seatOrder.filter(id => byId(id).active);
      s.ballot = { order, votes: {}, shown: 0, tied: [], choice: null };
      s.phase = 'voting';
    },
    revealVote({index}) {
      need(['voting','reveal'].includes(s.phase), 'Голосование не идёт');
      const b = s.ballot;
      need(b.order.every(id => Object.hasOwn(b.votes, id)), 'Ещё не все проголосовали');
      need(index === b.shown && index < b.order.length, 'Голос уже открыт');
      b.shown++;
      s.phase = 'reveal';
    },
    showResults() {
      const b = s.ballot;
      need(s.phase === 'reveal' && b.shown === b.order.length, 'Сначала откройте все голоса');
      const counts = new Map(b.order.map(id => [id, 0]));
      for (const id of Object.values(b.votes)) counts.set(id, counts.get(id) + 1);
      const max = Math.max(...counts.values());
      const leaders = b.order.filter(id => counts.get(id) === max);
      if (leaders.length === 1) {
        b.choice = leaders[0];
        s.phase = 'results';
      } else {
        b.tied = leaders;
        s.phase = 'tieBreak';
      }
    },
    eliminate() {
      need(s.phase === 'results' && s.ballot.choice, 'Сначала определите, кто выбывает');
      s.out = s.ballot.choice;
      byId(s.out).active = false;
      s.phase = 'out';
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
    host, addPlayer, tick, vote,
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
      const open = ['tieBreak', 'results', 'out', 'duelPick', 'duel', 'winner'].includes(s.phase)
        || (s.phase === 'roundEnd' && s.isFinal);
      const out = {
        phase: s.phase, round: s.round, total: s.total, bank: s.bank, chain: s.chain,
        roster: ROSTER, ballot: publicBallot(),
        canStart: s.phase === 'lobby' && enoughPlayers() && s.rulePage === null,
        CHAIN, MAX: MAX_BANK, turn: s.turn, turnSeq: s.turnSeq, isFinal: s.isFinal,
        seatOrder: s.seatOrder.slice(),
        nextTurn: s.phase==='round' || s.phase==='ready' ? nextSeat() : null,
        durationMs: duration() * 1000,
        paused: s.paused, last: s.last, via: s.via, reason: s.reason, voiceN: s.voiceN, voicePhrase: s.voicePhrase,
        emojis: EMOJIS, qCount: questions.length,
        leftMs: s.phase === 'round' && !s.paused ? Math.max(0, s.endsAt - now()) : s.left * 1000,
        players: s.players.map(p => ({ id: p.id, name: p.name, emoji: p.emoji, active: p.active,
          ...(open ? {
            right: p.right, wrong: p.wrong, banked: p.banked,
            totalRight: p.totalRight, totalWrong: p.totalWrong, totalBanked: p.totalBanked } : {}) })),
        duel: s.duel, winner: s.winner, out: s.out,
        stronger: open ? s.stronger : null, weaker: open ? s.weaker : null,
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
      history = [];
      if (d.s.version !== 3) {
        // У старой партии две независимые цепочки. Переносим только участников и рассадку.
        s = blank(d.s.players.filter(p => ROSTER.includes(p.name)).map(p => fresh(p.id, p.name, p.emoji)));
        s.seatOrder = d.s.seatOrder;
      } else {
        s = Object.assign(blank([]), d.s);
      }
      if (!Array.isArray(s.seatOrder) || s.seatOrder.length!==s.players.length ||
          new Set(s.seatOrder).size!==s.players.length || !s.seatOrder.every(byId)) {
        s.seatOrder=s.players.map(p=>p.id);
      }
      for (const key of ['topic', 'options', 'played', 'votes', 'draw']) delete s[key];
      if (s.q) s.q = {q:s.q.q, a:s.q.a};
      s.players.forEach(p => { if (!p.emoji) p.emoji = freeEmojis()[0]; });
      if (s.phase === 'round' && !s.paused) { s.paused = true; s.left = Math.max(0, (s.endsAt - now()) / 1000) || 30; }
    },
  };
}
module.exports = { createGame, CHAIN, MAX_BANK, EMOJIS, ROSTER, VOICE_WINDOW_MS };
