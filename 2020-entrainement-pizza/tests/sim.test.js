'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('donnees/a_example.in'));
const codes = (res) => res.issues.map((i) => i.code);

/* Commande sans recherche : les plus grandes d'abord, tant qu'elles tiennent. */
function greedy(p) {
  const picks = [];
  let sum = 0;
  for (let i = p.N - 1; i >= 0; i--) {
    if (sum + p.sizes[i] <= p.M) { picks.push(i); sum += p.sizes[i]; }
  }
  return { text: `${picks.length}\n${picks.join(' ')}\n`, sum };
}

test('exemple de l\'enonce : 16 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [16, 0, 0, 3]);
});

test('sans solution', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration], [0, 0, 0]);
});

test('solution invalide : les pizzas fautives ne sont pas commandees', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.toomany', 'sim.used', 'sim.type', 'sim.type', 'sim.over']);
  assert.deepStrictEqual(res.picks, [3, 2]);
  assert.strictEqual(res.score, 14);
});

test('lecture de la solution', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'x\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '2\n0\n')), ['out.count']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0\n1\n')), ['out.more']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n\n')), []);
});

test('entree refusee', () => {
  for (const [text, code] of [['10 2\n3\n', 'in.count'], ['10 2\n5 3\n', 'in.order'], ['10 1\n11\n', 'in.range']]) {
    assert.throws(() => Sim.parse(text), { code });
  }
});

test('instances : lues et jouees', () => {
  for (const name of ['b_small', 'c_medium', 'd_quite_big', 'e_also_big']) {
    const p = Sim.parse(read(`donnees/${name}.in`));
    const { text, sum } = greedy(p);
    const res = Sim.simulate(p, text);
    assert.deepStrictEqual([res.errorCount, res.score], [0, sum], name);
  }
});
