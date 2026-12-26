'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('donnees/a_example'));
const codes = (res) => res.issues.map((i) => i.code);
const official = ['b_little_bit_of_everything', 'c_many_ingredients', 'd_many_pizzas', 'e_many_teams'];

/* Livraisons sans recherche : les pizzas dans l'ordre, les equipes de 4 d'abord. */
function inOrder(p) {
  const out = [];
  let next = 0;
  for (const L of [4, 3, 2]) {
    for (let i = 0; i < p.teams[L] && next + L <= p.M; i++, next += L) {
      out.push([L, ...Array.from({ length: L }, (x, k) => next + k)].join(' '));
    }
  }
  return [out.length, ...out].join('\n') + '\n';
}

/* Calcul naif, avec des ensembles. */
function naive(p, text) {
  return text.trim().split('\n').slice(1).reduce((score, line) => {
    const set = new Set(line.split(' ').slice(1).flatMap((id) => [...p.ingredients.subarray(p.start[+id], p.start[+id + 1])]));
    return score + set.size * set.size;
  }, 0);
}

test('exemple de l\'enonce : 65 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [65, 0, 0, 2]);
  assert.deepStrictEqual(res.deliveries.map((d) => d.distinct), [4, 7]);
});

test('sans solution', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration], [0, 0, 0]);
});

test('solution invalide : les livraisons fautives ne partent pas', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.toomany', 'sim.team', 'sim.count', 'sim.pizza', 'sim.teams', 'sim.teams', 'sim.used']);
  assert.deepStrictEqual(res.deliveries.map((d) => d.pizzas), [[1, 4]]);
  assert.strictEqual(res.score, 16);
});

test('lecture de la solution', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'a\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n')), ['out.none']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '2\n2 0 1\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n2 0 1\n2 2 3\n')), ['out.more']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n2 0 0\n')), ['sim.used']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n2 0 -1\n')), ['sim.format']);
});

test('entree refusee', () => {
  for (const [text, code] of [['1 0 0 0\n2 a\n', 'in.ingredients'], ['1 0 0 0\n2 a a\n', 'in.twice'],
    ['1 0 0 0\n1 A\n', 'in.name'], ['2 0 0 0\n1 a\n', 'in.end']]) {
    assert.throws(() => Sim.parse(text), { code });
  }
});

test('instances : lues, d\'accord avec le calcul par ensembles, et assez vite', () => {
  for (const name of official) {
    const start = Date.now();
    const p = Sim.parse(read(`donnees/${name}.in`)), text = inOrder(p);
    const res = Sim.simulate(p, text);
    assert.ok(Date.now() - start < 8000, name);
    assert.strictEqual(res.errorCount, 0, name);
    assert.strictEqual(res.score, naive(p, text), name);
  }
});
