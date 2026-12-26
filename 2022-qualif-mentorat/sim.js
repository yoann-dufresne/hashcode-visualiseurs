/*
 * Lecture des fichiers et simulation de "Mentorship and Teamwork" (qualification 2022).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps en jours. L'instant k est l'etat apres k jours. Un projet commence au jour s et dure D jours :
 * il occupe les jours s a s + D - 1 et rapporte ses points a l'instant s + D, ou ses membres sont de
 * nouveau libres et ont appris. Les projets sont lus dans l'ordre du fichier, qui est celui de chaque
 * personne : chacun commence des que tous ses membres sont libres.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.MentorSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var PERSON = /^[A-Za-z0-9]{1,20}$/, SKILL = /^[A-Za-z0-9+-]{1,20}$/;

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(2, '@what.header');
    var C = f.range(h[0], 1, 100000, '@what.people');
    var P = f.range(h[1], 1, 100000, '@what.projects');
    var skills = [], skillIds = new Map(), total = 0;

    function int(value, min, max, what) {
      if (!/^\d+$/.test(value)) f.fail('in.int', { value: value.slice(0, 20), what: what });
      return f.range(Number(value), min, max, what);
    }

    /* Une ligne de `count` valeurs, dont la premiere est un nom. */
    function fields(count, pattern, what) {
      var v = base.tokens(f.line(what));
      if (v.length !== count) f.fail('in.fields', { expected: count, found: v.length, what: what });
      if (!pattern.test(v[0])) f.fail('in.name', { name: v[0].slice(0, 40), what: what });
      return v;
    }

    function skill(name) {
      var k = skillIds.get(name);
      if (k === undefined) {
        k = skills.length;
        skills.push(name);
        skillIds.set(name, k);
      }
      return k;
    }

    var people = [], byPerson = new Map();
    for (var c = 0; c < C; c++) {
      var v = fields(2, PERSON, '@what.person');
      if (byPerson.has(v[0])) f.fail('in.twice', { name: v[0] });
      var count = int(v[1], 1, 100, '@what.skillcount');
      var known = new Map();
      for (var i = 0; i < count; i++) {
        var s = fields(2, SKILL, '@what.skill');
        var k = skill(s[0]);
        if (known.has(k)) f.fail('in.twice', { name: s[0] });
        known.set(k, int(s[1], 1, 10, '@what.level'));
      }
      byPerson.set(v[0], c);
      people.push({ name: v[0], skills: known });
    }

    var projects = [], byProject = new Map();
    for (var p = 0; p < P; p++) {
      var w = fields(5, PERSON, '@what.project');
      if (byProject.has(w[0])) f.fail('in.twice', { name: w[0] });
      var project = {
        name: w[0], days: int(w[1], 1, 100000, '@what.duration'), score: int(w[2], 1, 100000, '@what.score'),
        before: int(w[3], 1, 100000, '@what.before'), roles: []
      };
      var R = int(w[4], 1, 100, '@what.rolecount');
      total += R;
      if (total > 2000000) f.fail('in.big', {});
      for (var r = 0; r < R; r++) {
        var role = fields(2, SKILL, '@what.role');
        project.roles.push({ skill: skill(role[0]), level: int(role[1], 1, 100, '@what.level') });
      }
      byProject.set(project.name, p);
      projects.push(project);
    }
    f.end();
    return { C: C, P: P, skills: skills, people: people, byPerson: byPerson, projects: projects, byProject: byProject };
  }

  /* Points d'un projet fini a l'instant `end` : un de moins par jour de retard. */
  function points(project, end) {
    return Math.max(0, project.score - Math.max(0, end - project.before));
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

  /*
   * Projets realises, dans l'ordre du fichier : { id, line, start, end, points, members, levels
   * (niveau de chacun au depart), mentors (qui aide, ou -1), ups (qui progresse) }.
   * Un projet fautif est signale et n'est pas realise.
   */
  function run(problem, text, log) {
    var done = [], lines = solutionLines(text, log);
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return done; }
    var head = lines[0];
    if (head.v.length !== 1 || !/^\d+$/.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return done;
    }
    var announced = Number(head.v[0]), pairs = Math.ceil((lines.length - 1) / 2);
    if (announced > problem.P) log.report('error', 'out.toomany', { found: announced, max: problem.P }, { line: head.line });
    if (lines.length - 1 < 2 * announced) log.report('error', 'out.short', { expected: announced, found: Math.floor((lines.length - 1) / 2) }, {});
    if (lines.length - 1 > 2 * announced) log.report('error', 'out.more', { expected: announced }, { line: lines[2 * announced + 1].line });

    var free = new Int32Array(problem.C);
    var levels = problem.people.map(function (p) { return new Map(p.skills); });
    var listed = new Set();
    for (var i = 0; i < Math.min(announced, pairs); i++) {
      var first = lines[1 + 2 * i], second = lines[2 + 2 * i];
      var name = first.v.join(' ');
      var id = first.v.length === 1 ? problem.byProject.get(name) : undefined;
      if (id === undefined) { log.report('error', 'sim.project', { name: name.slice(0, 40) }, { line: first.line }); continue; }
      var focus = { kind: 'project', id: id };
      if (listed.has(id)) { log.report('error', 'sim.again', { name: name }, { line: first.line, focus: focus }); continue; }
      listed.add(id);
      if (!second) continue; // deja signale par out.short
      var project = problem.projects[id], roles = project.roles, place = { line: second.line, focus: focus };
      if (second.v.length !== roles.length) {
        log.report('error', 'sim.roles', { name: name, expected: roles.length, found: second.v.length }, place);
        continue;
      }

      var ok = true, members = [], seen = new Set();
      second.v.forEach(function (who) {
        var c = problem.byPerson.get(who);
        if (c === undefined) { ok = false; log.report('error', 'sim.person', { name: who.slice(0, 40), project: name }, place); }
        else if (seen.has(c)) { ok = false; log.report('error', 'sim.twice', { name: who, project: name }, place); }
        seen.add(c);
        members.push(c);
      });
      if (!ok) continue;

      var start = 0;
      members.forEach(function (c) { start = Math.max(start, free[c]); });
      var had = [], mentors = [], ups = [];
      for (var r = 0; r < roles.length; r++) {
        var need = roles[r], c = members[r], level = levels[c].get(need.skill) || 0, mentor = -1;
        if (level === need.level - 1) {
          for (var m = 0; m < members.length && mentor < 0; m++) {
            if ((levels[members[m]].get(need.skill) || 0) >= need.level) mentor = members[m];
          }
        }
        if (level < need.level && mentor < 0) {
          ok = false;
          log.report('error', level === need.level - 1 ? 'sim.nomentor' : 'sim.level', {
            name: problem.people[c].name, project: name, skill: problem.skills[need.skill], need: need.level, level: level
          }, { line: second.line, focus: focus, time: start });
        }
        had.push(level);
        mentors.push(mentor);
        ups.push(level <= need.level);
      }
      if (!ok) continue;

      var end = start + project.days;
      members.forEach(function (c, r) {
        free[c] = end;
        if (ups[r]) levels[c].set(roles[r].skill, had[r] + 1);
      });
      done.push({ id: id, line: first.line, start: start, end: end, points: points(project, end), members: members, levels: had, mentors: mentors, ups: ups });
    }
    return done;
  }

  /* Instants tries et cumul des poids : total des poids arrives a un instant donne. */
  function steps(list) {
    list.sort(function (a, b) { return a.time - b.time; });
    var times = [], sums = [0], sum = 0;
    list.forEach(function (x) { times.push(x.time); sums.push(sum += x.weight); });
    return { at: function (t) { return sums[base.countUpTo(times, t)]; }, count: function (t) { return base.countUpTo(times, t); } };
  }

  function simulate(problem, text) {
    var log = base.journal();
    var done = text === null ? [] : run(problem, text, log);

    var timelines = problem.people.map(function () { return []; });
    var work = new Float64Array(problem.C), wait = new Float64Array(problem.C), free = new Int32Array(problem.C);
    var score = 0, duration = 0, late = 0, mentored = 0, raised = [];
    done.forEach(function (x, i) {
      score += x.points;
      duration = Math.max(duration, x.end);
      if (x.points < problem.projects[x.id].score) late++;
      x.members.forEach(function (c, r) {
        timelines[c].push(i);
        wait[c] += x.start - free[c];
        work[c] += x.end - x.start;
        free[c] = x.end;
        if (x.mentors[r] >= 0) mentored++;
        if (x.ups[r]) raised.push({ time: x.end, person: c, skill: problem.projects[x.id].roles[r].skill });
      });
    });
    raised.sort(function (a, b) { return a.time - b.time; });

    var starts = steps(done.map(function (x) { return { time: x.start, weight: x.members.length }; }));
    var ends = steps(done.map(function (x) { return { time: x.end, weight: x.members.length }; }));
    var gains = steps(done.map(function (x) { return { time: x.end, weight: x.points }; }));

    return {
      duration: duration, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      done: done, timelines: timelines, work: work, wait: wait, raised: raised,
      late: late, mentored: mentored,
      starts: starts, ends: ends, gains: gains
    };
  }

  /* Score, projets finis et en cours, personnes occupees et competences gagnees a l'instant `time`. */
  function progress(result, time) {
    var finished = result.ends.count(time);
    var lo = 0, hi = result.raised.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (result.raised[mid].time <= time) lo = mid + 1; else hi = mid;
    }
    return {
      score: result.gains.at(time), finished: finished, running: result.starts.count(time) - finished,
      busy: result.starts.at(time) - result.ends.at(time), raised: lo
    };
  }

  /* Total si chaque projet commencait au jour 0, competences mises a part : un plafond du score. */
  function ceiling(problem) {
    return problem.projects.reduce(function (sum, p) { return sum + points(p, p.days); }, 0);
  }

  return { parse: parse, simulate: simulate, progress: progress, ceiling: ceiling, points: points };
});
