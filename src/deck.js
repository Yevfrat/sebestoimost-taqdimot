/* Листание, шаги и интерактив */
const Deck = (() => {
  'use strict';

  const $ = (q, root = document) => root.querySelector(q);
  const $$ = (q, root = document) => Array.from(root.querySelectorAll(q));
  const stage = $('#stage');
  const slides = $$('.slide');
  const SECTIONS = ['Управленческий учёт', 'Колонна I · Затраты и их классификация', 'Колонна II · Организация учёта', 'Колонна III · Материальные затраты',
    'Колонна IV · Трудовые затраты', 'Колонна V · Накладные расходы', 'Колонна VI · Методы калькулирования', 'Вершина храма'];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

  let index = 0;
  let step = 0;

  const num = (v, digits = 0) => {
    const [a, b] = v.toFixed(digits).split('.');
    return a.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (b ? ',' + b : '');
  };

  /* ================= особые слайды ================= */
  const controllers = new Map();
  const slideWith = sel => slides.find(s => s.querySelector(sel));

  /* Игра «прямые / косвенные» */
  (() => {
    const slide = slideWith('#chips');
    const chips = $$('.chip', slide);
    const placed = [];
    const items = new Map();
    function place(chip) {
      if (placed.includes(chip)) return;
      placed.push(chip);
      chip.style.visibility = 'hidden';
      const li = document.createElement('li');
      li.textContent = chip.textContent;
      $(`[data-list="${chip.dataset.bin}"]`, slide).appendChild(li);
      items.set(chip, li);
    }
    function remove() {
      const chip = placed.pop();
      chip.style.visibility = '';
      items.get(chip).remove();
    }
    chips.forEach(c => c.addEventListener('click', () => place(c)));
    controllers.set(slide, {
      enter(back) {
        while (placed.length) remove();
        if (back) chips.forEach(place);
      },
      next() {
        const rest = chips.find(c => !placed.includes(c));
        if (!rest) return false;
        place(rest);
        return true;
      },
      prev() {
        if (!placed.length) return false;
        remove();
        return true;
      }
    });
  })();

  /* Переменные и постоянные */
  (() => {
    const slide = slideWith('#q');
    const input = $('#q');
    const FIX = 1200, VAR = 52.4;
    const W = 760, H = 270, L = 78, R = 735, T = 30, B = 232;
    const X = q => L + (q / 200) * (R - L);
    let value = 100, goal = 100, anim = 0;

    function axes(maxY, ticks, title) {
      const Y = v => B - (v / maxY) * (B - T);
      let s = '';
      ticks.forEach(v => { s += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eadcc0"/><text x="${L - 10}" y="${Y(v) + 6}" text-anchor="end">${num(v)}</text>`; });
      [20, 50, 100, 150, 200].forEach(q => { s += `<text x="${X(q)}" y="${B + 24}" text-anchor="middle">${q}</text>`; });
      s += `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="#b9a474" stroke-width="2"/><text class="lbl" x="${L}" y="18" style="fill:#173a5e">${title}</text><text x="${R}" y="18" text-anchor="end">по горизонтали — амфор в месяц</text>`;
      return { s, Y };
    }
    function draw(q) {
      const total = FIX + VAR * q;
      const unit = total / q;
      const a = axes(12000, [0, 4000, 8000, 12000], 'Всего затрат за месяц, др.');
      $('#chart-total').innerHTML = a.s +
        `<line x1="${X(0)}" y1="${a.Y(FIX)}" x2="${X(200)}" y2="${a.Y(FIX)}" stroke="#1d5f93" stroke-width="4" stroke-dasharray="10 8"/>` +
        `<line x1="${X(0)}" y1="${a.Y(FIX)}" x2="${X(200)}" y2="${a.Y(FIX + VAR * 200)}" stroke="#b4512d" stroke-width="5"/>` +
        `<text class="lbl" x="${X(200) - 6}" y="${a.Y(FIX) - 10}" text-anchor="end" style="fill:#1d5f93">постоянные 1 200</text>` +
        `<text class="lbl" x="${X(150)}" y="${a.Y(FIX + VAR * 150) - 14}" text-anchor="end" style="fill:#b4512d">все затраты</text>` +
        `<line x1="${X(q)}" y1="${B}" x2="${X(q)}" y2="${a.Y(total)}" stroke="#b28a2c" stroke-width="2"/><circle cx="${X(q)}" cy="${a.Y(total)}" r="10" fill="#b4512d" stroke="#fff" stroke-width="3"/>`;
      const b = axes(120, [0, 40, 80, 120], 'Затраты на 1 амфору, др.');
      let path = '';
      for (let i = 20; i <= 200; i += 3) path += (path ? 'L' : 'M') + X(i).toFixed(1) + ' ' + b.Y(VAR + FIX / i).toFixed(1);
      path += 'L' + X(200) + ' ' + b.Y(VAR + FIX / 200);
      $('#chart-unit').innerHTML = b.s +
        `<line x1="${X(0)}" y1="${b.Y(VAR)}" x2="${X(200)}" y2="${b.Y(VAR)}" stroke="#55742f" stroke-width="4" stroke-dasharray="10 8"/>` +
        `<text class="lbl" x="${X(200) - 6}" y="${b.Y(VAR) + 28}" text-anchor="end" style="fill:#55742f">переменные 52,40 — не меняются</text>` +
        `<path d="${path}" fill="none" stroke="#b4512d" stroke-width="5"/>` +
        `<line x1="${X(q)}" y1="${B}" x2="${X(q)}" y2="${b.Y(unit)}" stroke="#b28a2c" stroke-width="2"/><circle cx="${X(q)}" cy="${b.Y(unit)}" r="10" fill="#b4512d" stroke="#fff" stroke-width="3"/>` +
        `<text class="lbl" x="${X(q) + 14}" y="${b.Y(unit) - 10}" style="fill:#b4512d">${num(unit, 2)}</text>`;
      $('#q-val').textContent = Math.round(q);
      $('#q-total').textContent = num(FIX + VAR * Math.round(q));
      $('#q-unit').textContent = num((FIX + VAR * Math.round(q)) / Math.round(q), 2);
      input.value = q;
    }
    function tween(to) {
      goal = to;
      cancelAnimationFrame(anim);
      const from = value, start = performance.now();
      const tick = now => {
        const k = Math.min(1, (now - start) / 900);
        value = from + (goal - from) * (1 - Math.pow(1 - k, 3));
        draw(value);
        if (k < 1) anim = requestAnimationFrame(tick);
      };
      anim = requestAnimationFrame(tick);
    }
    input.addEventListener('input', () => { cancelAnimationFrame(anim); value = goal = +input.value; draw(value); });
    input.addEventListener('change', () => input.blur());
    draw(100);
    const AT = [100, 50, 200];
    controllers.set(slide, { steps: 2, step(n, instant) { if (instant) { value = goal = AT[n]; draw(value); } else tween(AT[n]); } });
  })();

  /* Путь по счетам */
  (() => {
    const slide = slideWith('svg.flow');
    const groups = $$('[data-flow]', slide);
    const text = [
      'Нажмите <b>→</b> и проследите за затратами: от склада до финансового результата.',
      '<em>Шаг 1</em>Прямые затраты идут сразу в основное производство: <span class="acc">Дт 2010</span> <span class="acc t">Кт 1010, 6710, 6520</span>',
      '<em>Шаг 2</em>Вспомогательные и общие затраты собирают отдельно: <span class="acc">Дт 2310, 2510</span> <span class="acc t">Кт 1010, 6710, 6520, 0230</span>',
      '<em>Шаг 3</em>Затем их передают в основное производство: <span class="acc">Дт 2010</span> <span class="acc t">Кт 2310, 2510</span>',
      '<em>Шаг 4</em>Амфоры готовы — отправляем на склад: <span class="acc">Дт 2810</span> <span class="acc t">Кт 2010</span>',
      '<em>Шаг 5</em>Амфоры проданы — списываем их себестоимость: <span class="acc">Дт 9110</span> <span class="acc t">Кт 2810</span>',
      '<em>Шаг 6</em>Конец периода: <span class="acc">Дт 9910</span> <span class="acc t">Кт 9110, 9410, 9420, 9430</span> — расходы периода не заходят в амфору.'
    ];
    controllers.set(slide, {
      steps: 6,
      step(n) {
        groups.forEach(g => g.classList.toggle('shown', +g.dataset.flow <= n));
        $('#flow-text', slide).innerHTML = text[n];
      }
    });
  })();

  /* ФИФО и средневзвешенная */
  (() => {
    const slide = slides.find(s => s.dataset.scene === 'clay');
    const modes = ['start', 'fifo', 'avg'];
    const result = {
      start: '<h3>Склад</h3><p>400 кг на 1 200 др. Как оценить 250 кг, отпущенные в работу?</p>',
      fifo: '<h3 class="terra">ФИФО: сначала старые партии</h3><p>Расход: 100 × 2 + 150 × 3 = <b>650 др.</b><br>Остаток: 50 × 3 + 100 × 4 = <b>550 др.</b></p>',
      avg: '<h3 class="aegean">Средневзвешенная цена</h3><p>1 200 ÷ 400 = <b>3 др./кг</b><br>Расход: 250 × 3 = <b>750 др.</b> Остаток: <b>450 др.</b></p><p style="margin-top:6px; color:var(--muted); font-size:18px">Цены растут → при ФИФО расход меньше, прибыль больше.</p>'
    };
    function set(mode) {
      $$('[data-clay]', slide).forEach(b => b.classList.toggle('on', b.dataset.clay === mode));
      $('#clay-result', slide).innerHTML = result[mode];
      if (slide.classList.contains('active')) Scenes.call('setMode', mode);
    }
    $$('[data-clay]', slide).forEach(b => b.addEventListener('click', () => { step = modes.indexOf(b.dataset.clay); set(b.dataset.clay); }));
    controllers.set(slide, { steps: 2, step(n) { set(modes[n]); } });
  })();

  /* Клепсидра */
  (() => {
    const slide = slides.find(s => s.dataset.scene === 'clepsydra');
    const order = ['wage', 'hours', 'mat'];
    const data = {
      wage: { share: .5, a: 12, c: 6, ca: 64.4, cc: 27.2, text: '<b>База — зарплата:</b> 2 000 и 2 000. Делим поровну: 50% на 50%.' },
      hours: { share: .75, a: 18, c: 3, ca: 70.4, cc: 24.2, text: '<b>База — часы круга:</b> 300 и 100. Большая амфора дольше занимает круг: 75% на 25%.' },
      mat: { share: .6, a: 14.4, c: 4.8, ca: 66.8, cc: 26, text: '<b>База — прямые материалы:</b> 3 000 и 2 000. Делим 60% на 40%.' }
    };
    function set(base) {
      const d = data[base];
      $$('[data-base]', slide).forEach(b => b.classList.toggle('on', b.dataset.base === base));
      $('#ovh-a', slide).textContent = num(d.a, 2);
      $('#ovh-c', slide).textContent = num(d.c, 2);
      $('#cost-a', slide).textContent = num(d.ca, 2);
      $('#cost-c', slide).textContent = num(d.cc, 2);
      $('#base-text', slide).innerHTML = d.text;
      if (slide.classList.contains('active')) Scenes.call('setShare', d.share);
    }
    $$('[data-base]', slide).forEach(b => b.addEventListener('click', () => { step = order.indexOf(b.dataset.base); set(b.dataset.base); }));
    controllers.set(slide, { steps: 2, step(n) { set(order[n]); } });
  })();

  /* Стадии */
  controllers.set(slides.find(s => s.dataset.scene === 'stages'), { steps: 3 });

  /* Кольцевая диаграмма накладных */
  (() => {
    const slide = slideWith('#donut');
    const svg = $('#donut');
    const parts = [[600, '#b4512d'], [560, '#1d5f93'], [500, '#b28a2c'], [500, '#55742f'], [240, '#8a6a9e']];
    const C = 2 * Math.PI * 105;
    let offset = 0;
    svg.innerHTML = parts.map(([v, color]) => {
      const len = v / 2400 * C;
      const s = `<circle cx="135" cy="135" r="105" stroke="${color}" stroke-dasharray="0 ${C}" stroke-dashoffset="${-offset}" data-len="${len}"/>`;
      offset += len;
      return s;
    }).join('') + '<text x="135" y="133" text-anchor="middle" transform="rotate(90 135 135)" style="font:700 36px Georgia; fill:#173a5e">2 400</text><text x="135" y="162" text-anchor="middle" transform="rotate(90 135 135)" style="font:18px Segoe UI, Arial; fill:#5d6775">драхм в месяц</text>';
    const extra = controllers.get(slide) || {};
    extra.enter = () => {
      const circles = $$('circle', svg);
      circles.forEach(c => c.setAttribute('stroke-dasharray', `0 ${C}`));
      setTimeout(() => circles.forEach(c => c.setAttribute('stroke-dasharray', `${+c.dataset.len - 2} ${C}`)), 250);
    };
    controllers.set(slide, extra);
  })();

  /* Склад амфор на слайде про директ-костинг */
  $('#stock-row').innerHTML = Array.from({ length: 20 }, () =>
    '<span style="display:inline-flex;flex-direction:column;align-items:center;width:26px"><svg width="26" height="39" viewBox="0 0 60 90"><use href="#amph"/></svg><b style="font-size:13px;color:#b4512d">12</b></span>').join('');

  /* ================= лавровые венки ================= */
  function laurel(cx, cy, r, n, lit, extraClass = '') {
    let s = '';
    for (let side = -1; side <= 1; side += 2) {
      let d = '';
      for (let i = 0; i <= 20; i++) {
        const a = Math.PI / 2 + side * (.16 + i / 20 * 2.45);
        d += (i ? 'L' : 'M') + (cx + Math.cos(a) * r).toFixed(1) + ' ' + (cy + Math.sin(a) * r).toFixed(1);
      }
      s += `<path d="${d}" fill="none" stroke="#8a6a2a" stroke-width="4" stroke-linecap="round"/>`;
      for (let i = 0; i < n; i++) {
        const t = (i + .6) / n;
        const a = Math.PI / 2 + side * (.16 + t * 2.45);
        const on = i < lit;
        const size = r * .12 * (1 - t * .3);
        [-1, 1].forEach(out => {
          const x = cx + Math.cos(a) * (r + out * size * .9), y = cy + Math.sin(a) * (r + out * size * .9);
          const rot = a * 180 / Math.PI + (side > 0 ? 90 : -90) - out * side * 28;
          s += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)})"><ellipse class="${extraClass}" style="--i:${i}" rx="${(size * 1.25).toFixed(1)}" ry="${(size * .48).toFixed(1)}" fill="${on ? '#6f8d45' : '#e6dabd'}" stroke="${on ? '#55742f' : '#d3c39a'}"/></g>`;
        });
      }
    }
    return s;
  }
  $('#thanks-wreath').innerHTML = laurel(320, 250, 232, 14, 14);

  /* ================= викторина ================= */
  (() => {
    const slide = slideWith('#quiz-q');
    const Q = [
      { q: 'Амфор сделали вдвое больше, а аренда мастерской не изменилась. Какие это затраты?', a: ['Переменные', 'Постоянные', 'Прямые'], c: 1, why: 'Постоянные затраты не зависят от объёма выпуска.' },
      { q: 'Куда относят жалованье писца-бухгалтера?', a: ['В себестоимость амфоры (2010)', 'В расходы периода (9420)', 'Во вспомогательное производство (2310)'], c: 1, why: 'Административные расходы — это расходы периода, в амфору они не входят.' },
      { q: 'Глину сначала купили по 2 драхмы, потом по 4. По ФИФО в работу первой уйдёт глина по…', a: ['2 драхмы', '3 драхмы', '4 драхмы'], c: 0, why: 'ФИФО: первым поступил — первым выбыл.' },
      { q: 'Социальный налог 12% — это…', a: ['удержание из зарплаты гончара', 'расход мастерской сверх зарплаты', 'часть стоимости материалов'], c: 1, why: 'Из зарплаты удерживают НДФЛ, а социальный налог платит работодатель.' },
      { q: 'Что изменится, если выбрать другую базу распределения накладных?', a: ['Общая сумма накладных', 'Себестоимость каждого изделия', 'Цена глины'], c: 1, why: 'Сумма накладных та же, но делится между изделиями по-другому.' },
      { q: 'Рынок готов платить 80 драхм, а мы хотим прибыль 20. Целевая себестоимость равна…', a: ['100 драхм', '80 драхм', '60 драхм'], c: 2, why: 'Цена рынка − желаемая прибыль = 80 − 20 = 60.' }
    ];
    const chosen = Q.map(() => null);
    let i = 0;
    const score = () => chosen.filter((c, j) => c === Q[j].c).length;

    function draw() {
      const item = Q[i];
      const done = chosen[i] !== null;
      $('#quiz-q').textContent = `${i + 1}. ${item.q}`;
      $('#quiz-dots').innerHTML = Q.map((q, j) => `<i class="${j === i ? 'cur ' : ''}${chosen[j] === null ? '' : chosen[j] === q.c ? 'ok' : 'bad'}"></i>`).join('');
      const box = $('#quiz-options');
      box.innerHTML = '';
      item.a.forEach((text, j) => {
        const b = document.createElement('button');
        b.className = 'option';
        b.textContent = text;
        if (done) {
          b.disabled = true;
          if (j === item.c) b.classList.add('ok');
          else if (j === chosen[i]) b.classList.add('bad');
        }
        b.addEventListener('click', () => { chosen[i] = j; draw(); });
        box.appendChild(b);
      });
      const shownOnly = chosen[i] === -1;
      $('#quiz-why').innerHTML = !done ? '' : `<b class="${chosen[i] === item.c ? 'olive' : 'terra'}">${shownOnly ? 'Правильный ответ.' : chosen[i] === item.c ? 'Верно!' : 'Не совсем.'}</b> ${item.why}`;
      const s = score();
      const all = chosen.every(c => c !== null);
      $('#quiz-wreath').innerHTML = laurel(165, 165, 118, 6, s) +
        `<text x="165" y="165" text-anchor="middle" style="font:700 62px Georgia; fill:#173a5e">${s} / 6</text>` +
        `<text x="165" y="200" text-anchor="middle" style="font:20px Segoe UI, Arial; fill:#5d6775">${all ? (s === 6 ? 'Оракул доволен!' : 'Хороший результат!') : 'ваш лавровый венок'}</text>`;
      $('#quiz-next').style.visibility = i < Q.length - 1 ? '' : 'hidden';
    }
    $('#quiz-next').addEventListener('click', () => { if (i < Q.length - 1) { i++; draw(); } });
    draw();
    controllers.set(slide, {
      enter(back) { if (!back) { chosen.fill(null); i = 0; } draw(); },
      next() {
        if (chosen[i] === null) { chosen[i] = -1; draw(); return true; }
        if (i < Q.length - 1) { i++; draw(); return true; }
        return false;
      },
      prev() {
        if (i > 0) { i--; draw(); return true; }
        return false;
      }
    });
  })();

  /* Падающие оливковые листья */
  [slides[slides.length - 1]].forEach(s => {
    for (let i = 0; i < 16; i++) {
      const leaf = document.createElement('span');
      leaf.className = 'leaf-fall';
      leaf.style.left = (i * 97 % 100) + '%';
      leaf.style.animationDuration = 8 + (i * 7 % 6) + 's';
      leaf.style.animationDelay = -(i * 13 % 11) + 's';
      s.prepend(leaf);
    }
  });

  /* ================= листание ================= */
  function stepsOf(slide) {
    const c = controllers.get(slide);
    if (c && c.steps) return c.steps;
    return $$('[data-step]', slide).reduce((m, el) => Math.max(m, +el.dataset.step), 0);
  }

  function applyStep(instant) {
    const slide = slides[index];
    $$('[data-step]', slide).forEach(el => el.classList.toggle('shown', +el.dataset.step <= step));
    const c = controllers.get(slide);
    if (c && c.step) c.step(step, instant);
    Scenes.step(step);
  }

  function chrome() {
    const slide = slides[index];
    const sec = +slide.dataset.sec;
    $('#section-name').textContent = SECTIONS[sec];
    $$('.mini-col').forEach((el, i) => {
      el.classList.toggle('on', sec === i + 1);
      el.classList.toggle('done', sec > i + 1);
    });
    const bare = slide.classList.contains('title') || slide.classList.contains('thanks');
    $('#topbar').style.visibility = bare ? 'hidden' : '';
    $('#progress i').style.width = (index / (slides.length - 1) * 100) + '%';
    $('#counter').textContent = `${index + 1} / ${slides.length}`;
    $$('#menu-grid button').forEach((b, i) => b.classList.toggle('cur', i === index));
    try { history.replaceState(null, '', '#' + (index + 1)); } catch (e) { /* в некоторых окнах адрес менять нельзя */ }
  }

  function go(i, back = false) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    slides.forEach((s, j) => s.classList.toggle('active', j === i));
    index = i;
    const slide = slides[i];
    step = back ? stepsOf(slide) : 0;
    const c = controllers.get(slide);
    if (c && c.enter) c.enter(back);
    chrome();
    Scenes.enter(slide, step);
    applyStep(true);
  }

  function next() {
    const slide = slides[index];
    const c = controllers.get(slide);
    if (c && c.next && c.next()) return;
    if (step < stepsOf(slide)) { step++; applyStep(); return; }
    if (index < slides.length - 1) go(index + 1);
  }

  function prev() {
    const slide = slides[index];
    const c = controllers.get(slide);
    if (c && c.prev && c.prev()) return;
    if (step > 0) { step--; applyStep(); return; }
    if (index > 0) go(index - 1, true);
  }

  /* ================= оформление ================= */
  function marble() {
    const c = document.createElement('canvas');
    c.width = 1600;
    c.height = 900;
    const g = c.getContext('2d');
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#fbf8f1';
    g.fillRect(0, 0, 1600, 900);
    for (let n = 0; n < 34; n++) {
      let x = rnd() * 1600, y = rnd() * 900, a = rnd() * .9 + .15;
      const wide = n < 12;
      g.strokeStyle = wide ? `rgba(196,172,128,${.035 + rnd() * .03})` : `rgba(132,118,96,${.04 + rnd() * .07})`;
      g.lineWidth = wide ? 26 + rnd() * 50 : .6 + rnd() * 1.6;
      g.filter = wide ? 'blur(14px)' : 'blur(.6px)';
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < 26; i++) {
        a += (rnd() - .5) * .9;
        x += Math.cos(a) * 24;
        y += Math.sin(a) * 24;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    stage.style.backgroundImage = `url(${c.toDataURL('image/jpeg', .9)})`;
  }

  function fitStage() {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.transform = `translate(${-800 * s}px, ${-450 * s}px) scale(${s})`;
    Scenes.setScale(s);
  }

  function buildMenus() {
    const mini = $('#mini-temple');
    ROMAN.forEach((r, i) => {
      const b = document.createElement('button');
      b.className = 'mini-col';
      b.title = SECTIONS[i + 1];
      b.innerHTML = `<i></i>${r}`;
      b.addEventListener('click', () => jumpSection(i + 1));
      mini.appendChild(b);
    });
    const grid = $('#menu-grid');
    slides.forEach((s, i) => {
      const b = document.createElement('button');
      const sec = +s.dataset.sec;
      b.innerHTML = `<small>${i + 1}${sec >= 1 && sec <= 6 ? ' · колонна ' + ROMAN[sec - 1] : ''}</small>${s.dataset.title}`;
      b.addEventListener('click', () => { toggleMenu(false); go(i); });
      grid.appendChild(b);
    });
  }

  function jumpSection(sec) { go(slides.findIndex(s => +s.dataset.sec === sec)); }
  function toggleMenu(on) { const m = $('#menu'); m.hidden = on === undefined ? !m.hidden : !on; }
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }

  function bind() {
    $('#btn-next').addEventListener('click', next);
    $('#btn-prev').addEventListener('click', prev);
    $('#btn-menu').addEventListener('click', () => toggleMenu());
    $('#btn-full').addEventListener('click', fullscreen);
    $$('[data-jump]').forEach(b => b.addEventListener('click', () => jumpSection(+b.dataset.jump)));
    document.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b && e.detail > 0) b.blur();
    });
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onControl = e.target.closest && e.target.closest('button, input');
      if (e.target.type === 'range' && /^(Arrow|Home|End|Page)/.test(e.key)) return;
      if (onControl && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.code === 'KeyF') { fullscreen(); return; }
      if (e.code === 'KeyM') { toggleMenu(); return; }
      if (e.key === 'Escape') { toggleMenu(false); return; }
      if (!$('#menu').hidden) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); prev(); }
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(slides.length - 1);
    });
    let sx = null, sy = 0;
    addEventListener('touchstart', e => { sx = e.target.type === 'range' ? null : e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    addEventListener('touchend', e => {
      if (sx === null || !$('#menu').hidden) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
    }, { passive: true });
    addEventListener('resize', fitStage);
  }

  buildMenus();
  marble();
  fitStage();
  if (!Scenes.init()) document.body.classList.add('no-webgl');
  bind();
  go((parseInt(location.hash.slice(1), 10) || 1) - 1);

  return { go: i => go(i), next, prev, state: () => ({ index, step, steps: stepsOf(slides[index]), total: slides.length }) };
})();
