'use strict';

// Телефон и сервер используют один список. Ключ — имя на экране и в сохранении.
const PlayerNames = (() => {
  const variants = {
    Маша: [
      'Мария Марья Марийка Маруся Маруська Марусенька Маруня Маня Манечка Манюня Манюша Муся',
      'Маш Машка Машенька Машечка Машуля Машуня Машуся Машутка Машулька Машунька Машок Машуль Машунь Марусь',
      'Masha Maria Mariya Marija Marya Marusya Marusia Manya Mashka Mashenka Mashulya Mashunya Mashutka'
    ],
    Яна: [
      'Янка Яночка Янечка Янчик Януля Янулька Януся Янусь Януська Янусик Януша Янюша Янушка Яня Януль Януня Яник Янусечка',
      'Yana Iana Jana Yanka Ianka Yanochka Yanchik Yanulya Yanusya Yanusha'
    ],
    Лиза: [
      'Елизавета Елисавета Лизавета Лизаветка Лизонька Лизочка Лиз Лизка Лизок Лизуня Лизуля Лизушка Лизуха Лиззи Лизон Лизунька Лизун Лизуша',
      'Liza Lisa Elizaveta Yelizaveta Elisaveta Elizavetta Elizabeth Lizaveta Liz Lizzy Lizka Lizochka Lizonka Lizulya'
    ],
    Степа: [
      'Степан Стёп Стёпка Стёпочка Стёпушка Стёпчик Стёпик Степашка Степаша Степашенька Степанчик Степанушка Степаня Степанка Стёпыч',
      'Stepa Styopa Stiopa Stepan Stepka Styopka Stiopka Stepasha Stepashka Stepanchik'
    ],
    Андрей: [
      'Андрейка Андрейчик Андрюша Андрюшка Андрюха Андрюх Андрюш Андрюшенька Андрюня Андрюся Андрюшечка Андрик Андрюля Дрюша Дрюня Дрюха Дрон',
      'Andrey Andrei Andrej Andry Andrew Andreyka Andryusha Andriusha Andryushka Andryuha Andryukha Andriuha'
    ],
    Данил: [
      'Данила Даниил Данилка Данилочка Данилушка Данилыч Даня Дань Данечка Даничка Данька Данчик Данюша Данюшка Данюха Данёк Данюля Данюся Данюня Даниэль Дан Дэн',
      'Danil Daniil Danila Danilka Daniel Daniyel Dania Danya Danichka Danechka Danka Danchik Danyusha Danyok Dan'
    ],
    Валя: [
      'Валентина Валентин Валентинка Валентинчик Валь Валька Валечка Валенька Валюшка Валюша Валюшенька Валюха Валюня Валюся Валюля Валик Валёк Вальчик Валюнька Валюш',
      'Valya Valia Valja Valentina Valentin Valentyna Valentinka Valka Valechka Valyusha Valiusha Valyushka Valyukha Valyuna Valik Valek Valyok'
    ]
  };
  const key = text => text.trim().normalize('NFC').toLowerCase().replace(/ё/g, 'е');
  const names = new Map();
  for (const [name, groups] of Object.entries(variants)) {
    for (const alias of [name, ...groups.join(' ').match(/\S+/g)]) names.set(key(alias), name);
  }
  return {
    roster: Object.keys(variants),
    resolve: text => typeof text === 'string' ? names.get(key(text)) : undefined
  };
})();

if (typeof module !== 'undefined') module.exports = PlayerNames;
