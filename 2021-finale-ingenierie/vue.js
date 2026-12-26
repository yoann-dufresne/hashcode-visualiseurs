/*
 * Vue du sujet Software engineering at scale : frise des ingenieurs, binaires et leurs services,
 * tableaux et detail.
 */
(function () {
  'use strict';

  var Sim = EngineerSim, t = HC.i18n.t, n = HC.i18n.n;
  var GREEN = '#00b894', ORANGE = '#f47230', BLUE = '#257de0', PURPLE = '#7b5cd6', INK = '#1c2330', RED = '#b3261e';
  var WAIT = '#d3d8e2', PLAIN = '#e1e5ec', BUSY = '#a6e6d6', MOVING = '#a9cbf4';
  var COLORS = { impl: GREEN, move: BLUE, 'new': PURPLE, wait: WAIT };
  var MAX_ROWS = 500, LABEL = 2, MIN_WIDTH = 16; // en cases : numero d'un binaire, ligne la plus courte

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: task | engineer | feature | binary | service, id, index }
    var bars = [], tasksOf, needs, order, lines, applied = 0, width = 1, rows = 0, perColumn = 1, shape = '', lastPanels = 0;
    var working, moving;

    var frise = HC.frise({
      label: function (r) { return n(r); },
      bars: function (r) { return bars[r]; },
      hover: hoverBar, pick: pickBar, overlay: overlay
    });
    var map = HC.carte({ draw: draw, pick: pick, hover: hover });

    var main = document.createElement('div');
    var gantt = add(main, 'section');
    add(gantt, 'h2').dataset.t = 'frise.title';
    gantt.appendChild(frise.el);
    gantt.appendChild(HC.ui.legend([
      { key: 'legend.impl', color: GREEN }, { key: 'legend.useless', color: ORANGE }, { key: 'legend.move', color: BLUE },
      { key: 'legend.new', color: PURPLE }, { key: 'legend.wait', color: WAIT }
    ], 'frise.help').el);
    add(main, 'h2').dataset.t = 'binaries.title';
    var note = add(main, 'p');
    note.className = 'muted';
    main.appendChild(map.el);
    var demandLegend = HC.ui.legend([{ key: 'legend.demand', color: BLUE }, { key: 'legend.busy', color: BUSY, solution: true },
      { key: 'legend.moving', color: MOVING, solution: true }]);
    var featureLegend = HC.ui.legend([{ key: 'legend.missing', color: ORANGE }, { key: 'legend.coded', color: GREEN, solution: true },
      { key: 'legend.other', color: PLAIN }]);
    main.appendChild(demandLegend.el);
    main.appendChild(featureLegend.el);

    var detail = document.createElement('div');
    var features = table(['col.feature', 'col.launched', 'col.points', 'col.users', 'col.difficulty', 'col.services']);
    var binaries = table(['col.binary', 'col.services', 'col.engineers', 'col.state']);

    function service(s) { return problem.services[s]; }
    function feature(f) { return problem.features[f]; }

    /* --- Etat a l'instant affiche --- */

    /* Services de chaque binaire : les deplacements sont appliques en avancant, tout est refait en reculant. */
    function place() {
      var list = result.moves;
      if (lines === null || (applied && list[applied - 1].time > time)) {
        lines = [];
        for (var b = 0; b < rows; b++) lines.push([]);
        for (var s = 0; s < problem.S; s++) lines[problem.home[s]].push(s);
        applied = 0;
      }
      while (applied < list.length && list[applied].time <= time) {
        var move = list[applied++];
        lines[move.from].splice(lines[move.from].indexOf(move.service), 1);
        lines[move.to].push(move.service);
      }
    }

    /* La tache d'un ingenieur en cours a l'instant affiche, ou undefined. */
    function current(e) {
      var list = result.timelines[e], lo = 0, hi = list.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (list[mid].end <= time) lo = mid + 1; else hi = mid;
      }
      return lo < list.length && list[lo].start <= time && time < problem.L ? list[lo] : undefined;
    }

    function occupy() {
      working = new Int32Array(rows);
      moving = new Uint8Array(rows);
      for (var e = 0; e < result.timelines.length; e++) {
        var x = current(e);
        if (!x) continue;
        if (x.kind === 'impl') working[x.binary]++;
        else if (x.kind === 'move') moving[x.from] = moving[x.to] = 1;
      }
    }

    function exists(b) { return b < problem.B || (result.created[b - problem.B] >= 0 && result.created[b - problem.B] <= time); }

    function binaryOf(s) {
      for (var b = 0; b < lines.length; b++) if (lines[b].indexOf(s) >= 0) return b;
      return -1;
    }

    /* Services de la fonction codes a l'instant affiche. */
    function coded(f) {
      var done = new Set();
      (tasksOf.get(f) || []).forEach(function (ref) {
        var x = result.timelines[ref[0]][ref[1]];
        if (x.end <= time) x.services.forEach(function (s) { done.add(s); });
      });
      return done;
    }

    /* La fonction que montre la selection, ou -1. */
    function shownFeature() {
      if (!selected) return -1;
      if (selected.kind === 'feature') return selected.id;
      if (selected.kind !== 'task') return -1;
      var x = result.timelines[selected.id][selected.index];
      return x.kind === 'impl' ? x.feature : -1;
    }

    /* --- Frise --- */

    function title(x) {
      if (x.kind === 'impl') return t('task.impl', { feature: feature(x.feature).name, binary: x.binary });
      if (x.kind === 'move') return t('task.move', { service: service(x.service), from: x.from, to: x.to });
      if (x.kind === 'new') return t('task.new', { binary: x.binary });
      return t('task.wait');
    }

    function hoverBar(r, at, bar) {
      if (!bar) return null;
      var x = result.timelines[r][bar.index];
      var words = [t('days.short', { id: r, from: x.start, to: x.end - 1 }), title(x)];
      if (x.kind === 'impl') words.push([feature(x.feature).difficulty, x.size, x.crowd].map(n).join(' + ') + ' = ' + n(x.end - x.start));
      return words;
    }

    function pickBar(r, at, bar) {
      if (r < 0) api.goTo(Math.round(at));
      else select(bar ? { kind: 'task', id: r, index: bar.index } : { kind: 'engineer', id: r });
    }

    function overlay(ctx, v) {
      if (!selected || !active) return;
      var h = Math.max(3, v.rowHeight);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      function frame(e, x) {
        ctx.strokeRect(v.x(x.start), v.y(e), Math.max(3, v.x(Math.min(x.end, problem.L)) - v.x(x.start)), h);
      }
      var f = shownFeature();
      if (selected.kind === 'engineer') ctx.strokeRect(v.left, v.y(selected.id), v.width - v.left - 1, h);
      else if (selected.kind === 'task') frame(selected.id, result.timelines[selected.id][selected.index]);
      else if (selected.kind === 'feature') {
        (tasksOf.get(f) || []).forEach(function (ref) { frame(ref[0], result.timelines[ref[0]][ref[1]]); });
      } else if (selected.kind === 'binary') {
        result.timelines.forEach(function (list, e) {
          list.forEach(function (x) {
            if (x.binary === selected.id || x.from === selected.id || x.to === selected.id) frame(e, x);
          });
        });
      }
      if (f >= 0 && result.launched[f] >= 0) { // le jour du lancement
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = RED;
        ctx.beginPath();
        ctx.moveTo(v.x(result.launched[f]), v.top);
        ctx.lineTo(v.x(result.launched[f]), v.height);
        ctx.stroke();
        ctx.restore();
      }
    }

    /*
     * --- Binaires : une ligne par binaire, ses services cote a cote ---
     * Quand ils sont nombreux, les binaires sont ranges en plusieurs colonnes de `perColumn` lignes,
     * separees par une case vide.
     */

    function left(b) { return Math.floor(b / perColumn) * (width + 1); }
    function line(b) { return b % perColumn; }

    /* Cadre autour d'un binaire. */
    function outline(ctx, v, b) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(v.x(left(b)), v.y(line(b)), width * v.s, Math.max(3, v.s));
    }

    /* Amene le binaire `b`, et la case `c` de sa ligne, dans la partie visible. */
    function reveal(b, c) { map.show(line(b) + 0.5, left(b) + c); }

    function shade(share) {
      var k = 0.15 + 0.7 * share;
      return 'rgb(' + [37, 125, 224].map(function (c) { return Math.round(255 - (255 - c) * k); }).join(',') + ')';
    }

    function fit(ctx, words, x, y, max) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.strokeText(words, x, y, max);
      ctx.fillStyle = INK;
      ctx.fillText(words, x, y, max);
    }

    function draw(ctx, v) {
      if (!problem || !lines) return;
      var seen = v.visible(), f = shownFeature(), needed = null, done = null;
      if (f >= 0) {
        needed = new Set(feature(f).services);
        done = active ? coded(f) : new Set();
      }
      var top = 1;
      for (var k = 0; k < problem.S; k++) top = Math.max(top, problem.demand[k]);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '11px system-ui, sans-serif';
      var gap = v.s >= 6 ? 1 : 0;
      for (var b = 0; b < rows; b++) {
        var x0 = left(b), r = line(b);
        if (r < seen.r0 || r >= seen.r1 || x0 >= seen.c1 || x0 + width <= seen.c0 || !exists(b)) continue;
        var y = v.y(r);
        ctx.fillStyle = moving[b] ? MOVING : working[b] ? BUSY : '#f0f2f6';
        ctx.fillRect(v.x(x0), y, LABEL * v.s - gap, v.s - gap);
        if (v.s >= 11) {
          fit(ctx, working[b] ? n(b) + ' (' + n(working[b]) + ')' : n(b), v.x(x0 + LABEL / 2), y + v.s / 2, LABEL * v.s - 2);
        }
        var list = lines[b];
        for (var i = Math.max(0, seen.c0 - x0 - LABEL); i < Math.min(list.length, seen.c1 - x0 - LABEL); i++) {
          var k = list[i], x = v.x(x0 + LABEL + i);
          ctx.fillStyle = needed ? (needed.has(k) ? (done.has(k) ? GREEN : ORANGE) : PLAIN) : shade(problem.demand[k] / top);
          ctx.fillRect(x, y, v.s - gap, v.s - gap);
          if (v.s >= 40) fit(ctx, service(k), x + v.s / 2, y + v.s / 2, v.s - 4);
          if (selected && selected.kind === 'service' && selected.id === k) {
            ctx.strokeStyle = INK;
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, Math.max(3, v.s), Math.max(3, v.s));
          }
        }
      }
      var chosen = !selected ? undefined : selected.kind === 'binary' ? selected.id
        : selected.kind === 'task' ? result.timelines[selected.id][selected.index].binary : undefined;
      if (chosen !== undefined && exists(chosen)) outline(ctx, v, chosen);
    }

    function at(x, y) {
      var c = Math.floor(x), r = Math.floor(y);
      if (!problem || c < 0 || r < 0 || r >= perColumn) return null;
      var b = Math.floor(c / (width + 1)) * perColumn + r;
      c %= width + 1;
      if (b >= rows || c === width || !exists(b)) return null;
      if (c < LABEL) return { binary: b };
      return c - LABEL < lines[b].length ? { binary: b, service: lines[b][c - LABEL] } : { binary: b };
    }

    function hover(x, y) {
      var cell = at(x, y);
      if (!cell) return null;
      var words = [t('one.binary', { id: cell.binary }), t('binary.short', { n: lines[cell.binary].length })];
      if (working[cell.binary]) words.push(t('binary.working', { n: working[cell.binary] }));
      if (moving[cell.binary]) words.push(t('binary.moving'));
      if (cell.service !== undefined) words.push(t('service.short', { name: service(cell.service), n: problem.demand[cell.service] }));
      return words;
    }

    function pick(x, y) {
      var cell = at(x, y);
      select(!cell ? null : cell.service === undefined ? { kind: 'binary', id: cell.binary } : { kind: 'service', id: cell.service });
    }

    /* --- Selection --- */

    function select(s, reveal) {
      selected = s;
      lastPanels = 0;
      if (reveal) show();
      api.refresh();
    }

    function show() {
      var k = selected.kind;
      if (k === 'engineer') frise.show(selected.id);
      else if (k === 'task') {
        var x = result.timelines[selected.id][selected.index];
        frise.show(selected.id, x.start, Math.min(x.end, problem.L));
        if (x.binary !== undefined) reveal(x.binary, LABEL / 2);
      } else if (k === 'feature') {
        var first = (tasksOf.get(selected.id) || [])[0];
        if (first) frise.show(first[0]);
      } else if (k === 'binary') reveal(selected.id, LABEL / 2);
      else if (k === 'service') {
        var b = binaryOf(selected.id);
        reveal(b, LABEL + lines[b].indexOf(selected.id) + 0.5);
      }
    }

    /* --- Detail --- */

    function button(parent, label, s) {
      var b = add(parent, 'button', label);
      b.type = 'button';
      b.addEventListener('click', function () { select(s, true); });
      parent.appendChild(document.createTextNode(' '));
    }

    function pickRow(body, cells, s) {
      var tr = row(body, cells);
      clickable(tr, function () { select(s, true); });
      return tr;
    }

    function describeTask(e, index) {
      var x = result.timelines[e][index];
      add(detail, 'p', title(x));
      add(detail, 'p', t('detail.days', { from: x.start, to: x.end - 1, total: x.end - x.start }));
      if (x.end > problem.L) add(detail, 'p', t('detail.late')).className = 'muted';
      if (x.kind === 'impl') {
        add(detail, 'p', t('task.sum', { d: feature(x.feature).difficulty, r: x.size, c: x.crowd, total: x.end - x.start }));
        add(detail, 'p', x.services.length ? t('detail.coded', { names: x.services.slice(0, 50).map(service).join(', '), n: x.services.length })
          : t('detail.noservice'));
        if (x.useless) add(detail, 'p', t('detail.useless')).className = 'invalid';
      }
      var p = add(detail, 'p');
      button(p, t('one.engineer', { id: e }), { kind: 'engineer', id: e });
      if (x.kind === 'impl') button(p, t('one.feature', { name: feature(x.feature).name }), { kind: 'feature', id: x.feature });
      if (x.kind === 'move') button(p, t('one.service', { name: service(x.service) }), { kind: 'service', id: x.service });
      if (x.kind === 'impl') button(p, t('one.binary', { id: x.binary }), { kind: 'binary', id: x.binary });
    }

    function describeEngineer(e) {
      var tab = table(['col.task', 'col.first', 'col.length']);
      result.timelines[e].slice(0, MAX_ROWS).forEach(function (x, i) {
        var tr = pickRow(tab.body, [title(x), n(x.start), n(x.end - x.start)], { kind: 'task', id: e, index: i });
        if (x.start > time) tr.className = 'done';
      });
      detail.appendChild(tab.wrap);
    }

    function describeFeature(f) {
      var x = feature(f), day = active ? result.launched[f] : -1;
      add(detail, 'p', t('detail.feature', { d: x.difficulty, users: x.users, n: x.services.length }));
      if (active) {
        add(detail, 'p', day < 0 ? t('detail.never') : t('detail.launched', { day: day, points: x.users * (problem.L - day) })).className = day < 0 ? 'invalid' : '';
      }
      var done = active ? coded(f) : new Set();
      var tab = table(active ? ['col.service', 'col.binary', 'col.state'] : ['col.service', 'col.binary']);
      Array.from(x.services.slice(0, MAX_ROWS)).forEach(function (s) {
        var cells = [service(s), n(binaryOf(s))];
        if (active) cells.push(t(done.has(s) ? 'state.coded' : 'state.missing'));
        pickRow(tab.body, cells, { kind: 'service', id: s });
      });
      detail.appendChild(tab.wrap);
      var tasks = tasksOf.get(f);
      if (!tasks) return;
      var list = table(['col.engineer', 'col.binary', 'col.first', 'col.length']);
      tasks.slice(0, MAX_ROWS).forEach(function (ref) {
        var w = result.timelines[ref[0]][ref[1]];
        pickRow(list.body, [n(ref[0]), n(w.binary), n(w.start), n(w.end - w.start)], { kind: 'task', id: ref[0], index: ref[1] });
      });
      detail.appendChild(list.wrap);
    }

    function describeServices(list) {
      var tab = table(['col.service', 'col.features']);
      list.slice(0, MAX_ROWS).forEach(function (s) { pickRow(tab.body, [service(s), n(problem.demand[s])], { kind: 'service', id: s }); });
      detail.appendChild(tab.wrap);
    }

    function describeBinary(b) {
      add(detail, 'p', t('binary.short', { n: lines[b].length }));
      if (working[b]) add(detail, 'p', t('binary.working', { n: working[b] }));
      if (moving[b]) add(detail, 'p', t('binary.moving'));
      describeServices(lines[b]);
    }

    function describeService(s) {
      var b = binaryOf(s);
      add(detail, 'p', t('detail.service', { n: problem.demand[s] }));
      var p = add(detail, 'p');
      button(p, t('one.binary', { id: b }), { kind: 'binary', id: b });
      var tab = table(['col.feature', 'col.users']);
      (needs[s] || []).slice(0, MAX_ROWS).forEach(function (f) {
        pickRow(tab.body, [feature(f).name, n(feature(f).users)], { kind: 'feature', id: f });
      });
      detail.appendChild(tab.wrap);
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { days: problem.L, engineers: problem.G, services: problem.S, binaries: problem.B, features: problem.F }));
      add(detail, 'p', t('detail.create', { n: problem.N }));
      add(detail, 'p', t('detail.ceiling', { points: Sim.ceiling(problem) }));
      if (active) {
        var total = { impl: 0, move: 0, 'new': 0, wait: 0 }, useless = 0;
        result.timelines.forEach(function (list) {
          list.forEach(function (x) { total[x.kind]++; if (x.useless) useless++; });
        });
        add(detail, 'p', t('detail.result', { launched: result.times.length, features: problem.F, engineers: result.timelines.length, total: problem.G }));
        add(detail, 'p', t('detail.kinds', { impl: total.impl, move: total.move, created: total['new'], wait: total.wait }));
        add(detail, 'p', t('detail.wasted', { n: useless }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      var k = selected.kind, id = selected.id;
      var head = k === 'task' || k === 'engineer' ? t('one.engineer', { id: id })
        : k === 'binary' ? t('one.binary', { id: id })
        : k === 'feature' ? t('one.feature', { name: feature(id).name }) : t('one.service', { name: service(id) });
      add(detail, 'strong', head);
      if (k === 'task') describeTask(id, selected.index);
      else ({ engineer: describeEngineer, feature: describeFeature, binary: describeBinary, service: describeService })[k](id);
    }

    /* --- Tableaux --- */

    function listFeatures() {
      var f = shownFeature();
      features.body.textContent = '';
      order.forEach(function (id) {
        var x = feature(id), day = active ? result.launched[id] : -1;
        var tr = pickRow(features.body, [x.name, day < 0 ? '-' : n(day), day < 0 ? '-' : n(x.users * (problem.L - day)),
          n(x.users), n(x.difficulty), n(x.services.length)], { kind: 'feature', id: id });
        tr.className = id === f ? 'selected' : active && (day < 0 || day > time) ? 'done' : '';
      });
    }

    function listBinaries() {
      var scroll = binaries.wrap.scrollTop;
      binaries.body.textContent = '';
      for (var b = 0; b < rows && binaries.body.rows.length < MAX_ROWS; b++) {
        if (!exists(b)) continue;
        var tr = pickRow(binaries.body, [n(b), n(lines[b].length), n(working[b]), moving[b] ? t('state.moving') : '-'], { kind: 'binary', id: b });
        if (selected && selected.kind === 'binary' && selected.id === b) tr.className = 'selected';
      }
      binaries.wrap.scrollTop = scroll;
    }

    /* Ce qui ne depend que de l'instance. */
    function prepare() {
      needs = [];
      problem.features.forEach(function (x, f) {
        x.services.forEach(function (s) { (needs[s] = needs[s] || []).push(f); });
      });
    }

    return {
      main: main,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.features', el: features.wrap }, { title: 'panel.binaries', el: binaries.wrap }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        lastPanels = 0;
        if (changed) prepare();

        // Les binaires dont la creation aboutit avant le terme.
        rows = p.B;
        r.created.forEach(function (day, i) { if (day >= 0) rows = Math.max(rows, p.B + i + 1); });
        lines = null;
        place();
        occupy();

        tasksOf = new Map();
        bars = r.timelines.map(function (list, e) {
          return list.map(function (x, i) {
            if (x.kind === 'impl') {
              if (!tasksOf.has(x.feature)) tasksOf.set(x.feature, []);
              tasksOf.get(x.feature).push([e, i]);
            }
            return { start: x.start, end: Math.min(x.end, p.L), color: x.useless ? ORANGE : COLORS[x.kind], index: i };
          });
        });

        // Les fonctions lancees, dans l'ordre des lancements, puis les autres par nombre d'usagers.
        order = Array.from(p.features.keys()).sort(function (a, b) {
          var da = r.launched[a], db = r.launched[b];
          if (da !== db) return da < 0 ? 1 : db < 0 ? -1 : da - db;
          return p.features[b].users - p.features[a].users || a - b;
        }).slice(0, MAX_ROWS);

        gantt.hidden = !active || !r.timelines.length;
        frise.setData(gantt.hidden ? 0 : r.timelines.length, p.L);
        demandLegend.show(active);
        featureLegend.show(active);

        // Largeur de la grille : le binaire le plus fourni a un instant quelconque.
        var sizes = new Int32Array(rows), widest = 0;
        for (var s = 0; s < p.S; s++) sizes[p.home[s]]++;
        sizes.forEach(function (x) { widest = Math.max(widest, x); });
        r.moves.forEach(function (m) {
          sizes[m.from]--;
          widest = Math.max(widest, ++sizes[m.to]);
        });
        width = Math.max(MIN_WIDTH, LABEL + widest);
        // Une carte environ deux fois plus large que haute.
        var columns = Math.max(1, Math.round(Math.sqrt(2 * rows / (width + 1))));
        perColumn = Math.ceil(rows / columns);
        columns = Math.ceil(rows / perColumn);
        if (changed || shape !== rows + ' ' + width) {
          shape = rows + ' ' + width;
          map.setWorld(perColumn, columns * (width + 1) - 1);
        } else map.redraw();
      },

      render: function (now, playing) {
        time = Math.floor(now);
        place();
        occupy();
        note.textContent = shownFeature() < 0 ? t('binaries.help') : t('binaries.feature', { name: feature(shownFeature()).name });
        demandLegend.el.hidden = shownFeature() >= 0;
        featureLegend.el.hidden = shownFeature() < 0;
        map.redraw();
        if (active) frise.cursor(now);
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastPanels < 250) return;
        lastPanels = clock;
        listFeatures();
        listBinaries();
        describe();
      },

      stats: function (now) {
        if (!active) {
          return [{ label: 'stat.days', value: n(problem.L) }, { label: 'stat.engineers', value: n(problem.G) },
            { label: 'stat.services', value: n(problem.S) }, { label: 'stat.binaries', value: n(problem.B) },
            { label: 'stat.features', value: n(problem.F) }];
        }
        var p = Sim.progress(result, now), count = problem.B;
        result.created.forEach(function (day) { if (day >= 0 && day <= now) count++; });
        return [
          { label: 'stat.launched', value: n(p.launched) + ' / ' + n(problem.F) },
          { label: 'stat.atwork', value: n(result.atWork[now]) + ' / ' + n(result.timelines.length) },
          { label: 'stat.binaries', value: n(count) },
          { label: 'stat.score', value: n(p.score) }
        ];
      },

      focus: function (issue) {
        if (!issue.focus || issue.focus.id >= result.timelines.length) return;
        selected = issue.focus;
        lastPanels = 0;
        show();
      }
    };
  }

  HC.page({
    id: '2021-finale-ingenierie',
    statement: { file: 'donnees/hashcode_2021_final_round.pdf', size: 393359 },
    instances: [
      { file: 'donnees/b_breadth_of_choice.in.txt', size: 355598 },
      { file: 'donnees/a_example.in.txt', size: 75 },
      { file: 'donnees/c_constrained_optimisation.in.txt', size: 225323 },
      { file: 'donnees/d_distinction.in.txt', size: 276046 },
      { file: 'donnees/e_expectation_maximisation.in.txt', size: 4157 },
      { file: 'donnees/f_five_thousand.in.txt', size: 137358 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
