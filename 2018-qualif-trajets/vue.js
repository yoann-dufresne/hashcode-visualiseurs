/* Vue du sujet Self-driving rides : carte de la ville, tableau des vehicules, detail de l'objet choisi. */
(function () {
  'use strict';

  var Sim = RidesSim, t = HC.i18n.t, n = HC.i18n.n;
  var BLUE = '#257de0', ORANGE = '#f47230', GREEN = '#00b894', GREY = '#8a93a5', INK = '#1c2330';
  var COLORS = { waiting: ORANGE, going: BLUE, done: GREEN, late: GREY };
  var MAX_ROWS = 200;
  var AROUND = 4; // courses montrees avant et apres l'instant courant, pour le vehicule choisi

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function cellText(p) { return '[' + p.r + ', ' + p.c + ']'; }

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: vehicle | ride, id }
    var lastTables = 0;

    var map = HC.carte({ draw: draw, pick: pick, hover: hover });
    var legend = HC.ui.legend([
      { key: 'legend.waiting', color: ORANGE },
      { key: 'legend.vehicle', color: BLUE, solution: true },
      { key: 'legend.done', color: GREEN, solution: true },
      { key: 'legend.late', color: GREY, solution: true }
    ]);
    var detail = document.createElement('div');
    var fleet = table(['col.vehicle', 'col.state', 'col.rides', 'col.points']);

    function vehicles() {
      return result.vehicles.map(function (v, id) { return Sim.vehicleAt(problem, result, id, time); });
    }

    function stateText(at) {
      return t('state.' + at.phase, { ride: at.trip ? String(at.trip.ride) : '' });
    }

    /* --- Carte --- */

    function draw(ctx, v) {
      if (!problem) return;
      var size = Math.max(2.5, Math.min(v.s * 0.4, 14));
      function x(p) { return v.x(p.c + 0.5); }
      function y(p) { return v.y(p.r + 0.5); }

      if (v.s >= 14) grid(ctx, v);

      // Points de depart des courses, un trace par etat ; les courses a servir passent dessus.
      ['done', 'late', 'going', 'waiting'].forEach(function (state) {
        ctx.fillStyle = COLORS[state];
        ctx.beginPath();
        problem.rides.forEach(function (ride, id) {
          if (Sim.rideState(result, id, time) !== state) return;
          ctx.rect(x(ride.from) - size / 2, y(ride.from) - size / 2, size, size);
        });
        ctx.fill();
      });

      var chosenRide = selected && selected.kind === 'ride' ? selected.id : -1;
      var places = active ? vehicles() : [];
      if (selected && selected.kind === 'vehicle' && active) drawRoute(ctx, v, selected.id, places[selected.id]);

      places.forEach(function (at, id) {
        var chosen = selected && selected.kind === 'vehicle' && selected.id === id;
        if (at.phase === 'ride' && (chosen || problem.F <= 60)) {
          // Trajet restant du passager.
          path(ctx, v, at, problem.rides[at.trip.ride].to, BLUE, 1.2, [], 0.5);
        }
        var h = Math.max(4, Math.min(v.s * 0.45, 9)) + (chosen ? 3 : 0);
        ctx.beginPath();
        ctx.moveTo(x(at), y(at) - h); ctx.lineTo(x(at) + h, y(at)); ctx.lineTo(x(at), y(at) + h); ctx.lineTo(x(at) - h, y(at));
        ctx.closePath();
        ctx.fillStyle = at.phase === 'ride' ? BLUE : '#fff';
        ctx.strokeStyle = chosen ? INK : BLUE;
        ctx.lineWidth = chosen ? 2.5 : 1.5;
        ctx.fill();
        ctx.stroke();
      });

      if (chosenRide >= 0) {
        var ride = problem.rides[chosenRide];
        path(ctx, v, ride.from, ride.to, INK, 2.5, [], 1);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.strokeRect(x(ride.from) - size / 2 - 3, y(ride.from) - size / 2 - 3, size + 6, size + 6);
        ctx.beginPath();
        ctx.arc(x(ride.to), y(ride.to), size / 2 + 4, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }

    function grid(ctx, v) {
      var see = v.visible();
      ctx.strokeStyle = '#d8dde6';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var r = see.r0; r < see.r1; r++) {
        ctx.moveTo(v.x(0.5), v.y(r + 0.5));
        ctx.lineTo(v.x(problem.C - 0.5), v.y(r + 0.5));
      }
      for (var c = see.c0; c < see.c1; c++) {
        ctx.moveTo(v.x(c + 0.5), v.y(0.5));
        ctx.lineTo(v.x(c + 0.5), v.y(problem.R - 0.5));
      }
      ctx.stroke();
    }

    /* Chemin en ville : les rangees d'abord, puis les colonnes, comme RidesSim.along. */
    function path(ctx, v, a, b, color, width, dash, alpha) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(v.x(a.c + 0.5), v.y(a.r + 0.5));
      ctx.lineTo(v.x(a.c + 0.5), v.y(b.r + 0.5));
      ctx.lineTo(v.x(b.c + 0.5), v.y(b.r + 0.5));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    /* Dernieres et prochaines courses du vehicule choisi ; pointilles : trajets a vide. */
    function drawRoute(ctx, v, id, at) {
      var trips = result.vehicles[id].trips;
      var from = Math.max(0, at.index - AROUND);
      trips.slice(from, Math.max(0, at.index) + AROUND + 1).forEach(function (trip) {
        var ride = problem.rides[trip.ride], past = trip.end <= time;
        path(ctx, v, trip.from, ride.from, INK, 1.2, [3, 4], past ? 0.55 : 0.3);
        path(ctx, v, ride.from, ride.to, past ? (trip.points ? GREEN : GREY) : BLUE, 2.5, [], past ? 0.9 : 0.45);
      });
    }

    /* Objets proches d'un point : les vehicules d'abord, puis les departs de courses. */
    function near(x, y, v) {
      if (!problem) return [];
      var reach = Math.max(0.6, 8 / v.s), found = [];

      function look(kind, list) {
        var hits = [];
        list.forEach(function (p, id) {
          var d = Math.max(Math.abs(p.c + 0.5 - x), Math.abs(p.r + 0.5 - y));
          if (d <= reach) hits.push({ kind: kind, id: id, d: d });
        });
        found = found.concat(hits.sort(function (a, b) { return a.d - b.d; }));
      }

      if (active) look('vehicle', vehicles());
      look('ride', problem.rides.map(function (ride) { return ride.from; }));
      return found;
    }

    function hover(x, y, v) {
      var r = Math.floor(y), c = Math.floor(x);
      if (!problem || r < 0 || c < 0 || r >= problem.R || c >= problem.C) return null;
      var lines = [t('cell', { r: String(r), c: String(c) })];
      var found = near(x, y, v);
      found.slice(0, 6).forEach(function (f) {
        var text = t('one.' + f.kind, { id: String(f.id) });
        if (f.kind === 'vehicle') text = t('pair', { a: text, b: stateText(Sim.vehicleAt(problem, result, f.id, time)) });
        else text = t('pair', { a: text, b: t('ride.short', { length: problem.rides[f.id].length, earliest: problem.rides[f.id].earliest, latest: problem.rides[f.id].latest }) });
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

    function describeVehicle(id) {
      var at = Sim.vehicleAt(problem, result, id, time), v = result.vehicles[id];
      add(detail, 'p', stateText(at) + ', ' + t('cell', { r: String(at.r), c: String(at.c) }) + '.');
      add(detail, 'p', t('vehicle.total', { rides: v.rides.length, points: v.score }));
      if (!v.trips.length) return;
      var tab = table(['col.ride', 'col.steps', 'col.points']);
      var current = null;
      HC.ui.around(v.trips, at.index, MAX_ROWS).forEach(function (trip) {
        var tr = row(tab.body, [trip.ride, n(trip.start) + ' - ' + n(trip.end),
          trip.points ? n(trip.points) + (trip.bonus ? ' ' + t('with.bonus') : '') : t('points.late')]);
        tr.className = (trip.end <= time ? trip.points ? 'done ' : 'failed ' : '') + (trip === at.trip ? 'selected' : '');
        if (trip === at.trip) current = tr;
        clickable(tr, function () { api.goTo(trip.end); });
      });
      detail.appendChild(tab.wrap);
      if (current) tab.wrap.scrollTop = current.offsetTop - 100;
      if (v.trips.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
      if (v.trips.length < v.rides.length) add(detail, 'p', t('vehicle.ignored', { n: v.rides.length - v.trips.length }));
    }

    function describeRide(id) {
      var ride = problem.rides[id], trip = result.trips[id];
      add(detail, 'p', t('ride.path', { from: cellText(ride.from), to: cellText(ride.to), length: ride.length }));
      add(detail, 'p', t('ride.window', { earliest: ride.earliest, latest: ride.latest }));
      if (!active) return;
      if (result.owner[id] < 0) add(detail, 'p', t('ride.unassigned'));
      else if (!trip) add(detail, 'p', t('ride.ignored', { vehicle: String(result.owner[id]) }));
      else {
        add(detail, 'p', t(trip.points ? trip.bonus ? 'ride.bonus' : 'ride.scored' : 'ride.late',
          { vehicle: String(trip.vehicle), start: trip.start, end: trip.end, points: trip.points }));
        var button = add(detail, 'button', t('ride.follow', { vehicle: String(trip.vehicle) }));
        button.type = 'button';
        button.addEventListener('click', function () {
          selected = { kind: 'vehicle', id: trip.vehicle };
          api.goTo(Math.min(problem.T, trip.start));
        });
      }
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { rows: problem.R, columns: problem.C, vehicles: problem.F, rides: problem.N, bonus: problem.B, steps: problem.T }));
      var best = problem.rides.reduce(function (sum, ride) { return sum + ride.length + problem.B; }, 0);
      add(detail, 'p', t('detail.best', { points: best }));
      if (active) {
        var total = result.total;
        add(detail, 'p', t('detail.total', { onTime: total.onTime, distance: total.distance, bonus: total.bonus }));
        add(detail, 'p', t('detail.lost', { late: total.late, ignored: total.ignored, unassigned: total.unassigned }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      // Sans choix, le texte ne depend pas du temps.
      detail.textContent = '';
      if (!selected) return describeInstance();
      add(detail, 'strong', t('one.' + selected.kind, { id: String(selected.id) }));
      (selected.kind === 'vehicle' ? describeVehicle : describeRide)(selected.id);
    }

    function updateFleet() {
      if (!active) return;
      Array.from(fleet.body.rows).forEach(function (tr, id) {
        var at = Sim.vehicleAt(problem, result, id, time), v = result.vehicles[id];
        var made = 0, points = 0;
        v.trips.some(function (trip) {
          if (trip.end > time) return true;
          made++;
          points += trip.points;
          return false;
        });
        tr.className = selected && selected.kind === 'vehicle' && selected.id === id ? 'selected' : '';
        tr.cells[1].textContent = stateText(at);
        tr.cells[2].textContent = n(made) + ' / ' + n(v.rides.length);
        tr.cells[3].textContent = n(points);
      });
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.vehicles', el: fleet.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        if (p !== problem) map.setWorld(p.R, p.C);
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        legend.show(active);
        fleet.body.textContent = '';
        if (active) r.vehicles.forEach(function (v, id) {
          clickable(row(fleet.body, [id, '', '', '']), function () { select({ kind: 'vehicle', id: id }); });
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
        var busy = 0;
        if (active) vehicles().forEach(function (at) { if (at.phase === 'ride') busy++; });
        return [
          { label: 'stat.rides', value: (active ? n(p.rides) + ' / ' : '') + n(problem.N) },
          { label: 'stat.busy', value: n(busy) + ' / ' + n(problem.F), solution: true },
          { label: 'stat.score', value: n(p.score), solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        var place = selected.kind === 'ride' ? problem.rides[selected.id].from : Sim.vehicleAt(problem, result, selected.id, issue.time);
        map.show(place.r + 0.5, place.c + 0.5);
      }
    };
  }

  HC.page({
    id: '2018-qualif-trajets',
    statement: { file: 'donnees/hashcode_2018_qualification_round.pdf', size: 261355 },
    instances: [
      { file: 'donnees/b_should_be_easy.in', size: 8063 },
      { file: 'donnees/a_example.in', size: 49 },
      { file: 'donnees/c_no_hurry.in', size: 271595 },
      { file: 'donnees/d_metropolis.in', size: 309593 },
      { file: 'donnees/e_high_bonus.in', size: 300088 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
