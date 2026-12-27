/*
 * Vue du sujet Streaming videos : remplissage des serveurs de cache, grille des liaisons,
 * tableaux et detail. Le sujet n'a pas de temps.
 */
(function () {
  'use strict';

  var Sim = VideoSim, t = HC.i18n.t, n = HC.i18n.n, rgb = HC.carte.rgb;
  var GREEN = '#00b894', ORANGE = '#f47230', BLUE = '#257de0', INK = '#1c2330', IDLE = '#c3ccdd';
  var MAX_ROWS = 500, SHADES = 8;

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function shades(hex) {
    var v = parseInt(hex.slice(1), 16), from = [v >> 16, (v >> 8) & 255, v & 255], out = [];
    for (var i = 0; i < SHADES; i++) {
      var k = 0.35 + 0.65 * i / (SHADES - 1);
      out.push(rgb('#' + from.map(function (c) { return (256 + Math.round(255 - (255 - c) * k)).toString(16).slice(1); }).join('')));
    }
    return out;
  }

  function percent(part, whole) { return t('percent', { p: whole ? Math.round(1000 * part / whole) / 10 : 0 }); }

  function view(api) {
    var problem, result, active = false;
    var selected = null; // { kind: cache | endpoint | video | link, id (liaison : son rang), video, cache }
    var bars = [], image = null, linkOf, linkEnd, cacheDegree, popular;

    var frise = HC.frise({
      label: function (r) { return n(r); },
      bars: function (r) { return bars[r]; },
      hover: hoverBar, pick: pickBar, overlay: overlay
    });
    var map = HC.carte({ draw: draw, pick: pick, hover: hover });

    var main = document.createElement('div');
    var store = add(main, 'section');
    add(store, 'h2').dataset.t = 'caches.title';
    var storeNote = add(store, 'p');
    storeNote.className = 'muted';
    storeNote.dataset.t = 'caches.help';
    store.appendChild(frise.el);
    store.appendChild(HC.ui.legend([
      { key: 'legend.useful', color: GREEN }, { key: 'legend.idle', color: ORANGE }
    ], 'caches.zoom').el);
    add(main, 'h2').dataset.t = 'links.title';
    var note = add(main, 'p');
    note.className = 'muted';
    main.appendChild(map.el);
    var before = HC.ui.legend([{ key: 'legend.link', color: BLUE }]);
    var after = HC.ui.legend([{ key: 'legend.saving', color: GREEN }, { key: 'legend.unused', color: IDLE }]);
    main.appendChild(before.el);
    main.appendChild(after.el);

    var detail = document.createElement('div');
    var caches = table(['col.cache', 'col.endpoints', 'col.videos', 'col.used', 'col.served', 'col.points']);
    var endpoints = table(['col.endpoint', 'col.dclatency', 'col.caches', 'col.requests', 'col.fromcache', 'col.points']);
    var videos = table(['col.video', 'col.size', 'col.requests', 'col.copies', 'col.fromcache', 'col.points']);

    /* Part du score due a un temps gagne, en points. */
    function points(saved) { return n(Math.round(saved * 1000 / problem.total)); }

    /* Point d'acces d'une liaison. */
    function endpointOf(l) { return linkEnd[l]; }

    /* --- Remplissage des caches --- */

    function hoverBar(r, at, bar) {
      var cache = result.caches[r];
      var head = t('one.cache', { id: r });
      if (!bar) return [head, t('cache.used', { used: cache.used, max: problem.X })];
      var i = bar.index, v = cache.videos[i];
      return [head, t('video.short', { id: v, size: problem.size[v] }),
        cache.served[i] ? t('video.serves', { n: cache.served[i], points: Math.round(cache.saved[i] * 1000 / problem.total) }) : t('video.idle')];
    }

    function pickBar(r, at, bar) {
      if (r < 0) return;
      select(bar ? { kind: 'video', id: result.caches[r].videos[bar.index], cache: r } : { kind: 'cache', id: r });
    }

    function overlay(ctx, v) {
      if (!selected || !active) return;
      var h = Math.max(3, v.rowHeight);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      if (selected.kind === 'cache') ctx.strokeRect(v.left, v.y(selected.id), v.width - v.left - 1, h);
      else if (selected.kind === 'link') ctx.strokeRect(v.left, v.y(problem.linkCache[selected.id]), v.width - v.left - 1, h);
      else if (selected.kind === 'video') {
        result.caches.forEach(function (cache, c) {
          var i = result.slot[c * problem.V + selected.id] - 1;
          if (i < 0) return;
          var bar = bars[c][i];
          ctx.strokeRect(v.x(bar.start), v.y(c), Math.max(3, v.x(bar.end) - v.x(bar.start)), h);
        });
      }
    }

    /* --- Grille des liaisons : une ligne par cache, une colonne par point d'acces --- */

    function paint() {
      var top = 0, l;
      for (l = 0; l < problem.linkCache.length; l++) {
        top = Math.max(top, active ? result.linkSaved[l] : problem.dc[endpointOf(l)] - problem.linkLatency[l]);
      }
      var colors = shades(active ? GREEN : BLUE), idle = rgb(IDLE);
      image = HC.carte.image(problem.C, problem.E);
      for (l = 0; l < problem.linkCache.length; l++) {
        var e = endpointOf(l);
        var value = active ? result.linkSaved[l] : problem.dc[e] - problem.linkLatency[l];
        // Racine carree pour le temps gagne : quelques liaisons en concentrent l'essentiel.
        var share = active ? Math.sqrt(value / (top || 1)) : value / (top || 1);
        image.set(problem.linkCache[l] * problem.E + e, value ? colors[Math.round(share * (SHADES - 1))] : idle);
      }
      image.commit();
    }

    function at(x, y) {
      var e = Math.floor(x), c = Math.floor(y);
      if (!problem || e < 0 || e >= problem.E || c < 0 || c >= problem.C) return null;
      var link = linkOf.get(c * problem.E + e);
      return { e: e, c: c, l: link === undefined ? -1 : link };
    }

    function mark(ctx, v, c, e) {
      var size = Math.max(v.s, 6);
      ctx.strokeRect(v.x(e + 0.5) - size / 2, v.y(c + 0.5) - size / 2, size, size);
    }

    function draw(ctx, v) {
      if (!image) return;
      image.blit(ctx, v);
      var seen = v.visible();
      if (v.s >= 8) {
        ctx.fillStyle = '#e3e7ee';
        for (var a = seen.c0; a <= seen.c1; a++) ctx.fillRect(v.x(a), v.y(seen.r0), 1, v.y(seen.r1) - v.y(seen.r0));
        for (var b = seen.r0; b <= seen.r1; b++) ctx.fillRect(v.x(seen.c0), v.y(b), v.x(seen.c1) - v.x(seen.c0), 1);
      }
      if (v.s >= 28) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var r = seen.r0; r < seen.r1; r++) {
          for (var c = seen.c0; c < seen.c1; c++) {
            var l = linkOf.get(r * problem.E + c);
            if (l === undefined) continue;
            var words = n(problem.linkLatency[l]) + ' ms';
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 3;
            ctx.strokeText(words, v.x(c + 0.5), v.y(r + 0.5), v.s - 2);
            ctx.fillStyle = INK;
            ctx.fillText(words, v.x(c + 0.5), v.y(r + 0.5), v.s - 2);
          }
        }
      }
      if (!selected) return;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      var width = problem.E * v.s, height = problem.C * v.s;
      if (selected.kind === 'cache') ctx.strokeRect(v.x(0), v.y(selected.id), width, Math.max(3, v.s));
      else if (selected.kind === 'endpoint') ctx.strokeRect(v.x(selected.id), v.y(0), Math.max(3, v.s), height);
      else if (selected.kind === 'link') mark(ctx, v, problem.linkCache[selected.id], endpointOf(selected.id));
      else if (active) {
        var by = problem.byVideo;
        for (var i = by.start[selected.id]; i < by.start[selected.id + 1]; i++) {
          var request = by.ids[i], link = result.from[request];
          if (link >= 0) mark(ctx, v, problem.linkCache[link], problem.endpoint[request]);
        }
      }
    }

    function hover(x, y) {
      var cell = at(x, y);
      if (!cell) return null;
      var lines = [t('pair.link', { cache: cell.c, endpoint: cell.e })];
      if (cell.l < 0) return lines.concat(t('link.none'));
      lines.push(t('link.short', { latency: problem.linkLatency[cell.l], dc: problem.dc[cell.e] }));
      if (active) {
        lines.push(t('link.serves', { n: result.linkServed[cell.l], points: Math.round(result.linkSaved[cell.l] * 1000 / problem.total) }));
      }
      return lines;
    }

    function pick(x, y) {
      var cell = at(x, y);
      select(!cell ? null : cell.l < 0 ? { kind: 'endpoint', id: cell.e } : { kind: 'link', id: cell.l });
    }

    /* --- Selection --- */

    function select(s, reveal) {
      selected = s;
      if (reveal) show();
      api.refresh();
    }

    function show() {
      var k = selected.kind, l;
      if (k === 'cache') {
        if (active) frise.show(selected.id);
        map.show(selected.id + 0.5, problem.E / 2);
      } else if (k === 'endpoint') {
        map.show(problem.C / 2, selected.id + 0.5);
      } else if (k === 'link') {
        l = selected.id;
        map.show(problem.linkCache[l] + 0.5, endpointOf(l) + 0.5);
        if (active) frise.show(problem.linkCache[l]);
      } else if (active) {
        var c = selected.cache !== undefined ? selected.cache
          : result.caches.findIndex(function (x, i) { return result.slot[i * problem.V + selected.id]; });
        if (c < 0) return;
        var bar = bars[c][result.slot[c * problem.V + selected.id] - 1];
        frise.show(c, bar.start, bar.end);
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
      clickable(row(body, cells), function () { select(s, true); });
    }

    function source(l) { return l < 0 ? t('from.dc') : t('one.cache', { id: problem.linkCache[l] }); }

    function describeCache(c) {
      add(detail, 'p', t('detail.cache', { endpoints: cacheDegree[c], max: problem.X }));
      if (!active) return;
      var cache = result.caches[c];
      add(detail, 'p', t('detail.filled', { videos: cache.videos.length, used: cache.used, max: problem.X, n: cache.requests, points: Math.round(cache.gain * 1000 / problem.total) }));
      if (!cache.line) add(detail, 'p', t('detail.unlisted')).className = 'muted';
      if (cache.refused) add(detail, 'p', t('detail.refused', { n: cache.refused })).className = 'invalid';
      if (!cache.videos.length) return;
      var tab = table(['col.video', 'col.size', 'col.served', 'col.points']);
      cache.videos.map(function (_, i) { return i; })
        .sort(function (a, b) { return cache.saved[b] - cache.saved[a] || a - b; })
        .slice(0, MAX_ROWS)
        .forEach(function (i) {
          var v = cache.videos[i];
          pickRow(tab.body, [n(v), n(problem.size[v]) + ' ' + t('mb'), n(cache.served[i]), points(cache.saved[i])], { kind: 'video', id: v, cache: c });
        });
      detail.appendChild(tab.wrap);
    }

    function describeEndpoint(e) {
      var first = problem.linkStart[e], last = problem.linkStart[e + 1], l;
      add(detail, 'p', t('detail.endpoint', { latency: problem.dc[e], caches: last - first, n: problem.endpointRequests[e] }));
      if (active) {
        add(detail, 'p', t('detail.endpoint.served', { share: percent(result.endpointServed[e], problem.endpointRequests[e]), points: Math.round(result.endpointSaved[e] * 1000 / problem.total) }));
      }
      if (last > first) {
        var links = table(active ? ['col.cache', 'col.latency', 'col.served', 'col.points'] : ['col.cache', 'col.latency']);
        for (l = first; l < Math.min(last, first + MAX_ROWS); l++) {
          var cells = [n(problem.linkCache[l]), n(problem.linkLatency[l]) + ' ms'];
          if (active) cells.push(n(result.linkServed[l]), points(result.linkSaved[l]));
          pickRow(links.body, cells, { kind: 'cache', id: problem.linkCache[l] });
        }
        detail.appendChild(links.wrap);
      }
      var by = problem.byEndpoint, sums = new Map();
      for (var i = by.start[e]; i < by.start[e + 1]; i++) {
        var r = by.ids[i], v = problem.video[r];
        var s = sums.get(v) || { video: v, n: 0, link: active ? result.from[r] : -1 };
        s.n += problem.count[r];
        sums.set(v, s);
      }
      add(detail, 'p', t('detail.requested', { n: sums.size }));
      var tab = table(active ? ['col.video', 'col.requests', 'col.source', 'col.latency'] : ['col.video', 'col.requests']);
      Array.from(sums.values()).sort(function (a, b) { return b.n - a.n || a.video - b.video; }).slice(0, MAX_ROWS).forEach(function (s) {
        var cells = [n(s.video), n(s.n)];
        if (active) cells.push(source(s.link), n(s.link < 0 ? problem.dc[e] : problem.linkLatency[s.link]) + ' ms');
        pickRow(tab.body, cells, { kind: 'video', id: s.video });
      });
      detail.appendChild(tab.wrap);
    }

    function describeVideo(v) {
      add(detail, 'p', t('detail.video', { size: problem.size[v], n: problem.videoRequests[v] }));
      if (problem.size[v] > problem.X) add(detail, 'p', t('detail.toobig')).className = 'muted';
      if (active) {
        add(detail, 'p', t('detail.video.served', { copies: result.copies[v], share: percent(result.videoServed[v], problem.videoRequests[v]), points: Math.round(result.videoSaved[v] * 1000 / problem.total) }));
        var holders = add(detail, 'p');
        result.caches.forEach(function (x, c) {
          if (result.slot[c * problem.V + v] && holders.childElementCount < 100) button(holders, t('one.cache', { id: c }), { kind: 'cache', id: c });
        });
      }
      var by = problem.byVideo, sums = new Map();
      for (var i = by.start[v]; i < by.start[v + 1]; i++) {
        var r = by.ids[i], e = problem.endpoint[r];
        var s = sums.get(e) || { e: e, n: 0, link: active ? result.from[r] : -1 };
        s.n += problem.count[r];
        sums.set(e, s);
      }
      if (!sums.size) return;
      var tab = table(active ? ['col.endpoint', 'col.requests', 'col.source', 'col.latency'] : ['col.endpoint', 'col.requests']);
      Array.from(sums.values()).sort(function (a, b) { return b.n - a.n || a.e - b.e; }).slice(0, MAX_ROWS).forEach(function (s) {
        var cells = [n(s.e), n(s.n)];
        if (active) cells.push(source(s.link), n(s.link < 0 ? problem.dc[s.e] : problem.linkLatency[s.link]) + ' ms');
        pickRow(tab.body, cells, { kind: 'endpoint', id: s.e });
      });
      detail.appendChild(tab.wrap);
    }

    function describeLink(l) {
      var c = problem.linkCache[l], e = endpointOf(l);
      add(detail, 'p', t('link.short', { latency: problem.linkLatency[l], dc: problem.dc[e] }));
      if (active) add(detail, 'p', t('link.serves', { n: result.linkServed[l], points: Math.round(result.linkSaved[l] * 1000 / problem.total) }));
      var p = add(detail, 'p');
      button(p, t('one.cache', { id: c }), { kind: 'cache', id: c });
      button(p, t('one.endpoint', { id: e }), { kind: 'endpoint', id: e });
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { videos: problem.V, endpoints: problem.E, caches: problem.C, max: problem.X }));
      add(detail, 'p', t('detail.total', { n: problem.total, lines: problem.R }));
      add(detail, 'p', t('detail.ceiling', { points: Sim.ceiling(problem) }));
      if (active) {
        add(detail, 'p', t('detail.result', { share: percent(result.served, problem.total), ms: Math.round(result.saved * 10 / problem.total) / 10 }));
        add(detail, 'p', t('detail.idle', { n: result.idle, total: result.placed }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      var k = selected.kind, title = k === 'link'
        ? t('pair.link', { cache: problem.linkCache[selected.id], endpoint: endpointOf(selected.id) })
        : t('one.' + k, { id: selected.id });
      add(detail, 'strong', title);
      ({ cache: describeCache, endpoint: describeEndpoint, video: describeVideo, link: describeLink })[k](selected.id);
    }

    /* --- Tableaux --- */

    function listAll() {
      caches.body.textContent = '';
      for (var c = 0; c < problem.C; c++) {
        var x = active ? result.caches[c] : null;
        pickRow(caches.body, [n(c), n(cacheDegree[c]), x ? n(x.videos.length) : '-',
          x ? n(x.used) + ' / ' + n(problem.X) : '-', x ? n(x.requests) : '-', x ? points(x.gain) : '-'], { kind: 'cache', id: c });
      }
      endpoints.body.textContent = '';
      for (var e = 0; e < problem.E; e++) {
        pickRow(endpoints.body, [n(e), n(problem.dc[e]) + ' ms', n(problem.linkStart[e + 1] - problem.linkStart[e]), n(problem.endpointRequests[e]),
          active ? percent(result.endpointServed[e], problem.endpointRequests[e]) : '-',
          active ? points(result.endpointSaved[e]) : '-'], { kind: 'endpoint', id: e });
      }
      videos.body.textContent = '';
      popular.forEach(function (v) {
        pickRow(videos.body, [n(v), n(problem.size[v]) + ' ' + t('mb'), n(problem.videoRequests[v]),
          active ? n(result.copies[v]) : '-', active ? percent(result.videoServed[v], problem.videoRequests[v]) : '-',
          active ? points(result.videoSaved[v]) : '-'], { kind: 'video', id: v });
      });
    }

    function updateTables() {
      var k = selected && selected.kind;
      Array.from(caches.body.rows).forEach(function (tr, c) {
        tr.className = (k === 'cache' && selected.id === c) || (k === 'link' && problem.linkCache[selected.id] === c) ? 'selected' : '';
      });
      Array.from(endpoints.body.rows).forEach(function (tr, e) {
        tr.className = (k === 'endpoint' && selected.id === e) || (k === 'link' && endpointOf(selected.id) === e) ? 'selected' : '';
      });
      Array.from(videos.body.rows).forEach(function (tr, i) { tr.className = k === 'video' && selected.id === popular[i] ? 'selected' : ''; });
    }

    /* Ce qui ne depend que de l'instance. */
    function prepare() {
      linkOf = new Map();
      linkEnd = new Int32Array(problem.linkCache.length);
      cacheDegree = new Int32Array(problem.C);
      for (var e = 0; e < problem.E; e++) {
        for (var l = problem.linkStart[e]; l < problem.linkStart[e + 1]; l++) {
          linkEnd[l] = e;
          linkOf.set(problem.linkCache[l] * problem.E + e, l);
          cacheDegree[problem.linkCache[l]]++;
        }
      }
      // Les videos les plus demandees.
      popular = Array.from(problem.videoRequests.keys()).sort(function (a, b) {
        return problem.videoRequests[b] - problem.videoRequests[a] || a - b;
      }).slice(0, MAX_ROWS);
    }

    return {
      main: main,
      panels: [
        { title: 'panel.detail', el: detail }, { title: 'panel.caches', el: caches.wrap },
        { title: 'panel.endpoints', el: endpoints.wrap }, { title: 'panel.videos', el: videos.wrap }
      ],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        selected = null;
        if (changed) prepare();

        bars = !active ? [] : r.caches.map(function (cache, c) {
          var from = 0;
          return cache.videos.map(function (v, i) {
            var bar = { start: from, end: from + p.size[v], color: cache.served[i] ? GREEN : ORANGE, index: i };
            from = bar.end;
            return bar;
          });
        });
        store.hidden = !active;
        frise.setData(active ? p.C : 0, p.X);
        before.show(true);
        before.el.hidden = active;
        after.el.hidden = !active;
        paint();
        listAll();
        if (changed) map.setWorld(p.C, p.E); else map.redraw();
      },

      render: function () {
        note.textContent = t(active ? 'links.help.solution' : 'links.help');
        map.redraw();
        if (active) frise.redraw();
        updateTables();
        describe();
      },

      stats: function () {
        if (!active) {
          return [{ label: 'stat.videos', value: n(problem.V) }, { label: 'stat.endpoints', value: n(problem.E) },
            { label: 'stat.requests', value: n(problem.total) }, { label: 'stat.caches', value: n(problem.C) },
            { label: 'stat.capacity', value: n(problem.X) + ' ' + t('mb') }];
        }
        return [
          { label: 'stat.used', value: n(result.used) + ' / ' + n(problem.C) },
          { label: 'stat.copies', value: n(result.placed) },
          { label: 'stat.idle', value: n(result.idle) },
          { label: 'stat.filled', value: percent(result.megabytes, problem.C * problem.X) },
          { label: 'stat.served', value: percent(result.served, problem.total) }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        show();
      }
    };
  }

  HC.page({
    id: '2017-qualif-videos',
    statement: { file: 'donnees/hashcode_2017_qualification_round.pdf', size: 360273 },
    instances: [
      { file: 'donnees/me_at_the_zoo.in', size: 1366 },
      { file: 'donnees/videos_worth_spreading.in', size: 1130814 },
      { file: 'donnees/trending_today.in', size: 1378412 },
      { file: 'donnees/kittens.in.txt', size: 5418649 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
