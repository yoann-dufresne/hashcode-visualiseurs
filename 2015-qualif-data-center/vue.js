/* Vue du sujet Data Center : plan des rangees, groupes, rangees, detail de l'objet choisi. */
(function () {
  'use strict';

  var t = HC.i18n.t, n = HC.i18n.n, ui = HC.ui;
  var INK = '#1c2330', FREE = '#ffffff', BLOCKED = '#5c6678', SERVER = '#257de0', WORST = '#b3261e';
  var MAX_ROWS = 200;

  /* Une teinte par groupe : l'angle d'or ecarte les numeros voisins. */
  function poolColor(p) {
    var hue = (p * 137.508) % 360, light = [0.6, 0.46, 0.73][p % 3], sat = 0.68;
    function channel(k) {
      var a = sat * Math.min(light, 1 - light), m = (k + hue / 30) % 12;
      var v = light - a * Math.max(-1, Math.min(m - 3, 9 - m, 1));
      return (256 + Math.round(v * 255)).toString(16).slice(1);
    }
    return '#' + channel(0) + channel(8) + channel(4);
  }

  function view(api) {
    var problem, result, active = false, image = null;
    var selected = null; // { kind: server | pool | row, id, mark }

    var map = HC.carte({ draw: draw, pick: pick, hover: hover });
    var legend = ui.legend([
      { key: 'legend.server', color: SERVER, solution: true },
      { key: 'legend.free', color: FREE },
      { key: 'legend.blocked', color: BLOCKED },
      { key: 'legend.worst', color: WORST, solution: true }
    ]);
    var detail = document.createElement('div');
    var pools = ui.table(['col.pool', 'col.servers', 'col.total', 'col.guaranteed', 'col.worst']);
    var rows = ui.table(['col.row', 'col.servers', 'col.free', 'col.capacity']);

    /* --- Carte --- */

    function selectedPool() {
      if (!selected) return -1;
      if (selected.kind === 'pool') return selected.id;
      var a = selected.kind === 'server' && result.assign[selected.id];
      return a ? a.pool : -1;
    }

    function paintImage() {
      var S = problem.S, pool = selectedPool();
      var blocked = HC.carte.rgb(BLOCKED), free = HC.carte.rgb(FREE), dim = HC.carte.rgb('#d5d9e0');
      var colors = [];
      for (var p = 0; p < problem.P; p++) colors.push(HC.carte.rgb(poolColor(p)));
      for (var i = 0; i < problem.R * S; i++) {
        var id = result.grid[i];
        if (problem.blocked[i]) image.set(i, blocked);
        else if (id < 0) image.set(i, free);
        else image.set(i, pool < 0 || result.assign[id].pool === pool ? colors[result.assign[id].pool] : dim);
      }
      image.commit();
    }

    function box(ctx, v, row, slot, size, inset) {
      ctx.strokeRect(v.x(slot) + inset, v.y(row) + inset, size * v.s - 2 * inset, v.s - 2 * inset);
    }

    function draw(ctx, v) {
      if (!problem) return;
      image.blit(ctx, v);
      var seen = v.visible(), S = problem.S, r, c;

      if (v.s >= 6) {
        // Bords des emplacements libres, contour de chaque serveur, etiquette s'il y a la place.
        ctx.lineWidth = 1;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = Math.min(12, v.s * 0.34) + 'px system-ui, sans-serif';
        for (r = seen.r0; r < seen.r1; r++) {
          for (c = seen.c0; c < seen.c1; c++) {
            var id = result.grid[r * S + c];
            if (id < 0) {
              ctx.strokeStyle = '#d5d9e0';
              box(ctx, v, r, c, 1, 0.5);
              continue;
            }
            var a = result.assign[id];
            if (a.slot !== c && c !== seen.c0) continue;
            var size = problem.servers[id].size;
            ctx.strokeStyle = '#ffffff';
            box(ctx, v, r, a.slot, size, 0.5);
            if (v.s >= 18 && size * v.s >= 34) {
              ctx.fillStyle = INK;
              ctx.fillText(String(problem.servers[id].capacity), v.x(a.slot + size / 2), v.y(r + 0.5));
            }
          }
        }
      }
      // Separation des rangees : c'est l'unite qui tombe en panne.
      ctx.fillStyle = '#e9ecf1';
      for (r = Math.max(1, seen.r0); r < seen.r1; r++) {
        ctx.fillRect(v.x(0), v.y(r) - Math.max(0.5, v.s * 0.08), S * v.s, Math.max(1, v.s * 0.16));
      }

      var pool = selectedPool();
      if (pool >= 0 && result.pools[pool].worstRow >= 0) {
        ctx.strokeStyle = WORST;
        ctx.lineWidth = 2;
        box(ctx, v, result.pools[pool].worstRow, 0, S, 0);
      }
      if (!selected) return;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      if (selected.kind === 'row') box(ctx, v, selected.id, 0, S, 0);
      if (selected.kind === 'server') {
        var at = result.assign[selected.id];
        if (at) box(ctx, v, at.row, at.slot, problem.servers[selected.id].size, -1);
        else if (selected.mark) {
          ctx.strokeStyle = WORST;
          ctx.setLineDash([5, 3]);
          box(ctx, v, selected.mark.row, selected.mark.slot, problem.servers[selected.id].size, 0);
          ctx.setLineDash([]);
        }
      }
    }

    function cellAt(x, y) {
      var r = Math.floor(y), c = Math.floor(x);
      return problem && r >= 0 && c >= 0 && r < problem.R && c < problem.S ? { r: r, c: c, i: r * problem.S + c } : null;
    }

    function serverLine(id) {
      return t('hover.server', { id: String(id), size: problem.servers[id].size, capacity: problem.servers[id].capacity });
    }

    function hover(x, y) {
      var at = cellAt(x, y);
      if (!at) return null;
      var lines = [t('cell', { r: String(at.r), c: String(at.c) })], id = result.grid[at.i];
      if (problem.blocked[at.i]) lines.push(t('cell.blocked'));
      else if (id < 0) lines.push(t('cell.free'));
      else {
        var p = result.assign[id].pool;
        lines.push(serverLine(id), t('hover.pool', { id: String(p), guaranteed: result.pools[p].guaranteed }));
      }
      return lines;
    }

    function pick(x, y) {
      var at = cellAt(x, y);
      if (!at) return select(null);
      var id = result.grid[at.i];
      // Un second clic sur le meme serveur choisit son groupe.
      if (id >= 0 && selected && selected.kind === 'server' && selected.id === id) return select({ kind: 'pool', id: result.assign[id].pool });
      select(id >= 0 ? { kind: 'server', id: id } : active ? { kind: 'row', id: at.r } : null);
    }

    function select(s) {
      selected = s;
      paintImage();
      api.refresh();
    }

    /* --- Panneaux --- */

    function serverTable(ids) {
      var tab = ui.table(['col.server', 'col.size', 'col.capacity', 'col.row', 'col.slot', 'col.pool']);
      ids.slice(0, MAX_ROWS).forEach(function (id) {
        var a = result.assign[id], s = problem.servers[id];
        var tr = ui.row(tab.body, [id, s.size, n(s.capacity), a.row, a.slot, a.pool]);
        ui.clickable(tr, function () { select({ kind: 'server', id: id }); map.show(a.row + 0.5, a.slot + 0.5); });
      });
      detail.appendChild(tab.wrap);
      if (ids.length > MAX_ROWS) ui.add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeInstance() {
      var sizes = new Map(), size = 0, capacity = 0;
      problem.servers.forEach(function (s) {
        var x = sizes.get(s.size) || { count: 0, capacity: 0 };
        x.count++;
        x.capacity += s.capacity;
        sizes.set(s.size, x);
        size += s.size;
        capacity += s.capacity;
      });
      ui.add(detail, 'p', t('detail.instance', {
        rows: problem.R, slots: problem.S, blocked: problem.unavailable,
        servers: problem.servers.length, pools: problem.P, size: size, capacity: capacity
      }));
      var tab = ui.table(['col.size', 'col.count', 'col.capacity']);
      Array.from(sizes.keys()).sort(function (a, b) { return a - b; }).slice(0, MAX_ROWS).forEach(function (k) {
        ui.row(tab.body, [k, n(sizes.get(k).count), n(sizes.get(k).capacity)]);
      });
      detail.appendChild(tab.wrap);
    }

    function describe() {
      detail.textContent = '';
      if (!selected) {
        ui.add(detail, 'p', t('detail.none'));
        describeInstance();
        return;
      }
      var id = selected.id;
      ui.add(detail, 'strong', t(selected.kind, { id: String(id) }));
      if (selected.kind === 'server') {
        var s = problem.servers[id], a = result.assign[id];
        ui.add(detail, 'p', t('detail.server', { size: s.size, capacity: s.capacity }));
        ui.add(detail, 'p', a ? t('detail.placed', { row: String(a.row), from: String(a.slot), to: String(a.slot + s.size - 1), pool: String(a.pool) })
          : t('detail.unplaced'));
      } else if (selected.kind === 'pool') {
        var pool = result.pools[id];
        ui.add(detail, 'p', pool.servers.length ? t('detail.pool', {
          servers: pool.servers.length, total: pool.total, row: String(pool.worstRow), lost: pool.lost, guaranteed: pool.guaranteed
        }) : t('detail.pool.empty'));
        serverTable(pool.servers.slice().sort(function (a, b) { return result.assign[a].row - result.assign[b].row || result.assign[a].slot - result.assign[b].slot; }));
      } else {
        var row = result.rows[id];
        ui.add(detail, 'p', t('detail.row', { servers: row.servers, capacity: row.capacity, used: row.used }));
        var ids = [];
        for (var c = 0; c < problem.S; c++) {
          var server = result.grid[id * problem.S + c];
          if (server >= 0 && ids[ids.length - 1] !== server) ids.push(server);
        }
        serverTable(ids);
      }
    }

    function fillTables() {
      pools.body.textContent = '';
      var order = result.pools.map(function (p, id) { return id; });
      order.sort(function (a, b) { return result.pools[a].guaranteed - result.pools[b].guaranteed || a - b; });
      if (active) order.forEach(function (id) {
        var p = result.pools[id];
        var tr = ui.row(pools.body, ['', n(p.servers.length), n(p.total), n(p.guaranteed), p.worstRow < 0 ? '-' : p.worstRow]);
        tr.cells[0].appendChild(ui.swatch(poolColor(id)));
        tr.cells[0].appendChild(document.createTextNode(String(id)));
        tr.dataset.id = id;
        ui.clickable(tr, function () { select({ kind: 'pool', id: id }); });
      });
      rows.body.textContent = '';
      var free = new Array(problem.R).fill(problem.S);
      problem.blocked.forEach(function (b, i) { if (b) free[Math.floor(i / problem.S)]--; });
      result.rows.forEach(function (r, id) {
        var tr = ui.row(rows.body, [id, n(r.servers), n(free[id] - r.used), n(r.capacity)]);
        tr.dataset.id = id;
        ui.clickable(tr, function () { select({ kind: 'row', id: id }); });
      });
    }

    function mark(body, kind) {
      var id = selected && selected.kind === kind ? selected.id : kind === 'pool' ? selectedPool() : -1;
      Array.from(body.rows).forEach(function (tr) { tr.className = Number(tr.dataset.id) === id ? 'selected' : ''; });
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [
        { title: 'panel.detail', el: detail },
        { title: 'panel.pools', el: pools.wrap, solution: true },
        { title: 'panel.rows', el: rows.wrap }
      ],

      load: function (p, r, hasSolution) {
        var fresh = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        selected = null;
        legend.show(active);
        if (fresh) {
          image = HC.carte.image(p.R, p.S);
          map.setWorld(p.R, p.S);
        }
        paintImage();
        fillTables();
      },

      render: function () {
        map.redraw();
        mark(pools.body, 'pool');
        mark(rows.body, 'row');
        describe();
      },

      stats: function () {
        var free = problem.R * problem.S - problem.unavailable, weak = result.limiting;
        return [
          { label: 'stat.placed', value: n(result.placed) + ' / ' + n(problem.servers.length), solution: true },
          { label: 'stat.used', value: n(result.used) + ' / ' + n(free), solution: true },
          { label: 'stat.limiting', value: weak.length === 1 ? String(weak[0]) : t('stat.limiting.many', { n: weak.length }), solution: true },
          { label: 'stat.mean', value: n(Math.round(result.mean * 10) / 10), solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        var f = issue.focus;
        selected = { kind: 'server', id: f.server, mark: f.row === undefined ? null : { row: f.row, slot: f.slot } };
        paintImage();
        var at = result.assign[f.server] || selected.mark;
        if (at) map.show(at.row + 0.5, at.slot + 0.5);
      }
    };
  }

  HC.page({
    id: '2015-qualif-data-center',
    statement: { file: 'donnees/hashcode_2015_qualification_round.pdf', size: 7612164 },
    instances: [{ file: 'donnees/hashcode_2015_qualification_round.txt', size: 3536 }],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: DataCenterSim.parse,
    simulate: DataCenterSim.simulate,
    view: view
  });
})();
