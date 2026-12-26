'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const official = ['a_example', 'b_breadth_of_choice', 'c_constrained_optimisation', 'd_distinction', 'e_expectation_maximisation',
  'f_five_thousand'];
const load = (name) => Sim.parse(read(`donnees/${name}.in.txt`));

/*
 * Charge d'essai, sans recherche : l'ingenieur 0 cree un binaire puis y deplace le premier service ;
 * les autres prennent les fonctions a tour de role, celles qui touchent le moins de binaires d'abord.
 */
function busy(p) {
  const spread = p.features.map((f) => new Set(Array.from(f.services, (s) => p.home[s])).size);
  const order = p.features.map((_, i) => i).sort((a, b) => spread[a] - spread[b] || p.features[b].users - p.features[a].users || a - b);
  const moved = p.N + Math.max(1, p.services.filter((_, s) => p.home[s] === p.home[0]).length);
  const where = Array.from(p.home);
  where[0] = p.B;
  const G = Math.min(p.G, 200), plans = Array.from({ length: G }, (_, e) => (e ? [`wait ${Math.min(p.L, moved)}`] : ['new', `move ${p.services[0]} ${p.B}`]));
  order.slice(0, 600).forEach((f, i) => {
    const plan = plans[i % G];
    for (const b of new Set(Array.from(p.features[f].services, (s) => where[s]))) {
      if (plan.length < p.L) plan.push(`impl ${p.features[f].name} ${b}`);
    }
  });
  return [G, ...plans.flatMap((x) => [x.length, ...x])].join('\n') + '\n';
}

/* Calcul naif, jour par jour, sans controle : la solution est supposee valide. */
function naive(p, text) {
  const lines = text.trim().split('\n');
  let pos = 1, score = 0, binaries = p.B;
  const plans = [];
  for (let e = 0; e < Number(lines[0]); e++) {
    const T = Number(lines[pos++]);
    plans.push(lines.slice(pos, pos += T).map((l) => l.split(' ')));
  }
  const where = Array.from(p.home), doing = plans.map(() => null), done = p.features.map(() => new Set());
  const launched = new Set(), count = (b) => where.filter((x) => x === b).length;
  for (let day = 0; day <= p.L; day++) {
    doing.forEach((x, e) => {
      if (!x || x.end !== day) return;
      if (x.kind === 'move') where[x.service] = x.to;
      if (x.kind === 'impl') {
        x.services.forEach((s) => done[x.f].add(s));
        const feature = p.features[x.f];
        if (done[x.f].size === feature.services.length && !launched.has(x.f)) {
          launched.add(x.f);
          score += feature.users * (p.L - day);
        }
      }
      doing[e] = null;
    });
    if (day === p.L) break;
    plans.forEach((plan, e) => {
      if (doing[e] || !plan.length) return;
      const [kind, a, b] = plan.shift();
      if (kind === 'wait') doing[e] = { kind, end: day + Number(a) };
      else if (kind === 'new') { binaries++; doing[e] = { kind, end: day + p.N }; }
      else if (kind === 'move') {
        const s = p.byService.get(a), to = Number(b);
        doing[e] = { kind, service: s, to, end: day + Math.max(count(where[s]), count(to)) };
      } else {
        const f = p.byFeature.get(a), binary = Number(b), feature = p.features[f];
        const crowd = doing.filter((x) => x && x.kind === 'impl' && x.binary === binary).length;
        doing[e] = {
          kind, f, binary, services: Array.from(feature.services).filter((s) => where[s] === binary),
          end: day + feature.difficulty + count(binary) + crowd
        };
      }
    });
  }
  return score;
}

test('exemple de l\'enonce : 220 points, et son deroulement', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [220, 0, 0, 10]);
  assert.deepStrictEqual(res.launches, [{ time: 8, feature: 0, points: 200 }, { time: 9, feature: 1, points: 20 }]);
  const days = res.timelines.map((list) => list.map((x) => [x.kind, x.start, x.end]));
  assert.deepStrictEqual(days, [[['move', 0, 2], ['impl', 2, 8]], [['wait', 0, 2], ['impl', 2, 4], ['impl', 4, 9]]]);
  // Le dernier codage : difficulte 1 + 3 services dans le binaire 2 + 1 ingenieur deja la.
  assert.deepStrictEqual([res.timelines[1][2].size, res.timelines[1][2].crowd], [3, 1]);
  assert.deepStrictEqual(Sim.progress(res, 8), { launched: 1, score: 200 });
  assert.strictEqual(res.atWork[3], 2);
});

test('sans solution : aucun probleme, pas de temps', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration, res.timelines.length], [0, 0, 0, 0]);
  assert.strictEqual(Sim.ceiling(example), 100 * 6 + 20 * 8);
});

test('solution invalide : les taches impossibles sont sautees', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['sim.feature', 'sim.task', 'sim.locked', 'sim.busy', 'sim.same', 'sim.binary']);
});

test('binaire cree, memes fonctions en meme temps, codage inutile', () => {
  // Le binaire 3 n'existe qu'au jour 5 ; foo ne peut pas etre codee deux fois a la fois dans le binaire 1.
  assert.deepStrictEqual(codes(Sim.simulate(example, '2\n1\nnew\n1\nimpl foo 3\n')), ['sim.binary']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '2\n1\nimpl foo 1\n1\nimpl foo 1\n')), ['sim.concurrent']);
  const late = Sim.simulate(example, '1\n3\nnew\nmove se 3\nimpl bar 3\n');
  assert.deepStrictEqual(codes(late), ['sim.useless']);
  assert.deepStrictEqual([late.errorCount, late.binaries, late.created, late.moves], [0, 4, [5], [{ time: 6, service: 4, from: 0, to: 3 }]]);
});

test('lecture de la solution : vide, en-tetes, lignes manquantes ou en trop', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'deux\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '3\n')), ['out.toomany', 'out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n2\nnew\n')), ['out.cut']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\nnew\n')), ['out.more']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n1\nwait 0\n')), ['sim.wait']);
  assert.strictEqual(Sim.simulate(example, '0\n').errorCount, 0);
});

test('instances officielles : lues, et d\'accord avec le calcul jour par jour', () => {
  for (const name of official) {
    const p = load(name);
    if (name === 'a_example') continue;
    const text = busy(p);
    const res = Sim.simulate(p, text);
    assert.strictEqual(res.errorCount, 0, `${name} ${JSON.stringify(res.issues.find((i) => i.severity === 'error'))}`);
    assert.ok(res.score > 0 && res.score <= Sim.ceiling(p), name);
    assert.strictEqual(res.score, naive(p, text), name);
  }
});

test('la plus grosse instance se lit et se joue vite', () => {
  const start = Date.now();
  const p = load('b_breadth_of_choice');
  Sim.simulate(p, busy(p));
  assert.ok(Date.now() - start < 8000);
});
