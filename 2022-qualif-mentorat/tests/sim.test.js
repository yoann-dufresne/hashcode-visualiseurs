'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const load = (name) => Sim.parse(read(`donnees/${name}.in.txt`));
const official = ['a_an_example', 'b_better_start_small', 'c_collaboration', 'd_dense_schedule', 'e_exceptional_skills', 'f_find_great_mentors'];
const names = (p, list) => list.map((c) => p.people[c].name);

/* Solution simple, sans mentorat : les projets par echeance, chaque role au plus tot libre qui a le niveau. */
function easiest(p, max) {
  const order = p.projects.map((_, i) => i).sort((a, b) => p.projects[a].before - p.projects[b].before || a - b);
  const levels = p.people.map((x) => new Map(x.skills)), free = p.people.map(() => 0), out = [];
  for (const id of order) {
    if (out.length >= 2 * max) break;
    const team = [];
    for (const role of p.projects[id].roles) {
      let best = -1;
      for (let c = 0; c < p.C; c++) {
        if ((levels[c].get(role.skill) || 0) >= role.level && !team.includes(c) && (best < 0 || free[c] < free[best])) best = c;
      }
      if (best < 0) break;
      team.push(best);
    }
    if (team.length < p.projects[id].roles.length) continue;
    const end = Math.max(...team.map((c) => free[c])) + p.projects[id].days;
    team.forEach((c, r) => {
      const role = p.projects[id].roles[r];
      free[c] = end;
      if (levels[c].get(role.skill) === role.level) levels[c].set(role.skill, role.level + 1);
    });
    out.push(p.projects[id].name, names(p, team).join(' '));
  }
  return [out.length / 2, ...out].join('\n') + '\n';
}

/* Calcul naif, jour par jour : chacun a sa file, un projet part quand il est en tete chez tous ses membres. */
function naive(p, text) {
  const lines = text.trim().split('\n');
  const jobs = [], queues = p.people.map(() => []);
  for (let i = 1; i < lines.length; i += 2) {
    const job = { project: p.projects[p.byProject.get(lines[i])], team: lines[i + 1].split(' ').map((n) => p.byPerson.get(n)) };
    jobs.push(job);
    job.team.forEach((c) => queues[c].push(job));
  }
  const levels = p.people.map((x) => new Map(x.skills)), busy = p.people.map(() => null);
  let score = 0, left = jobs.length;
  for (let day = 0; left; day++) {
    for (const job of new Set(busy.filter((j) => j && j.end === day))) {
      job.team.forEach((c, r) => {
        const role = job.project.roles[r], level = job.had[r];
        if (level <= role.level) levels[c].set(role.skill, level + 1);
        busy[c] = null;
      });
      score += Math.max(0, job.project.score - Math.max(0, day - job.project.before));
      left--;
    }
    for (let c = 0; c < p.C; c++) {
      const job = queues[c][0];
      if (!job || busy[c] || !job.team.every((m) => !busy[m] && queues[m][0] === job)) continue;
      job.had = job.team.map((m, r) => levels[m].get(job.project.roles[r].skill) || 0);
      job.project.roles.forEach((role, r) => {
        const helped = job.had[r] === role.level - 1 && job.team.some((m) => (levels[m].get(role.skill) || 0) >= role.level);
        assert.ok(job.had[r] >= role.level || helped, job.project.name);
      });
      job.end = day + job.project.days;
      job.team.forEach((m) => { busy[m] = job; queues[m].shift(); });
    }
  }
  return score;
}

test('exemple de l\'enonce : 33 points, et le deroulement qu\'il detaille', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [33, 0, 0, 17]);
  assert.deepStrictEqual(res.done.map((x) => [example.projects[x.id].name, x.start, x.end, x.points]),
    [['WebServer', 0, 7, 10], ['Logging', 7, 12, 3], ['WebChat', 7, 17, 20]]);
  assert.deepStrictEqual(res.done.map((x) => x.ups), [[false, true], [true], [true, false]]);
  assert.deepStrictEqual(Sim.progress(res, 12), { score: 13, finished: 2, running: 1, busy: 2, raised: 2 });
  assert.deepStrictEqual([...res.wait], [0, 0, 7]); // Maria attend que Bob ait fini WebServer
});

test('sans solution : aucun probleme, aucun projet', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration, res.done.length], [0, 0, 0, 0]);
  assert.strictEqual(Sim.ceiling(example), 40);
});

test('solution invalide : les projets fautifs ne sont pas realises', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.toomany', 'sim.nomentor', 'sim.twice', 'sim.project', 'sim.person', 'sim.again']);
  assert.deepStrictEqual([res.done.length, res.score], [0, 0]);
});

test('mentorat : un niveau de moins avec un coequipier qui a le niveau, et les deux cas d\'apprentissage', () => {
  const p = Sim.parse('2 1\nAnna 1\nC 2\nBob 1\nHTML 1\nWeb 3 9 2 2\nC 2\nC 1\n');
  const res = Sim.simulate(p, '1\nWeb\nAnna Bob\n');
  assert.deepStrictEqual([res.errorCount, res.score, res.mentored, res.raised.length], [0, 8, 1, 2]);
  assert.deepStrictEqual([res.done[0].levels, res.done[0].mentors, res.done[0].ups], [[2, 0], [-1, 0], [true, true]]);
  const far = Sim.parse('2 1\nAnna 1\nC 2\nBob 1\nHTML 1\nWeb 3 9 2 2\nC 2\nC 2\n');
  assert.deepStrictEqual(codes(Sim.simulate(far, '1\nWeb\nAnna Bob\n')), ['sim.level']);
});

test('lecture de la solution : vide, en-tete, lignes manquantes ou en trop', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'Logging\nAnna\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\nWebServer\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\nWebServer\n')), ['out.more']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\nWebServer\nBob\n')), ['sim.roles']);
  assert.strictEqual(Sim.simulate(example, '0\n').errorCount, 0);
});

test('instances officielles : lues, et d\'accord avec le calcul jour par jour', () => {
  for (const name of official) {
    const p = load(name), text = easiest(p, 400);
    const res = Sim.simulate(p, text);
    assert.strictEqual(res.errorCount, 0, name);
    assert.ok(res.score > 0 && res.score <= Sim.ceiling(p), name);
    if (name !== 'c_collaboration') assert.strictEqual(res.score, naive(p, text), name);
  }
});

test('la plus grosse instance se lit et se joue vite', () => {
  const start = Date.now();
  const p = load('f_find_great_mentors');
  const text = easiest(p, 400);
  Sim.simulate(p, text);
  assert.ok(Date.now() - start < 8000);
});
