'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('donnees/example.in'));
const codes = (res) => res.issues.map((i) => i.code);

/* Decoupe sans recherche : des bandes horizontales de H cases, gardees si elles sont valides. */
function strips(p) {
  const out = [];
  for (let r = 0; r < p.R; r++) {
    for (let c = 0; c + p.H <= p.C; c += p.H) {
      let m = 0;
      for (let i = c; i < c + p.H; i++) m += p.cells[r * p.C + i];
      if (m >= p.L && p.H - m >= p.L) out.push(`${r} ${c} ${r} ${c + p.H - 1}`);
    }
  }
  return [out.length, ...out].join('\n') + '\n';
}

test('exemple de l\'enonce : 15 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [15, 0, 0, 3]);
  assert.deepStrictEqual(res.slices.map((s) => s.area), [6, 3, 6]);
});

test('sans solution', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration], [0, 0, 0]);
});

test('solution invalide : les parts fautives ne sont pas decoupees', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['sim.overlap', 'sim.big', 'sim.few', 'sim.outside', 'sim.format']);
  assert.deepStrictEqual([res.duration, res.score], [2, 12]);
});

test('lecture de la solution : vide, en-tete, lignes manquantes ou en trop, coins inverses', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, 'a\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n0 0 2 1\n')), ['out.more']);
  assert.strictEqual(Sim.simulate(example, '1\n2 1 0 0\n').score, 6);
  assert.strictEqual(Sim.simulate(example, '0\n').errorCount, 0);
});

test('entree refusee', () => {
  for (const [text, code] of [['1 2 1 2\nTX\n', 'in.row'], ['2 2 1 2\nTM\n', 'in.end'], ['1 2 0 2\nTM\n', 'in.range']]) {
    assert.throws(() => Sim.parse(text), { code });
  }
});

test('instances : lues, et la plus grosse se joue vite', () => {
  for (const name of ['small', 'medium', 'big']) {
    const start = Date.now();
    const p = Sim.parse(read(`donnees/${name}.in`));
    const res = Sim.simulate(p, strips(p));
    assert.strictEqual(res.errorCount, 0, name);
    assert.strictEqual(res.score, res.duration * p.H, name);
    assert.ok(Date.now() - start < 8000);
  }
});
