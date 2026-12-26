/* Vue du sujet Delivery : carte, tableau des drones, detail de l'objet choisi. */
(function () {
  'use strict';

  var Sim = DeliverySim, t = HC.i18n.t, n = HC.i18n.n;
  var BLUE = '#257de0', ORANGE = '#f47230', GREEN = '#00b894', INK = '#1c2330';
  var MAX_ROWS = 200;
  var FLIGHTS = 6; // vols montres avant et apres l'instant courant, pour le drone choisi
  var SVG = '<svg viewBox="0 0 16 16" aria-hidden="true">';

  function table(columns) {
    var wrap = document.createElement('div');
    wrap.className = 'table';
    var el = document.createElement('table');
    var head = el.createTHead().insertRow();
    columns.forEach(function (key) {
      var th = document.createElement('th');
      th.dataset.t = key;
      th.textContent = t(key);
      head.appendChild(th);
    });
    wrap.appendChild(el);
    return { wrap: wrap, body: el.createTBody() };
  }

  function row(body, cells) {
    var tr = body.insertRow();
    cells.forEach(function (c) { tr.insertCell().textContent = c; });
    return tr;
  }

  /* Ligne de tableau qui se clique, a la souris ou au clavier. */
  function clickable(tr, action) {
    tr.tabIndex = 0;
    tr.addEventListener('click', action);
    tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') action(); });
  }

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: drone | warehouse | order, id }
    var lastTables = 0;

    var map = HC.carte({ draw: draw, pick: pick, hover: hover });
    var legend = document.createElement('ul');
    legend.className = 'legend';
    legend.innerHTML =
      '<li>' + SVG + '<rect x="2" y="2" width="12" height="12" fill="' + INK + '"/></svg><span data-t="legend.warehouse"></span></li>' +
      '<li>' + SVG + '<circle cx="8" cy="8" r="6" fill="' + ORANGE + '"/></svg><span data-t="legend.pending"></span></li>' +
      '<li class="solution">' + SVG + '<circle cx="8" cy="8" r="5" fill="#fff" stroke="' + ORANGE + '" stroke-width="3"/></svg><span data-t="legend.partial"></span></li>' +
      '<li class="solution">' + SVG + '<circle cx="8" cy="8" r="4" fill="' + GREEN + '"/></svg><span data-t="legend.done"></span></li>' +
      '<li class="solution">' + SVG + '<path d="M8 1 L15 8 L8 15 L1 8 Z" fill="' + BLUE + '"/></svg><span data-t="legend.drone"></span></li>' +
      '<li class="help" data-t="map.help"></li>';

    var detail = document.createElement('div');
    var drones = table(['col.drone', 'col.state', 'col.load']);

    /* --- Etat a l'instant courant --- */

    function orderState(id) {
      var o = result.orders[id];
      if (o.done >= 0 && o.done < time) return 'done';
      return o.first >= 0 && o.first < time ? 'partial' : 'pending';
    }

    function droneText(at, id) {
      if (at.phase === 'idle') return t(result.drones[id].commands.length ? 'state.start' : 'state.idle');
      if (at.phase === 'wait' || at.phase === 'end') return t('state.' + at.phase);
      return t('state.' + at.phase + '.' + at.cmd.kind, { id: String(at.cmd.target) });
    }

    /* --- Carte --- */

    function draw(ctx, v) {
      if (!problem) return;
      var size = Math.max(3, Math.min(v.s * 0.45, 12));

      function dot(o, r) {
        ctx.beginPath();
        ctx.arc(v.x(o.c + 0.5), v.y(o.r + 0.5), r, 0, 2 * Math.PI);
      }

      // Livrees d'abord : les commandes en attente restent visibles par-dessus.
      ['done', 'partial', 'pending'].forEach(function (wanted) {
        problem.orders.forEach(function (o, id) {
          if (orderState(id) !== wanted) return;
          dot(o, wanted === 'done' ? size * 0.7 : size);
          ctx.lineWidth = wanted === 'partial' ? 2 : 1;
          ctx.fillStyle = wanted === 'done' ? GREEN : wanted === 'partial' ? '#fff' : ORANGE;
          ctx.strokeStyle = wanted === 'partial' ? ORANGE : '#fff';
          ctx.fill();
          ctx.stroke();
        });
      });

      var half = Math.max(5, size);
      problem.warehouses.forEach(function (w, id) {
        var x = v.x(w.c + 0.5), y = v.y(w.r + 0.5);
        ctx.fillStyle = INK;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.fillRect(x - half, y - half, 2 * half, 2 * half);
        ctx.strokeRect(x - half, y - half, 2 * half, 2 * half);
        if (half >= 8) {
          ctx.fillStyle = '#fff';
          ctx.font = 'bold ' + Math.min(half * 1.1, 13) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(id), x, y);
        }
      });

      if (active) drawDrones(ctx, v, Math.max(5, size));
      if (selected && selected.kind !== 'drone') {
        var s = (selected.kind === 'order' ? problem.orders : problem.warehouses)[selected.id];
        dot(s, half + 6);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    function drawDrones(ctx, v, half) {
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = BLUE;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      var places = result.drones.map(function (d, id) {
        var at = Sim.droneAt(problem, result, id, time);
        if (at.phase === 'fly') {
          ctx.moveTo(v.x(at.cmd.from.c + 0.5), v.y(at.cmd.from.r + 0.5));
          ctx.lineTo(v.x(at.cmd.to.c + 0.5), v.y(at.cmd.to.r + 0.5));
        }
        return at;
      });
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (selected && selected.kind === 'drone') {
        // Derniers et prochains vols du drone choisi : plein pour ce qui est fait, pointille pour la suite.
        var flights = result.drones[selected.id].commands.filter(function (c) { return c.act > c.start; });
        var next = flights.findIndex(function (c) { return c.act > time; });
        if (next < 0) next = flights.length;
        [true, false].forEach(function (past) {
          ctx.beginPath();
          ctx.setLineDash(past ? [] : [4, 4]);
          ctx.strokeStyle = INK;
          ctx.globalAlpha = past ? 0.5 : 0.35;
          (past ? flights.slice(Math.max(0, next - FLIGHTS), next) : flights.slice(next, next + FLIGHTS)).forEach(function (c) {
            ctx.moveTo(v.x(c.from.c + 0.5), v.y(c.from.r + 0.5));
            ctx.lineTo(v.x(c.to.c + 0.5), v.y(c.to.r + 0.5));
          });
          ctx.stroke();
        });
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      places.forEach(function (at, id) {
        var chosen = selected && selected.kind === 'drone' && selected.id === id;
        var x = v.x(at.c + 0.5), y = v.y(at.r + 0.5), h = chosen ? half + 3 : half;
        ctx.beginPath();
        ctx.moveTo(x, y - h); ctx.lineTo(x + h, y); ctx.lineTo(x, y + h); ctx.lineTo(x - h, y);
        ctx.closePath();
        ctx.fillStyle = BLUE;
        ctx.strokeStyle = chosen ? INK : '#fff';
        ctx.lineWidth = chosen ? 2.5 : 1.2;
        ctx.fill();
        ctx.stroke();
      });
    }

    /* Objets proches d'un point : les drones d'abord, puis les entrepots, puis les commandes. */
    function near(x, y, v) {
      if (!problem) return [];
      var reach = Math.max(0.6, 9 / v.s), found = [];

      function look(kind, list) {
        var hits = [];
        list.forEach(function (o, id) {
          var d = Math.hypot(o.c + 0.5 - x, o.r + 0.5 - y);
          if (d <= reach) hits.push({ kind: kind, id: id, d: d });
        });
        found = found.concat(hits.sort(function (a, b) { return a.d - b.d; }));
      }

      if (active) look('drone', result.drones.map(function (d, id) { return Sim.droneAt(problem, result, id, time); }));
      look('warehouse', problem.warehouses);
      look('order', problem.orders);
      return found;
    }

    function hover(x, y, v) {
      var r = Math.floor(y), c = Math.floor(x);
      if (!problem || r < 0 || c < 0 || r >= problem.R || c >= problem.C) return null;
      var lines = [t('cell', { r: String(r), c: String(c) })];
      var found = near(x, y, v);
      found.slice(0, 6).forEach(function (f) {
        var text = t(f.kind, { id: String(f.id) });
        if (f.kind === 'drone') text = t('pair', { a: text, b: droneText(Sim.droneAt(problem, result, f.id, time), f.id) });
        if (f.kind === 'order') {
          var got = 0;
          Sim.deliveredAt(result, f.id, time).forEach(function (k) { got += k; });
          text = t('pair', { a: text, b: t('order.short', { got: got, size: problem.orders[f.id].size }) });
        }
        lines.push(text);
      });
      if (found.length > 6) lines.push('+ ' + (found.length - 6));
      return lines;
    }

    /* Des clics repetes au meme endroit passent d'un objet a l'autre. */
    function pick(x, y, v) {
      var found = near(x, y, v);
      var i = found.findIndex(function (f) { return selected && f.kind === selected.kind && f.id === selected.id; });
      select(found.length ? found[(i + 1) % found.length] : null);
    }

    function select(s) {
      selected = s ? { kind: s.kind, id: s.id } : null;
      detail.scrollTop = 0;
      api.refresh();
    }

    /* --- Panneaux --- */

    function text(tag, content) {
      var el = document.createElement(tag);
      el.textContent = content;
      detail.appendChild(el);
      return el;
    }

    /* Au plus MAX_ROWS lignes, autour de la ligne `center`. */
    function around(list, center) {
      var from = Math.max(0, Math.min(center - MAX_ROWS / 2, list.length - MAX_ROWS));
      return list.slice(from, from + MAX_ROWS);
    }

    function describeDrone(id) {
      var at = Sim.droneAt(problem, result, id, time), commands = result.drones[id].commands;
      text('p', droneText(at, id) + ', ' + t('load', { load: at.load, max: problem.maxLoad }) + '.');
      var items = [];
      Sim.cargoAt(result, id, time).forEach(function (k, type) { if (k) items.push(t('item', { n: k, type: String(type) })); });
      if (items.length > 12) items = items.slice(0, 12).concat(t('more', { n: items.length - 12 }));
      text('p', items.length ? t('cargo', { list: items.join(', ') }) : t('cargo.none'));
      if (!commands.length) return;
      var tab = table(['col.line', 'col.turns', 'col.command']);
      var current = null;
      around(commands, at.index).forEach(function (c) {
        var label = t('cmd.' + c.kind, { n: c.count, type: String(c.type), id: String(c.target) });
        var tr = row(tab.body, [c.line, c.start + ' - ' + (c.end - 1), c.ok ? label : t('cmd.failed', { text: label })]);
        tr.className = (c.ok ? c.end <= time ? 'done ' : '' : 'failed ') + (c === at.cmd ? 'selected' : '');
        if (c === at.cmd) current = tr;
        clickable(tr, function () { api.goTo(c.end); });
      });
      detail.appendChild(tab.wrap);
      if (current) tab.wrap.scrollTop = current.offsetTop - 100;
      if (commands.length > MAX_ROWS) text('p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeOrder(id) {
      var o = problem.orders[id], r = result.orders[id];
      var delivered = Sim.deliveredAt(result, id, time), got = 0;
      delivered.forEach(function (k) { got += k; });
      if (r.done >= 0 && r.done < time) text('p', t('order.done', { turn: r.done, score: r.score }));
      else text('p', t('order.waiting', { got: got, size: o.size }) + (active && r.done < 0 ? ' ' + t('order.never') : ''));
      var tab = table(['col.product', 'col.weight', 'col.asked', 'col.got']);
      Array.from(o.items).slice(0, MAX_ROWS).forEach(function (item) {
        row(tab.body, [item[0], n(problem.weights[item[0]]), n(item[1]), n(delivered.get(item[0]) || 0)]);
      });
      detail.appendChild(tab.wrap);
      if (o.items.size > MAX_ROWS) text('p', t('more', { n: o.items.size - MAX_ROWS }));
    }

    function describeWarehouse(id) {
      var stock = Sim.stockAt(problem, result, id, time);
      var total = 0, types = [];
      stock.forEach(function (k, type) { if (k) { total += k; types.push([type, k]); } });
      text('p', t('stock', { n: total, types: types.length }));
      var tab = table(['col.product', 'col.weight', 'col.stock']);
      types.slice(0, MAX_ROWS).forEach(function (x) { row(tab.body, [x[0], n(problem.weights[x[0]]), n(x[1])]); });
      detail.appendChild(tab.wrap);
      if (types.length > MAX_ROWS) text('p', t('more', { n: types.length - MAX_ROWS }));
    }

    function describe() {
      detail.textContent = '';
      if (!selected) { text('p', t('detail.none')); return; }
      var place = selected.kind === 'drone' ? null : (selected.kind === 'order' ? problem.orders : problem.warehouses)[selected.id];
      var title = t(selected.kind, { id: String(selected.id) });
      text('strong', title + (place ? ', ' + t('cell', { r: String(place.r), c: String(place.c) }) : ''));
      ({ drone: describeDrone, order: describeOrder, warehouse: describeWarehouse })[selected.kind](selected.id);
    }

    function updateDrones() {
      if (!active) return;
      Array.from(drones.body.rows).forEach(function (tr, id) {
        var at = Sim.droneAt(problem, result, id, time);
        tr.className = selected && selected.kind === 'drone' && selected.id === id ? 'selected' : '';
        tr.cells[1].textContent = droneText(at, id);
        tr.cells[2].textContent = n(at.load) + ' / ' + n(problem.maxLoad);
      });
    }

    return {
      main: map.el,
      legend: legend,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.drones', el: drones.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        if (p !== problem) {
          map.setWorld(p.R, p.C);
          // L'exemple de l'enonce tient dans un coin de sa grille : on cadre ce qui sert.
          var places = p.warehouses.concat(p.orders);
          var rows = Math.max.apply(null, places.map(function (x) { return x.r; }));
          var cols = Math.max.apply(null, places.map(function (x) { return x.c; }));
          if (rows < p.R / 3 && cols < p.C / 3) map.frame(-1, -1, rows + 2, cols + 2);
        }
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        legend.querySelectorAll('.solution').forEach(function (li) { li.hidden = !active; });
        drones.body.textContent = '';
        if (active) r.drones.forEach(function (d, id) {
          clickable(row(drones.body, [id, '', '']), function () { select({ kind: 'drone', id: id }); });
        });
      },

      render: function (now, playing) {
        time = now;
        map.redraw();
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 200) return;
        lastTables = clock;
        updateDrones();
        describe();
      },

      stats: function (now) {
        var p = Sim.progress(result, now);
        var flying = 0;
        if (active) result.drones.forEach(function (d, id) { if (Sim.droneAt(problem, result, id, now).phase === 'fly') flying++; });
        return [
          { label: 'stat.orders', value: n(p.orders) + ' / ' + n(problem.orders.length) },
          { label: 'stat.flying', value: n(flying) + ' / ' + n(problem.D), solution: true },
          { label: 'stat.score', value: n(p.score), solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        var at = Sim.droneAt(problem, result, selected.id, issue.time);
        map.show(at.r + 0.5, at.c + 0.5);
      }
    };
  }

  HC.page({
    id: '2016-qualif-delivery',
    statement: { file: 'donnees/hashcode_2016_qualification_round.pdf', size: 337683 },
    instances: [
      { file: 'donnees/busy_day.in', size: 57501 },
      { file: 'donnees/mother_of_all_warehouses.in', size: 37993 },
      { file: 'donnees/redundancy.in', size: 113575 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
