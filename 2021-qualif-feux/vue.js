/*
 * Vue du sujet Traffic signaling : plan de la ville, frise des voitures, tableaux et detail.
 * Le plan est invente (plan.js) ; la frise reprend celle du premier visualiseur de Yoann Dufresne :
 * une bande par voiture, qui montre quand elle attend et quand elle roule.
 */
(function () {
  'use strict';

  var Sim = SignalSim, t = HC.i18n.t, n = HC.i18n.n;
  var BLUE = '#257de0', ORANGE = '#f47230', GREEN = '#00b894', RED = '#b3261e', INK = '#1c2330';
  var DONE = '#cfeee6', STREET = '#7b8699', UNUSED = '#ccd3dd';
  var CLOSE = 20;      // pixels par case a partir desquels rues, feux et files sont dessines un par un
  var MAX_ROWS = 200;
  var MAX_NAMES = 60;  // au-dela, les noms des rues ne sont que dans l'infobulle

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function view(api) {
    var problem, result, plan, active = false;
    var time = 0, selected = null; // { kind: junction | street | car, id }
    var incoming, traffic, junctionTraffic, ranking; // par carrefour ou par rue, calcules au chargement
    var state = null;  // etat des voitures a l'instant affiche
    var shown = [];    // voitures dessinees : { id, x, y }, en pixels
    var base = { key: '', canvas: document.createElement('canvas') }; // rues, redessinees si la vue change
    var lastTables = 0;

    var map = HC.carte({ draw: draw, pick: pick, hover: hover, max: 110 });
    var legend = HC.ui.legend([
      { key: 'legend.queue', color: ORANGE },
      { key: 'legend.drive', color: BLUE, solution: true },
      { key: 'legend.green', color: GREEN, solution: true },
      { key: 'legend.red', color: RED, solution: true },
      { key: 'legend.unused', color: UNUSED }
    ]);
    var main = document.createElement('div');
    main.appendChild(map.el);
    main.appendChild(legend.el);
    var strips = timeline();
    main.appendChild(strips.el);

    var detail = document.createElement('div');
    var junctions = table(['col.junction', 'col.cars', 'col.queue', 'col.wait']);
    var cars = table(['col.car', 'col.state', 'col.wait', 'col.points']);

    /* Voitures et files a l'instant `time`. */
    function snapshot() {
      if (state && state.time === time) return state;
      var queues = new Map(), crowd = new Map();
      var places = result.journeys.map(function (j) {
        var at = Sim.carAt(problem, j, time);
        if (at.phase === 'queue') {
          if (!queues.has(at.street)) queues.set(at.street, []);
          queues.get(at.street).push(j.id);
          var to = problem.streets[at.street].to;
          crowd.set(to, (crowd.get(to) || 0) + 1);
        }
        return at;
      });
      // Dans une file, la premiere arrivee est devant ; au depart, c'est l'ordre du fichier.
      queues.forEach(function (list) { list.sort(function (a, b) { return places[a].since - places[b].since || a - b; }); });
      state = { time: time, places: places, queues: queues, crowd: crowd };
      return state;
    }

    function queueOf(street) { return snapshot().queues.get(street) || []; }

    /* Attente d'une voiture jusqu'a l'instant affiche. */
    function waited(j) {
      var sum = 0;
      for (var k = 0; k < j.path.length - 1 && j.arrive[k] >= 0 && j.arrive[k] <= time; k++) {
        sum += Math.min(time, j.cross[k] < 0 ? time : j.cross[k]) - j.arrive[k];
      }
      return Math.floor(sum);
    }

    /* --- Plan --- */

    /* Extremites d'une rue en pixels. De pres, chaque sens a son cote : a droite de l'axe. */
    function ends(v, s) {
      var ax = v.x(plan.x[s.from]), ay = v.y(plan.y[s.from]), bx = v.x(plan.x[s.to]), by = v.y(plan.y[s.to]);
      if (v.s < CLOSE) return { ax: ax, ay: ay, bx: bx, by: by, ux: 0, uy: 0, length: 0 };
      var dx = bx - ax, dy = by - ay, d = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / d, uy = dy / d, side = Math.min(4, v.s * 0.07), cut = Math.min(d * 0.3, radius(v) + 2);
      return {
        ax: ax - uy * side + ux * cut, ay: ay + ux * side + uy * cut,
        bx: bx - uy * side - ux * cut, by: by + ux * side - uy * cut,
        ux: ux, uy: uy, length: d - 2 * cut
      };
    }

    function radius(v) { return Math.max(0.5, Math.min(v.s * 0.12, 9)); }

    function outside(v, e) {
      return Math.max(e.ax, e.bx) < 0 || Math.max(e.ay, e.by) < 0 || Math.min(e.ax, e.bx) > v.width || Math.min(e.ay, e.by) > v.height;
    }

    function line(ctx, e) { ctx.moveTo(e.ax, e.ay); ctx.lineTo(e.bx, e.by); }

    function drawBase(target, v) {
      var ratio = target.canvas.width / v.width;
      var key = [v.s, v.x(0), v.y(0), v.width, v.height, ratio].join(' ');
      if (base.key !== key) {
        base.key = key;
        base.canvas.width = target.canvas.width;
        base.canvas.height = target.canvas.height;
        var ctx = base.canvas.getContext('2d');
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        // Plus la ville est dense, plus les rues sont transparentes.
        ctx.globalAlpha = Math.max(0.05, Math.min(0.9, 0.5 * plan.width * plan.height * v.s / plan.ink));
        ctx.lineWidth = v.s < CLOSE ? 0.7 : 1.4;
        [false, true].forEach(function (used) {
          ctx.strokeStyle = used ? STREET : UNUSED;
          ctx.beginPath();
          var pending = 0;
          problem.streets.forEach(function (s, id) {
            if (traffic[id] > 0 !== used) return;
            var e = ends(v, s);
            if (outside(v, e)) return;
            line(ctx, e);
            if (v.s >= 40) { // sens de la rue
              var x = (e.ax + e.bx) / 2, y = (e.ay + e.by) / 2;
              ctx.moveTo(x - 5 * e.ux - 3 * e.uy, y - 5 * e.uy + 3 * e.ux);
              ctx.lineTo(x, y);
              ctx.lineTo(x - 5 * e.ux + 3 * e.uy, y - 5 * e.uy - 3 * e.ux);
            }
            if (++pending % 500 === 0) { ctx.stroke(); ctx.beginPath(); }
          });
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
        ctx.fillStyle = INK;
        ctx.beginPath();
        var r = radius(v);
        for (var i = 0; i < problem.I; i++) {
          var x = v.x(plan.x[i]), y = v.y(plan.y[i]);
          if (x < -r || y < -r || x > v.width + r || y > v.height + r) continue;
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, 2 * Math.PI);
        }
        ctx.fill();
      }
      target.drawImage(base.canvas, 0, 0, v.width, v.height);
    }

    function text(ctx, words, x, y, color) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.strokeText(words, x, y);
      ctx.fillStyle = color;
      ctx.fillText(words, x, y);
    }

    function draw(ctx, v) {
      if (!problem) return;
      var now = snapshot();
      drawBase(ctx, v);
      if (selected) drawSelected(ctx, v);
      if (v.s >= CLOSE) drawClose(ctx, v, now); else drawFar(ctx, v, now);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '12px system-ui, sans-serif';
      if (problem.S <= MAX_NAMES && v.s >= 60) {
        problem.streets.forEach(function (s) {
          var e = ends(v, s);
          text(ctx, s.name, (e.ax + e.bx) / 2 - e.uy * 14, (e.ay + e.by) / 2 + e.ux * 14, INK);
        });
      }
      if (v.s >= 55) {
        ctx.font = 'bold 12px system-ui, sans-serif';
        for (var i = 0; i < problem.I; i++) {
          var x = v.x(plan.x[i]), y = v.y(plan.y[i]);
          if (x > 0 && y > 0 && x < v.width && y < v.height) text(ctx, String(i), x, y - radius(v) - 13, INK);
        }
      }
    }

    /* De loin : un disque par carrefour ou l'on attend, un point par voiture qui roule. */
    function drawFar(ctx, v, now) {
      shown = [];
      ctx.fillStyle = ORANGE;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      Array.from(now.crowd).sort(function (a, b) { return b[1] - a[1]; }).forEach(function (c) {
        ctx.beginPath();
        ctx.arc(v.x(plan.x[c[0]]), v.y(plan.y[c[0]]), crowdRadius(c[1]), 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      });
      ctx.fillStyle = BLUE;
      now.places.forEach(function (at, id) {
        if (at.phase === 'drive') dot(ctx, v, id, at, 2.2);
      });
    }

    function crowdRadius(count) { return Math.min(26, 1.8 + 1.4 * Math.sqrt(count)); }

    function dot(ctx, v, id, at, r) {
      var e = ends(v, problem.streets[at.street]);
      var x = e.ax + (e.bx - e.ax) * at.part, y = e.ay + (e.by - e.ay) * at.part;
      shown.push({ id: id, x: x, y: y });
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    }

    /* De pres : un feu au bout de chaque rue, puis la file derriere lui. */
    function drawClose(ctx, v, now) {
      var size = Math.max(3, Math.min(v.s * 0.1, 8)), lamp = Math.max(1.6, Math.min(v.s * 0.06, 5));
      shown = [];
      if (active) {
        ctx.lineWidth = 1.3;
        problem.streets.forEach(function (s, id) {
          var e = ends(v, s);
          if (e.bx < -9 || e.by < -9 || e.bx > v.width + 9 || e.by > v.height + 9) return;
          var green = Sim.isGreen(result.lights[id], Math.min(time, problem.D - 1));
          ctx.beginPath();
          ctx.arc(e.bx, e.by, lamp, 0, 2 * Math.PI);
          ctx.fillStyle = green ? GREEN : '#fff';
          ctx.strokeStyle = green ? GREEN : RED;
          ctx.fill();
          ctx.stroke();
        });
      }
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      now.queues.forEach(function (list, id) {
        var e = ends(v, problem.streets[id]);
        if (outside(v, e)) return;
        var room = Math.max(1, Math.floor((e.length * 0.8 - lamp) / (size + 1.5)));
        ctx.fillStyle = ORANGE;
        list.slice(0, room).forEach(function (car, i) {
          var back = lamp + 2 + size / 2 + i * (size + 1.5);
          var x = e.bx - e.ux * back, y = e.by - e.uy * back;
          shown.push({ id: car, x: x, y: y });
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        });
        if (list.length > 3 || list.length > room) {
          var far = lamp + 8 + Math.min(room, list.length) * (size + 1.5);
          text(ctx, n(list.length), e.bx - e.ux * far - e.uy * 9, e.by - e.uy * far + e.ux * 9, '#a8430f');
        }
      });
      ctx.fillStyle = BLUE;
      now.places.forEach(function (at, id) {
        if (at.phase === 'drive') dot(ctx, v, id, at, size * 0.6);
      });
    }

    function drawSelected(ctx, v) {
      ctx.strokeStyle = INK;
      if (selected.kind === 'car') {
        var j = result.journeys[selected.id], at = snapshot().places[selected.id];
        // Rues deja prises, puis rues a venir.
        [[0, at.index + 1, INK, 3], [at.index + 1, j.path.length, BLUE, 2]].forEach(function (part) {
          ctx.strokeStyle = part[2];
          ctx.lineWidth = part[3];
          ctx.beginPath();
          for (var k = part[0]; k < part[1]; k++) line(ctx, ends(v, problem.streets[j.path[k]]));
          ctx.stroke();
        });
        var e = ends(v, problem.streets[at.street]);
        ring(ctx, e.ax + (e.bx - e.ax) * at.part, e.ay + (e.by - e.ay) * at.part, 11);
      } else if (selected.kind === 'street') {
        ctx.lineWidth = 4;
        ctx.beginPath();
        line(ctx, ends(v, problem.streets[selected.id]));
        ctx.stroke();
      } else {
        var i = selected.id;
        incoming[i].forEach(function (id) {
          var green = active && Sim.isGreen(result.lights[id], Math.min(time, problem.D - 1));
          ctx.strokeStyle = green ? GREEN : STREET;
          ctx.lineWidth = green ? 4 : 1.5;
          ctx.beginPath();
          line(ctx, ends(v, problem.streets[id]));
          ctx.stroke();
        });
        ring(ctx, v.x(plan.x[i]), v.y(plan.y[i]), Math.max(radius(v) + 4, crowdRadius(snapshot().crowd.get(i) || 0) + 3));
      }
    }

    function ring(ctx, x, y, r) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.stroke();
    }

    /* Objets sous le pointeur : voitures, puis carrefours, puis rues (de pres seulement). */
    function near(x, y, v) {
      if (!problem) return [];
      var px = v.x(x), py = v.y(y), found = [];
      function look(kind, reach, count, distance) {
        var hits = [];
        for (var i = 0; i < count; i++) {
          var d = distance(i);
          if (d <= reach) hits.push({ kind: kind, id: kind === 'car' ? shown[i].id : i, d: d });
        }
        found = found.concat(hits.sort(function (a, b) { return a.d - b.d; }));
      }
      var close = v.s >= CLOSE, crowd = snapshot().crowd;
      function junction(i) { return Math.hypot(v.x(plan.x[i]) - px, v.y(plan.y[i]) - py); }
      if (close) look('car', 6, shown.length, function (i) { return Math.hypot(shown[i].x - px, shown[i].y - py); });
      look('junction', close ? radius(v) + 3 : 7, problem.I, function (i) {
        return close ? junction(i) : Math.max(0, junction(i) - crowdRadius(crowd.get(i) || 0));
      });
      if (close) {
        look('street', 6, problem.S, function (i) {
          var e = ends(v, problem.streets[i]);
          var along = Math.max(0, Math.min(e.length, (px - e.ax) * e.ux + (py - e.ay) * e.uy));
          return Math.hypot(e.ax + e.ux * along - px, e.ay + e.uy * along - py);
        });
      } else look('car', 5, shown.length, function (i) { return Math.hypot(shown[i].x - px, shown[i].y - py); });
      return found;
    }

    function hover(x, y, v) {
      var found = near(x, y, v);
      if (!found.length) return null;
      var lines = found.slice(0, 6).map(function (f) {
        var about = f.kind === 'car' ? carText(snapshot().places[f.id])
          : f.kind === 'junction' ? t('junction.short', { queue: snapshot().crowd.get(f.id) || 0, cars: junctionTraffic[f.id] })
            : t('street.short', { length: problem.streets[f.id].length, queue: queueOf(f.id).length });
        return t('pair', { a: title(f), b: about });
      });
      if (found.length > 6) lines.push('+ ' + n(found.length - 6));
      return lines;
    }

    /* Des clics repetes au meme endroit passent d'un objet a l'autre. */
    function pick(x, y, v) {
      var found = near(x, y, v);
      var i = found.findIndex(function (f) { return selected && f.kind === selected.kind && f.id === selected.id; });
      select(found.length ? found[(i + 1) % found.length] : null);
    }

    function select(s, reveal) {
      selected = s ? { kind: s.kind, id: s.id } : null;
      if (s && reveal) show();
      api.refresh();
    }

    /* Amene l'objet choisi dans la partie visible du plan. */
    function show() {
      var i = selected.id;
      if (selected.kind === 'car') {
        var at = snapshot().places[i], s = problem.streets[at.street];
        map.show(plan.y[s.from] + (plan.y[s.to] - plan.y[s.from]) * at.part, plan.x[s.from] + (plan.x[s.to] - plan.x[s.from]) * at.part);
        return;
      }
      if (selected.kind === 'street') i = problem.streets[i].to;
      map.show(plan.y[i], plan.x[i]);
    }

    function title(s) {
      return s.kind === 'street' ? t('one.street', { name: problem.streets[s.id].name }) : t('one.' + s.kind, { id: String(s.id) });
    }

    function carText(at) {
      return t('state.' + at.phase, { street: problem.streets[at.street].name, time: at.since });
    }

    /* --- Frise : une bande par voiture, de la premiere arrivee a la derniere --- */

    function timeline() {
      var el = document.createElement('div');
      var h = add(el, 'h2');
      h.dataset.t = 'strips.title';
      h.textContent = t('strips.title');
      var help = add(el, 'p');
      help.className = 'muted';
      help.dataset.t = 'strips.help';
      help.textContent = t('strips.help');
      var box = add(el, 'div');
      box.className = 'carte';
      var canvas = add(box, 'canvas');
      canvas.setAttribute('role', 'img');
      canvas.dataset.tLabel = 'strips.title';
      canvas.setAttribute('aria-label', t('strips.title'));
      var bubble = add(box, 'div');
      bubble.className = 'bulle';
      bubble.hidden = true;
      var keys = add(el, 'ul');
      keys.className = 'legend';
      [['strips.wait', ORANGE], ['strips.drive', BLUE], ['strips.done', DONE]].forEach(function (k) {
        var li = add(keys, 'li');
        li.appendChild(HC.ui.swatch(k[1]));
        add(li, 'span', t(k[0])).dataset.t = k[0];
      });
      var image = null, scaled = document.createElement('canvas'), order = [], rank = [], width = 0, height = 0;

      function load() {
        image = null;
        el.hidden = !active;
        if (!active) return;
        order = result.journeys.slice().sort(function (a, b) {
          return (a.end < 0 ? Infinity : a.end) - (b.end < 0 ? Infinity : b.end) || a.wait - b.wait || a.id - b.id;
        });
        if (order.length && order[0].end < 0) order.sort(function (a, b) { return a.id - b.id; });
        rank = [];
        var D = problem.D, wait = HC.carte.rgb(ORANGE), drive = HC.carte.rgb(BLUE), done = HC.carte.rgb(DONE);
        image = HC.carte.image(problem.V, D);
        order.forEach(function (j, r) {
          rank[j.id] = r;
          var from = r * D, k = 0; // etat de la seconde s : celui de l'instant s
          for (var s = 0; s < D; s++) {
            while (j.cross[k] >= 0 && j.cross[k] <= s) k++;
            var color = j.end >= 0 && s >= j.end ? done : j.arrive[k] >= 0 && s >= j.arrive[k] ? wait : drive;
            image.set(from + s, color);
          }
        });
        image.commit();
        width = 0;
        resize();
      }

      function resize() {
        if (!image || !box.clientWidth) return;
        var ratio = window.devicePixelRatio || 1;
        if (width === box.clientWidth && canvas.width === Math.round(width * ratio)) return;
        width = box.clientWidth;
        height = Math.max(60, Math.min(problem.V * 26, 360));
        canvas.style.height = height + 'px';
        canvas.width = scaled.width = Math.round(width * ratio);
        canvas.height = scaled.height = Math.round(height * ratio);
        // blit garde les proportions ; ici le temps et les voitures ont chacun leur echelle.
        var ctx = scaled.getContext('2d'), s = problem.D > width ? 0.5 : 1;
        ctx.imageSmoothingQuality = 'high';
        ctx.scale(scaled.width / problem.D / s, scaled.height / problem.V / s);
        image.blit(ctx, { s: s, x: function () { return 0; }, y: function () { return 0; } });
        paint();
      }

      function paint() {
        if (!image || !width) return;
        var ctx = canvas.getContext('2d'), ratio = canvas.width / width;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(scaled, 0, 0);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        var x = Math.min(width - 1, time / problem.D * width), tall = height / problem.V;
        if (selected && selected.kind === 'car') {
          var y = rank[selected.id] * tall, h = Math.max(tall, 5);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 4;
          ctx.strokeRect(1, y + tall / 2 - h / 2, width - 2, h);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(1, y + tall / 2 - h / 2, width - 2, h);
        }
        ctx.fillStyle = '#fff';
        ctx.fillRect(x - 1.5, 0, 4, height);
        ctx.fillStyle = INK;
        ctx.fillRect(x - 0.5, 0, 2, height);
      }

      function locate(e) {
        var b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
        return {
          x: x, y: y,
          second: Math.max(0, Math.min(problem.D - 1, Math.floor(x / width * problem.D))),
          journey: order[Math.max(0, Math.min(problem.V - 1, Math.floor(y / height * problem.V)))]
        };
      }

      canvas.addEventListener('pointermove', function (e) {
        if (!image) return;
        var p = locate(e);
        bubble.hidden = false;
        bubble.textContent = t('one.car', { id: String(p.journey.id) }) + '\n' +
          t('pair', { a: t('second', { n: p.second }), b: carText(Sim.carAt(problem, p.journey, p.second)) });
        bubble.style.left = Math.max(0, p.x + 14 + bubble.offsetWidth > width ? p.x - 14 - bubble.offsetWidth : p.x + 14) + 'px';
        bubble.style.top = Math.max(0, Math.min(height - bubble.offsetHeight, p.y + 10)) + 'px';
      });
      canvas.addEventListener('pointerleave', function () { bubble.hidden = true; });
      canvas.addEventListener('click', function (e) {
        if (!image) return;
        var p = locate(e);
        selected = { kind: 'car', id: p.journey.id };
        api.goTo(p.second);
      });
      new ResizeObserver(resize).observe(box);
      return { el: el, load: load, paint: paint };
    }

    /* --- Panneaux --- */

    function lightText(id, short) {
      var light = result.lights[id];
      if (!light) return t('light.never');
      if (light.duration === light.cycle) return t('light.always');
      return t(short ? 'light.short' : 'light.cycle', { from: light.start, to: light.start + light.duration, cycle: light.cycle });
    }

    function lightNow(id) {
      return t(Sim.isGreen(result.lights[id], Math.min(time, problem.D - 1)) ? 'light.green' : 'light.red');
    }

    function button(label, s) {
      var b = add(detail, 'button', label);
      b.type = 'button';
      b.addEventListener('click', function () { select(s, true); });
      detail.appendChild(document.createTextNode(' '));
    }

    function describeJunction(id) {
      var list = incoming[id], plan = result.schedules[id];
      add(detail, 'p', t('junction.about', { streets: list.length, cars: junctionTraffic[id] }));
      if (active) {
        add(detail, 'p', plan && plan.length
          ? t('junction.cycle', { n: plan.length, cycle: plan.reduce(function (sum, x) { return sum + x.duration; }, 0) })
          : t('junction.off'));
        // Dans l'ordre du programme, puis les rues sans feu vert.
        var set = (plan || []).map(function (x) { return x.street; });
        list = set.concat(list.filter(function (s) { return set.indexOf(s) < 0; }));
      }
      var tab = table(active ? ['col.street', 'col.light', 'col.green', 'col.cars', 'col.queue', 'col.wait'] : ['col.street', 'col.length', 'col.cars']);
      list.slice(0, MAX_ROWS).forEach(function (s) {
        var street = problem.streets[s];
        var tr = row(tab.body, active
          ? [street.name, lightNow(s), lightText(s, true), n(traffic[s]), n(queueOf(s).length), n(result.streetWait[s])]
          : [street.name, n(street.length), n(traffic[s])]);
        if (active && Sim.isGreen(result.lights[s], Math.min(time, problem.D - 1))) tr.className = 'selected';
        clickable(tr, function () { select({ kind: 'street', id: s }); });
      });
      detail.appendChild(tab.wrap);
      if (list.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeStreet(id) {
      var s = problem.streets[id], queue = queueOf(id);
      add(detail, 'p', t('street.about', { from: String(s.from), to: String(s.to), length: s.length, cars: traffic[id] }));
      if (active) {
        add(detail, 'p', t('pair', { a: lightNow(id), b: lightText(id) }) + '.');
        add(detail, 'p', t('street.total', { passed: result.streetPassed[id], wait: result.streetWait[id] }));
      }
      add(detail, 'p', queue.length
        ? t('street.queue', { n: queue.length, cars: queue.slice(0, 30).join(', ') + (queue.length > 30 ? '...' : '') })
        : t('street.empty'));
      button(t('one.junction', { id: String(s.from) }), { kind: 'junction', id: s.from });
      button(t('one.junction', { id: String(s.to) }), { kind: 'junction', id: s.to });
    }

    function describeCar(id) {
      var j = result.journeys[id], at = snapshot().places[id];
      var least = 0;
      for (var k = 1; k < j.path.length; k++) least += problem.streets[j.path[k]].length;
      add(detail, 'p', t('car.about', { streets: j.path.length, least: least }));
      if (active) add(detail, 'p', j.end >= 0 ? t('car.arrived', { time: j.end, points: j.points, wait: j.wait }) : t('car.late', { wait: j.wait }));
      var tab = table(active ? ['col.street', 'col.arrive', 'col.wait', 'col.cross'] : ['col.street', 'col.length']), current = null;
      var ranks = Array.from(j.path, function (_, k) { return k; });
      HC.ui.around(ranks, at.index, MAX_ROWS).forEach(function (k) {
        var street = problem.streets[j.path[k]], arrive = j.arrive[k], cross = j.cross[k], last = k === j.path.length - 1;
        var tr = row(tab.body, active ? [
          street.name, arrive < 0 ? '-' : n(arrive),
          last || arrive < 0 ? '-' : n((cross < 0 ? problem.D : cross) - arrive),
          last ? t('car.goal') : cross < 0 ? '-' : n(cross)
        ] : [street.name, n(street.length)]);
        tr.className = k === at.index ? 'selected' : active && k < at.index ? 'done' : '';
        if (k === at.index) current = tr;
        clickable(tr, function () {
          if (active && arrive >= 0) api.goTo(arrive); else select({ kind: 'street', id: j.path[k] }, true);
        });
      });
      detail.appendChild(tab.wrap);
      if (current) tab.wrap.scrollTop = current.offsetTop - 100;
      if (j.path.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { duration: problem.D, junctions: problem.I, streets: problem.S, cars: problem.V, bonus: problem.F }));
      add(detail, 'p', t('detail.used', { used: traffic.reduce(function (sum, x) { return sum + (x > 0 ? 1 : 0); }, 0), streets: problem.S }));
      add(detail, 'p', t('detail.best', { points: plan.ceiling }));
      if (active) {
        add(detail, 'p', t('detail.total', { arrived: result.total.arrived, late: result.total.late, blocked: result.total.blocked }));
        add(detail, 'p', t('detail.wait', { wait: result.total.wait }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      // Reconstruit a chaque instant : le defilement du tableau est garde pour un meme objet.
      var wrap = detail.querySelector('.table'), key = selected ? selected.kind + selected.id : '';
      var top = wrap && detail.dataset.key === key && selected.kind !== 'car' ? wrap.scrollTop : 0;
      detail.dataset.key = key;
      detail.textContent = '';
      if (!selected) return describeInstance();
      add(detail, 'strong', title(selected));
      ({ junction: describeJunction, street: describeStreet, car: describeCar })[selected.kind](selected.id);
      if (top) detail.querySelector('.table').scrollTop = top;
    }

    function updateTables() {
      var now = snapshot();
      Array.from(junctions.body.rows).forEach(function (tr, r) {
        var id = ranking[r];
        tr.cells[2].textContent = n(now.crowd.get(id) || 0);
        tr.className = selected && selected.kind === 'junction' && selected.id === id ? 'selected' : '';
      });
      if (!active) return;
      Array.from(cars.body.rows).forEach(function (tr, id) {
        var j = result.journeys[id], at = now.places[id];
        tr.cells[1].textContent = carText(at);
        tr.cells[2].textContent = n(waited(j));
        tr.cells[3].textContent = at.phase === 'done' ? n(j.points) : '0';
        tr.className = selected && selected.kind === 'car' && selected.id === id ? 'selected' : at.phase === 'done' ? 'done' : '';
      });
    }

    /* Ce qui ne depend que de l'instance : plan, rues entrantes, voitures par rue et par carrefour. */
    function prepare() {
      plan = SignalPlan.plan(problem);
      plan.ceiling = Sim.ceiling(problem);
      plan.ink = problem.streets.reduce(function (sum, s) {
        return sum + Math.hypot(plan.x[s.from] - plan.x[s.to], plan.y[s.from] - plan.y[s.to]);
      }, 1);
      incoming = Array.from({ length: problem.I }, function () { return []; });
      problem.streets.forEach(function (s, id) { incoming[s.to].push(id); });
      traffic = new Int32Array(problem.S);
      junctionTraffic = new Int32Array(problem.I);
      problem.cars.forEach(function (path) {
        path.forEach(function (s, k) {
          traffic[s]++;
          if (k < path.length - 1) junctionTraffic[problem.streets[s].to]++;
        });
      });
      base.key = '';
      map.setWorld(plan.height, plan.width);
    }

    return {
      main: main,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.junctions', el: junctions.wrap }, { title: 'panel.cars', el: cars.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = state = null;
        if (changed) prepare();
        legend.show(active);
        strips.load();

        ranking = Array.from({ length: p.I }, function (_, i) { return i; }).sort(function (a, b) {
          return r.junctionWait[b] - r.junctionWait[a] || junctionTraffic[b] - junctionTraffic[a] || a - b;
        }).slice(0, MAX_ROWS);
        junctions.body.textContent = '';
        ranking.forEach(function (id) {
          clickable(row(junctions.body, [id, n(junctionTraffic[id]), '', active ? n(r.junctionWait[id]) : '-']), function () {
            select({ kind: 'junction', id: id }, true);
          });
        });
        cars.body.textContent = '';
        if (active) p.cars.forEach(function (_, id) {
          clickable(row(cars.body, [id, '', '', '']), function () { select({ kind: 'car', id: id }, true); });
        });
      },

      render: function (now, playing) {
        time = now;
        map.redraw();
        strips.paint();
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateTables();
        describe();
      },

      stats: function (now) {
        if (!active) return [{ label: 'stat.all', value: n(problem.V) }];
        var p = Sim.progress(result, now), waiting = 0;
        time = now;
        snapshot().crowd.forEach(function (c) { waiting += c; });
        return [
          { label: 'stat.arrived', value: n(p.cars) + ' / ' + n(problem.V) },
          { label: 'stat.drive', value: n(problem.V - p.cars - waiting) },
          { label: 'stat.wait', value: n(waiting) },
          { label: 'stat.score', value: n(p.score) }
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
    id: '2021-qualif-feux',
    statement: { file: 'donnees/hashcode_2021_qualification_round.pdf', size: 669246 },
    instances: [
      { file: 'donnees/c_checkmate.in.txt', size: 1503667 },
      { file: 'donnees/a_an_example.in.txt', size: 218 },
      { file: 'donnees/b_by_the_ocean.in.txt', size: 465694 },
      { file: 'donnees/d_daily_commute.in.txt', size: 3826250 },
      { file: 'donnees/e_etoile.in.txt', size: 66356 },
      { file: 'donnees/f_forever_jammed.in.txt', size: 1371584 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
