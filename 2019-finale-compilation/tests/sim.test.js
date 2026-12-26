'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');
const Plan = require('../plan.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const load = (name) => Sim.parse(read(`donnees/${name}.in`));
const official = ['a_example', 'b_narrow', 'c_urgent', 'd_typical', 'e_intriguing', 'f_big'];
const solution = (lines) => [lines.length, ...lines].join('\n') + '\n';

/* Solution simple : les fichiers utiles aux cibles, dans l'ordre du fichier, a tour de role. */
function roundRobin(p) {
  const need = new Set();
  const stack = p.targets.map((t) => t.file);
  while (stack.length) {
    const f = stack.pop();
    if (!need.has(f)) { need.add(f); stack.push(...p.files[f].deps); }
  }
  return solution([...need].sort((a, b) => a - b).map((f, i) => `${p.files[f].name} ${i % p.S}`));
}

/* Calcul naif : l'enonce lu a la lettre, en relisant toutes les etapes precedentes. */
function naive(p, text) {
  const done = [];
  for (const line of text.trim().split('\n').slice(1)) {
    const [name, server] = line.split(' ');
    const file = p.byName.get(name), s = Number(server);
    let start = Math.max(0, ...done.filter((d) => d.s === s).map((d) => d.end));
    for (const dep of p.files[file].deps) {
      start = Math.max(start, Math.min(...done.filter((d) => d.file === dep).map((d) => d.s === s ? d.end : d.end + p.files[dep].rep)));
    }
    done.push({ file, s, end: start + p.files[file].cost });
  }
  return p.targets.reduce((sum, t) => {
    const x = Math.min(...done.filter((d) => d.file === t.file).map((d) => d.end));
    return sum + (x <= t.deadline ? t.deadline - x + t.goal : 0);
  }, 0);
}

test('exemple de l\'enonce : 60 points, et les instants de sa figure', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [60, 0, 0, 53]);
  assert.deepStrictEqual(res.steps.map((s) => [example.files[s.file].name, s.server, s.start, s.end].join(' ')),
    ['c1 1 0 10', 'c0 0 0 15', 'c3 1 10 23', 'c2 0 15 30', 'c2 1 23 38', 'c4 0 30 50', 'c5 1 38 53']);
  assert.deepStrictEqual(res.targets, [{ done: 23, points: 25 }, { done: 50, points: 0 }, { done: 53, points: 35 }]);
  // Aucune etape n'attend : la copie de c1 arrive a 28 sur le serveur 0, occupe jusqu'a 30.
  assert.deepStrictEqual(res.steps.map((s) => s.cause), [-1, -1, -1, -1, -1, -1, -1]);
  assert.deepStrictEqual(Sim.progress(res, 52), { targets: 1, score: 25, files: 5 });
});

test('sans solution : aucun probleme, rien de compile', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration, res.steps.length], [0, 0, 0, 0]);
});

test('solution invalide : les etapes fautives ne sont pas executees', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.short', 'sim.missing', 'sim.file', 'sim.server', 'sim.again', 'sim.missing']);
  assert.deepStrictEqual([res.errorCount, res.warningCount, res.steps.length], [5, 1, 2]);
});

test('lecture de la solution : vide, en-tete, lignes en trop, espaces', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'c0 0\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n')), ['out.range']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\nc0 0\nc1 0\n')), ['out.more']);
  const res = Sim.simulate(example, '1\n\nc0  0\n');
  assert.deepStrictEqual([codes(res), res.errorCount, res.steps.length], [['out.blank', 'out.spacing'], 0, 1]);
});

test('une dependance compilee ailleurs attend sa copie, ou la plus rapide des deux', () => {
  // c0 sur le serveur 0 (fin 15, copie 20) puis sur le serveur 1 apres c1 (fin 25).
  const res = Sim.simulate(example, solution(['c0 0', 'c1 1', 'c0 1', 'c2 1']));
  assert.deepStrictEqual([res.steps[3].start, res.steps[3].end], [25, 40]); // le serveur est libre a 25
  const far = Sim.simulate(example, solution(['c0 0', 'c2 1']));
  assert.deepStrictEqual([far.steps[1].start, far.steps[1].end, far.steps[1].cause, far.servers[1].wait], [20, 35, 0, 20]);
});

test('instances officielles : lues, et d\'accord avec le calcul naif', () => {
  for (const name of official) assert.ok(load(name).C, name);
  for (const name of ['a_example', 'e_intriguing']) {
    const p = load(name), text = roundRobin(p);
    const res = Sim.simulate(p, text);
    assert.deepStrictEqual([res.errorCount, res.score], [0, naive(p, text)], name);
  }
  assert.strictEqual(Sim.bounds(example).ceiling, 68);
});

test('la plus grosse instance se lit, se joue et se place vite', () => {
  const start = Date.now();
  const p = load('f_big');
  const res = Sim.simulate(p, roundRobin(p));
  Plan.plan(p);
  assert.strictEqual(res.errorCount, 0);
  assert.ok(Date.now() - start < 5000);
});

test('le graphe : un fichier par case, sous ses dependances', () => {
  for (const name of official) {
    const p = load(name), plan = Plan.plan(p), seen = new Set();
    p.files.forEach((f, i) => {
      // Les rangees courtes sont centrees : l'abscisse peut tomber entre deux cases.
      const key = `${plan.y[i]} ${plan.x[i]}`;
      assert.ok(!seen.has(key), name);
      seen.add(key);
      assert.ok(plan.x[i] >= 0 && plan.x[i] + 1 <= plan.width && plan.y[i] >= 0 && plan.y[i] < plan.height, name);
      for (const d of f.deps) assert.ok(plan.y[d] < plan.y[i], name);
    });
  }
});
