/* Vue du sujet City Plan : la ville, les projets en vignettes, detail du batiment ou du projet choisi. */
(function () {
  'use strict';

  var Sim = CityPlanSim, t = HC.i18n.t, n = HC.i18n.n, ui = HC.ui;
  var COLORS = {
    empty: '#ffffff', utility: '#f47230', alone: '#aab2c0', low: '#a9cbf5', high: '#123f87',
    near: '#00b894', dim: '#e1e5ec', ink: '#1c2330', refused: '#b3261e'
  };

  /* Du clair au fonce selon la part des services a portee. */
  function blue(share) {
    var a = parseInt(COLORS.low.slice(1), 16), b = parseInt(COLORS.high.slice(1), 16);
    var out = [16, 8, 0].map(function (k) {
      var x = (a >> k) & 255, y = (b >> k) & 255;
      return Math.round(x + (y - x) * share);
    });
    return '#' + ((1 << 24) | (out[0] << 16) | (out[1] << 8) | out[2]).toString(16).slice(1);
  }

  function drawPlan(canvas, project, color) {
    var ratio = window.devicePixelRatio || 1, side = canvas.width / ratio;
    var cell = Math.min(side / Math.max(project.w, project.h), side / 6);
    var ox = (side - project.w * cell) / 2, oy = (side - project.h * cell) / 2;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = color;
    var gap = cell >= 5 ? 1 : 0;
    for (var i = 0; i < project.cells.length; i += 2) {
      ctx.fillRect(ox + project.cells[i + 1] * cell, oy + project.cells[i] * cell, cell - gap, cell - gap);
    }
  }

  function planCanvas(project, side) {
    var canvas = document.createElement('canvas'), ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(side * ratio);
    canvas.style.width = canvas.style.height = side + 'px';
    drawPlan(canvas, project, project.home ? COLORS.high : COLORS.utility);
    return canvas;
  }

  function view(api) {
    var problem, result, active = false, image = null;
    var first = null; // case d'etiquette de chaque batiment
    var selected = null; // { building: numero } | { project: numero } | { refused: { project, r, c } }

    var map = HC.carte({ draw: draw, pick: pick, hover: hover });
    var legend = ui.legend([
      { key: 'legend.utility', color: COLORS.utility, solution: true },
      { key: 'legend.alone', color: COLORS.alone, solution: true },
      { key: 'legend.low', color: COLORS.low, solution: true },
      { key: 'legend.high', color: COLORS.high, solution: true },
      { key: 'legend.near', color: COLORS.near, solution: true }
    ]);
    var detail = document.createElement('div');
    var gallery = document.createElement('div');
    gallery.className = 'gallery';
    var tiles = [];

    /* --- Carte --- */

    function highlighted() { return selected && selected.project !== undefined ? selected.project : -1; }

    function paintImage() {
      if (!active) return;
      var rgb = HC.carte.rgb, chosen = highlighted();
      var empty = rgb(COLORS.empty), dim = rgb(COLORS.dim), utility = rgb(COLORS.utility), alone = rgb(COLORS.alone);
      var shades = [alone];
      for (var k = 1; k <= result.best; k++) shades.push(rgb(blue(result.best > 1 ? (k - 1) / (result.best - 1) : 1)));
      var colors = result.buildings.map(function (b) {
        if (chosen >= 0 && b.project !== chosen) return dim;
        return problem.projects[b.project].home ? shades[b.served] : utility;
      });
      var grid = result.grid;
      for (var i = 0; i < grid.length; i++) image.set(i, grid[i] < 0 ? empty : colors[grid[i]]);
      image.commit();
    }

    /* Contour des cases d'un plan pose en [r, c]. */
    function outline(ctx, v, project, r, c) {
      var p = problem.projects[project];
      function has(x, y) { return x >= 0 && y >= 0 && x < p.h && y < p.w && p.plan[x * p.w + y]; }
      ctx.beginPath();
      for (var i = 0; i < p.cells.length; i += 2) {
        var x = p.cells[i], y = p.cells[i + 1], left = v.x(c + y), top = v.y(r + x);
        if (!has(x - 1, y)) { ctx.moveTo(left, top); ctx.lineTo(left + v.s, top); }
        if (!has(x + 1, y)) { ctx.moveTo(left, top + v.s); ctx.lineTo(left + v.s, top + v.s); }
        if (!has(x, y - 1)) { ctx.moveTo(left, top); ctx.lineTo(left, top + v.s); }
        if (!has(x, y + 1)) { ctx.moveTo(left + v.s, top); ctx.lineTo(left + v.s, top + v.s); }
      }
      ctx.stroke();
    }

    function draw(ctx, v) {
      if (!problem || !active) return;
      image.blit(ctx, v);
      var seen = v.visible(), W = problem.W, grid = result.grid, s = v.s, r, c;

      if (s >= 5) {
        // Trait entre deux cases voisines qui ne sont pas du meme batiment.
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, Math.min(s * 0.09, 3));
        ctx.beginPath();
        for (r = seen.r0; r < seen.r1; r++) {
          for (c = seen.c0; c < seen.c1; c++) {
            var k = grid[r * W + c];
            if (k < 0) continue;
            if (r + 1 < problem.H && grid[(r + 1) * W + c] >= 0 && grid[(r + 1) * W + c] !== k) {
              ctx.moveTo(v.x(c), v.y(r + 1)); ctx.lineTo(v.x(c + 1), v.y(r + 1));
            }
            if (c + 1 < W && grid[r * W + c + 1] >= 0 && grid[r * W + c + 1] !== k) {
              ctx.moveTo(v.x(c + 1), v.y(r)); ctx.lineTo(v.x(c + 1), v.y(r + 1));
            }
          }
        }
        ctx.stroke();
      }
      if (s >= 18) {
        ctx.fillStyle = '#ffffff';
        ctx.font = Math.min(12, s * 0.45) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (r = seen.r0; r < seen.r1; r++) {
          for (c = seen.c0; c < seen.c1; c++) {
            var b = grid[r * W + c];
            if (b >= 0 && first[b] === r * W + c) {
              // Encre sombre sur les bleus clairs, blanche ailleurs.
              var at = result.buildings[b];
              ctx.fillStyle = problem.projects[at.project].home && at.served <= result.best / 2 ? COLORS.ink : '#ffffff';
              ctx.fillText(String(result.buildings[b].project), v.x(c + 0.5), v.y(r + 0.5));
            }
          }
        }
      }

      if (selected && selected.building !== undefined) drawChosen(ctx, v, selected.building, seen);
      if (selected && selected.refused) {
        var f = selected.refused;
        ctx.strokeStyle = COLORS.refused;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        outline(ctx, v, f.project, f.r, f.c);
        ctx.setLineDash([]);
      }
    }

    /* La zone de marche du batiment k : ses cases, et son plan, marques dans un rectangle autour de lui. */
    var lastArea = null;
    function area(k) {
      if (lastArea && lastArea.k === k && lastArea.result === result) return lastArea;
      var b = result.buildings[k], p = problem.projects[b.project], cells = Sim.reach(problem, p), D = problem.D;
      var top = b.r - D, left = b.c - D, h = p.h + 2 * D, w = p.w + 2 * D;
      var inside = new Uint8Array((h + 2) * (w + 2)); // bordure vide d'une case
      function mark(list) {
        for (var i = 0; i < list.length; i += 2) {
          var r = b.r + list[i], c = b.c + list[i + 1];
          if (r >= 0 && c >= 0 && r < problem.H && c < problem.W) inside[(r - top + 1) * (w + 2) + c - left + 1] = 1;
        }
      }
      mark(cells);
      mark(p.cells);
      lastArea = { k: k, result: result, top: top, left: left, h: h, w: w, inside: inside };
      return lastArea;
    }

    /* Teinte sur les cases libres seulement, pour garder la couleur des batiments ; contour tout autour. */
    function drawArea(ctx, v, k, seen) {
      var a = area(k), n = a.w + 2, edges = [];
      ctx.fillStyle = 'rgba(0, 184, 148, .25)';
      for (var y = 0; y < a.h; y++) {
        for (var x = 0; x < a.w; x++) {
          var i = (y + 1) * n + x + 1, r = a.top + y, c = a.left + x;
          if (!a.inside[i] || r < seen.r0 || r >= seen.r1 || c < seen.c0 || c >= seen.c1) continue;
          var left = v.x(c), up = v.y(r), s = v.s;
          if (result.grid[r * problem.W + c] < 0) ctx.fillRect(left, up, s, s);
          if (!a.inside[i - n]) edges.push(left, up, left + s, up);
          if (!a.inside[i + n]) edges.push(left, up + s, left + s, up + s);
          if (!a.inside[i - 1]) edges.push(left, up, left, up + s);
          if (!a.inside[i + 1]) edges.push(left + s, up, left + s, up + s);
        }
      }
      ctx.strokeStyle = COLORS.near;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (var e = 0; e < edges.length; e += 4) { ctx.moveTo(edges[e], edges[e + 1]); ctx.lineTo(edges[e + 2], edges[e + 3]); }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function drawChosen(ctx, v, k, seen) {
      var b = result.buildings[k];
      drawArea(ctx, v, k, seen);
      ctx.strokeStyle = COLORS.near;
      ctx.lineWidth = 2;
      partners(k).forEach(function (other) {
        var o = result.buildings[other];
        outline(ctx, v, o.project, o.r, o.c);
      });
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.5;
      outline(ctx, v, b.project, b.r, b.c);
    }

    /* Ce qui compte pour un batiment : les services pour une habitation, les habitations pour un service. */
    var lastPartners = null;
    function partners(k) {
      if (lastPartners && lastPartners.k === k && lastPartners.result === result) return lastPartners.list;
      var home = problem.projects[result.buildings[k].project].home;
      var list = Sim.neighbours(problem, result, k).filter(function (other) {
        return problem.projects[result.buildings[other].project].home !== home;
      }).sort(function (a, b) { return a - b; });
      lastPartners = { k: k, result: result, list: list };
      return list;
    }

    function cellAt(x, y) {
      var r = Math.floor(y), c = Math.floor(x);
      return problem && active && r >= 0 && c >= 0 && r < problem.H && c < problem.W ? r * problem.W + c : -1;
    }

    function hover(x, y) {
      var i = cellAt(x, y);
      if (i < 0) return null;
      var lines = [t('cell', { r: String(Math.floor(i / problem.W)), c: String(i % problem.W) })];
      var k = result.grid[i];
      if (k < 0) return lines;
      var b = result.buildings[k], p = problem.projects[b.project];
      lines.push(t('hover.building', { id: String(b.id), project: String(b.project) }));
      lines.push(p.home ? t('hover.home', { capacity: p.value, served: b.served, points: b.points }) : t('hover.utility', { type: String(p.value) }));
      return lines;
    }

    function pick(x, y) {
      var i = cellAt(x, y);
      select(i >= 0 && result.grid[i] >= 0 ? { building: result.grid[i] } : null);
    }

    function select(s) {
      var before = highlighted();
      selected = s;
      if (highlighted() !== before) paintImage();
      api.refresh();
    }

    /* --- Panneaux --- */

    function kind(p, index) {
      return t(p.home ? 'project.home' : 'project.utility', { id: String(index), value: p.home ? p.value : String(p.value) });
    }

    function fillGallery() {
      gallery.textContent = '';
      tiles = problem.projects.map(function (p, id) {
        var tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'tile';
        tile.appendChild(planCanvas(p, 56));
        var name = ui.add(tile, 'span'), count = ui.add(tile, 'span');
        count.className = 'muted';
        tile.addEventListener('click', function () { select(highlighted() === id ? null : { project: id }); });
        gallery.appendChild(tile);
        return { el: tile, name: name, count: count };
      });
    }

    function labelGallery() {
      tiles.forEach(function (tile, id) {
        tile.name.textContent = kind(problem.projects[id], id);
        tile.count.textContent = active ? t('project.built', { n: result.built[id].count }) : '';
        tile.el.setAttribute('aria-pressed', String(highlighted() === id));
      });
    }

    function projectButton(id) {
      var button = ui.add(detail, 'button', t('detail.show', { id: String(id) }));
      button.type = 'button';
      button.addEventListener('click', function () { select({ project: id }); });
    }

    function buildingList(ids) {
      var tab = ui.table(['col.building', 'col.project', 'col.cell', 'col.value']);
      ids.slice(0, 200).forEach(function (k) {
        var b = result.buildings[k], p = problem.projects[b.project];
        var tr = ui.row(tab.body, [b.id, b.project, b.r + ', ' + b.c, p.home ? n(p.value) : p.value]);
        ui.clickable(tr, function () { select({ building: k }); map.show(b.r + 0.5, b.c + 0.5); });
      });
      detail.appendChild(tab.wrap);
      if (ids.length > 200) ui.add(detail, 'p', t('rows.cut', { n: 200 }));
    }

    function describe() {
      detail.textContent = '';
      if (selected && selected.project !== undefined) {
        var id = selected.project, p = problem.projects[id];
        ui.add(detail, 'strong', kind(p, id));
        ui.add(detail, 'p', t('detail.project', { rows: p.h, columns: p.w, cells: p.cells.length / 2 }));
        if (active) ui.add(detail, 'p', t(p.home ? 'detail.project.home' : 'detail.project.utility',
          { n: result.built[id].count, points: result.built[id].points }));
        detail.appendChild(planCanvas(p, 180));
        return;
      }
      if (selected && selected.refused) {
        var f = selected.refused;
        ui.add(detail, 'p', t('detail.refused', { project: String(f.project), r: String(f.r), c: String(f.c) }));
        projectButton(f.project);
        return;
      }
      if (selected) {
        var k = selected.building, b = result.buildings[k], q = problem.projects[b.project];
        ui.add(detail, 'strong', t('detail.building', { id: String(b.id), r: String(b.r), c: String(b.c) }));
        var list = partners(k);
        if (q.home) {
          ui.add(detail, 'p', t('detail.home', { capacity: q.value, served: b.served, total: problem.services, points: b.points }));
          var types = Array.from(new Set(list.map(function (o) { return problem.projects[result.buildings[o].project].value; })));
          types.sort(function (x, y) { return x - y; });
          if (types.length) ui.add(detail, 'p', t('detail.types', { list: types.join(', ') }));
        } else {
          var people = list.reduce(function (sum, o) { return sum + problem.projects[result.buildings[o].project].value; }, 0);
          ui.add(detail, 'p', t('detail.utility', { type: String(q.value), homes: list.length, residents: people }));
        }
        projectButton(b.project);
        if (list.length) buildingList(list);
        return;
      }
      var homes = problem.projects.filter(function (x) { return x.home; }).length;
      ui.add(detail, 'p', t('detail.instance', {
        rows: problem.H, columns: problem.W, distance: problem.D, homes: homes,
        utilities: problem.projects.length - homes, services: problem.services
      }));
      ui.add(detail, 'p', t(active ? 'detail.none' : 'detail.nosolution'));
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.projects', el: gallery }],

      load: function (p, r, hasSolution) {
        var fresh = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        selected = null;
        lastPartners = null;
        lastArea = null;
        // Sans solution il n'y a pas de ville a montrer : seulement les projets.
        map.el.hidden = !active;
        legend.el.hidden = !active;
        legend.show(active);
        gallery.parentNode.classList.add('wide');
        if (fresh) {
          image = HC.carte.image(p.H, p.W);
          map.setWorld(p.H, p.W);
          fillGallery();
        }
        first = new Int32Array(r.buildings.length);
        r.buildings.forEach(function (b, k) {
          var cells = p.projects[b.project].cells;
          first[k] = (b.r + cells[0]) * p.W + b.c + cells[1];
        });
        paintImage();
      },

      render: function () {
        map.redraw();
        labelGallery();
        describe();
      },

      stats: function () {
        var total = problem.H * problem.W;
        return [
          { label: 'stat.homes', value: n(result.homes), solution: true },
          { label: 'stat.utilities', value: n(result.utilities), solution: true },
          { label: 'stat.occupied', value: t('percent', { p: Math.round(1000 * result.occupied / total) / 10 }), solution: true },
          { label: 'stat.residents', value: n(result.residents), solution: true },
          { label: 'stat.services', value: n(result.present) + ' / ' + n(problem.services), solution: true }
        ];
      },

      focus: function (issue) {
        var f = issue.focus;
        if (!f) return;
        var p = problem.projects[f.project];
        select({ refused: f });
        map.frame(f.r - p.h - 3, f.c - p.w - 3, f.r + 2 * p.h + 3, f.c + 2 * p.w + 3);
      }
    };
  }

  HC.page({
    id: '2018-finale-city-plan',
    statement: { file: 'donnees/hashcode_2018_final_round.pdf', size: 499389 },
    instances: [
      { file: 'donnees/a_example.in', size: 52 },
      { file: 'donnees/b_short_walk.in', size: 4698 },
      { file: 'donnees/c_going_green.in', size: 27169 },
      { file: 'donnees/d_wide_selection.in', size: 3357 },
      { file: 'donnees/e_precise_fit.in', size: 942 },
      { file: 'donnees/f_different_footprints.in', size: 43106 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
