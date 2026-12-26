'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('donnees/a_an_example.in.txt'));
const codes = (res) => res.issues.map((i) => i.code);

test('exemple de l\'enonce : 2 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [2, 0, 0, 0]);
  assert.deepStrictEqual([...res.state], [0, 1, 0]);
});

test('sans solution', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length], [0, 0]);
});

test('solution invalide : les ingredients fautifs sont ignores', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.more', 'out.count', 'sim.twice', 'sim.unknown']);
  // cheese et basil : il manque des ingredients au premier et au troisieme, qui deteste le basilic.
  assert.deepStrictEqual([...res.state], [1, 0, 3]);
  assert.strictEqual(res.score, 1);
});

test('lecture de la solution', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'cheese\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n')), []);
});

test('entree refusee', () => {
  for (const [text, code] of [['1\n0\n0\n', 'in.range'], ['1\n2 a\n0\n', 'in.ingredients'], ['1\n1 A\n0\n', 'in.name'], ['1\n1 a\n', 'in.end']]) {
    assert.throws(() => Sim.parse(text), { code });
  }
});

test('instances : lues, et d\'accord avec le calcul par ensembles', () => {
  for (const name of ['b_basic', 'c_coarse', 'd_difficult', 'e_elaborate']) {
    const text = read(`donnees/${name}.in.txt`), p = Sim.parse(text);
    // Charge sans recherche : tout ingredient aime, jamais deteste.
    const lines = text.trim().split('\n').slice(1).map((l) => l.trim().split(' ').slice(1));
    const hated = new Set(lines.filter((l, i) => i % 2).flat());
    const chosen = [...new Set(lines.filter((l, i) => !(i % 2)).flat())].filter((x) => !hated.has(x));
    let score = 0;
    for (let i = 0; i < lines.length; i += 2) {
      if (lines[i].every((x) => chosen.includes(x)) && !lines[i + 1].some((x) => chosen.includes(x))) score++;
    }
    const res = Sim.simulate(p, [chosen.length, ...chosen].join(' ') + '\n');
    assert.deepStrictEqual([res.errorCount, res.score], [0, score], name);
  }
});
