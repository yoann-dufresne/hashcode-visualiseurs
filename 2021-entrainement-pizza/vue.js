/* Vue du sujet Even more pizza : la livraison en cours, les equipes servies et les points. */
(function () {
  'use strict';

  var t = HC.i18n.t, n = HC.i18n.n;
  var MAX_ROWS = 500, FIRST = 24, MAX_CHIPS = 60;

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function view(api) {
    var problem, result, active = false, time = 0, chosen = null, shown = '', lastPanels = 0;
    var frequency, popular, filled = '';

    var main = document.createElement('div');

    var gallery = add(main, 'section');
    var galleryTitle = add(gallery, 'h2');
    var cards = add(gallery, 'div');
    cards.className = 'slides-first';

    var tour = add(main, 'section');
    var gauges = [2, 3, 4].map(function () {
      var title = add(tour, 'div');
      var track = add(tour, 'div');
      track.className = 'gauge';
      return { title: title, fill: add(track, 'div') };
    });
    var teamTitle = add(tour, 'h2');
    var pizzas = add(tour, 'div');
    pizzas.className = 'slides-first';
    var verdict = add(tour, 'p');
    verdict.className = 'transition-verdict';
    var teamHelp = add(tour, 'p');
    teamHelp.className = 'muted';
    teamHelp.dataset.t = 'team.help';
    var chartTitle = add(tour, 'h2');
    chartTitle.dataset.t = 'chart.scores';
    var chart = HC.barres({
      label: 'chart.scores',
      count: function () { return active ? result.duration : 0; },
      value: function (i) { return result.deliveries[i].score; },
      lit: function (i) { return i < time; },
      top: function () { return result.best; },
      now: function () { return time - 1; },
      pick: function (i) { api.goTo(i + 1); },
      hover: function (from, to) {
        if (to - from === 1) return [t('chart.one', { id: from }), t('chart.points', { points: result.deliveries[from].score })];
        var best = 0;
        for (var i = from; i < to; i++) best = Math.max(best, result.deliveries[i].score);
        return [t('chart.group', { from: from, to: to - 1 }), t('chart.points', { points: best })];
      }
    });
    tour.appendChild(chart.el);
    var chartHelp = add(tour, 'p');
    chartHelp.className = 'muted';
    chartHelp.dataset.t = 'chart.help';

    var detail = document.createElement('div');
    var deliveries = table(['col.delivery', 'col.team', 'col.ids', 'col.distinct', 'col.points']);
    var ingredients = table(['col.ingredient', 'col.pizzas']);

    function ingredientsOf(p) { return problem.ingredients.subarray(problem.start[p], problem.start[p + 1]); }

    function choose(k) {
      chosen = chosen === k ? null : k;
      shown = '';
      api.refresh();
    }

    function chip(parent, k, kind) {
      var b = add(parent, 'button', problem.names[k]);
      b.type = 'button';
      b.className = 'chip ' + kind + (k === chosen ? ' chosen' : '');
      b.addEventListener('click', function () { choose(k); });
    }

    /* Une pizza et ses ingredients ; `kind(k)` donne la couleur de chacun. */
    function card(p, kind) {
      var el = document.createElement('div');
      el.className = 'slide';
      add(el, 'strong', t('one.pizza', { id: p }));
      var list = Array.from(ingredientsOf(p));
      add(el, 'span', t('pizza.count', { n: list.length })).className = 'muted';
      var chips = add(el, 'div');
      chips.className = 'chips';
      // L'ingredient choisi reste visible meme quand la liste est coupee.
      var visible = list.slice(0, MAX_CHIPS);
      if (list.indexOf(chosen) >= MAX_CHIPS) visible.push(chosen);
      visible.forEach(function (k) { chip(chips, k, kind(k)); });
      if (list.length > visible.length) add(chips, 'span', t('more', { n: list.length - visible.length })).className = 'muted';
      return el;
    }

    function drawGallery() {
      cards.textContent = '';
      var count = Math.min(problem.M, FIRST);
      for (var p = 0; p < count; p++) cards.appendChild(card(p, function () { return 'common'; }));
      galleryTitle.textContent = t('gallery.title', { n: count, total: problem.M });
    }

    function drawTour() {
      [2, 3, 4].forEach(function (L, i) {
        var served = result.served[L][time];
        gauges[i].title.textContent = t('gauge.title', { size: L, n: served, total: problem.teams[L] });
        gauges[i].fill.style.width = (problem.teams[L] ? 100 * served / problem.teams[L] : 0) + '%';
      });
      pizzas.textContent = '';
      var d = time ? result.deliveries[time - 1] : null;
      teamHelp.hidden = !d;
      teamTitle.hidden = !d;
      if (!d) { verdict.textContent = t('team.none'); return; }
      teamTitle.textContent = t('team.title', { id: time - 1, size: d.size });
      var holders = new Map();
      d.pizzas.forEach(function (p) {
        ingredientsOf(p).forEach(function (k) { holders.set(k, (holders.get(k) || 0) + 1); });
      });
      d.pizzas.forEach(function (p) {
        pizzas.appendChild(card(p, function (k) { return holders.get(k) > 1 ? 'before' : 'common'; }));
      });
      verdict.textContent = t('team.verdict', { distinct: d.distinct, total: d.total, score: d.score });
    }

    function describe() {
      detail.textContent = '';
      if (chosen !== null) {
        add(detail, 'p', t('detail.ingredient', { name: problem.names[chosen], n: frequency[chosen] }));
        return;
      }
      var T = problem.teams;
      add(detail, 'p', t('detail.instance', { pizzas: problem.M, ingredients: problem.names.length, t2: T[2], t3: T[3], t4: T[4] }));
      add(detail, 'p', t('detail.people', { people: 2 * T[2] + 3 * T[3] + 4 * T[4], pizzas: problem.M }));
      if (active) {
        add(detail, 'p', t('detail.result', { served: result.duration, used: result.used[result.duration], left: problem.M - result.used[result.duration] }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function listDeliveries() {
      deliveries.body.textContent = '';
      var from = Math.max(0, Math.min(time - 100, result.deliveries.length - 200));
      result.deliveries.slice(from, from + 200).forEach(function (d, i) {
        var k = from + i;
        var tr = row(deliveries.body, [n(k), n(d.size), d.pizzas.map(n).join(', '), n(d.distinct), n(d.score)]);
        clickable(tr, function () { api.goTo(k + 1); });
        if (k === time - 1) tr.className = 'selected';
      });
      var current = deliveries.body.querySelector('.selected');
      if (current) deliveries.wrap.scrollTop = current.offsetTop - deliveries.wrap.clientHeight / 2;
    }

    function fill() {
      filled = HC.i18n.lang;
      ingredients.body.textContent = '';
      popular.forEach(function (k) {
        clickable(row(ingredients.body, [problem.names[k], n(frequency[k])]), function () { choose(k); });
      });
    }

    return {
      main: main,
      panels: [
        { title: 'panel.detail', el: detail }, { title: 'panel.deliveries', el: deliveries.wrap, solution: true },
        { title: 'panel.ingredients', el: ingredients.wrap }
      ],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        chosen = null;
        shown = '';
        lastPanels = 0;
        if (changed) {
          frequency = new Int32Array(p.names.length);
          for (var i = 0; i < p.ingredients.length; i++) frequency[p.ingredients[i]]++;
          popular = Array.from(frequency.keys()).sort(function (a, b) { return frequency[b] - frequency[a] || a - b; }).slice(0, MAX_ROWS);
        }
        gallery.hidden = active;
        tour.hidden = !active;
        fill();
      },

      render: function (now, playing) {
        time = Math.floor(now);
        if (filled !== HC.i18n.lang) fill();
        if (active) chart.refresh();
        var key = [time, chosen, HC.i18n.lang].join(' '), clock = performance.now();
        if (key === shown || (playing && clock - lastPanels < 250)) return;
        lastPanels = clock;
        shown = key;
        if (active) { drawTour(); listDeliveries(); } else drawGallery();
        describe();
      },

      stats: function (now) {
        var T = problem.teams;
        if (!active) {
          return [{ label: 'stat.pizzas', value: n(problem.M) }, { label: 'stat.teams2', value: n(T[2]) },
            { label: 'stat.teams3', value: n(T[3]) }, { label: 'stat.teams4', value: n(T[4]) },
            { label: 'stat.ingredients', value: n(problem.names.length) }];
        }
        var k = Math.min(now, result.duration);
        return [
          { label: 'stat.deliveries', value: n(k) + ' / ' + n(result.duration) },
          { label: 'stat.used', value: n(result.used[k]) + ' / ' + n(problem.M) },
          { label: 'stat.score', value: n(result.sums[k]) }
        ];
      },

      focus: function (issue) {
        chosen = null;
        shown = '';
      }
    };
  }

  HC.page({
    id: '2021-entrainement-pizza',
    statement: { url: 'https://github.com/pierreavn/google-hashcode-archive/blob/HEAD/archive/2021/practice/hashcode_2021_practice_round.pdf' },
    instances: [
      { file: 'donnees/b_little_bit_of_everything.in', size: 15175 },
      { file: 'donnees/a_example', size: 120 },
      { file: 'donnees/c_many_ingredients.in', size: 4007845 },
      { file: 'donnees/d_many_pizzas.in', size: 1302766 },
      { file: 'donnees/e_many_teams.in', size: 1302769 }
    ],
    demo: { input: 'donnees/a_example', output: 'exemples/exemple.out' },
    parse: EvenSim.parse,
    simulate: EvenSim.simulate,
    view: view
  });
})();
