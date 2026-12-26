/* Vue du sujet Pizza : la grille, les parts decoupees une a une, tableau et detail. */
(function () {
  'use strict';

  var t = HC.i18n.t, n = HC.i18n.n;
  var INK = '#1c2330';
  /* [tomate, champignon] : pizza intacte, hors des parts, dans une part. */
  var WHOLE = ['#e0705f', '#d8bd85'], LEFT = ['#f5cfc8', '#f1e8d3'], CUT = ['#b83524', '#96753c'];

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function view(api) {
    var problem, result, active = false;
    var image = null, painted = 0, time = 0, chosen = null, shown = '', lastPanels = 0;
    var whole, left, cut;

    function rgb(list) { return list.map(HC.carte.rgb); }

    var map = HC.carte({
      draw: draw,
      pick: function (x, y) {
        var k = sliceAt(x, y);
        chosen = k >= 0 && k < time ? result.slices[k] : null;
        shown = '';
        api.refresh();
      },
      hover: function (x, y) {
        var r = Math.floor(y), c = Math.floor(x);
        if (!problem || r < 0 || c < 0 || r >= problem.R || c >= problem.C) return null;
        var lines = [t('hover.cell', { r: r, c: c, what: t(problem.cells[r * problem.C + c] ? 'cell.mushroom' : 'cell.tomato') })];
        var k = sliceAt(x, y);
        if (k >= 0 && k < time) lines.push(t('hover.slice', { id: k, area: result.slices[k].area }));
        return lines;
      }
    });

    function sliceAt(x, y) {
      var r = Math.floor(y), c = Math.floor(x);
      return !problem || r < 0 || c < 0 || r >= problem.R || c >= problem.C ? -1 : result.owner[r * problem.C + c];
    }

    var legend = HC.ui.legend([
      { key: 'legend.tomato', color: WHOLE[0] }, { key: 'legend.mushroom', color: WHOLE[1] },
      { key: 'legend.cuttomato', color: CUT[0], solution: true }, { key: 'legend.cutmushroom', color: CUT[1], solution: true },
      { key: 'legend.chosen', color: INK, solution: true }
    ]);

    var detail = document.createElement('div');
    var slices = table(['col.slice', 'col.corners', 'col.area', 'col.mushrooms', 'col.tomatoes']);

    function outline(ctx, v, s, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(v.x(s.c1) + 1, v.y(s.r1) + 1, (s.c2 - s.c1 + 1) * v.s - 2, (s.r2 - s.r1 + 1) * v.s - 2);
    }

    function draw(ctx, v) {
      if (!image) return;
      image.blit(ctx, v);
      var seen = v.visible(), r, c;
      if (v.s >= 16) {
        ctx.fillStyle = INK;
        ctx.font = Math.round(v.s * 0.45) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (r = seen.r0; r < seen.r1; r++) {
          for (c = seen.c0; c < seen.c1; c++) {
            var k = result.owner[r * problem.C + c];
            ctx.fillStyle = k >= 0 && k < time ? '#fff' : INK;
            ctx.fillText(problem.cells[r * problem.C + c] ? 'M' : 'T', v.x(c + 0.5), v.y(r + 0.5));
          }
        }
      }
      // Bords des parts, quand les cases sont assez grandes pour les separer.
      if (v.s >= 3) {
        for (var i = 0; i < time; i++) {
          var s = result.slices[i];
          if (s.r2 >= seen.r0 && s.r1 < seen.r1 && s.c2 >= seen.c0 && s.c1 < seen.c1) {
            outline(ctx, v, s, '#fff', v.s >= 8 ? 2 : 1);
          }
        }
      }
      if (chosen) outline(ctx, v, chosen, INK, 3);
      else if (active && time) outline(ctx, v, result.slices[time - 1], INK, 2);
    }

    function paintCells(s, cutNow) {
      var C = problem.C;
      for (var r = s.r1; r <= s.r2; r++) {
        for (var i = r * C + s.c1; i <= r * C + s.c2; i++) image.set(i, (cutNow ? cut : left)[problem.cells[i]]);
      }
    }

    /* Amene l'image a l'instant k, en ne repeignant que les parts qui changent. */
    function advance(k) {
      if (k === painted) return;
      while (painted < k) paintCells(result.slices[painted++], true);
      while (painted > k) paintCells(result.slices[--painted], false);
      image.commit();
    }

    function repaint() {
      var base = active ? left : whole;
      for (var i = 0; i < problem.cells.length; i++) image.set(i, base[problem.cells[i]]);
      painted = 0;
      image.commit();
    }

    function describe() {
      detail.textContent = '';
      var total = problem.R * problem.C;
      if (chosen) {
        var k = result.slices.indexOf(chosen);
        add(detail, 'p', k < 0
          ? t('hover.slice', { id: '-', area: chosen.area })
          : t('detail.slice', { id: k, r1: chosen.r1, c1: chosen.c1, r2: chosen.r2, c2: chosen.c2, area: chosen.area,
            mushrooms: chosen.mushrooms, tomatoes: chosen.area - chosen.mushrooms, line: chosen.line }));
        return;
      }
      add(detail, 'p', t('detail.instance', { rows: problem.R, columns: problem.C, total: total }));
      add(detail, 'p', t('detail.rule', { min: problem.L, max: problem.H }));
      add(detail, 'p', t('detail.bound', { n: Math.floor(Math.min(problem.mushrooms, total - problem.mushrooms) / problem.L) }));
      if (active) {
        add(detail, 'p', t('detail.result', { slices: result.slices.length, left: total - result.score }));
        add(detail, 'p', t('detail.none')).className = 'muted';
      }
    }

    function list() {
      slices.body.textContent = '';
      var from = Math.max(0, Math.min(time - 100, result.slices.length - 200));
      result.slices.slice(from, from + 200).forEach(function (s, i) {
        var k = from + i;
        var tr = row(slices.body, [n(k), '[' + s.r1 + ', ' + s.c1 + '] - [' + s.r2 + ', ' + s.c2 + ']', n(s.area),
          n(s.mushrooms), n(s.area - s.mushrooms)]);
        clickable(tr, function () {
          api.goTo(Math.max(time, k + 1));
          chosen = s;
          shown = '';
          map.frame(s.r1 - 5, s.c1 - 5, s.r2 + 6, s.c2 + 6);
          api.refresh();
        });
        if (s === chosen || (!chosen && k === time - 1)) tr.className = 'selected';
      });
      var current = slices.body.querySelector('.selected');
      if (current) slices.wrap.scrollTop = current.offsetTop - slices.wrap.clientHeight / 2;
    }

    var main = document.createElement('div');
    main.appendChild(map.el);

    return {
      main: main,
      legend: legend.el,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.slices', el: slices.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        chosen = null;
        shown = '';
        lastPanels = 0;
        whole = rgb(WHOLE);
        left = rgb(LEFT);
        cut = rgb(CUT);
        if (changed) image = HC.carte.image(p.R, p.C);
        repaint();
        legend.show(hasSolution);
        if (changed) map.setWorld(p.R, p.C);
      },

      render: function (now, playing) {
        var k = Math.floor(now);
        if (k !== time) chosen = null;
        time = k;
        if (active) advance(k);
        map.redraw();
        var key = [k, chosen && chosen.line, HC.i18n.lang].join(' '), clock = performance.now();
        if (key === shown || (playing && clock - lastPanels < 250)) return;
        lastPanels = clock;
        shown = key;
        if (active) list();
        describe();
      },

      stats: function (now) {
        var total = problem.R * problem.C;
        if (!active) {
          return [{ label: 'stat.size', value: t('size.grid', { rows: problem.R, columns: problem.C }) },
            { label: 'stat.tomatoes', value: n(total - problem.mushrooms) }, { label: 'stat.mushrooms', value: n(problem.mushrooms) },
            { label: 'stat.min', value: n(problem.L) }, { label: 'stat.max', value: n(problem.H) }];
        }
        var k = Math.min(now, result.duration);
        return [
          { label: 'stat.slices', value: n(k) + ' / ' + n(result.duration) },
          { label: 'stat.covered', value: t('percent', { p: Math.round(1000 * result.sums[k] / total) / 10 }) },
          { label: 'stat.score', value: n(result.sums[k]) }
        ];
      },

      /* Cadre la part fautive et l'encadre. */
      focus: function (issue) {
        var s = issue.focus;
        if (!s) return;
        // La page va ensuite a l'instant du probleme : la choisir apres ce changement.
        setTimeout(function () {
          chosen = s;
          shown = '';
          map.frame(s.r1 - 5, s.c1 - 5, s.r2 + 6, s.c2 + 6);
          api.refresh();
        }, 0);
      }
    };
  }

  HC.page({
    id: '2017-entrainement-pizza',
    statement: { url: 'https://github.com/pierreavn/google-hashcode-archive/blob/HEAD/archive/2017/practice/hashcode_2017_practice_round.pdf' },
    instances: [
      { file: 'donnees/medium.in', size: 50213 },
      { file: 'donnees/example.in', size: 26 },
      { file: 'donnees/small.in', size: 56 },
      { file: 'donnees/big.in', size: 1001015 }
    ],
    demo: { input: 'donnees/example.in', output: 'exemples/exemple.out' },
    parse: PizzaSim.parse,
    simulate: PizzaSim.simulate,
    view: view
  });
})();
