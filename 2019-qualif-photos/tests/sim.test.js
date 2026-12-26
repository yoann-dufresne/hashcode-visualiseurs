'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const official = ['a_example', 'b_lovely_landscapes', 'c_memorable_moments', 'd_pet_pictures', 'e_shiny_selfies'];
const load = (name) => Sim.parse(read(`donnees/${name}.txt`));
const names = (p, list) => Array.from(list, (k) => p.names[k]).sort();

/* Diaporama sans recherche : les horizontales dans l'ordre, puis les verticales deux par deux. */
function inOrder(p) {
  const h = [], v = [];
  for (let i = 0; i < p.N; i++) (p.vertical[i] ? v : h).push(i);
  const out = h.map(String);
  for (let i = 0; i + 1 < v.length; i += 2) out.push(`${v[i]} ${v[i + 1]}`);
  return [out.length, ...out].join('\n') + '\n';
}

/* Calcul naif, avec des ensembles. */
function naive(p, text) {
  const slides = text.trim().split('\n').slice(1).map((line) => new Set(line.split(' ').flatMap((id) => {
    const i = Number(id);
    return [...p.tags.subarray(p.start[i], p.start[i + 1])];
  })));
  let score = 0;
  for (let i = 1; i < slides.length; i++) {
    const a = slides[i - 1], b = slides[i];
    const common = [...a].filter((x) => b.has(x)).length;
    score += Math.min(common, a.size - common, b.size - common);
  }
  return score;
}

test('exemple de l\'enonce : 2 points, et les diapositives qu\'il decrit', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [2, 0, 0, 2]);
  assert.deepStrictEqual([...res.factors], [1, 1]);
  assert.deepStrictEqual(res.slides.map((s) => s.photos), [[0], [3], [1, 2]]);
  assert.deepStrictEqual(names(example, res.slides[2].tags), ['garden', 'selfie', 'smile']);
  const s = Sim.split(res.slides[1].tags, res.slides[2].tags);
  assert.deepStrictEqual([names(example, s.only), names(example, s.common), names(example, s.next)],
    [['cat'], ['garden'], ['selfie', 'smile']]);
  assert.strictEqual(res.photos, 4);
});

test('sans solution, et plafond', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration, res.slides.length], [0, 0, 0, 0]);
  assert.strictEqual(Sim.ceiling(example), 1 + 1 + 2);
});

test('solution invalide : les diapositives fautives sont retirees', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.toomany', 'sim.alone', 'sim.horizontal', 'sim.used', 'sim.photo', 'sim.used']);
  assert.deepStrictEqual(res.slides.map((s) => s.photos), [[0], [1, 2]]);
  assert.deepStrictEqual([res.duration, res.score], [1, 0]);
});

test('lecture de la solution : vide, en-tete, lignes manquantes ou en trop', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1 2\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n')), ['out.none']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '2\n0\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0\n3\n')), ['out.more']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n1 1\n')), ['sim.used']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0 1 2\n')), ['sim.count']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0 \n\n')), ['out.spacing']);
});

test('entree refusee', () => {
  for (const [text, code] of [['1\nX 1 a\n', 'in.orientation'], ['1\nH 2 a\n', 'in.tags'], ['1\nH 2 a a\n', 'in.twice'], ['2\nH 1 a\n', 'in.end']]) {
    assert.throws(() => Sim.parse(text), { code });
  }
});

test('instances officielles : lues, et d\'accord avec le calcul par ensembles', () => {
  for (const name of official) {
    const p = load(name), text = inOrder(p);
    const res = Sim.simulate(p, text);
    assert.strictEqual(res.errorCount, 0, name);
    assert.ok(res.score <= Sim.ceiling(p), name);
    assert.strictEqual(res.score, naive(p, text), name);
  }
});

test('la plus grosse instance se lit et se joue vite', () => {
  const start = Date.now();
  const p = load('b_lovely_landscapes');
  Sim.simulate(p, inOrder(p));
  assert.ok(Date.now() - start < 8000);
});
