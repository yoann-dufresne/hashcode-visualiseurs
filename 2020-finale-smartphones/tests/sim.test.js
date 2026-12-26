'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const cell = (p, x, y) => y * p.W + x;

test('exemple de l\'enonce : 11 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [11, 0, 0, 5]);
  assert.deepStrictEqual(res.doneAt, [5, null, 2]);
  assert.deepStrictEqual([0, 1, 2, 4, 5].map((t) => Sim.progress(res, t).score), [0, 0, 1, 1, 11]);
});

test('sans solution : aucun probleme, score nul', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.arms.length, res.duration], [0, 0, 0, 5]);
  assert.strictEqual(Sim.taskState(example, res, 0, 3), 'free');
});

test('bras au cours du temps : extension, attente, retrait', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  const at = (id, time) => Sim.pathAt(res, id, time).map((c) => [c % 5, Math.floor(c / 5)]);
  assert.deepStrictEqual(at(0, 0), [[1, 1]]);
  assert.deepStrictEqual(at(0, 3), [[1, 1], [1, 2], [2, 2]]);
  assert.deepStrictEqual(at(0, 5), [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3]]);
  assert.deepStrictEqual(at(1, 2), [[1, 3], [2, 3], [3, 3]]);
  assert.deepStrictEqual(at(1, 4), [[1, 3]]);
  assert.deepStrictEqual(at(1, 5), [[1, 3]]); // plus d'instruction
  assert.deepStrictEqual(Sim.armProgress(example, res, 0, 4), { done: 0, task: 0, point: 1 });
  assert.deepStrictEqual(Sim.armProgress(example, res, 0, 5), { done: 1, task: -1, point: 0 });
  assert.deepStrictEqual([0, 2, 5].map((t) => Sim.taskState(example, res, 0, t)), ['current', 'current', 'done']);
});

test('un bras entre dans la case qu\'une pince quitte au meme pas, pas dans les autres', () => {
  // Fixations en [0, 0] et [2, 0] ; les deux taches sont le point [1, 1].
  const p = Sim.parse('3 2 2 2 2 4\n0 0\n2 0\n1 1\n1 1\n1 1\n1 1\n');
  const swap = Sim.simulate(p, '2\n0 0 1 4\n0\nU R W L\n2 0 1 3\n1\nU W L\n');
  // Le bras 1 entre en [1, 1] au pas 3 sans que le bras 0 l'ait quittee : collision.
  assert.deepStrictEqual(codes(swap), ['sim.collision', 'sim.unfinished']);
  assert.strictEqual(swap.issues[0].time, 2);
  assert.strictEqual(swap.issues[0].focus.cell, cell(p, 1, 1));
  // Avec le retrait du bras 0 au meme pas, le mouvement est permis, meme pour le bras ecrit avant.
  for (const text of ['2\n0 0 1 3\n0\nU R L\n2 0 1 3\n1\nU W L\n', '2\n2 0 1 3\n0\nU L R\n0 0 1 3\n1\nU W R\n']) {
    const res = Sim.simulate(p, text);
    assert.deepStrictEqual([codes(res), res.score, res.doneAt], [[], 2, [2, 3]]);
  }
});

test('mouvements interdits : le bras s\'arrete', () => {
  const run = (moves) => Sim.simulate(example, `1\n1 1 1 ${moves.split(' ').length}\n2\n${moves}\n`);
  assert.deepStrictEqual(codes(run('L L U')), ['sim.outside', 'sim.unfinished']);
  assert.deepStrictEqual(codes(run('U U')), ['sim.mount', 'sim.unfinished']);
  const long = Sim.parse(read('exemples/exemple.in').replace('5 4 2 3 3 5', '5 4 2 3 3 9'));
  assert.deepStrictEqual(codes(Sim.simulate(long, '1\n1 1 1 9\n2\nR R R U U L L D D\n')), ['sim.self']);
  const halted = run('U R R U R');
  assert.deepStrictEqual(codes(halted), ['sim.mount', 'sim.unfinished']);
  assert.deepStrictEqual(Sim.pathAt(halted, 0, 5).map((c) => [c % 5, Math.floor(c / 5)]), [[1, 1], [1, 2], [2, 2]]);
  // Revenir sur sa propre fixation est un retrait, pas une faute.
  assert.deepStrictEqual(codes(Sim.simulate(long, '1\n1 1 1 6\n2\nU D U R U R\n')), []);
  assert.deepStrictEqual(codes(run('U D U R U R')), ['out.long', 'sim.unfinished']);
});

test('taches enchainees sur un meme point, au meme pas', () => {
  // Exemple page 5 de l'enonce : un bras fixe en [1, 0] fait 4 taches en 3 pas.
  const p = Sim.parse('2 3 1 1 4 3\n1 0\n1 2\n0 0 0 1\n1 1\n0 1\n1 1\n0 1\n1 2\n0 1 0 2\n');
  const res = Sim.simulate(p, '1\n1 0 4 3\n0 1 2 3\nL U U\n');
  assert.deepStrictEqual([codes(res), res.doneAt, res.score], [[], [2, 2, 2, 3], 4]);
});

test('erreurs de la solution', () => {
  const run = (text) => Sim.simulate(example, text);
  const bad = run(read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(bad), ['sim.twice', 'sim.collision', 'sim.mount', 'sim.unfinished', 'sim.unfinished']);
  assert.deepStrictEqual(bad.issues.map((i) => i.line), [3, 7, 4, 4, 7]);
  assert.deepStrictEqual(codes(run('')), ['out.empty']);
  assert.deepStrictEqual(codes(run('0\n')), ['out.arms']);
  assert.deepStrictEqual(codes(run('1\n')), ['out.end']);
  assert.deepStrictEqual(codes(run('1\n1 1 1 1\n2\nW\nU\n')).slice(0, 1), ['out.extra']);
  assert.deepStrictEqual(codes(run('1\n1 1 1\n2\nW\n')), ['out.header']);
  assert.deepStrictEqual(codes(run('1\n2 2 1 1\n2\nW\n')), ['sim.nomount']);
  assert.deepStrictEqual(codes(run('1\n9 9 1 1\n2\nW\n')), ['sim.nomount']);
  assert.deepStrictEqual(codes(run('2\n1 1 1 1\n2\nW\n1 1 1 1\n0\nW\n')), ['sim.mounttaken', 'sim.unfinished']);
  assert.deepStrictEqual(codes(run('1\n1 1 2 2\n3\nX\n')), ['out.tasks', 'sim.unknown', 'out.moves', 'out.letter']);
  const loose = run('2\r\n1 1  1 5\r\n0\r\nU R W U R\r\n\r\n1 3 1 4\r\n2\r\nR R L L\r\n\r\n');
  assert.deepStrictEqual([codes(loose), loose.score], [['out.spacing', 'out.blank'], 11]);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('5 4 2 3 3 5', '5 4 2 3 3')), ['in.count', 1]);
  assert.deepStrictEqual(code(text.replace('3 2\n', '5 2\n')), ['in.range', 4]);
  assert.deepStrictEqual(code(text.replace('3 2\n', '1 1\n')), ['in.mount', 4]);
  assert.deepStrictEqual(code(text + '\n1\n'), ['in.extra', 11]);
});

test('les six instances officielles se lisent', () => {
  const sizes = ['a_example', 'b_single_arm', 'c_few_arms', 'd_tight_schedule', 'e_dense_workspace', 'f_decentralized'].map((n) => {
    const p = Sim.parse(read(`donnees/${n}.txt`));
    return [p.W, p.H, p.R, p.M, p.T, p.L];
  });
  assert.deepStrictEqual(sizes, [[5, 4, 2, 3, 3, 5], [100, 100, 1, 10, 1000, 10000], [500, 500, 10, 1000, 100, 10000],
    [100, 100, 100, 500, 1000, 200], [100, 100, 100, 1000, 1000, 10000], [300, 300, 50, 100, 1000, 10000]]);
});
