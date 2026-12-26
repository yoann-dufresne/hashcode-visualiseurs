/* Vue du sujet Street View : plan des rues, tableau des voitures, detail de l'objet choisi. */
(function () {
  'use strict';

  var Sim = StreetViewSim, t = HC.i18n.t, n = HC.i18n.n;
  var INK = '#1c2330', FREE = '#c3c9d4';
  var CARS = ['#257de0', '#f47230', '#00b894', '#9b59b6', '#d9a400', '#e23b6d', '#0e9fc4', '#8d6e63'];
  var MAX_ROWS = 200;
  var SIZE = 1000; // plus grand cote du plan, en unites de la carte

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function color(car) { return CARS[car % CARS.length]; }

  /* Distance d'un point au segment [a, b]. */
  function toSegment(x, y, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    var k = len ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0;
    return Math.hypot(x - a.x - k * dx, y - a.y - k * dy);
  }

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: car | street | junction, id }
    var lastTables = 0;
    var points = [], world = { w: 1, h: 1 }; // carrefours projetes
    var seen = null; // passages de la rue choisie : { id, list }

    var map = HC.carte({ draw: draw, pick: pick, hover: hover });
    var legend = HC.ui.legend([
      { key: 'legend.free', color: FREE },
      { key: 'legend.cars', color: 'linear-gradient(90deg, ' + CARS[0] + ' 34%, ' + CARS[1] + ' 34% 67%, ' + CARS[2] + ' 67%)', solution: true },
      { key: 'legend.start', color: INK }
    ]);
    var detail = document.createElement('div');
    var fleet = table(['col.car', 'col.state', 'col.distance', 'col.gain']);

    /* Projection a plat, les longitudes resserrees selon la latitude. */
    function project() {
      var lats = problem.junctions.map(function (j) { return j.lat; });
      var lons = problem.junctions.map(function (j) { return j.lon; });
      function least(a, b) { return a < b ? a : b; }
      function most(a, b) { return a > b ? a : b; }
      var south = lats.reduce(least), north = lats.reduce(most), west = lons.reduce(least), east = lons.reduce(most);
      var k = Math.cos((south + north) / 2 * Math.PI / 180);
      var scale = SIZE / (Math.max((east - west) * k, north - south) || 1);
      var margin = SIZE * 0.02;
      points = problem.junctions.map(function (j) {
        return { x: (j.lon - west) * k * scale + margin, y: (north - j.lat) * scale + margin };
      });
      world = { w: (east - west) * k * scale + 2 * margin, h: (north - south) * scale + 2 * margin };
    }

    function place(at) {
      var a = points[at.from], b = points[at.to];
      return { x: a.x + (b.x - a.x) * at.k, y: a.y + (b.y - a.y) * at.k };
    }

    function cars() {
      return result.cars.map(function (c, id) { return Sim.carAt(problem, result, id, time); });
    }

    function stateText(at) {
      if (!at.move) return t('state.idle');
      return at.driving ? t('state.drive', { from: String(at.from), to: String(at.to) }) : t('state.stop', { id: String(at.to) });
    }

    /* --- Carte --- */

    function draw(ctx, v) {
      if (!problem) return;
      var width = Math.max(0.7, Math.min(v.s * 0.25, 5));
      var margin = 40;

      function seen(a, b) {
        return Math.max(v.x(a.x), v.x(b.x)) > -margin && Math.min(v.x(a.x), v.x(b.x)) < v.width + margin &&
          Math.max(v.y(a.y), v.y(b.y)) > -margin && Math.min(v.y(a.y), v.y(b.y)) < v.height + margin;
      }
      function segment(a, b) {
        ctx.moveTo(v.x(a.x), v.y(a.y));
        ctx.lineTo(v.x(b.x), v.y(b.y));
      }

      if (selected && selected.kind === 'street') {
        var chosen = problem.streets[selected.id];
        ctx.lineCap = 'round';
        ctx.strokeStyle = INK;
        ctx.lineWidth = width + 8;
        ctx.beginPath();
        segment(points[chosen.a], points[chosen.b]);
        ctx.stroke();
      }
      if (selected && selected.kind === 'car' && active) drawRoute(ctx, v, selected.id, width, segment);

      // Un trace par couleur : rues libres, puis rues photographiees par chaque voiture.
      var groups = [[]].concat(CARS.map(function () { return []; }));
      problem.streets.forEach(function (street, id) {
        if (!seen(points[street.a], points[street.b])) return;
        groups[result.first[id] <= time ? result.by[id] % CARS.length + 1 : 0].push(street);
      });
      ctx.lineCap = 'round';
      groups.forEach(function (group, g) {
        ctx.strokeStyle = g ? CARS[g - 1] : FREE;
        ctx.lineWidth = g ? width * 1.4 : width;
        ctx.beginPath();
        group.forEach(function (street) { segment(points[street.a], points[street.b]); });
        ctx.stroke();
      });
      arrows(ctx, v, groups);

      if (v.s >= 6) {
        ctx.fillStyle = '#8a93a5';
        ctx.beginPath();
        points.forEach(function (p) {
          if (!seen(p, p)) return;
          ctx.moveTo(v.x(p.x) + width, v.y(p.y));
          ctx.arc(v.x(p.x), v.y(p.y), width, 0, 2 * Math.PI);
        });
        ctx.fill();
      }

      var start = points[problem.S];
      ctx.fillStyle = INK;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(v.x(start.x) - 6, v.y(start.y) - 6, 12, 12);
      ctx.strokeRect(v.x(start.x) - 6, v.y(start.y) - 6, 12, 12);

      if (active) cars().forEach(function (at, id) {
        var p = place(at), x = v.x(p.x), y = v.y(p.y);
        var chosenCar = selected && selected.kind === 'car' && selected.id === id;
        ctx.beginPath();
        ctx.arc(x, y, chosenCar ? 10 : 7, 0, 2 * Math.PI);
        ctx.fillStyle = color(id);
        ctx.strokeStyle = chosenCar ? INK : '#fff';
        ctx.lineWidth = chosenCar ? 3 : 1.5;
        ctx.fill();
        ctx.stroke();
      });

      if (selected && selected.kind === 'junction') {
        var p = points[selected.id];
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(v.x(p.x), v.y(p.y), 9, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }

    /* Chevron au milieu des sens uniques, quand la rue est assez longue a l'ecran. */
    function arrows(ctx, v, groups) {
      groups.forEach(function (group, g) {
        ctx.strokeStyle = g ? INK : '#8a93a5';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        group.forEach(function (street) {
          if (street.both) return;
          var a = points[street.a], b = points[street.b];
          var dx = (b.x - a.x) * v.s, dy = (b.y - a.y) * v.s, len = Math.hypot(dx, dy);
          if (len < 36) return;
          var x = v.x((a.x + b.x) / 2), y = v.y((a.y + b.y) / 2), ux = dx / len * 5, uy = dy / len * 5;
          ctx.moveTo(x - ux - uy, y - uy + ux);
          ctx.lineTo(x + ux, y + uy);
          ctx.lineTo(x - ux + uy, y - uy - ux);
        });
        ctx.stroke();
      });
    }

    /* Parcours de la voiture choisie, sous les rues : halo plein pour le fait, pointille pour la suite. */
    function drawRoute(ctx, v, id, width, segment) {
      var moves = result.cars[id].moves;
      ctx.lineCap = 'round';
      ctx.strokeStyle = color(id);
      [true, false].forEach(function (past) {
        ctx.globalAlpha = past ? 0.35 : 0.5;
        ctx.lineWidth = past ? width + 7 : width + 2;
        ctx.setLineDash(past ? [] : [3, 6]);
        ctx.beginPath();
        moves.forEach(function (m) {
          if (m.street >= 0 && (m.start <= time) === past) segment(points[m.from], points[m.to]);
        });
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    /* Objets proches d'un point : voitures, puis carrefour le plus proche, puis rue la plus proche. */
    function near(x, y, v) {
      if (!problem) return [];
      var found = [];
      if (active) cars().forEach(function (at, id) {
        var p = place(at);
        if (Math.hypot(p.x - x, p.y - y) * v.s <= 10) found.push({ kind: 'car', id: id });
      });
      var junction = -1, best = 8 / v.s;
      points.forEach(function (p, id) {
        var d = Math.hypot(p.x - x, p.y - y);
        if (d <= best) { best = d; junction = id; }
      });
      var street = -1;
      best = 7 / v.s;
      problem.streets.forEach(function (s, id) {
        var d = toSegment(x, y, points[s.a], points[s.b]);
        if (d <= best) { best = d; street = id; }
      });
      if (street >= 0) found.push({ kind: 'street', id: street });
      if (junction >= 0) found.push({ kind: 'junction', id: junction });
      return found;
    }

    function hover(x, y, v) {
      var found = near(x, y, v);
      if (!found.length) return null;
      return found.slice(0, 6).map(function (f) {
        var text = t('one.' + f.kind, { id: String(f.id) });
        if (f.kind === 'car') return t('pair', { a: text, b: stateText(Sim.carAt(problem, result, f.id, time)) });
        if (f.kind !== 'street') return text;
        var s = problem.streets[f.id];
        return t('pair', { a: text, b: t(s.both ? 'street.short' : 'street.short.oneway', { length: s.length, cost: s.cost }) });
      });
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

    function describeCar(id) {
      var at = Sim.carAt(problem, result, id, time), car = result.cars[id], moves = car.moves;
      add(detail, 'p', stateText(at) + '.');
      add(detail, 'p', t('car.total', { visits: car.visits, distance: car.distance, gain: car.gain, end: car.end }));
      if (!moves.length) return;
      var tab = table(['col.line', 'col.seconds', 'col.move', 'col.gain']);
      var current = null;
      HC.ui.around(moves, at.index, MAX_ROWS).forEach(function (m) {
        var s = m.street < 0 ? null : problem.streets[m.street];
        var gain = m.counts && result.by[m.street] === id && result.first[m.street] === m.end ? s.length : 0;
        var tr = row(tab.body, [m.line, n(m.start) + ' - ' + n(m.end), t('move', { from: String(m.from), to: String(m.to) }), n(gain)]);
        tr.className = (m.counts ? m.end <= time ? 'done ' : '' : 'failed ') + (m === at.move ? 'selected' : '');
        if (m === at.move) current = tr;
        clickable(tr, function () {
          map.show(points[m.to].y, points[m.to].x);
          api.goTo(m.end);
        });
      });
      detail.appendChild(tab.wrap);
      if (current) tab.wrap.scrollTop = current.offsetTop - 100;
      if (moves.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeStreet(id) {
      var s = problem.streets[id];
      add(detail, 'p', t(s.both ? 'street.both' : 'street.oneway', { a: String(s.a), b: String(s.b) }));
      add(detail, 'p', t('street.size', { length: s.length, cost: s.cost }));
      if (!active) return;
      if (result.by[id] < 0) add(detail, 'p', t('street.never'));
      else add(detail, 'p', t('street.first', { car: String(result.by[id]), time: result.first[id] }));
      if (!seen || seen.id !== id) seen = { id: id, list: Sim.passes(result, id) };
      if (!seen.list.length) return;
      var tab = table(['col.car', 'col.arrival', 'col.move']);
      seen.list.slice(0, MAX_ROWS).forEach(function (x) {
        var tr = row(tab.body, [x.car, n(x.move.end), t('move', { from: String(x.move.from), to: String(x.move.to) })]);
        tr.className = x.move.counts ? x.move.end <= time ? 'done' : '' : 'failed';
        clickable(tr, function () { api.goTo(x.move.end); });
      });
      detail.appendChild(tab.wrap);
      if (seen.list.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeJunction(id) {
      var j = problem.junctions[id];
      add(detail, 'p', t('junction.where', { lat: String(j.lat), lon: String(j.lon) }));
      var links = problem.links[id], list = [];
      for (var i = 0; i < links.length; i += 2) list.push(String(links[i]));
      add(detail, 'p', t('junction.links', { n: list.length, list: list.join(', ') }));
    }

    function describeInstance() {
      var oneway = problem.streets.filter(function (s) { return !s.both; }).length;
      add(detail, 'p', t('detail.instance', { junctions: problem.N, streets: problem.M, oneway: oneway, length: problem.length }));
      add(detail, 'p', t('detail.fleet', { cars: problem.C, duration: problem.T, start: String(problem.S) }));
      if (active) {
        var driven = result.cars.reduce(function (sum, c) { return sum + c.distance; }, 0);
        add(detail, 'p', t('detail.total', { score: result.score, length: problem.length, driven: driven }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      add(detail, 'strong', t('one.' + selected.kind, { id: String(selected.id) }));
      ({ car: describeCar, street: describeStreet, junction: describeJunction })[selected.kind](selected.id);
    }

    function updateFleet() {
      if (!active) return;
      Array.from(fleet.body.rows).forEach(function (tr, id) {
        var at = Sim.carAt(problem, result, id, time), distance = 0, gain = 0;
        result.cars[id].moves.some(function (m) {
          if (m.end > time) return true;
          if (m.street < 0) return false;
          var length = problem.streets[m.street].length;
          distance += length;
          if (m.counts && result.by[m.street] === id && result.first[m.street] === m.end) gain += length;
          return false;
        });
        tr.className = selected && selected.kind === 'car' && selected.id === id ? 'selected' : '';
        tr.cells[1].textContent = stateText(at);
        tr.cells[2].textContent = n(distance);
        tr.cells[3].textContent = n(gain);
      });
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.cars', el: fleet.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        var same = p === problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        seen = null;
        if (!same) {
          project();
          map.setWorld(world.h, world.w);
        }
        legend.show(active);
        fleet.body.textContent = '';
        if (active) r.cars.forEach(function (c, id) {
          var tr = row(fleet.body, [id, '', '', '']);
          tr.cells[0].prepend(HC.ui.swatch(color(id)));
          clickable(tr, function () { select({ kind: 'car', id: id }); });
        });
      },

      render: function (now, playing) {
        time = now;
        map.redraw();
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 200) return;
        lastTables = clock;
        updateFleet();
        describe();
      },

      stats: function (now) {
        var p = Sim.progress(result, now);
        var driving = 0;
        if (active) cars().forEach(function (at) { if (at.driving) driving++; });
        var share = problem.length ? Math.floor(1000 * p.score / problem.length) / 10 : 0;
        return [
          { label: 'stat.streets', value: (active ? n(p.streets) + ' / ' : '') + n(problem.M) },
          { label: 'stat.driving', value: n(driving) + ' / ' + n(problem.C), solution: true },
          { label: 'stat.score', value: t('stat.meters', { score: p.score, share: share }), solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        var at = place(Sim.carAt(problem, result, selected.id, issue.time));
        map.show(at.y, at.x);
      }
    };
  }

  HC.page({
    id: '2014-finale-street-view',
    statement: { file: 'donnees/hashcode_2014_final_round.pdf', size: 7477388 },
    instances: [{ file: 'donnees/paris_54000.txt', size: 630448 }],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
