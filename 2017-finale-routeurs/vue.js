/* Vue du sujet Router placement : plan, couverture, cable, routeurs, detail de la case ou du routeur. */
(function () {
  'use strict';

  var Sim = RouterSim, t = HC.i18n.t, n = HC.i18n.n, ui = HC.ui;
  var COLORS = {
    target: '#ffffff', covered: '#a3e4d5', void: '#c9ced8', wall: '#3a4152',
    cable: '#f47230', apart: '#b3261e', router: '#257de0', start: '#1c2330'
  };
  var MAX_ROWS = 200;

  function view(api) {
    var problem, result, active = false, image = null;
    var selected = null; // { router: numero } ou { cell: indice }

    var map = HC.carte({ draw: draw, pick: pick, hover: hover });
    var legend = ui.legend([
      { key: 'legend.target', color: COLORS.target },
      { key: 'legend.covered', color: COLORS.covered, solution: true },
      { key: 'legend.void', color: COLORS.void },
      { key: 'legend.wall', color: COLORS.wall },
      { key: 'legend.start', color: COLORS.start },
      { key: 'legend.cable', color: COLORS.cable, solution: true },
      { key: 'legend.apart', color: COLORS.apart, solution: true },
      { key: 'legend.router', color: COLORS.router, solution: true }
    ]);
    var detail = document.createElement('div');
    var routers = ui.table(['col.router', 'col.cell', 'col.targets', 'col.only']);

    /* --- Carte --- */

    function paintImage() {
      var rgb = HC.carte.rgb;
      var kinds = [rgb(COLORS.void), rgb(COLORS.target), rgb(COLORS.wall)];
      var covered = rgb(COLORS.covered), cable = rgb(COLORS.cable), apart = rgb(COLORS.apart);
      for (var i = 0; i < problem.grid.length; i++) {
        var state = result.cable[i];
        if (state === Sim.LINKED) image.set(i, cable);
        else if (state === Sim.APART) image.set(i, apart);
        else image.set(i, result.cover[i] ? covered : kinds[problem.grid[i]]);
      }
      image.commit();
    }

    function selectedIndex() {
      if (!selected) return -1;
      if (selected.cell !== undefined) return selected.cell;
      var r = result.routers[selected.router];
      return r.r * problem.W + r.c;
    }

    function draw(ctx, v) {
      if (!problem) return;
      image.blit(ctx, v);
      var seen = v.visible(), W = problem.W, s = v.s, r, c;

      if (s >= 14) {
        ctx.strokeStyle = 'rgba(28, 35, 48, .14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (r = seen.r0; r <= seen.r1; r++) { ctx.moveTo(v.x(seen.c0), v.y(r)); ctx.lineTo(v.x(seen.c1), v.y(r)); }
        for (c = seen.c0; c <= seen.c1; c++) { ctx.moveTo(v.x(c), v.y(seen.r0)); ctx.lineTo(v.x(c), v.y(seen.r1)); }
        ctx.stroke();
      }

      var chosen = selected && selected.router !== undefined ? result.routers[selected.router] : null;
      if (chosen) {
        ctx.fillStyle = 'rgba(37, 125, 224, .38)';
        Sim.covered(problem, chosen.r, chosen.c, function (i) {
          ctx.fillRect(v.x(i % W), v.y(Math.floor(i / W)), s, s);
        });
        var side = 2 * problem.R + 1;
        ctx.strokeStyle = COLORS.router;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(v.x(chosen.c - problem.R), v.y(chosen.r - problem.R), side * s, side * s);
      }

      // Routeurs : des carres de loin, des disques de pres.
      var size = Math.max(2.5, Math.min(s * 0.8, 14));
      ctx.fillStyle = COLORS.router;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      result.routers.forEach(function (o) {
        if (o.r < seen.r0 || o.r >= seen.r1 || o.c < seen.c0 || o.c >= seen.c1) return;
        var x = v.x(o.c + 0.5), y = v.y(o.r + 0.5);
        if (s < 7) { ctx.fillRect(x - size / 2, y - size / 2, size, size); return; }
        ctx.beginPath();
        ctx.arc(x, y, size / 2, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      });

      var start = problem.start, half = Math.max(4, Math.min(s * 0.45, 9));
      var x = v.x(start.c + 0.5), y = v.y(start.r + 0.5);
      ctx.beginPath();
      ctx.moveTo(x, y - half); ctx.lineTo(x + half, y); ctx.lineTo(x, y + half); ctx.lineTo(x - half, y);
      ctx.closePath();
      ctx.fillStyle = COLORS.start;
      ctx.strokeStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();

      var index = selectedIndex();
      if (index < 0) return;
      ctx.strokeStyle = COLORS.start;
      ctx.lineWidth = 2.5;
      var box = Math.max(s, size) + 4;
      ctx.strokeRect(v.x(index % W + 0.5) - box / 2, v.y(Math.floor(index / W) + 0.5) - box / 2, box, box);
    }

    function cellAt(x, y) {
      var r = Math.floor(y), c = Math.floor(x);
      return problem && r >= 0 && c >= 0 && r < problem.H && c < problem.W ? r * problem.W + c : -1;
    }

    /* Le routeur vise : celui de la case, sinon, de loin, le plus proche a quelques pixels. */
    function routerNear(x, y, v) {
      var i = cellAt(x, y);
      if (i < 0) return -1;
      if (result.routerAt[i] >= 0) return result.routerAt[i];
      var reach = Math.floor(5 / v.s), best = -1, distance = Infinity;
      var row = Math.floor(y), column = Math.floor(x);
      for (var r = Math.max(0, row - reach); r <= Math.min(problem.H - 1, row + reach); r++) {
        for (var c = Math.max(0, column - reach); c <= Math.min(problem.W - 1, column + reach); c++) {
          var id = result.routerAt[r * problem.W + c], d = Math.hypot(r + 0.5 - y, c + 0.5 - x);
          if (id >= 0 && d < distance) { best = id; distance = d; }
        }
      }
      return best;
    }

    function cellType(i) {
      if (i === problem.start.r * problem.W + problem.start.c) return t('type.start');
      return t(['type.void', 'type.target', 'type.wall'][problem.grid[i]]);
    }

    function cellName(i) {
      return t('cell', { r: String(Math.floor(i / problem.W)), c: String(i % problem.W) });
    }

    function hover(x, y, v) {
      var i = cellAt(x, y);
      if (i < 0) return null;
      var lines = [t('pair', { a: cellName(i), b: cellType(i) })];
      var router = routerNear(x, y, v);
      if (router >= 0) lines.push(t('hover.router', { id: String(router) }));
      if (result.cable[i] > Sim.START) lines.push(t('hover.cable'));
      if (result.cover[i]) lines.push(t('hover.covered', { n: result.cover[i] }));
      return lines;
    }

    function pick(x, y, v) {
      var i = cellAt(x, y);
      if (i < 0) return select(null);
      var router = routerNear(x, y, v);
      // Un second clic sur un routeur montre sa case.
      if (router >= 0 && !(selected && selected.router === router)) return select({ router: router });
      select({ cell: i });
    }

    function select(s) {
      selected = s;
      api.refresh();
    }

    function goToRouter(id) {
      var r = result.routers[id];
      select({ router: id });
      map.show(r.r + 0.5, r.c + 0.5);
    }

    /* --- Panneaux --- */

    function routerTable(ids) {
      var tab = ui.table(['col.router', 'col.cell', 'col.targets', 'col.only']);
      ids.forEach(function (id) { routerRow(tab.body, id); });
      return tab.wrap;
    }

    function routerRow(body, id) {
      var r = result.routers[id];
      var tr = ui.row(body, [id, r.r + ', ' + r.c, n(r.targets), n(r.only)]);
      tr.dataset.id = id;
      ui.clickable(tr, function () { goToRouter(id); });
    }

    function describe() {
      detail.textContent = '';
      if (!selected) {
        ui.add(detail, 'p', t('detail.instance', {
          rows: problem.H, columns: problem.W, targets: problem.targets, radius: problem.R,
          cable: problem.Pb, router: problem.Pr, budget: problem.B,
          r: String(problem.start.r), c: String(problem.start.c)
        }));
        ui.add(detail, 'p', t('detail.max', { score: 1000 * problem.targets }));
        ui.add(detail, 'p', t('detail.none'));
        return;
      }
      if (selected.router !== undefined) {
        var r = result.routers[selected.router], delta = problem.Pr - 1000 * r.only;
        ui.add(detail, 'strong', t('detail.router', { id: String(selected.router) }) + ', ' + cellName(selectedIndex()));
        ui.add(detail, 'p', t('detail.router.info', { targets: r.targets, only: r.only }));
        ui.add(detail, 'p', t('detail.router.net', { delta: (delta > 0 ? '+' : '') + n(delta) }));
        return;
      }
      var i = selected.cell;
      ui.add(detail, 'p', t('detail.cell', { r: String(Math.floor(i / problem.W)), c: String(i % problem.W), type: cellType(i) }));
      if (result.cable[i] > Sim.START) ui.add(detail, 'p', t(result.cable[i] === Sim.APART ? 'detail.cable.apart' : 'detail.cable'));
      if (!active) return;
      var ids = [];
      // La couverture est symetrique : les routeurs qui couvrent la case sont dans sa zone.
      Sim.covered(problem, Math.floor(i / problem.W), i % problem.W, function (j) {
        if (result.routerAt[j] >= 0) ids.push(result.routerAt[j]);
      });
      if (!ids.length) { ui.add(detail, 'p', t('detail.uncovered')); return; }
      ui.add(detail, 'p', t('detail.coveredby', { n: ids.length }));
      detail.appendChild(routerTable(ids.slice(0, MAX_ROWS)));
    }

    function fillTable() {
      routers.body.textContent = '';
      var order = result.routers.map(function (r, id) { return id; });
      order.sort(function (a, b) {
        var x = result.routers[a], y = result.routers[b];
        return x.only - y.only || x.targets - y.targets || a - b;
      });
      order.slice(0, MAX_ROWS).forEach(function (id) { routerRow(routers.body, id); });
      var old = routers.wrap.querySelector('p');
      if (old) old.remove();
      if (order.length > MAX_ROWS) ui.add(routers.wrap, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [
        { title: 'panel.detail', el: detail },
        { title: 'panel.routers', el: routers.wrap, solution: true }
      ],

      load: function (p, r, hasSolution) {
        var fresh = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        selected = null;
        legend.show(active);
        if (fresh) {
          image = HC.carte.image(p.H, p.W);
          map.setWorld(p.H, p.W);
        }
        paintImage();
        fillTable();
      },

      render: function () {
        map.redraw();
        var id = selected && selected.router !== undefined ? selected.router : -1;
        Array.from(routers.body.rows).forEach(function (tr) { tr.className = Number(tr.dataset.id) === id ? 'selected' : ''; });
        describe();
      },

      stats: function () {
        var percent = problem.targets ? Math.round(1000 * result.reached / problem.targets) / 10 : 0;
        return [
          { label: 'stat.covered', value: t('stat.covered.value', { n: result.reached, total: problem.targets, percent: percent }), solution: true },
          { label: 'stat.routers', value: n(result.routers.length), solution: true },
          { label: 'stat.cables', value: n(result.cables), solution: true },
          { label: 'stat.cost', value: n(result.cost) + ' / ' + n(problem.B), solution: true }
        ];
      },

      focus: function (issue) {
        var f = issue.focus;
        if (!f) return;
        var i = f.r * problem.W + f.c;
        selected = result.routerAt[i] >= 0 ? { router: result.routerAt[i] } : { cell: i };
        map.frame(f.r - 12, f.c - 12, f.r + 13, f.c + 13);
      }
    };
  }

  HC.page({
    id: '2017-finale-routeurs',
    statement: { file: 'donnees/hashcode_2017_final_round.pdf', size: 213339 },
    instances: [
      { file: 'donnees/charleston_road.in', size: 43470 },
      { file: 'donnees/rue_de_londres.in', size: 226426 },
      { file: 'donnees/opera.in', size: 360877 },
      { file: 'donnees/lets_go_higher.in', size: 851104 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
