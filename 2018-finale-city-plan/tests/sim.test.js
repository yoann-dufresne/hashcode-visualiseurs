'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const run = (text) => Sim.simulate(example, text);
const codes = (res) => res.issues.map((i) => i.code);

test('exemple de l\'enonce : score 75, dont 50 et 25 pour les deux habitations', () => {
  const res = run(read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount], [75, 0, 0]);
  assert.deepStrictEqual(res.buildings.map((b) => [b.served, b.points]), [[2, 50], [0, 0], [0, 0], [1, 25]]);
  assert.deepStrictEqual([res.homes, res.utilities, res.residents, res.occupied, res.present], [2, 2, 50, 16, 2]);
  // Le plan de l'enonce : .133..4 / 1133.44 / .1....4 / 2222...
  const map = Array.from(res.grid, (k) => (k < 0 ? '.' : String(k + 1))).join('');
  assert.strictEqual(map, '.133..41133.44.1....42222...');
});

test('sans solution : rien de construit, score nul', () => {
  const res = run(null);
  assert.deepStrictEqual([res.score, res.buildings.length, res.issues.length, res.duration], [0, 0, 0, 0]);
});

test('portee : distance de Manhattan entre cases occupees, cases libres du plan comprises', () => {
  // Une habitation d'une case et un service d'une case, D = 3.
  const p = Sim.parse('1 6 3 2\nR 1 1 10\n#\nU 1 1 0\n#\n');
  const score = (col) => Sim.simulate(p, `2\n0 0 0\n1 0 ${col}\n`).score;
  assert.deepStrictEqual([1, 3, 4].map(score), [10, 10, 0]);
  // Un service pose dans le creux d'une habitation est a distance 1.
  const q = Sim.parse('3 3 1 2\nR 3 3 7\n###\n#..\n###\nU 1 2 4\n##\n');
  assert.strictEqual(Sim.simulate(q, '2\n0 0 0\n1 1 1\n').score, 7);
});

test('un meme service ne compte qu\'une fois, des services differents s\'ajoutent', () => {
  const p = Sim.parse('1 5 2 3\nR 1 1 10\n#\nU 1 1 4\n#\nU 1 1 9\n#\n');
  assert.strictEqual(Sim.simulate(p, '3\n0 0 2\n1 0 1\n1 0 3\n').score, 10);
  assert.strictEqual(Sim.simulate(p, '3\n0 0 2\n1 0 1\n2 0 3\n').score, 20);
});

test('voisinage d\'un batiment, des deux cotes', () => {
  const res = run(read('exemples/exemple.out'));
  const near = (k) => Sim.neighbours(example, res, k).sort();
  assert.deepStrictEqual([near(0), near(3), near(2)], [[1, 2], [2], [0, 1, 3]]);
});

test('solution invalide : chaque faute est signalee et le batiment n\'est pas construit', () => {
  const res = run(read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['sim.overlap', 'sim.outside', 'out.project', 'out.shape', 'out.total']);
  assert.deepStrictEqual(res.issues.map((i) => i.line), [4, 5, 6, 8, 1]);
  assert.deepStrictEqual([res.buildings.map((b) => b.id), res.score], [[0, 1, 5], 25]);
});

test('format : premiere ligne, nombre annonce, tolerances', () => {
  assert.deepStrictEqual(codes(run('')), ['out.header']);
  assert.deepStrictEqual(codes(run('0\n')), []);
  assert.deepStrictEqual(codes(run('0 0 0\n1 3 0\n')), ['out.header']);
  assert.strictEqual(run('0 0 0\n1 3 0\n').buildings.length, 2);
  assert.deepStrictEqual(codes(run('2\n0 0 0\n')), ['out.total']);
  assert.deepStrictEqual(codes(run('1\n0 9 0\n')), ['out.cell']);
  const loose = run('1\r\n0  0 0\r\n\r\n');
  assert.deepStrictEqual([codes(loose), loose.errorCount, loose.buildings.length], [['out.spacing', 'out.blank'], 0, 1]);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('4 7 2 3', '4 7 21 3')), ['in.range', 1]);
  assert.deepStrictEqual(code(text.replace('R 3 2 25', 'X 3 2 25')), ['in.project', 2]);
  assert.deepStrictEqual(code(text.replace('.#\n', '.#.\n')), ['in.plan', 3]);
  assert.deepStrictEqual(code(text.replace('####', '....')), ['in.empty', 7]);
  assert.deepStrictEqual(code(text + '\n#\n'), ['in.extra', 11]);
});

test('les six instances officielles se lisent', () => {
  const sizes = ['a_example', 'b_short_walk', 'c_going_green', 'd_wide_selection', 'e_precise_fit', 'f_different_footprints'].map((n) => {
    const p = Sim.parse(read(`donnees/${n}.in`));
    return [p.H, p.W, p.D, p.projects.length, p.services];
  });
  assert.deepStrictEqual(sizes, [[4, 7, 2, 3, 2], [1000, 1000, 1, 200, 20], [1000, 1000, 20, 200, 20],
    [1000, 1000, 5, 200, 58], [1000, 1000, 20, 20, 1], [1000, 1000, 10, 180, 19]]);
});
