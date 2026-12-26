/*
 * Lecture des fichiers et simulation de "Book scanning" (qualification 2020).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps en jours, de 0 a D - 1. L'instant k est l'etat apres k jours. Une inscription commencee au jour s
 * et longue de T jours occupe les jours s a s + T - 1 ; la bibliotheque envoie ses premiers livres au
 * jour s + T, et la suivante peut s'inscrire ce meme jour.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.BookSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(3, '@what.header');
    var B = f.range(h[0], 1, 100000, '@what.books');
    var L = f.range(h[1], 1, 100000, '@what.libs');
    var D = f.range(h[2], 1, 100000, '@what.days');
    var scores = Int32Array.from(f.ints(B, '@what.scores'), function (s) { return f.range(s, 0, 1000, '@what.score'); });
    var libs = [], seen = new Int32Array(B), total = 0;
    for (var i = 0; i < L; i++) {
      var v = f.ints(3, '@what.lib');
      var N = f.range(v[0], 1, 100000, '@what.count');
      var lib = { T: f.range(v[1], 1, 100000, '@what.signup'), M: f.range(v[2], 1, 100000, '@what.rate') };
      total += N;
      if (total > 1000000) f.fail('in.big', {});
      var ids = f.ints(N, '@what.list');
      for (var k = 0; k < N; k++) {
        var id = f.range(ids[k], 0, B - 1, '@what.book');
        if (seen[id] === i + 1) f.fail('in.twice', { book: String(id) });
        seen[id] = i + 1;
      }
      lib.books = Int32Array.from(ids);
      libs.push(lib);
    }
    f.end();
    return { B: B, L: L, D: D, scores: scores, libs: libs };
  }

  /*
   * Bibliotheques a inscrire, dans l'ordre : { line, lib, books }. Les livres fautifs sont signales et
   * retires ; une bibliotheque inconnue ou deja citee est lue, mais ignoree.
   */
  function read(problem, text, log) {
    var lines = base.splitLines(text), pos = 0, spacing = false, out = [];

    /* Prochaine ligne non vide, decoupee, ou null a la fin du fichier. */
    function next() {
      while (pos < lines.length) {
        var t = base.tokens(lines[pos++]);
        if (t.length) {
          if (!spacing && lines[pos - 1] !== t.join(' ')) {
            spacing = true;
            log.report('warning', 'out.spacing', {}, { line: pos });
          }
          return t;
        }
        // Des lignes vides apres la derniere ne derangent pas.
        if (lines.slice(pos).some(function (l) { return l.trim() !== ''; })) log.report('warning', 'out.blank', {}, { line: pos });
      }
      return null;
    }

    var numbers = function (t) { return t.every(function (s) { return /^\d+$/.test(s); }); };
    var head = next();
    if (!head) { log.report('error', 'out.empty', {}, {}); return out; }
    if (head.length !== 1 || !numbers(head)) {
      log.report('error', 'out.header', { value: head.join(' ').slice(0, 40) }, { line: pos });
      return out;
    }
    var announced = Number(head[0]);
    if (announced > problem.L) log.report('error', 'out.toomany', { found: announced, max: problem.L }, { line: pos });

    var listed = new Set();
    var owned = new Int32Array(problem.B), sent = new Int32Array(problem.B); // marques par bloc
    for (var i = 0; i < announced; i++) {
      var h = next();
      if (!h) { log.report('error', 'out.short', { expected: announced, found: i }, {}); return out; }
      if (h.length !== 2 || !numbers(h)) {
        log.report('error', 'out.lib', { value: h.join(' ').slice(0, 40) }, { line: pos });
        return out;
      }
      var id = Number(h[0]), count = Number(h[1]), first = pos;
      var row = next();
      if (!row) { log.report('error', 'out.nobooks', { id: h[0] }, { line: first }); return out; }
      var focus = id < problem.L ? { kind: 'lib', id: id } : undefined;
      var place = { line: pos, focus: focus };
      if (!focus) { log.report('error', 'sim.lib', { id: h[0], max: String(problem.L - 1) }, { line: first }); continue; }
      if (listed.has(id)) { log.report('error', 'sim.again', { id: h[0] }, { line: first, focus: focus }); continue; }
      listed.add(id);
      var lib = problem.libs[id];
      if (row.length !== count) log.report('error', 'out.count', { id: h[0], expected: count, found: row.length }, place);
      if (count < 1 || count > lib.books.length) log.report('error', 'sim.count', { id: h[0], value: count, max: lib.books.length }, { line: first, focus: focus });
      for (var k = 0; k < lib.books.length; k++) owned[lib.books[k]] = i + 1;

      var books = [];
      for (var n = 0; n < row.length; n++) {
        var b = Number(row[n]);
        if (!/^\d+$/.test(row[n]) || b >= problem.B) log.report('error', 'sim.book', { id: h[0], value: row[n].slice(0, 20) }, place);
        else if (owned[b] !== i + 1) log.report('error', 'sim.notin', { id: h[0], book: row[n] }, place);
        else if (sent[b] === i + 1) log.report('error', 'sim.twice', { id: h[0], book: row[n] }, place);
        else { sent[b] = i + 1; books.push(b); }
      }
      out.push({ line: first, lib: id, books: Int32Array.from(books) });
    }
    if (next()) log.report('error', 'out.more', { expected: announced }, { line: pos });
    return out;
  }

  function simulate(problem, text) {
    var log = base.journal(), D = problem.D, B = problem.B;
    var signups = text === null ? [] : read(problem, text, log);

    var firstDay = new Int32Array(B).fill(-1), secondDay = new Int32Array(B).fill(-1);
    var firstBy = new Int32Array(B).fill(-1); // rang de l'inscription qui envoie le livre la premiere
    var busy = new Int32Array(D + 1);          // bibliotheques qui envoient, en variations
    var clock = 0;
    signups.forEach(function (s, rank) {
      var lib = problem.libs[s.lib];
      s.start = clock;
      s.ready = clock + lib.T;
      clock = s.ready;
      s.scanned = 0;
      if (s.ready >= D) {
        log.report('warning', 'sim.late', { id: String(s.lib) }, { line: s.line, time: Math.min(s.start, D), focus: { kind: 'lib', id: s.lib } });
        s.stop = s.ready;
        return;
      }
      s.scanned = Math.min(s.books.length, (D - s.ready) * lib.M);
      s.stop = s.ready + Math.ceil(s.scanned / lib.M);
      busy[s.ready]++;
      busy[s.stop]--;
      for (var k = 0; k < s.scanned; k++) {
        var b = s.books[k], day = s.ready + Math.floor(k / lib.M);
        if (firstDay[b] < 0 || day < firstDay[b]) {
          secondDay[b] = firstDay[b];
          firstDay[b] = day;
          firstBy[b] = rank;
        } else if (secondDay[b] < 0 || day < secondDay[b]) secondDay[b] = day;
      }
    });
    for (var d = 1; d <= D; d++) busy[d] += busy[d - 1];

    // Score et livres differents a chaque instant.
    var scoreAt = new Float64Array(D + 1), booksAt = new Int32Array(D + 1);
    var distinct = 0, sends = 0;
    for (var i = 0; i < B; i++) {
      if (firstDay[i] < 0) continue;
      distinct++;
      scoreAt[firstDay[i] + 1] += problem.scores[i];
      booksAt[firstDay[i] + 1]++;
    }
    for (var t = 1; t <= D; t++) { scoreAt[t] += scoreAt[t - 1]; booksAt[t] += booksAt[t - 1]; }

    var late = 0;
    signups.forEach(function (s, rank) {
      s.points = 0;
      sends += s.scanned;
      late += s.books.length - s.scanned;
      for (var k = 0; k < s.scanned; k++) if (firstBy[s.books[k]] === rank) s.points += problem.scores[s.books[k]];
    });

    return {
      duration: text === null ? 0 : D, score: scoreAt[D],
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      signups: signups, firstDay: firstDay, secondDay: secondDay, firstBy: firstBy,
      scoreAt: scoreAt, booksAt: booksAt, busy: busy,
      distinct: distinct, duplicates: sends - distinct, late: late
    };
  }

  /* Nombre d'inscriptions terminees a l'instant `time`, parmi celles commencees. */
  function signed(result, time) {
    var list = result.signups, lo = 0, hi = list.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (list[mid].ready <= time) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  /* Total des livres presents dans au moins une bibliotheque : un plafond du score. */
  function ceiling(problem) {
    var copies = new Int32Array(problem.B);
    problem.libs.forEach(function (lib) {
      for (var k = 0; k < lib.books.length; k++) copies[lib.books[k]]++;
    });
    var points = 0, books = 0;
    for (var i = 0; i < problem.B; i++) if (copies[i]) { points += problem.scores[i]; books++; }
    return { points: points, books: books, copies: copies };
  }

  return { parse: parse, simulate: simulate, signed: signed, ceiling: ceiling };
});
