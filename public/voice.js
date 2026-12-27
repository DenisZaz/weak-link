// Разбор фраз для голосовых команд. Работает и в браузере, и в Node (для тестов).
(function (root) {
  'use strict';
  const BANK = ['банк', 'банка', 'банку', 'банки', 'bank'];
  // Слова, которые не считаются началом вопроса: связки игрока и обычные слова ведущего
  // между сменой хода и вопросом («Верно, следующий вопрос, Костя»)
  const NEUTRAL = ['ну', 'так', 'вот', 'давай', 'я', 'все', 'да', 'ладно', 'конечно', 'пожалуйста', 'тогда',
    'беру', 'кладу', 'верно', 'правильно', 'неверно', 'вопрос', 'следующий', 'внимание', 'ваш', 'ход',
    'дальше', 'итак', 'готовы', 'готов', 'ээ', 'эм', 'мм', 'гм'];
  const MAX_FOREIGN = 5;      // сколько посторонних слов допускается до «банк»; больше значит вопрос уже идёт
  const REQUIRE_NAME = false; // «банк» засчитывается, только если ведущий назвал игрока (поставьте false, чтобы не требовать)

  function tokens(text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  }
  // слово совпадает с именем игрока: «Костя», «Косте», «Костю» (короткие имена тоже со словоформами)
  function isName(word, name) {
    const n = tokens(name)[0] || '';
    if (!n) return false;
    if (word === n) return true;
    if (n.length <= 3) {
      const stem = n.slice(0, -1);
      if (!word.startsWith(stem)) return false;
      return word.length <= n.length + 2;   // «аня» → «ане», «аню», «ани», но не «анализ»
    }
    return word.startsWith(n.slice(0, -1));
  }
  const hasBank = text => tokens(text).some(w => BANK.includes(w));

  // Разбор слов, сказанных с момента смены хода (по порядку).
  // fire: можно банковать. closed: вопрос уже начался, в этом окне банк больше не принимаем.
  function analyze(input, name) {
    const t = Array.isArray(input) ? input : tokens(input);
    let foreign = 0, named = false, prevForeign = false;
    for (const w of t) {
      if (BANK.includes(w)) {
        // «банк» посреди фразы («какой банк…») это уже вопрос, а не заявка игрока
        if (prevForeign) return { fire: false, closed: true, named, foreign };
        return { fire: named || !REQUIRE_NAME, closed: false, named, foreign };
      }
      prevForeign = false;
      if (isName(w, name)) { named = true; continue; }
      if (NEUTRAL.includes(w)) continue;
      prevForeign = true;
      if (++foreign > MAX_FOREIGN) return { fire: false, closed: true, named, foreign };
    }
    return { fire: false, closed: false, named, foreign };
  }
  const bankBeforeQuestion = (input, name) => analyze(input, name).fire;

  function verdict(text) {
    const phrase = tokens(text).join(' ');
    if (['верно', 'правильно', 'да'].includes(phrase)) return true;
    if (['неверно', 'неправильно', 'нет', 'не верно', 'не правильно'].includes(phrase)) return false;
    return null;
  }

  const api = { verdict, tokens, hasBank, analyze, bankBeforeQuestion };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Voice = api;
})(typeof window !== 'undefined' ? window : globalThis);