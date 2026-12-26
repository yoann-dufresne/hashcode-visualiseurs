/* Vue du sujet Santa Tracker : carte du plan, traineau et sa trajectoire, detail de l'objet choisi. */
(function () {
  'use strict';

  var Sim = SantaSim, t = HC.i18n.t, n = HC.i18n.n;
  var ORANGE = '#f47230', BLUE = '#257de0', GREEN = '#00b894', INK = '#1c2330', ERROR = '#b3261e';
  var COLORS = { waiting: ORANGE, aboard: BLUE, delivered: GREEN };
  var MAX_ROWS = 200;

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function place(x, y) { return '(' + n(x) + ', ' + n(y) + ')'; }

  function view(api) {
    var problem, result, active = false;
    var time = 0, now = 0, selected = null; // { kind: sleigh | gift | base, id }
    var box = null;                         // partie du plan dessinee
    var lastTables = 0;

    var map = HC.carte({ draw: draw, pick: pick, hover: hover, max: 40 });
    var legend = HC.ui.legend([
      { key: 'legend.base', color: INK },
      { key: 'legend.waiting', color: ORANGE },
      { key: 'legend.aboard', color: BLUE, solution: true },
      { key: 'legend.delivered', color: GREEN, solution: true },
      { key: 'legend.path', color: '#7b4fd0', solution: true }
    ]);
    var detail = document.createElement('div');
    var journal = table(['col.second', 'col.action']);
    var sled = document.createElement('div');
    var accels = table(['col.weight', 'col.accel']);

    /* --- Carte : un point du plan = une case de la carte ; y monte --- */

    /* Tout ce qui doit tenir sur la carte : la Laponie, les enfants et la trajectoire. */
    function bounds() {
      var x0 = 0, x1 = 0, y0 = 0, y1 = 0;
      function see(p) {
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      }
      problem.gifts.forEach(see);
      if (active) result.states.forEach(see);
      var margin = Math.ceil(Math.max(problem.D, (x1 - x0) * 0.02, (y1 - y0) * 0.02, 2));
      return { x0: x0 - margin, x1: x1 + margin, y0: y0 - margin, y1: y1 + margin };
    }

    function px(v, x) { return v.x(x - box.x0); }
    function py(v, y) { return v.y(box.y1 - y); }

    function draw(ctx, v) {
      if (!problem) return;
      var size = Math.max(2.5, Math.min(v.s * 1.2, 9));
      var states = problem.gifts.map(function (g, id) { return active ? Sim.giftState(result, id, time) : 'waiting'; });

      function marks(state, width) {
        ctx.fillStyle = COLORS[state];
        ctx.beginPath();
        problem.gifts.forEach(function (g, id) {
          if (states[id] !== state) return;
          var x = px(v, g.x), y = py(v, g.y);
          if (x < -width || y < -width || x > v.width + width || y > v.height + width) return;
          ctx.rect(x - width / 2, y - width / 2, width, width);
        });
        ctx.fill();
      }

      // Les livres et ceux a bord passent sur la foule en attente et sur la trajectoire.
      marks('waiting', size);
      if (active) drawPath(ctx, v);
      marks('delivered', size + 1.5);
      marks('aboard', size + 1);

      var home = Math.max(6, Math.min(v.s * 1.6, 12));
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(px(v, 0), py(v, 0) - home); ctx.lineTo(px(v, 0) + home, py(v, 0));
      ctx.lineTo(px(v, 0), py(v, 0) + home); ctx.lineTo(px(v, 0) - home, py(v, 0));
      ctx.fill();
      circle(ctx, v, 0, 0, problem.D, INK, [4, 3]);

      if (active) drawSleigh(ctx, v);

      if (selected && selected.kind === 'gift') {
        var gift = problem.gifts[selected.id];
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.strokeRect(px(v, gift.x) - size / 2 - 3, py(v, gift.y) - size / 2 - 3, size + 6, size + 6);
        circle(ctx, v, gift.x, gift.y, problem.D, INK, [2, 3]);
      }
    }

    function circle(ctx, v, x, y, radius, stroke, dash) {
      if (radius * v.s < 3) return;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.arc(px(v, x), py(v, y), radius * v.s, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    /* Trajectoire faite en trait plein, a venir en pale. */
    function drawPath(ctx, v) {
      var at = Sim.sleighAt(result, now), states = result.states;
      var done = HC.base.countUpTo(result.stateTimes, now);
      function line(from, to, alpha, width, last) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (var i = from; i < to; i++) {
          if (i === from) ctx.moveTo(px(v, states[i].x), py(v, states[i].y));
          else ctx.lineTo(px(v, states[i].x), py(v, states[i].y));
        }
        if (last) ctx.lineTo(px(v, last.x), py(v, last.y));
        ctx.stroke();
      }
      ctx.strokeStyle = '#7b4fd0';
      ctx.lineJoin = 'round';
      line(Math.max(0, done - 1), states.length, 0.18, 1, null);
      line(0, done, 0.75, 1.6, at);
      ctx.globalAlpha = 1;

      // Les secondes, des qu'elles se distinguent.
      if (states.length < 2000 && v.s >= 3) {
        ctx.fillStyle = '#7b4fd0';
        states.forEach(function (s) {
          if (s.t <= now) ctx.fillRect(px(v, s.x) - 2, py(v, s.y) - 2, 4, 4);
        });
      }

      // Livraisons faites depuis un autre point que celui de l'enfant.
      if (problem.D * v.s >= 3) {
        ctx.strokeStyle = GREEN;
        ctx.lineWidth = 1;
        ctx.beginPath();
        result.deliveries.forEach(function (d) {
          if (d.time > time) return;
          var g = problem.gifts[d.gift];
          ctx.moveTo(px(v, d.x), py(v, d.y));
          ctx.lineTo(px(v, g.x), py(v, g.y));
        });
        ctx.stroke();
      }
    }

    /* Le traineau, sa portee et sa vitesse. */
    function drawSleigh(ctx, v) {
      var at = Sim.sleighAt(result, now);
      var x = px(v, at.x), y = py(v, at.y);
      circle(ctx, v, at.x, at.y, problem.D, ERROR, []);
      var speed = Math.hypot(at.vx, at.vy);
      if (speed) {
        // La fleche montre la prochaine seconde, avec une longueur lisible a tout zoom.
        var length = Math.max(22, Math.min(speed * v.s, 90));
        var ux = at.vx / speed, uy = -at.vy / speed;
        ctx.strokeStyle = ERROR;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + ux * length, y + uy * length);
        ctx.lineTo(x + ux * (length - 8) - uy * 5, y + uy * (length - 8) + ux * 5);
        ctx.moveTo(x + ux * length, y + uy * length);
        ctx.lineTo(x + ux * (length - 8) + uy * 5, y + uy * (length - 8) - ux * 5);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, selected && selected.kind === 'sleigh' ? 8 : 6, 0, 2 * Math.PI);
      ctx.fillStyle = ERROR;
      ctx.strokeStyle = selected && selected.kind === 'sleigh' ? INK : '#fff';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }

    /* Objets proches d'un point de la carte : le traineau, la Laponie, puis les enfants. */
    function near(x, y, v) {
      if (!problem) return [];
      var reach = 8 / v.s, X = x + box.x0, Y = box.y1 - y, found = [], hits = [];
      function close(p) { return Math.max(Math.abs(p.x - X), Math.abs(p.y - Y)) <= reach; }
      if (active && close(Sim.sleighAt(result, now))) found.push({ kind: 'sleigh' });
      if (close({ x: 0, y: 0 })) found.push({ kind: 'base' });
      problem.gifts.forEach(function (g, id) {
        if (close(g)) hits.push({ kind: 'gift', id: id, d: Math.hypot(g.x - X, g.y - Y) });
      });
      return found.concat(hits.sort(function (a, b) { return a.d - b.d; }));
    }

    function hover(x, y, v) {
      if (!problem || x < 0 || y < 0 || x > box.x1 - box.x0 || y > box.y1 - box.y0) return null;
      var lines = [place(Math.round(x + box.x0), Math.round(box.y1 - y))];
      var found = near(x, y, v);
      found.slice(0, 6).forEach(function (f) {
        if (f.kind === 'base') lines.push(t('one.base'));
        else if (f.kind === 'sleigh') lines.push(t('one.sleigh'));
        else {
          var g = problem.gifts[f.id];
          lines.push(t('hover.gift', { name: g.name, score: g.score, weight: g.weight, state: active ? '@state.' + Sim.giftState(result, f.id, time) : '@state.waiting' }));
        }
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

    function showGift(id) {
      select({ kind: 'gift', id: id });
      map.show(box.y1 - problem.gifts[id].y, problem.gifts[id].x - box.x0);
    }

    /* --- Panneaux --- */

    function button(parent, label, action) {
      var b = add(parent, 'button', label);
      b.type = 'button';
      b.addEventListener('click', action);
    }

    function giftRows(ids) {
      var tab = table(['col.child', 'col.weight', 'col.score']);
      ids.slice(0, MAX_ROWS).forEach(function (id) {
        var g = problem.gifts[id];
        var tr = row(tab.body, [g.name, n(g.weight), n(g.score)]);
        if (selected && selected.kind === 'gift' && selected.id === id) tr.className = 'selected';
        clickable(tr, function () { showGift(id); });
      });
      return tab.wrap;
    }

    function describeSleigh() {
      var at = Sim.sleighAt(result, time);
      add(detail, 'p', t('sleigh.where', { place: place(at.x, at.y), vx: at.vx, vy: at.vy, distance: Math.round(Math.hypot(at.x, at.y)) }));
      add(detail, 'p', t('sleigh.load', { carrots: at.carrots, aboard: at.aboard, weight: at.weight }));
      add(detail, 'p', t('sleigh.max', { max: Sim.maxAccel(problem, at.weight) }));
      if (time > result.end) add(detail, 'p', t('sleigh.over', { t: result.end }));
    }

    function describeGift(id) {
      var g = problem.gifts[id];
      add(detail, 'p', t('gift.about', { score: g.score, weight: g.weight }));
      add(detail, 'p', t('gift.where', { place: place(g.x, g.y), distance: Math.round(Math.hypot(g.x, g.y)) }));
      if (!active) return;
      add(detail, 'p', t('gift.' + Sim.giftState(result, id, time)));
      if (result.loadTime[id] < 0) return add(detail, 'p', t('gift.never'));
      add(detail, 'p', t('gift.loadedat', { t: result.loadTime[id] }));
      button(detail, t('gift.goload'), function () { api.goTo(result.loadTime[id]); });
      if (result.deliverTime[id] < 0) return add(detail, 'p', t('gift.kept'));
      add(detail, 'p', t('gift.deliveredat', { t: result.deliverTime[id] }));
      button(detail, t('gift.godeliver'), function () { api.goTo(result.deliverTime[id]); });
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { T: problem.T, D: problem.D, G: problem.G }));
      var score = 0, weight = 0, far = 0;
      problem.gifts.forEach(function (g) {
        score += g.score;
        weight += g.weight;
        far = Math.max(far, Math.hypot(g.x, g.y));
      });
      add(detail, 'p', t('detail.gifts', { score: score, weight: weight, far: Math.round(far) }));
      if (active) {
        add(detail, 'p', t('detail.total', { actions: result.actions.length, end: result.end, T: problem.T }));
        add(detail, 'p', t('detail.carrots', { loaded: result.total.carrots, used: result.total.used, speed: result.total.maxSpeed }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      if (selected.kind === 'gift') {
        add(detail, 'strong', t('one.gift', { name: problem.gifts[selected.id].name }));
        return describeGift(selected.id);
      }
      add(detail, 'strong', t('one.' + selected.kind));
      if (selected.kind === 'sleigh') return describeSleigh();
      add(detail, 'p', t('base.about', { D: problem.D }));
    }

    /* Les actions autour de l'instant courant ; celles de la seconde en cours sont marquees. */
    function updateJournal() {
      if (!active) return;
      var times = result.times, last = HC.base.countUpTo(times, time) - 1;
      var first = HC.base.countUpTo(times, time - 1);
      var from = Math.max(0, Math.min(first - 5, times.length - MAX_ROWS));
      var to = Math.min(times.length, from + MAX_ROWS);
      journal.body.textContent = '';
      var mark = null;
      for (var i = from; i < to; i++) {
        var tr = row(journal.body, [n(times[i]), result.actions[i].words.join(' ')]);
        tr.className = result.failed[i] ? 'failed' : i > last ? 'done' : times[i] === time ? 'selected' : '';
        if (i === first) mark = tr;
        clickAction(tr, i);
      }
      journal.wrap.scrollTop = mark ? mark.offsetTop - 60 : journal.wrap.scrollHeight;
    }

    function clickAction(tr, i) {
      clickable(tr, function () {
        var words = result.actions[i].words;
        var id = words[0] === 'LoadGift' || words[0] === 'DeliverGift' ? problem.byName.get(words[1]) : undefined;
        selected = id === undefined ? { kind: 'sleigh' } : { kind: 'gift', id: id };
        api.goTo(result.times[i]);
        map.show(box.y1 - Sim.sleighAt(result, time).y, Sim.sleighAt(result, time).x - box.x0);
      });
    }

    function updateSled() {
      sled.textContent = '';
      if (!active) return;
      var ids = [];
      for (var id = 0; id < problem.G; id++) {
        if (Sim.giftState(result, id, time) === 'aboard') ids.push(id);
      }
      // Dans l'ordre ou ils seront livres ; ceux qui ne le seront pas a la fin.
      function when(i) { return result.deliverTime[i] < 0 ? Infinity : result.deliverTime[i]; }
      ids.sort(function (a, b) { return when(a) - when(b) || a - b; });
      var at = Sim.sleighAt(result, time);
      add(sled, 'p', t('sleigh.load', { carrots: at.carrots, aboard: at.aboard, weight: at.weight }));
      if (ids.length) sled.appendChild(giftRows(ids));
      if (ids.length > MAX_ROWS) add(sled, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function updateAccels() {
      var weight = active ? Sim.sleighAt(result, time).weight : -1;
      var low = 0, rows = accels.body.rows;
      problem.ranges.forEach(function (r, i) {
        rows[i].className = active && weight <= r.limit && weight >= low ? 'selected' : '';
        low = r.limit + 1;
      });
      rows[problem.ranges.length].className = active && weight >= low ? 'selected' : '';
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [
        { title: 'panel.detail', el: detail },
        { title: 'panel.actions', el: journal.wrap, solution: true },
        { title: 'panel.sleigh', el: sled, solution: true },
        { title: 'panel.accels', el: accels.wrap }
      ],

      load: function (p, r, hasSolution) {
        var fresh = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = now = 0;
        selected = null;
        legend.show(active);
        var next = bounds();
        if (fresh || !box || next.x0 !== box.x0 || next.x1 !== box.x1 || next.y0 !== box.y0 || next.y1 !== box.y1) {
          box = next;
          map.setWorld(box.y1 - box.y0, box.x1 - box.x0);
        }
        accels.body.textContent = '';
        var low = 0;
        p.ranges.forEach(function (range) {
          row(accels.body, [t('weight.range', { from: low, to: range.limit }), n(range.max)]);
          low = range.limit + 1;
        });
        row(accels.body, [t('weight.over', { from: low }), '0']);
      },

      render: function (value, playing) {
        now = value;
        time = Math.floor(value);
        map.redraw();
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateJournal();
        updateSled();
        updateAccels();
        describe();
      },

      stats: function (value) {
        var at = active ? Sim.sleighAt(result, value) : null;
        return [
          { label: 'stat.gifts', value: (active ? n(at.delivered) + ' / ' : '') + n(problem.G) },
          { label: 'stat.carrots', value: active ? n(at.carrots) : '', solution: true },
          { label: 'stat.weight', value: active ? t('kg', { n: at.weight }) : '', solution: true },
          { label: 'stat.speed', value: active ? place(at.vx, at.vy) : '', solution: true },
          { label: 'stat.score', value: active ? n(at.score) : '', solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        var at = selected.kind === 'gift' ? problem.gifts[selected.id] : Sim.sleighAt(result, issue.time || 0);
        map.show(box.y1 - at.y, at.x - box.x0);
      }
    };
  }

  HC.page({
    id: '2022-finale-pere-noel',
    statement: { file: 'donnees/hashcode_2022_final_round.pdf', size: 692881 },
    instances: [
      { file: 'donnees/b_better_hurry.in.txt', size: 31041 },
      { file: 'donnees/a_an_example.in.txt', size: 91 },
      { file: 'donnees/c_carousel.in.txt', size: 267587 },
      { file: 'donnees/d_decorated_houses.in.txt', size: 146595 },
      { file: 'donnees/e_excellent_weather.in.txt', size: 267753 },
      { file: 'donnees/f_festive_flyover.in.txt', size: 259019 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
