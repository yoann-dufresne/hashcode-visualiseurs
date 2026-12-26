/*
 * Lecture des fichiers et calcul du score de "Streaming videos" (qualification 2017).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Le sujet n'a pas de temps. Chaque demande (video, point d'acces, nombre) est servie par la source
 * la plus proche qui a la video : un serveur de cache relie au point d'acces, sinon le centre de
 * donnees. A latence egale, le serveur de plus petit numero.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.VideoSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  /* Indices ranges par groupe : ceux du groupe g sont ids[start[g]] a ids[start[g + 1] - 1]. */
  function group(keys, groups) {
    var start = new Int32Array(groups + 1), ids = new Int32Array(keys.length), i, g;
    for (i = 0; i < keys.length; i++) start[keys[i] + 1]++;
    for (g = 0; g < groups; g++) start[g + 1] += start[g];
    var next = start.slice();
    for (i = 0; i < keys.length; i++) ids[next[keys[i]]++] = i;
    return { start: start, ids: ids };
  }

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(5, '@what.header');
    var V = f.range(h[0], 1, 10000, '@what.videos');
    var E = f.range(h[1], 1, 1000, '@what.endpoints');
    var R = f.range(h[2], 1, 1000000, '@what.requests');
    var C = f.range(h[3], 1, 1000, '@what.caches');
    var X = f.range(h[4], 1, 500000, '@what.capacity');
    var size = Int32Array.from(f.ints(V, '@what.sizes'), function (s) { return f.range(s, 1, 1000, '@what.size'); });

    var dc = new Int32Array(E), linkStart = new Int32Array(E + 1), caches = [], latencies = [];
    for (var e = 0; e < E; e++) {
      var head = f.ints(2, '@what.endpoint');
      dc[e] = f.range(head[0], 2, 4000, '@what.dclatency');
      var K = f.range(head[1], 0, C, '@what.linkcount');
      var links = [], seen = new Set();
      for (var k = 0; k < K; k++) {
        var link = f.ints(2, '@what.link');
        var c = f.range(link[0], 0, C - 1, '@what.cache');
        if (seen.has(c)) f.fail('in.twice', { cache: c });
        seen.add(c);
        links.push([c, f.range(link[1], 1, Math.min(500, dc[e] - 1), '@what.latency')]);
      }
      // Du plus proche au plus lointain : la premiere source trouvee est la bonne.
      links.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
      links.forEach(function (l) { caches.push(l[0]); latencies.push(l[1]); });
      linkStart[e + 1] = caches.length;
    }

    var video = new Int32Array(R), endpoint = new Int32Array(R), count = new Int32Array(R);
    var videoRequests = new Float64Array(V), endpointRequests = new Float64Array(E), total = 0;
    for (var r = 0; r < R; r++) {
      var q = f.ints(3, '@what.request');
      video[r] = f.range(q[0], 0, V - 1, '@what.video');
      endpoint[r] = f.range(q[1], 0, E - 1, '@what.endpointid');
      count[r] = f.range(q[2], 1, 10000, '@what.number');
      videoRequests[video[r]] += count[r];
      endpointRequests[endpoint[r]] += count[r];
      total += count[r];
    }
    f.end();
    return {
      V: V, E: E, R: R, C: C, X: X, size: size, dc: dc,
      linkStart: linkStart, linkCache: Int32Array.from(caches), linkLatency: Int32Array.from(latencies),
      video: video, endpoint: endpoint, count: count,
      videoRequests: videoRequests, endpointRequests: endpointRequests, total: total,
      byEndpoint: group(endpoint, E), byVideo: group(video, V)
    };
  }

  /* Lignes non vides de la solution, avec leur numero. */
  function solutionLines(text, log) {
    var lines = base.splitLines(text), out = [], spacing = false, blank = 0;
    lines.forEach(function (line, i) {
      var v = base.tokens(line);
      if (!v.length) { blank = blank || i + 1; return; }
      if (blank) { log.report('warning', 'out.blank', {}, { line: blank }); blank = 0; }
      if (!spacing && line !== v.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: i + 1 });
      }
      out.push({ line: i + 1, v: v });
    });
    return out;
  }

  var NUMBER = /^\d+$/;

  /*
   * Contenu des caches : un element par serveur { line (0 sans ligne), videos, used, refused }.
   * Une video fautive n'est pas rangee ; une ligne sur un serveur inconnu ou deja decrit est ignoree.
   */
  function fill(problem, text, log) {
    var caches = [];
    for (var c = 0; c < problem.C; c++) caches.push({ line: 0, videos: [], used: 0, refused: 0 });
    var lines = solutionLines(text, log);
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return caches; }
    var head = lines[0];
    if (head.v.length !== 1 || !NUMBER.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return caches;
    }
    var announced = Number(head.v[0]);
    if (announced > problem.C) log.report('error', 'out.toomany', { found: announced, max: problem.C }, { line: head.line });
    if (lines.length - 1 < announced) log.report('error', 'out.short', { expected: announced, found: lines.length - 1 }, {});
    if (lines.length - 1 > announced) log.report('error', 'out.more', { expected: announced }, { line: lines[announced + 1].line });

    var inLine = new Int32Array(problem.V); // derniere ligne qui a cite la video
    for (var i = 1; i < lines.length && i <= announced; i++) {
      var line = lines[i].line, v = lines[i].v;
      var id = NUMBER.test(v[0]) ? Number(v[0]) : problem.C;
      if (id >= problem.C) { log.report('error', 'sim.cache', { value: v[0].slice(0, 20), max: problem.C - 1 }, { line: line }); continue; }
      var cache = caches[id], focus = { kind: 'cache', id: id };
      if (cache.line) { log.report('error', 'sim.again', { cache: id }, { line: line, focus: focus }); continue; }
      cache.line = line;
      var over = 0, extra = 0;
      for (var k = 1; k < v.length; k++) {
        var video = NUMBER.test(v[k]) ? Number(v[k]) : problem.V;
        if (video >= problem.V) {
          log.report('error', 'sim.video', { cache: id, value: v[k].slice(0, 20), max: problem.V - 1 }, { line: line, focus: focus });
        } else if (inLine[video] === line) {
          log.report('error', 'sim.twice', { cache: id, video: video }, { line: line, focus: focus });
        } else {
          inLine[video] = line;
          if (cache.used + problem.size[video] > problem.X) { over++; extra += problem.size[video]; }
          else { cache.videos.push(video); cache.used += problem.size[video]; }
        }
      }
      if (over) {
        cache.refused = over;
        log.report('error', 'sim.capacity', { cache: id, total: cache.used + extra, max: problem.X, count: over }, { line: line, focus: focus });
      }
    }
    return caches;
  }

  /* Temps total gagne, en microsecondes par demande, arrondi vers le bas. */
  function average(saved, total) {
    var sum = saved * 1000;
    return total ? (sum - sum % total) / total : 0;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var V = problem.V, C = problem.C, E = problem.E;
    var caches = text === null ? null : fill(problem, text, log);
    var result = { duration: 0, score: 0, issues: log.issues, errorCount: 0, warningCount: 0, caches: null };
    if (!caches) return result;

    // slot[c * V + v] : rang + 1 de la video dans le serveur c, 0 si elle n'y est pas.
    var slot = new Uint16Array(C * V), copies = new Int32Array(V);
    caches.forEach(function (cache, c) {
      cache.videos.forEach(function (v, i) { slot[c * V + v] = i + 1; copies[v]++; });
      cache.saved = new Float64Array(cache.videos.length);
      cache.served = new Float64Array(cache.videos.length);
      cache.gain = 0;
      cache.requests = 0;
    });

    var from = new Int32Array(problem.R).fill(-1); // liaison qui sert la demande, -1 : centre de donnees
    var linkSaved = new Float64Array(problem.linkCache.length), linkServed = new Float64Array(problem.linkCache.length);
    var endpointSaved = new Float64Array(E), endpointServed = new Float64Array(E);
    var videoSaved = new Float64Array(V), videoServed = new Float64Array(V);
    var saved = 0, served = 0;
    for (var r = 0; r < problem.R; r++) {
      var video = problem.video[r];
      if (!copies[video]) continue;
      var e = problem.endpoint[r], last = problem.linkStart[e + 1];
      for (var l = problem.linkStart[e]; l < last; l++) {
        var c = problem.linkCache[l], at = slot[c * V + video];
        if (!at) continue;
        var n = problem.count[r], gain = n * (problem.dc[e] - problem.linkLatency[l]);
        from[r] = l;
        linkSaved[l] += gain;
        linkServed[l] += n;
        endpointSaved[e] += gain;
        endpointServed[e] += n;
        videoSaved[video] += gain;
        videoServed[video] += n;
        caches[c].saved[at - 1] += gain;
        caches[c].served[at - 1] += n;
        caches[c].gain += gain;
        caches[c].requests += n;
        saved += gain;
        served += n;
        break;
      }
    }

    var used = 0, placed = 0, idle = 0, full = 0;
    caches.forEach(function (cache) {
      if (cache.videos.length) used++;
      placed += cache.videos.length;
      full += cache.used;
      cache.served.forEach(function (n) { if (!n) idle++; });
    });

    return Object.assign(result, {
      score: average(saved, problem.total), errorCount: log.errorCount, warningCount: log.warningCount,
      caches: caches, slot: slot, copies: copies, from: from,
      linkSaved: linkSaved, linkServed: linkServed, endpointSaved: endpointSaved, endpointServed: endpointServed,
      videoSaved: videoSaved, videoServed: videoServed,
      saved: saved, served: served, used: used, placed: placed, idle: idle, megabytes: full
    });
  }

  /* Plafond du score : chaque demande servie par le cache le plus proche, capacites mises a part. */
  function ceiling(problem) {
    var saved = 0;
    for (var r = 0; r < problem.R; r++) {
      var e = problem.endpoint[r], first = problem.linkStart[e];
      if (first === problem.linkStart[e + 1] || problem.size[problem.video[r]] > problem.X) continue;
      saved += problem.count[r] * (problem.dc[e] - problem.linkLatency[first]);
    }
    return average(saved, problem.total);
  }

  return { parse: parse, simulate: simulate, ceiling: ceiling, average: average };
});
