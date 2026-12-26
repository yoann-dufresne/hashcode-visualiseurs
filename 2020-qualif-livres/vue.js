/*
 * Vue du sujet Book scanning : frise des bibliotheques, grille des livres, tableaux et detail.
 */
(function () {
  'use strict';

  var Sim = BookSim, t = HC.i18n.t, n = HC.i18n.n, rgb = HC.carte.rgb;
  var BLUE = '#257de0', ORANGE = '#f47230', INK = '#1c2330', SIGN = '#e0a100';
  var GREY = '#9aa6bb', NOWHERE = '#f1f2f5', IGNORED = '#d3d8e2', HELD = '#7a1fa2';
  var MAX_ROWS = 250, MAX_LINKS = 40;

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  /* Huit teintes, de la plus claire (livre qui vaut peu) a la couleur pleine. */
  function shades(hex) {
    var v = parseInt(hex.slice(1), 16), from = [v >> 16, (v >> 8) & 255, v & 255];
    return [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) {
      var k = 0.35 + 0.65 * i / 7;
      return rgb('#' + from.map(function (c) { return (256 + Math.round(255 - (255 - c) * k)).toString(16).slice(1); }).join(''));
    });
  }

  var WAITING = shades(GREY), SENT = shades(BLUE), TWICE = shades(ORANGE);

  function view(api) {
    var problem, result, ceiling, active = false;
    var time = 0, selected = null; // { kind: lib | book, id }
    var order, spot, level, columns, image, painted = '';
    var holders = null;            // bibliotheques de chaque livre, calculees au premier besoin
    var rankOf = new Map();        // bibliotheque -> rang d'inscription
    var bars = [], marks = [];     // barres par rang ; envois du livre choisi
    var listed = -1, lastTables = 0;

    var frise = HC.frise({
      label: function (r) { return String(result.signups[r].lib); },
      bars: function (r) { return bars[r]; },
      hover: hoverSignup, pick: pickSignup, overlay: overlay
    });
    var map = HC.carte({ draw: draw, pick: pick, hover: hover, max: 90 });

    var main = document.createElement('div');
    var gantt = add(main, 'section');
    add(gantt, 'h2').dataset.t = 'frise.title';
    gantt.appendChild(frise.el);
    gantt.appendChild(HC.ui.legend([
      { key: 'legend.signup', color: SIGN }, { key: 'legend.scan', color: BLUE }, { key: 'legend.ignored', color: IGNORED }
    ], 'frise.help').el);
    add(main, 'h2').dataset.t = 'books.title';
    var note = add(main, 'p');
    note.className = 'muted';
    note.dataset.t = 'books.help';
    main.appendChild(map.el);
    var legend = HC.ui.legend([
      { key: 'legend.waiting', color: GREY }, { key: 'legend.sent', color: BLUE, solution: true },
      { key: 'legend.twice', color: ORANGE, solution: true }, { key: 'legend.chosen', color: INK, solution: true },
      { key: 'legend.held', color: HELD }, { key: 'legend.nowhere', color: NOWHERE }
    ]);
    main.appendChild(legend.el);

    var detail = document.createElement('div');
    var libs = document.createElement('div');
    var plain = table(['col.lib', 'col.signup', 'col.rate', 'col.books', 'col.total']);
    var signups = table(['col.lib', 'col.days', 'col.sent', 'col.points']);
    libs.appendChild(plain.wrap);
    libs.appendChild(signups.wrap);

    function total(lib) {
      var sum = 0;
      for (var k = 0; k < lib.books.length; k++) sum += problem.scores[lib.books[k]];
      return sum;
    }

    function holdersOf(book) {
      if (!holders) {
        var from = new Int32Array(problem.B + 1);
        for (var i = 0; i < problem.B; i++) from[i + 1] = from[i] + ceiling.copies[i];
        var fill = from.slice(), list = new Int32Array(from[problem.B]);
        problem.libs.forEach(function (lib, id) {
          for (var k = 0; k < lib.books.length; k++) list[fill[lib.books[k]]++] = id;
        });
        holders = { from: from, list: list };
      }
      return Array.from(holders.list.subarray(holders.from[book], holders.from[book + 1]));
    }

    /* Jour d'envoi du k-ieme livre d'une inscription, ou -1 s'il part trop tard. */
    function dayOf(s, k) {
      return k < s.scanned ? s.ready + Math.floor(k / problem.libs[s.lib].M) : -1;
    }

    /* Inscription en cours a l'instant affiche (ou la derniere). */
    function current() { return Math.max(0, Math.min(result.signups.length - 1, Sim.signed(result, time))); }

    /* --- Frise --- */

    function about(r) {
      var s = result.signups[r];
      var out = [t('one.lib', { id: String(s.lib) }), t('signup.short', { rank: r + 1, from: s.start, to: s.ready - 1 })];
      out.push(s.ready >= problem.D ? t('signup.late') : t('scan.short', { n: s.scanned, from: s.ready, to: s.stop - 1 }));
      return out;
    }

    function hoverSignup(r) { return about(r); }

    function pickSignup(r, at) {
      if (r < 0) api.goTo(Math.round(at));
      else select({ kind: 'lib', id: result.signups[r].lib });
    }

    function overlay(ctx, v) {
      if (!selected || !active) return;
      var h = v.rowHeight;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      if (selected.kind === 'lib') {
        var r = rankOf.get(selected.id);
        if (r !== undefined) ctx.strokeRect(v.left, v.y(r), v.width - v.left - 1, Math.max(3, h));
        return;
      }
      // Les jours ou le livre choisi est envoye.
      ctx.fillStyle = INK;
      marks.forEach(function (m) {
        ctx.fillRect(v.x(m.day), v.y(m.rank), Math.max(3, v.x(m.day + 1) - v.x(m.day)), Math.max(3, h));
      });
    }

    /* --- Grille des livres --- */

    function shade(book) {
      if (!ceiling.copies[book]) return rgb(NOWHERE);
      var first = active ? result.firstDay[book] : -1;
      if (first < 0 || first >= time) return WAITING[level[book]];
      var second = result.secondDay[book];
      return second >= 0 && second < time ? TWICE[level[book]] : SENT[level[book]];
    }

    function paint() {
      var key = [time, active, selected ? selected.kind + selected.id : ''].join(' ');
      if (painted === key) return;
      painted = key;
      for (var p = 0; p < problem.B; p++) image.set(p, shade(order[p]));
      if (selected && selected.kind === 'lib') {
        var lib = problem.libs[selected.id], r = rankOf.get(selected.id);
        for (var k = 0; k < lib.books.length; k++) image.set(spot[lib.books[k]], rgb(HELD));
        if (r !== undefined) {
          var s = result.signups[r];
          for (var j = 0; j < s.scanned; j++) if (dayOf(s, j) < time) image.set(spot[s.books[j]], rgb(INK));
        }
      }
      image.commit();
    }

    function draw(ctx, v) {
      if (!problem) return;
      paint();
      image.blit(ctx, v);
      if (v.s >= 6) { // separation des cases
        var seen = v.visible();
        ctx.fillStyle = '#fff';
        for (var c = seen.c0; c <= seen.c1; c++) ctx.fillRect(v.x(c), v.y(seen.r0), 1, v.y(seen.r1) - v.y(seen.r0));
        for (var r = seen.r0; r <= seen.r1; r++) ctx.fillRect(v.x(seen.c0), v.y(r), v.x(seen.c1) - v.x(seen.c0), 1);
      }
      if (v.s >= 34) {
        var box = v.visible();
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var y = box.r0; y < box.r1; y++) {
          for (var x = box.c0; x < box.c1 && y * columns + x < problem.B; x++) {
            var book = order[y * columns + x];
            ctx.fillStyle = INK;
            ctx.fillRect(v.x(x + 0.5) - 14, v.y(y + 0.5) - 13, 28, 26);
            ctx.fillStyle = '#fff';
            ctx.fillText(String(book), v.x(x + 0.5), v.y(y + 0.5) - 6);
            ctx.fillText(t('points.short', { n: problem.scores[book] }), v.x(x + 0.5), v.y(y + 0.5) + 6);
          }
        }
      }
      if (selected && selected.kind === 'book') {
        var p = spot[selected.id], size = Math.max(v.s, 6);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(v.x(p % columns + 0.5) - size / 2 - 1, v.y(Math.floor(p / columns) + 0.5) - size / 2 - 1, size + 2, size + 2);
      }
    }

    function at(x, y) {
      var c = Math.floor(x), r = Math.floor(y), p = r * columns + c;
      return problem && c >= 0 && c < columns && r >= 0 && p < problem.B ? order[p] : -1;
    }

    function hover(x, y) {
      var book = at(x, y);
      if (book < 0) return null;
      var out = [t('one.book', { id: String(book) }), t('book.short', { score: problem.scores[book], copies: ceiling.copies[book] })];
      if (active) {
        var first = result.firstDay[book];
        out.push(first < 0 ? t('book.never') : t('book.first', { day: first, lib: String(result.signups[result.firstBy[book]].lib) }));
      }
      return out;
    }

    function pick(x, y) {
      var book = at(x, y);
      select(book < 0 ? null : { kind: 'book', id: book });
    }

    /* --- Selection --- */

    function mark() {
      marks = [];
      if (!active || !selected || selected.kind !== 'book') return;
      result.signups.forEach(function (s, rank) {
        for (var k = 0; k < s.scanned; k++) if (s.books[k] === selected.id) marks.push({ rank: rank, day: dayOf(s, k) });
      });
    }

    function select(s, reveal) {
      selected = s;
      mark();
      if (reveal) show();
      api.refresh();
    }

    function show() {
      if (!selected) return;
      if (selected.kind === 'book') {
        var p = spot[selected.id];
        map.show(Math.floor(p / columns) + 0.5, p % columns + 0.5);
        if (marks.length) frise.show(marks[0].rank, marks[0].day, marks[0].day + 1);
        return;
      }
      var r = rankOf.get(selected.id);
      if (r === undefined) return;
      var s = result.signups[r];
      frise.show(r, s.start, Math.max(s.stop, s.ready));
    }

    /* --- Detail --- */

    function button(parent, label, s) {
      var b = add(parent, 'button', label);
      b.type = 'button';
      b.addEventListener('click', function () { select(s, true); });
      parent.appendChild(document.createTextNode(' '));
    }

    function describeLib(id) {
      var lib = problem.libs[id], r = rankOf.get(id);
      add(detail, 'p', t('detail.lib', { signup: lib.T, rate: lib.M, books: lib.books.length, total: total(lib) }));
      var tab, list;
      if (r === undefined) {
        if (active) add(detail, 'p', t('detail.unlisted'));
        list = Array.from(lib.books).sort(function (a, b) { return problem.scores[b] - problem.scores[a] || a - b; });
        tab = table(['col.book', 'col.score']);
        list.slice(0, MAX_ROWS).forEach(function (b) {
          clickable(row(tab.body, [b, problem.scores[b]]), function () { select({ kind: 'book', id: b }, true); });
        });
      } else {
        var s = result.signups[r];
        add(detail, 'p', t('detail.signup', { rank: r + 1, from: s.start, to: s.ready - 1 }));
        add(detail, 'p', s.ready >= problem.D ? t('signup.late')
          : t('detail.scan', { listed: s.books.length, scanned: s.scanned, points: s.points }));
        list = Array.from({ length: s.books.length }, function (_, k) { return k; });
        var next = 0;
        while (next < s.scanned - 1 && dayOf(s, next) < time) next++;
        tab = table(['col.book', 'col.score', 'col.day', 'col.status']);
        HC.ui.around(list, next, MAX_ROWS).forEach(function (k) {
          var b = s.books[k], day = dayOf(s, k);
          var mine = result.firstBy[b] === r;
          var tr = row(tab.body, [b, problem.scores[b], day < 0 ? '-' : n(day),
            day < 0 ? t('status.late') : mine ? t('status.counted') : t('status.again', { lib: String(result.signups[result.firstBy[b]].lib) })]);
          tr.className = day < 0 || !mine ? 'failed' : day >= time ? 'done' : '';
          clickable(tr, function () { select({ kind: 'book', id: b }, true); });
        });
      }
      detail.appendChild(tab.wrap);
      if (list.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeBook(id) {
      var list = holdersOf(id);
      add(detail, 'p', t('detail.book', { score: problem.scores[id], copies: list.length }));
      if (active) {
        var first = result.firstDay[id];
        add(detail, 'p', first < 0 ? t('book.never')
          : t('book.first', { day: first, lib: String(result.signups[result.firstBy[id]].lib) }) + '.');
        if (marks.length > 1) add(detail, 'p', t('detail.again', { n: marks.length })).className = 'invalid';
      }
      var p = add(detail, 'p');
      list.slice(0, MAX_LINKS).forEach(function (lib) { button(p, t('one.lib', { id: String(lib) }), { kind: 'lib', id: lib }); });
      if (list.length > MAX_LINKS) p.appendChild(document.createTextNode('...'));
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { books: problem.B, libs: problem.L, days: problem.D }));
      add(detail, 'p', t('detail.ceiling', { points: ceiling.points, books: ceiling.books }));
      add(detail, 'p', t('detail.spread', { signupMin: ceiling.signup[0], signupMax: ceiling.signup[1], rateMin: ceiling.rate[0], rateMax: ceiling.rate[1] }));
      if (active) {
        add(detail, 'p', t('detail.result', { signups: result.signups.length, books: result.distinct }));
        add(detail, 'p', t('detail.waste', { twice: result.duplicates, late: result.late }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      add(detail, 'strong', t('one.' + selected.kind, { id: String(selected.id) }));
      (selected.kind === 'lib' ? describeLib : describeBook)(selected.id);
    }

    /* --- Tableaux --- */

    /* Les inscriptions autour de celle en cours ; reconstruit quand la fenetre change. */
    function listSignups() {
      var ranks = Array.from({ length: result.signups.length }, function (_, i) { return i; });
      var from = Math.max(0, Math.min(current() - (MAX_ROWS >> 1), ranks.length - MAX_ROWS));
      if (listed === from) return;
      listed = from;
      signups.body.textContent = '';
      ranks.slice(from, from + MAX_ROWS).forEach(function (r) {
        var s = result.signups[r];
        var tr = row(signups.body, [s.lib, t('days.range', { from: s.start, to: s.ready - 1 }), n(s.scanned), n(s.points)]);
        tr.dataset.rank = r;
        clickable(tr, function () { select({ kind: 'lib', id: s.lib }, true); });
      });
    }

    function updateTables() {
      if (active) {
        listSignups();
        Array.from(signups.body.rows).forEach(function (tr) {
          var r = Number(tr.dataset.rank), s = result.signups[r];
          tr.className = selected && selected.kind === 'lib' && selected.id === s.lib ? 'selected'
            : s.ready >= problem.D ? 'failed' : s.ready <= time ? 'done' : '';
        });
      } else {
        Array.from(plain.body.rows).forEach(function (tr, i) {
          tr.className = selected && selected.kind === 'lib' && selected.id === i ? 'selected' : '';
        });
      }
    }

    function prepare() {
      ceiling = Sim.ceiling(problem);
      var low = function (key) { return problem.libs.reduce(function (m, l) { return Math.min(m, l[key]); }, Infinity); };
      var high = function (key) { return problem.libs.reduce(function (m, l) { return Math.max(m, l[key]); }, 0); };
      ceiling.signup = [low('T'), high('T')];
      ceiling.rate = [low('M'), high('M')];
      holders = null;
      // Les livres par score decroissant ; huit teintes selon le score.
      order = Array.from({ length: problem.B }, function (_, i) { return i; }).sort(function (a, b) {
        return problem.scores[b] - problem.scores[a] || a - b;
      });
      spot = new Int32Array(problem.B);
      order.forEach(function (book, p) { spot[book] = p; });
      var min = problem.scores[order[problem.B - 1]], max = problem.scores[order[0]];
      level = Uint8Array.from(problem.scores, function (s) { return max > min ? Math.round(7 * (s - min) / (max - min)) : 5; });
      columns = Math.ceil(Math.sqrt(problem.B * 1.8));
      var rows = Math.ceil(problem.B / columns);
      image = HC.carte.image(rows, columns);
    }

    return {
      main: main,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.libs', el: libs }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        marks = [];
        painted = '';
        listed = -1;
        if (changed) prepare();
        legend.show(active);

        rankOf = new Map(r.signups.map(function (s, i) { return [s.lib, i]; }));
        bars = r.signups.map(function (s) {
          if (s.ready >= p.D) return s.start < p.D ? [{ start: s.start, end: Math.min(s.ready, p.D), color: IGNORED }] : [];
          var out = [{ start: s.start, end: s.ready, color: SIGN }];
          if (s.stop > s.ready) out.push({ start: s.ready, end: s.stop, color: BLUE });
          return out;
        });

        plain.wrap.hidden = active;
        signups.wrap.hidden = !active;
        plain.body.textContent = '';
        signups.body.textContent = '';
        if (!active) {
          p.libs.slice(0, MAX_ROWS).forEach(function (lib, id) {
            clickable(row(plain.body, [id, n(lib.T), n(lib.M), n(lib.books.length), n(total(lib))]), function () {
              select({ kind: 'lib', id: id }, true);
            });
          });
        }

        gantt.hidden = !active || !r.signups.length;
        frise.setData(gantt.hidden ? 0 : r.signups.length, p.D);
        if (changed) map.setWorld(Math.ceil(p.B / columns), columns); else map.redraw();
      },

      render: function (now, playing) {
        time = Math.floor(now);
        map.redraw();
        if (active) frise.cursor(now);
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateTables();
        describe();
      },

      stats: function (now) {
        if (!active) {
          return [{ label: 'stat.books', value: n(problem.B) }, { label: 'stat.libs', value: n(problem.L) }, { label: 'stat.days', value: n(problem.D) }];
        }
        var done = Sim.signed(result, now), s = result.signups[done];
        return [
          { label: 'stat.signed', value: n(done) + ' / ' + n(result.signups.length) },
          { label: 'stat.signing', value: s && s.start <= now && now < problem.D ? String(s.lib) : '-' },
          { label: 'stat.busy', value: n(result.busy[now]) },
          { label: 'stat.scanned', value: n(result.booksAt[now]) },
          { label: 'stat.score', value: n(result.scoreAt[now]) }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        mark();
        show();
      }
    };
  }

  HC.page({
    id: '2020-qualif-livres',
    statement: { file: 'donnees/hashcode_2020_qualification_round.pdf', size: 365432 },
    instances: [
      { file: 'donnees/b_read_on.txt', size: 989869 },
      { file: 'donnees/a_example.txt', size: 48 },
      { file: 'donnees/c_incunabula.txt', size: 1395099 },
      { file: 'donnees/d_tough_choices.txt', size: 1711627 },
      { file: 'donnees/e_so_many_books.txt', size: 3261816 },
      { file: 'donnees/f_libraries_of_the_world.txt', size: 3395335 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
