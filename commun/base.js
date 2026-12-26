/*
 * Outils communs aux simulations : lecture stricte des fichiers, liste des problemes.
 * Aucun acces au DOM : ce fichier sert aux pages et aux tests (Node).
 * Les messages sont des codes, traduits par i18n.js (voir commun/textes.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.HC = root.HC || {}; root.HC.base = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_ISSUES = 500;

  function splitLines(text) {
    var lines = text.replace(/^\uFEFF/, '').split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    return lines.map(function (l) { return l.replace(/\r$/, ''); });
  }

  function tokens(line) {
    var t = line.trim();
    return t === '' ? [] : t.split(/\s+/);
  }

  /* Fichier d'entree refuse : code et arguments du message, traduits a l'affichage. */
  function InputError(code, args) {
    var e = new Error(code + ' ' + JSON.stringify(args));
    e.name = 'InputError';
    e.code = code;
    e.args = args;
    return e;
  }

  /* Lecture ligne a ligne d'un fichier d'entree. `what` : cle de texte, precedee de "@". */
  function reader(text) {
    var lines = splitLines(text);
    var pos = 0;

    function fail(code, args) {
      throw InputError(code, Object.assign({ line: pos }, args));
    }

    function line(what) {
      var l = lines[pos];
      pos++;
      if (l === undefined) fail('in.end', { what: what });
      return l;
    }

    function ints(count, what) {
      var t = tokens(line(what));
      if (t.length !== count) fail('in.count', { expected: count, found: t.length, what: what });
      return t.map(function (s) {
        if (!/^-?\d+$/.test(s)) fail('in.int', { value: s.slice(0, 20), what: what });
        return Number(s);
      });
    }

    function range(v, min, max, what) {
      if (v < min || v > max) fail('in.range', { value: v, min: min, max: max, what: what });
      return v;
    }

    /* Seules des lignes vides peuvent suivre. */
    function end() {
      for (; pos < lines.length; pos++) {
        if (lines[pos].trim() !== '') { pos++; fail('in.extra', {}); }
      }
    }

    return { line: line, ints: ints, range: range, end: end, fail: fail };
  }

  /*
   * Problemes trouves dans une solution. `place` (facultatif) : line (ligne du fichier),
   * time (instant ou aller), focus (objet a selectionner, compris par la vue du sujet).
   * Seuls les premiers sont gardes ; tous sont comptes.
   */
  function journal() {
    var j = { issues: [], errorCount: 0, warningCount: 0 };
    j.report = function (severity, code, args, place) {
      if (severity === 'error') j.errorCount++; else j.warningCount++;
      if (j.issues.length < MAX_ISSUES) {
        j.issues.push(Object.assign({ severity: severity, code: code, args: args || {} }, place));
      }
    };
    return j;
  }

  /*
   * Lignes non vides d'une solution : { line (numero), v (mots) }. Signale par un avertissement
   * les lignes vides au milieu et les espaces en trop.
   */
  function solutionLines(text, log) {
    var out = [], spacing = false, blank = 0;
    splitLines(text).forEach(function (line, i) {
      var v = tokens(line);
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

  /* Nombre d'elements <= x dans un tableau trie. */
  function countUpTo(sorted, x) {
    var lo = 0, hi = sorted.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (sorted[mid] <= x) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  return {
    splitLines: splitLines, tokens: tokens, InputError: InputError,
    reader: reader, journal: journal, countUpTo: countUpTo,
    solutionLines: solutionLines
  };
});
