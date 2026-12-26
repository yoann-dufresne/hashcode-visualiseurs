/* Vue du sujet Satellites : planisphere, tableaux des satellites et des collections, detail. */
(function () {
  'use strict';

  var Sim = SatellitesSim, t = HC.i18n.t, n = HC.i18n.n;
  var INK = '#1c2330', BLUE = '#257de0', ORANGE = '#f47230', GREEN = '#00b894', GREY = '#8a93a5';
  var STATES = ['done', 'outside', 'partial', 'pending'];
  var COLORS = { done: GREEN, outside: GREY, partial: BLUE, pending: ORANGE };
  var MAX_ROWS = 200;
  var TRAIL = 600; // tours de trace derriere chaque satellite
  var AIM = 60; // tours pendant lesquels la visee d'une photo reste dessinee

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  /* Coordonnees de la carte, en degres : x vers l'est depuis 180 ouest, y vers le sud depuis 90 nord. */
  function mx(lon) { return lon / 3600 + 180; }
  function my(lat) { return 90 - lat / 3600; }

  function degrees(v) { return n(Math.round(v / 36) / 100) + '\u00b0'; }

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: satellite | collection | place, id }
    var lastTables = 0;
    var ranking = []; // collections affichees dans le tableau, les plus cheres d'abord

    var map = HC.carte({ draw: draw, pick: pick, hover: hover, max: 600 });
    var legend = HC.ui.legend([
      { key: 'legend.pending', color: ORANGE },
      { key: 'legend.outside', color: GREY, solution: true },
      { key: 'legend.partial', color: BLUE, solution: true },
      { key: 'legend.done', color: GREEN, solution: true },
      { key: 'legend.satellite', color: INK }
    ]);
    var detail = document.createElement('div');
    var fleet = table(['col.satellite', 'col.position', 'col.photos']);
    var list = table(['col.collection', 'col.value', 'col.places', 'col.done']);

    function position(id, at) { return Sim.satelliteAt(problem.satellites[id], at === undefined ? time : at); }

    function coords(p) { return t('coords', { lat: String(p.lat), lon: String(p.lon) }); }

    /* --- Carte --- */

    function draw(ctx, v) {
      if (!problem) return;
      graticule(ctx, v);

      // Lieux, un trace par etat ; les lieux a photographier passent dessus.
      var groups = { done: [], outside: [], partial: [], pending: [] };
      problem.locations.forEach(function (p, id) { groups[Sim.placeState(result, id, time)].push(p); });
      var size = Math.max(1.8, Math.min(v.s * 0.12, 7));
      STATES.forEach(function (state) {
        ctx.fillStyle = COLORS[state];
        ctx.beginPath();
        groups[state].forEach(function (p) {
          var x = v.x(mx(p.lon)), y = v.y(my(p.lat));
          if (x > -size && x < v.width + size && y > -size && y < v.height + size) ctx.rect(x - size / 2, y - size / 2, size, size);
        });
        ctx.fill();
      });

      if (selected && selected.kind === 'collection') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        problem.collections[selected.id].locs.forEach(function (l) { ring(ctx, v, problem.locations[l], 6); });
      }

      var chosen = selected && selected.kind === 'satellite' ? selected.id : -1;
      problem.satellites.forEach(function (s, id) {
        var period = Math.ceil(1296000 / Math.abs(s.v));
        if (id === chosen) {
          track(ctx, v, id, time - period, time, INK, 1.5, [], 0.7);
          track(ctx, v, id, time, time + period / 2, INK, 1, [4, 5], 0.55);
        } else track(ctx, v, id, time - TRAIL, time, INK, 1, [], 0.2);
      });

      problem.satellites.forEach(function (s, id) {
        var at = position(id), x = v.x(mx(at.lon)), y = v.y(my(at.lat));
        var reach = s.d / 3600 * v.s;
        if (reach >= 3) {
          // Ce que la camera peut atteindre.
          ctx.strokeStyle = id === chosen ? INK : GREY;
          ctx.lineWidth = id === chosen ? 1.5 : 1;
          ctx.strokeRect(x - reach, y - reach, 2 * reach, 2 * reach);
        }
        var h = id === chosen ? 9 : 6, up = at.v > 0 ? -h : h;
        // La pointe donne le sens : vers le nord ou vers le sud.
        ctx.beginPath();
        ctx.moveTo(x, y + up); ctx.lineTo(x - h * 0.8, y - up * 0.7); ctx.lineTo(x + h * 0.8, y - up * 0.7);
        ctx.closePath();
        ctx.fillStyle = INK;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        ctx.fill();
        ctx.stroke();
      });

      if (active) aims(ctx, v, chosen);

      if (selected && selected.kind === 'place') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ring(ctx, v, problem.locations[selected.id], 9);
      }
    }

    function ring(ctx, v, p, radius) {
      ctx.beginPath();
      ctx.arc(v.x(mx(p.lon)), v.y(my(p.lat)), radius, 0, 2 * Math.PI);
      ctx.stroke();
    }

    function graticule(ctx, v) {
      ctx.lineWidth = 1;
      ctx.font = '11px system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      var lon, lat;
      for (lon = -180; lon <= 180; lon += 30) {
        ctx.strokeStyle = lon ? '#e3e7ee' : '#c3c9d4';
        line(ctx, v.x(lon + 180), v.y(0), v.x(lon + 180), v.y(180));
      }
      for (lat = -90; lat <= 90; lat += 30) {
        ctx.strokeStyle = lat ? '#e3e7ee' : '#c3c9d4';
        line(ctx, v.x(0), v.y(90 - lat), v.x(360), v.y(90 - lat));
      }
      ctx.fillStyle = GREY;
      for (lon = -150; lon <= 150; lon += 30) ctx.fillText(lon + '\u00b0', v.x(lon + 180) + 2, Math.max(2, v.y(0) + 2));
      for (lat = -60; lat <= 60; lat += 30) ctx.fillText(lat + '\u00b0', Math.max(2, v.x(0) + 2), v.y(90 - lat) + 2);
    }

    function line(ctx, x1, y1, x2, y2) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    /* Trace au sol entre deux tours, coupee au passage des bords et des poles. */
    function track(ctx, v, id, from, to, color, width, dash, alpha) {
      var s = problem.satellites[id];
      from = Math.max(0, from);
      to = Math.min(problem.T - 1, to);
      if (to <= from) return;
      var steps = Math.min(400, Math.max(2, Math.ceil((to - from) * Math.abs(s.v) / 8000)));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      var last = null;
      for (var i = 0; i <= steps; i++) {
        var p = position(id, Math.round(from + (to - from) * i / steps));
        if (last && Math.abs(p.lon - last.lon) < 648000 && (p.v > 0) === (last.v > 0)) ctx.lineTo(v.x(mx(p.lon)), v.y(my(p.lat)));
        else ctx.moveTo(v.x(mx(p.lon)), v.y(my(p.lat)));
        last = p;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    /* Visee des photos recentes : du satellite, au moment de la photo, au lieu photographie. */
    function aims(ctx, v, chosen) {
      result.satellites.forEach(function (photos, id) {
        var recent = photos.filter(function (p) { return p.ok && p.t <= time && p.t > time - AIM; });
        if (id === chosen) recent = photos.filter(function (p) { return p.ok && p.t <= time; }).slice(-8);
        recent.forEach(function (p) {
          var from = position(id, p.t);
          if (Math.abs(from.lon - p.lon) > 648000) return; // de part et d'autre du bord de la carte
          ctx.strokeStyle = id === chosen ? BLUE : GREY;
          ctx.lineWidth = 1.2;
          line(ctx, v.x(mx(from.lon)), v.y(my(from.lat)), v.x(mx(p.lon)), v.y(my(p.lat)));
        });
      });
    }

    /* Objets proches d'un point : les satellites d'abord, puis le lieu le plus proche. */
    function near(x, y, v) {
      if (!problem) return [];
      var found = [];
      problem.satellites.forEach(function (s, id) {
        var at = position(id);
        if (Math.hypot(mx(at.lon) - x, my(at.lat) - y) * v.s <= 10) found.push({ kind: 'satellite', id: id });
      });
      var place = -1, best = 7 / v.s;
      problem.locations.forEach(function (p, id) {
        var d = Math.hypot(mx(p.lon) - x, my(p.lat) - y);
        if (d <= best) { best = d; place = id; }
      });
      if (place >= 0) found.push({ kind: 'place', id: place });
      return found;
    }

    function hover(x, y, v) {
      if (!problem || x < 0 || y < 0 || x > 360 || y > 180) return null;
      var lines = [coords({ lat: Math.round((90 - y) * 3600), lon: Math.round((x - 180) * 3600) })];
      near(x, y, v).slice(0, 6).forEach(function (f) {
        if (f.kind === 'satellite') return lines.push(t('one.satellite', { id: String(f.id) }));
        var p = problem.locations[f.id];
        lines.push(t('pair', { a: t('one.place', { at: coords(p) }), b: t('state.' + Sim.placeState(result, f.id, time)) }));
        lines.push(t('place.users', { n: p.users.length }));
      });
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

    function showPlace(p) { map.show(my(p.lat), mx(p.lon)); }

    /* --- Panneaux --- */

    function link(parent, key, args, action) {
      var button = add(parent, 'button', t(key, args));
      button.type = 'button';
      button.addEventListener('click', action);
    }

    function describeSatellite(id) {
      var s = problem.satellites[id], at = position(id);
      add(detail, 'p', t('satellite.now', { at: coords(at), lat: degrees(at.lat), lon: degrees(at.lon), v: at.v }));
      add(detail, 'p', t('satellite.camera', { v: s.v, w: s.w, d: s.d }));
      if (!active) return;
      var photos = result.satellites[id];
      var next = photos.findIndex(function (p) { return p.t > time; });
      if (next < 0) next = photos.length;
      add(detail, 'p', t('satellite.total', { n: photos.filter(function (p) { return p.ok; }).length, listed: photos.length }));
      if (!photos.length) return;
      var tab = table(['col.turn', 'col.place', 'col.aim', 'col.line']);
      var current = null;
      HC.ui.around(photos, next, MAX_ROWS).forEach(function (p) {
        var tr = row(tab.body, [n(p.t), coords(p), coords({ lat: p.dlat, lon: p.dlon }), p.line]);
        tr.className = p.ok ? p.t <= time ? 'done' : '' : 'failed';
        if (p === photos[next - 1]) { tr.className += ' selected'; current = tr; }
        clickable(tr, function () {
          showPlace(p);
          api.goTo(p.t);
        });
      });
      detail.appendChild(tab.wrap);
      if (current) tab.wrap.scrollTop = current.offsetTop - 100;
      if (photos.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeCollection(id) {
      var col = problem.collections[id], state = result.collections[id];
      add(detail, 'p', t('collection.size', { value: col.value, places: col.locs.length }));
      var ranges = col.ranges.slice(0, 8).map(function (r) { return t('range', { from: r[0], to: r[1] }); });
      if (col.ranges.length > 8) ranges.push(t('more', { n: col.ranges.length - 8 }));
      add(detail, 'p', t('collection.ranges', { list: ranges.join(', ') }));
      if (active) add(detail, 'p', state.done <= time ? t('collection.done', { turn: state.done, value: col.value })
        : t(state.missing ? 'collection.never' : 'collection.later', { missing: state.missing, turn: state.done }));
      var tab = table(['col.place', 'col.photo']);
      col.locs.forEach(function (l, i) {
        var p = problem.locations[l], got = state.got[i];
        var tr = row(tab.body, [coords(p), active && got <= time ? n(got) : '-']);
        tr.className = active && got <= time ? 'done' : '';
        clickable(tr, function () {
          showPlace(p);
          select({ kind: 'place', id: l });
        });
      });
      detail.appendChild(tab.wrap);
    }

    function describePlace(id) {
      var p = problem.locations[id], place = result.places[id];
      add(detail, 'p', t('place.where', { lat: degrees(p.lat), lon: degrees(p.lon) }));
      if (active) add(detail, 'p', t('state.' + Sim.placeState(result, id, time)) + '.');
      var tab = table(['col.collection', 'col.value', 'col.ranges']);
      p.users.slice(0, MAX_ROWS).forEach(function (c) {
        var col = problem.collections[c];
        var tr = row(tab.body, [c, n(col.value), col.ranges.slice(0, 3).map(function (r) { return t('range', { from: r[0], to: r[1] }); }).join(', ') +
          (col.ranges.length > 3 ? '...' : '')]);
        tr.className = result.collections[c].done <= time ? 'done' : '';
        clickable(tr, function () { select({ kind: 'collection', id: c }); });
      });
      detail.appendChild(tab.wrap);
      if (!active || !place.photos.length) return;
      var photos = table(['col.turn', 'col.satellite']);
      place.photos.slice(0, MAX_ROWS).forEach(function (x) {
        var tr = row(photos.body, [n(x.t), x.sat]);
        tr.className = x.t <= time ? 'done' : '';
        clickable(tr, function () { api.goTo(x.t); });
      });
      detail.appendChild(photos.wrap);
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { satellites: problem.satellites.length, collections: problem.collections.length, places: problem.locations.length, turns: problem.T }));
      add(detail, 'p', t('detail.value', { value: problem.value }));
      if (active) {
        var wasted = result.collections.reduce(function (sum, state, c) {
          return sum + (state.missing ? problem.collections[c].locs.length - state.missing : 0);
        }, 0);
        add(detail, 'p', t('detail.total', { ok: result.photoTimes.length, listed: result.listed, done: result.doneTimes.length, wasted: wasted }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      if (selected.kind === 'place') add(detail, 'strong', t('one.place', { at: coords(problem.locations[selected.id]) }));
      else add(detail, 'strong', t('one.' + selected.kind, { id: String(selected.id) }));
      var describers = { satellite: describeSatellite, collection: describeCollection, place: describePlace };
      describers[selected.kind](selected.id);
      link(add(detail, 'p'), 'detail.close', {}, function () { select(null); });
    }

    function updateTables() {
      Array.from(fleet.body.rows).forEach(function (tr, id) {
        var at = position(id), taken = 0;
        result.satellites[id].forEach(function (p) { if (p.ok && p.t <= time) taken++; });
        tr.className = selected && selected.kind === 'satellite' && selected.id === id ? 'selected' : '';
        tr.cells[1].textContent = degrees(at.lat) + ', ' + degrees(at.lon);
        tr.cells[2].textContent = active ? n(taken) : '-';
      });
      Array.from(list.body.rows).forEach(function (tr, i) {
        var id = ranking[i], state = result.collections[id], got = 0;
        state.got.forEach(function (turn) { if (turn <= time) got++; });
        tr.className = selected && selected.kind === 'collection' && selected.id === id ? 'selected' : state.done <= time ? 'done' : '';
        tr.cells[2].textContent = (active ? n(got) + ' / ' : '') + n(state.got.length);
        tr.cells[3].textContent = state.done <= time ? n(state.done) : '-';
      });
    }

    /* L'exemple de l'enonce tient dans un mouchoir : on cadre ce qui sert. */
    function frame() {
      var lons = problem.locations.map(function (p) { return mx(p.lon); });
      var lats = problem.locations.map(function (p) { return my(p.lat); });
      if (!lons.length) return;
      var left = Math.min.apply(null, lons), right = Math.max.apply(null, lons);
      var top = Math.min.apply(null, lats), bottom = Math.max.apply(null, lats);
      if (right - left > 30 || bottom - top > 30) return;
      var pad = Math.max(1, (right - left) / 2, (bottom - top) / 2);
      map.frame(top - pad, left - pad, bottom + pad, right + pad);
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [
        { title: 'panel.detail', el: detail },
        { title: 'panel.satellites', el: fleet.wrap },
        { title: 'panel.collections', el: list.wrap }
      ],

      load: function (p, r, hasSolution) {
        var same = p === problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        legend.show(active);
        if (!same) {
          map.setWorld(180, 360);
          frame();
        }
        fleet.body.textContent = '';
        p.satellites.forEach(function (s, id) {
          clickable(row(fleet.body, [id, '', '']), function () {
            var at = position(id);
            showPlace(at);
            select({ kind: 'satellite', id: id });
          });
        });
        ranking = p.collections.map(function (c, id) { return id; })
          .sort(function (a, b) { return p.collections[b].value - p.collections[a].value || a - b; }).slice(0, MAX_ROWS);
        list.body.textContent = '';
        ranking.forEach(function (id) {
          clickable(row(list.body, [id, n(p.collections[id].value), '', '']), function () {
            showPlace(p.locations[p.collections[id].locs[0]]);
            select({ kind: 'collection', id: id });
          });
        });
      },

      render: function (now, playing) {
        time = Math.floor(now);
        map.redraw();
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateTables();
        describe();
      },

      stats: function (now) {
        var p = Sim.progress(result, now);
        return [
          { label: 'stat.places', value: (active ? n(p.places) + ' / ' : '') + n(problem.locations.length) },
          { label: 'stat.photos', value: n(p.photos), solution: true },
          { label: 'stat.collections', value: (active ? n(p.collections) + ' / ' : '') + n(problem.collections.length) },
          { label: 'stat.score', value: n(p.score), solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        showPlace(issue.at);
      }
    };
  }

  HC.page({
    id: '2016-finale-satellites',
    statement: { file: 'donnees/hashcode_2016_final_round.pdf', size: 440723 },
    instances: [
      { file: 'donnees/weekend.in', size: 365264 },
      { file: 'donnees/constellation.in', size: 282353 },
      { file: 'donnees/overlap.in', size: 684315 },
      { file: 'donnees/forever_alone.in', size: 31356 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
