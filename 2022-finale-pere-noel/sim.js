/*
 * Lecture des fichiers et simulation de "Santa Tracker" (finale 2022).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps : les actions sont instantanees, seul Float fait avancer. L'instant k (0..T) est
 * l'etat apres toutes les actions de la seconde k. Positions et vitesses restent des entiers
 * exacts ; y monte.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.SantaSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var MAX_COORD = 1e9;
  var ACC = { AccUp: [0, 1], AccDown: [0, -1], AccLeft: [-1, 0], AccRight: [1, 0] };

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(4, '@what.header');
    var T = f.range(h[0], 1, 10000, '@what.time');
    var D = f.range(h[1], 0, 100, '@what.range');
    var W = f.range(h[2], 1, 10, '@what.ranges');
    var G = f.range(h[3], 1, 10000, '@what.gifts');

    var ranges = [];
    for (var i = 0; i < W; i++) {
      var r = f.ints(2, '@what.accel');
      var limit = f.range(r[0], ranges.length ? ranges[ranges.length - 1].limit + 1 : 1, 1000000, '@what.weight');
      ranges.push({ limit: limit, max: f.range(r[1], 1, 100, '@what.max') });
    }

    var gifts = [], byName = new Map();
    function int(s, min, max, what) {
      if (!/^-?\d+$/.test(s)) f.fail('in.int', { value: s.slice(0, 20), what: what });
      return f.range(Number(s), min, max, what);
    }
    for (i = 0; i < G; i++) {
      var t = base.tokens(f.line('@what.gift'));
      if (t.length !== 5) f.fail('in.gift', {});
      if (!/^[A-Za-z0-9]{1,30}$/.test(t[0]) || byName.has(t[0])) f.fail('in.name', { value: t[0].slice(0, 30) });
      byName.set(t[0], i);
      gifts.push({
        name: t[0],
        score: int(t[1], 1, 10000, '@what.score'),
        weight: int(t[2], 1, 1000, '@what.weight'),
        x: int(t[3], -MAX_COORD, MAX_COORD, '@what.column'),
        y: int(t[4], -MAX_COORD, MAX_COORD, '@what.row')
      });
    }
    f.end();
    return { T: T, D: D, G: G, ranges: ranges, gifts: gifts, byName: byName };
  }

  /* Acceleration permise pour un traineau de `weight` kg. */
  function maxAccel(problem, weight) {
    for (var i = 0; i < problem.ranges.length; i++) {
      if (weight <= problem.ranges[i].limit) return problem.ranges[i].max;
    }
    return 0;
  }

  /* Portee : distance euclidienne, bornes comprises. Les carres ne sont calcules que de pres. */
  function within(dx, dy, D) {
    return Math.abs(dx) <= D && Math.abs(dy) <= D && dx * dx + dy * dy <= D * D;
  }

  function distanceText(dx, dy) { return Math.round(Math.sqrt(dx * dx + dy * dy) * 10) / 10; }

  /* Les lignes d'actions : { words, line }. */
  function readActions(problem, text, log) {
    var actions = [], spacing = false, blank = 0, announced = null;
    base.splitLines(text).forEach(function (raw, index) {
      var t = base.tokens(raw);
      if (!t.length) { if (!blank) blank = index + 1; return; }
      // Des lignes vides apres la derniere ne derangent pas.
      if (blank > 0) { log.report('warning', 'out.blank', {}, { line: blank }); blank = -1; }
      if (!spacing && raw !== t.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: index + 1 });
      }
      if (announced === null) {
        announced = t.length === 1 && /^\d+$/.test(t[0]) && Number(t[0]) <= 1e6 ? Number(t[0]) : NaN;
        if (isNaN(announced)) log.report('error', 'out.first', { value: t.join(' ').slice(0, 20) }, { line: index + 1 });
        // Une premiere ligne qui est deja une action est jouee.
        if (!isNaN(announced) || t.length === 1) return;
      }
      actions.push({ words: t, line: index + 1 });
    });
    if (announced === null) log.report('error', 'out.empty', {}, {});
    else if (!isNaN(announced) && announced !== actions.length) {
      log.report('error', 'out.count', { expected: announced, found: actions.length }, {});
    }
    return actions;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var actions = text === null ? [] : readActions(problem, text, log);
    var gifts = problem.gifts, D = problem.D, T = problem.T;

    var loadTime = new Int32Array(gifts.length).fill(-1);
    var deliverTime = new Int32Array(gifts.length).fill(-1);
    var times = new Int32Array(actions.length); // instant de chaque action
    var failed = new Uint8Array(actions.length);
    var s = { t: 0, x: 0, y: 0, vx: 0, vy: 0, carrots: 0, weight: 0, aboard: 0, delivered: 0, score: 0 };
    var states = [], stateTimes = [];
    var deliveries = []; // { gift, time, x, y } : ou etait le traineau
    var pushed = false;  // une acceleration depuis le dernier Float
    var loaded = 0, used = 0, maxSpeed = 0;

    function keep() {
      states.push(Object.assign({}, s));
      stateTimes.push(s.t);
    }

    actions.forEach(function (action, index) {
      times[index] = s.t;
      var t = action.words, name = t[0], arg = t[1];

      function refuse(code, args, focus) {
        failed[index] = 1;
        log.report('error', code, Object.assign({ action: t.join(' ').slice(0, 50) }, args),
          { line: action.line, time: s.t, focus: focus || { kind: 'sleigh' } });
      }

      var accel = Object.prototype.hasOwnProperty.call(ACC, name) ? ACC[name] : null;
      var byGift = name === 'LoadGift' || name === 'DeliverGift';
      if (!accel && !byGift && name !== 'Float' && name !== 'LoadCarrots') return refuse('out.action', {});
      if (t.length !== 2) return refuse('out.args', {});

      var value = 0;
      if (!byGift) {
        value = /^\d+$/.test(arg) ? Number(arg) : NaN;
        var min = name === 'Float' || name === 'LoadCarrots' ? 1 : 0;
        // Un Float plus long que la duree est joue jusqu'a la fin, puis signale.
        var max = name === 'LoadCarrots' ? 1e6 : 1e9;
        if (!(value >= min && value <= max)) return refuse('out.value', { min: min, max: max });
      }

      if (accel) {
        var allowed = maxAccel(problem, s.weight);
        if (pushed) return refuse('sim.again', {});
        if (!s.carrots) return refuse('sim.nocarrot', {});
        if (value > allowed) return refuse('sim.accel', { max: allowed, weight: s.weight });
        s.vx += accel[0] * value;
        s.vy += accel[1] * value;
        s.carrots--;
        s.weight--;
        used++;
        pushed = true;
        maxSpeed = Math.max(maxSpeed, Math.abs(s.vx), Math.abs(s.vy));
      } else if (name === 'Float') {
        var n = Math.min(value, T - s.t);
        if (n < value) refuse('sim.time', { T: T, left: n });
        if (!n) return;
        keep();
        s.t += n;
        s.x += s.vx * n;
        s.y += s.vy * n;
        pushed = false;
      } else if (name === 'LoadCarrots') {
        if (!within(s.x, s.y, D)) return refuse('sim.farbase', { distance: distanceText(s.x, s.y), D: D });
        s.carrots += value;
        s.weight += value;
        loaded += value;
      } else {
        var id = problem.byName.get(arg);
        if (id === undefined) return refuse('sim.unknown', { name: arg.slice(0, 30) });
        var gift = gifts[id], focus = { kind: 'gift', id: id };
        if (name === 'LoadGift') {
          if (!within(s.x, s.y, D)) return refuse('sim.farbase', { distance: distanceText(s.x, s.y), D: D }, focus);
          if (loadTime[id] >= 0) return refuse('sim.loaded', { name: gift.name }, focus);
          loadTime[id] = s.t;
          s.weight += gift.weight;
          s.aboard++;
        } else {
          if (loadTime[id] < 0) return refuse('sim.notloaded', { name: gift.name }, focus);
          if (deliverTime[id] >= 0) return refuse('sim.delivered', { name: gift.name }, focus);
          var dx = gift.x - s.x, dy = gift.y - s.y;
          if (!within(dx, dy, D)) return refuse('sim.far', { name: gift.name, distance: distanceText(dx, dy), D: D }, focus);
          deliverTime[id] = s.t;
          s.weight -= gift.weight;
          s.aboard--;
          s.delivered++;
          s.score += gift.score;
          deliveries.push({ gift: id, time: s.t, x: s.x, y: s.y });
        }
      }
    });
    keep();

    return {
      duration: T, end: s.t, score: s.score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      states: states, stateTimes: stateTimes, loadTime: loadTime, deliverTime: deliverTime,
      deliveries: deliveries, actions: actions, times: times, failed: failed,
      total: { carrots: loaded, used: used, maxSpeed: maxSpeed }
    };
  }

  /*
   * Traineau a l'instant `time`, fractionnaire pendant la lecture. Apres la derniere action,
   * il reste ou il est.
   */
  function sleighAt(result, time) {
    var state = result.states[Math.max(0, base.countUpTo(result.stateTimes, time) - 1)];
    var dt = Math.max(0, Math.min(time, result.end) - state.t);
    return {
      x: state.x + state.vx * dt, y: state.y + state.vy * dt, vx: state.vx, vy: state.vy,
      carrots: state.carrots, weight: state.weight, aboard: state.aboard,
      delivered: state.delivered, score: state.score
    };
  }

  /* waiting (en Laponie), aboard (sur le traineau), delivered. */
  function giftState(result, id, time) {
    if (result.deliverTime[id] >= 0 && result.deliverTime[id] <= time) return 'delivered';
    return result.loadTime[id] >= 0 && result.loadTime[id] <= time ? 'aboard' : 'waiting';
  }

  return { parse: parse, simulate: simulate, maxAccel: maxAccel, within: within, sleighAt: sleighAt, giftState: giftState };
});
