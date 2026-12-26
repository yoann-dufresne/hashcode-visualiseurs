/*
 * Lecture des fichiers et simulation de "Satellites" (finale 2016).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Coordonnees en secondes d'arc, temps en tours d'une seconde. L'instant t est le tour t :
 * une photo prise au tour t se voit a partir de cet instant.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.SatellitesSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var POLE = 324000, HALF = 648000, TURN = 1296000; // 90, 180 et 360 degres
  var MAX_LAT = 306000; // 85 degres
  var MAX_ENTRIES = 1000000; // garde-fou memoire du navigateur

  /* Longitude ramenee dans [-648000, 647999]. */
  function wrap(lon) { return ((lon + HALF) % TURN + TURN) % TURN - HALF; }

  function parse(text) {
    var f = base.reader(text);

    function one(min, max, what) { return f.range(f.ints(1, what)[0], min, max, what); }

    var T = one(1, 604800, '@what.duration');
    var S = one(1, 100, '@what.satellites');
    var satellites = [];
    for (var i = 0; i < S; i++) {
      var s = f.ints(5, '@what.satellite');
      var v = f.range(s[2], -500, 500, '@what.velocity');
      if (Math.abs(v) < 100) f.fail('in.slow', { value: v });
      satellites.push({
        lat: f.range(s[0], -POLE, POLE, '@what.latitude'), lon: f.range(s[1], -HALF, HALF - 1, '@what.longitude'),
        v: v, w: f.range(s[3], 0, 200, '@what.slew'), d: f.range(s[4], 0, 10000, '@what.reach')
      });
    }

    var C = one(0, 10000, '@what.collections');
    var collections = [], locations = [], known = new Map(), entries = 0;
    for (var c = 0; c < C; c++) {
      var head = f.ints(3, '@what.collection');
      var value = f.range(head[0], 0, 10000, '@what.value');
      var L = f.range(head[1], 1, 100, '@what.locations');
      var R = f.range(head[2], 1, 100, '@what.ranges');
      var col = { value: value, locs: [], ranges: [] };
      if ((entries += L) > MAX_ENTRIES) throw base.InputError('in.big', {});
      for (var l = 0; l < L; l++) {
        var p = f.ints(2, '@what.location');
        var lat = f.range(p[0], -MAX_LAT, MAX_LAT, '@what.latitude');
        var lon = f.range(p[1], -HALF, HALF - 1, '@what.longitude');
        var id = locate(known, lat, lon);
        if (id < 0) {
          id = locations.push({ lat: lat, lon: lon, users: [] }) - 1;
          known.set(key(lat, lon), id);
        }
        if (locations[id].users[locations[id].users.length - 1] !== c) {
          locations[id].users.push(c);
          col.locs.push(id);
        }
      }
      for (var r = 0; r < R; r++) {
        var range = f.ints(2, '@what.range');
        f.range(range[0], 0, T - 1, '@what.range');
        f.range(range[1], range[0], T - 1, '@what.range');
        col.ranges.push(range);
      }
      collections.push(col);
    }
    f.end();
    return {
      T: T, satellites: satellites, collections: collections, locations: locations, known: known, entries: entries,
      value: collections.reduce(function (sum, x) { return sum + x.value; }, 0)
    };
  }

  function key(lat, lon) { return (lat + POLE) * TURN + lon; }

  function locate(known, lat, lon) {
    var id = known.get(key(lat, lon));
    return id === undefined ? -1 : id;
  }

  /*
   * Position et vitesse d'un satellite au tour t, sans simuler les tours precedents. La latitude
   * est depliee en une distance parcourue `u` depuis le pole de depart ; chaque pole passe
   * inverse la vitesse et ajoute 180 degres de longitude. Atteindre un pole n'est pas le passer.
   */
  function satelliteAt(satellite, t) {
    var speed = Math.abs(satellite.v), north = satellite.v > 0;
    var u = (north ? satellite.lat + POLE : POLE - satellite.lat) + speed * t;
    var passed = u <= HALF ? 0 : Math.ceil(u / HALF) - 1;
    var odd = passed % 2 === 1, rest = u - passed * HALF;
    return {
      lat: north !== odd ? rest - POLE : POLE - rest,
      lon: wrap(satellite.lon - 15 * t + (odd ? HALF : 0)),
      v: odd ? -satellite.v : satellite.v
    };
  }

  function inRanges(collection, t) {
    return collection.ranges.some(function (r) { return r[0] <= t && t <= r[1]; });
  }

  /* Photos de la solution dont la ligne se lit, dans l'ordre du fichier. */
  function readPhotos(problem, text, log) {
    var lines = base.splitLines(text);
    var photos = [], spacing = false, count = 0;

    function parseLine(line, number) {
      var place = { line: number };
      var t = base.tokens(line);
      if (!spacing && line !== t.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, place);
      }
      if (t.length !== 4) return log.report('error', 'out.count', { expected: 4, found: t.length }, place);
      var bad = t.find(function (s) { return !/^-?\d+$/.test(s); });
      if (bad !== undefined) return log.report('error', 'out.int', { value: bad.slice(0, 20) }, place);
      var v = t.map(Number);
      var limits = [['@what.latitude', -MAX_LAT, MAX_LAT], ['@what.longitude', -HALF, HALF - 1],
        ['@what.turn', 0, problem.T - 1], ['@what.satellite.id', 0, problem.satellites.length - 1]];
      for (var i = 0; i < 4; i++) {
        if (v[i] < limits[i][1] || v[i] > limits[i][2]) {
          return log.report('error', 'out.range', { what: limits[i][0], value: String(v[i]), min: String(limits[i][1]), max: String(limits[i][2]) }, place);
        }
      }
      photos.push({ line: number, lat: v[0], lon: v[1], t: v[2], sat: v[3], location: locate(problem.known, v[0], v[1]), ok: false });
    }

    var header = lines.length > 0 && /^\d+$/.test(lines[0].trim());
    if (!header) {
      log.report('error', 'out.header', {}, { line: 1 });
      // Premiere ligne oubliee : on la lit alors comme une photo.
      if (lines.length && base.tokens(lines[0]).length > 1) { count++; parseLine(lines[0], 1); }
    }
    for (var i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '') { log.report('warning', 'out.blank', {}, { line: i + 1 }); continue; }
      count++;
      parseLine(lines[i], i + 1);
    }
    var announced = header ? Number(lines[0]) : count;
    if (announced !== count) log.report('error', 'out.total', { expected: announced, found: count }, { line: 1 });
    if (count > problem.entries) log.report('error', 'out.toomany', { found: count, max: problem.entries }, { line: 1 });
    return photos;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var photos = text === null ? [] : readPhotos(problem, text, log);
    var satellites = problem.satellites.map(function () { return []; }); // photos de chacun, dans le temps
    photos.forEach(function (p) { satellites[p.sat].push(p); });

    satellites.forEach(function (list, id) {
      var satellite = problem.satellites[id];
      var last = { t: 0, dlat: 0, dlon: 0, taken: false };
      list.sort(function (a, b) { return a.t - b.t || a.line - b.line; });
      list.forEach(function (photo) {
        var at = satelliteAt(satellite, photo.t);
        photo.dlat = photo.lat - at.lat;
        photo.dlon = wrap(photo.lon - at.lon);
        function refuse(code, args) {
          log.report('error', code, Object.assign({ sat: String(id), turn: photo.t }, args),
            { line: photo.line, time: photo.t, focus: { kind: 'satellite', id: id }, at: { lat: photo.lat, lon: photo.lon } });
        }
        if (last.taken && photo.t === last.t) return refuse('sim.same', {});
        var off = Math.max(Math.abs(photo.dlat), Math.abs(photo.dlon));
        if (off > satellite.d) return refuse('sim.reach', { off: off, max: satellite.d });
        var turn = Math.max(Math.abs(photo.dlat - last.dlat), Math.abs(photo.dlon - last.dlon));
        var allowed = satellite.w * (photo.t - last.t);
        if (turn > allowed) return refuse('sim.slew', { move: turn, max: allowed, since: last.t });
        photo.ok = true;
        last = { t: photo.t, dlat: photo.dlat, dlon: photo.dlon, taken: true };
      });
    });

    var places = problem.locations.map(function () {
      return { photos: [], first: Infinity, useful: Infinity, done: Infinity };
    });
    var taken = photos.filter(function (p) { return p.ok; }).sort(function (a, b) { return a.t - b.t || a.line - b.line; });
    taken.forEach(function (photo) {
      if (photo.location < 0) {
        return log.report('warning', 'sim.nowhere', { sat: String(photo.sat), turn: photo.t },
          { line: photo.line, time: photo.t, focus: { kind: 'satellite', id: photo.sat }, at: { lat: photo.lat, lon: photo.lon } });
      }
      var place = places[photo.location];
      place.photos.push(photo);
      place.first = Math.min(place.first, photo.t);
      if (problem.locations[photo.location].users.some(function (c) { return inRanges(problem.collections[c], photo.t); })) {
        place.useful = Math.min(place.useful, photo.t);
      }
    });

    /* Une collection est complete au tour de la derniere photo qui lui manquait. */
    var collections = problem.collections.map(function (col) {
      var got = col.locs.map(function (l) {
        var photo = places[l].photos.find(function (p) { return inRanges(col, p.t); });
        return photo ? photo.t : Infinity;
      });
      var missing = got.filter(function (t) { return t === Infinity; }).length;
      return { got: got, missing: missing, done: missing ? Infinity : Math.max.apply(null, got) };
    });
    collections.forEach(function (state, c) {
      problem.collections[c].locs.forEach(function (l) { places[l].done = Math.min(places[l].done, state.done); });
    });

    var completed = [];
    collections.forEach(function (state, c) { if (!state.missing) completed.push(c); });
    completed.sort(function (a, b) { return collections[a].done - collections[b].done; });
    var score = 0;
    var totals = [0].concat(completed.map(function (c) { return (score += problem.collections[c].value); }));
    var seen = places.map(function (p) { return p.first; }).filter(isFinite).sort(function (a, b) { return a - b; });

    return {
      duration: problem.T - 1, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      satellites: satellites, places: places, collections: collections,
      photoTimes: taken.map(function (p) { return p.t; }), placeTimes: seen,
      doneTimes: completed.map(function (c) { return collections[c].done; }), totals: totals, listed: photos.length
    };
  }

  /* Photos, lieux, collections completes et score a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.doneTimes, time);
    return {
      photos: base.countUpTo(result.photoTimes, time), places: base.countUpTo(result.placeTimes, time),
      collections: n, score: result.totals[n]
    };
  }

  /* Lieu a l'instant `time` : done, partial, outside (photo hors des plages) ou pending. */
  function placeState(result, id, time) {
    var p = result.places[id];
    if (p.done <= time) return 'done';
    if (p.useful <= time) return 'partial';
    return p.first <= time ? 'outside' : 'pending';
  }

  return {
    parse: parse, simulate: simulate, satelliteAt: satelliteAt, wrap: wrap, locate: locate,
    inRanges: inRanges, progress: progress, placeState: placeState
  };
});
