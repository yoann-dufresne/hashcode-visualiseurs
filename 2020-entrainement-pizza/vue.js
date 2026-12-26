/* Vue du sujet More pizza : la jauge de la commande, la pizza choisie et la taille de chaque sorte. */
(function () {
  'use strict';

  var t = HC.i18n.t, n = HC.i18n.n;
  var BLUE = '#257de0', GREY = '#cdd3de';
  var SVG = 'http://www.w3.org/2000/svg';

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  /* Une pizza ronde, avec un trait par part tant qu'ils restent visibles. */
  function disc(size) {
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '-50 -50 100 100');
    svg.setAttribute('class', 'pizza-disc');
    function shape(tag, attrs) {
      var e = document.createElementNS(SVG, tag);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
      svg.appendChild(e);
    }
    shape('circle', { r: 48, fill: '#f2c14e', stroke: '#b9772f', 'stroke-width': 4 });
    for (var i = 0; size > 1 && size <= 120 && i < size; i++) {
      var a = 2 * Math.PI * i / size;
      shape('line', { x1: 0, y1: 0, x2: 46 * Math.sin(a), y2: -46 * Math.cos(a), stroke: '#8a5a20', 'stroke-width': size > 40 ? 0.5 : 1 });
    }
    return svg;
  }

  function view(api) {
    var problem, result, active = false, time = 0, chosen = null, shown = '', lastPanels = 0, hasData = false;

    var main = document.createElement('div');
    var gauge = add(main, 'section');
    var gaugeTitle = add(gauge, 'h2');
    var track = add(gauge, 'div');
    track.className = 'gauge';
    var fillBar = add(track, 'div');

    var box = add(main, 'section');
    box.className = 'pizza-box';
    var boxTitle = add(box, 'h2');
    var boxBody = add(box, 'div');

    var chartTitle = add(main, 'h2');
    chartTitle.dataset.t = 'chart.sizes';
    var chart = HC.barres({
      label: 'chart.sizes',
      count: function () { return hasData ? problem.N : 0; },
      value: function (i) { return problem.sizes[i]; },
      lit: function (i) { return active && result.rank[i] >= 0 && result.rank[i] < time; },
      top: function () { return hasData ? problem.sizes[problem.N - 1] : 1; },
      now: function () { return chosen === null ? -1 : chosen; },
      pick: function (i) { choose(i); },
      hover: function (from, to) {
        if (to - from === 1) return [t('one.type', { id: from }), t('type.size', { size: problem.sizes[from] })];
        return [t('types.range', { from: from, to: to - 1 }), t('types.max', { size: problem.sizes[to - 1] })];
      }
    });
    main.appendChild(chart.el);
    var help = add(main, 'p');
    help.className = 'muted';
    help.dataset.t = 'chart.sizes.help';

    var legend = HC.ui.legend([{ key: 'legend.ordered', color: BLUE, solution: true }, { key: 'legend.other', color: GREY }], null);

    var detail = document.createElement('div');
    var list = table(['col.rank', 'col.type', 'col.size', 'col.sum']);

    function choose(k) {
      chosen = chosen === k ? null : k;
      shown = '';
      api.refresh();
    }

    function drawBox() {
      var k = chosen !== null ? chosen : active && time ? result.picks[time - 1] : null;
      box.hidden = k === null;
      if (k === null) return;
      boxTitle.textContent = t(chosen !== null ? 'first.title' : 'box.title');
      boxBody.textContent = '';
      boxBody.appendChild(disc(problem.sizes[k]));
      var words = add(boxBody, 'div');
      add(words, 'strong', t('one.type', { id: k }));
      add(words, 'p', t('type.size', { size: problem.sizes[k] }));
      if (active) {
        var rank = result.rank[k];
        add(words, 'p', rank >= 0 ? t('detail.ordered', { rank: rank + 1 }) : t('detail.not')).className = 'muted';
      }
    }

    function describe() {
      detail.textContent = '';
      add(detail, 'p', t('detail.instance', { types: problem.N, small: problem.sizes[0], large: problem.sizes[problem.N - 1], max: problem.M }));
      if (problem.total < problem.M) add(detail, 'p', t('detail.all', { all: problem.total }));
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function listOrder() {
      list.body.textContent = '';
      var from = Math.max(0, Math.min(time - 100, result.picks.length - 200));
      result.picks.slice(from, from + 200).forEach(function (k, i) {
        var at = from + i;
        var tr = row(list.body, [n(at + 1), n(k), n(problem.sizes[k]), n(result.sums[at + 1])]);
        clickable(tr, function () {
          api.goTo(at + 1);
          chosen = k;
          shown = '';
          api.refresh();
        });
        if (at === time - 1) tr.className = 'selected';
      });
      var current = list.body.querySelector('.selected');
      if (current) list.wrap.scrollTop = current.offsetTop - list.wrap.clientHeight / 2;
    }

    return {
      main: main,
      legend: legend.el,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.order', el: list.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        problem = p;
        result = r;
        active = hasSolution;
        hasData = true;
        time = 0;
        chosen = null;
        shown = '';
        lastPanels = 0;
        gauge.hidden = !active;
        legend.show(hasSolution);
      },

      render: function (now, playing) {
        var k = Math.floor(now);
        if (k !== time) chosen = null;
        time = k;
        if (active) {
          gaugeTitle.textContent = t('gauge.title', { sum: result.sums[k], max: problem.M });
          fillBar.style.width = 100 * result.sums[k] / problem.M + '%';
        }
        chart.refresh();
        var key = [k, chosen, HC.i18n.lang].join(' '), clock = performance.now();
        if (key === shown || (playing && clock - lastPanels < 250)) return;
        lastPanels = clock;
        shown = key;
        drawBox();
        if (active) listOrder();
        describe();
      },

      stats: function (now) {
        if (!active) {
          return [{ label: 'stat.types', value: n(problem.N) }, { label: 'stat.max', value: n(problem.M) },
            { label: 'stat.all', value: n(problem.total) }];
        }
        var k = Math.min(now, result.duration);
        return [
          { label: 'stat.pizzas', value: n(k) + ' / ' + n(result.duration) },
          { label: 'stat.slices', value: n(result.sums[k]) + ' / ' + n(problem.M) },
          { label: 'stat.left', value: n(problem.M - result.sums[k]) },
          { label: 'stat.score', value: n(result.sums[k]) }
        ];
      },

      focus: function (issue) {
        if (issue.focus === undefined) return;
        setTimeout(function () {
          chosen = issue.focus;
          shown = '';
          api.refresh();
        }, 0);
      }
    };
  }

  HC.page({
    id: '2020-entrainement-pizza',
    statement: { url: 'https://github.com/pierreavn/google-hashcode-archive/blob/HEAD/archive/2020/practice/hashcode_2020_practice_round.pdf' },
    instances: [
      { file: 'donnees/c_medium.in', size: 178 },
      { file: 'donnees/a_example.in', size: 13 },
      { file: 'donnees/b_small.in', size: 36 },
      { file: 'donnees/d_quite_big.in', size: 13808 },
      { file: 'donnees/e_also_big.in', size: 62758 }
    ],
    demo: { input: 'donnees/a_example.in', output: 'exemples/exemple.out' },
    parse: MoreSim.parse,
    simulate: MoreSim.simulate,
    view: view
  });
})();
