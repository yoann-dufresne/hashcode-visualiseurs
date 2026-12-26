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

test('exemple de l\'enonce : 35 cases couvertes, score 35017', () => {
  const res = run(read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount], [35017, 0, 0]);
  assert.deepStrictEqual([res.reached, res.cables, res.routers.length, res.cost], [35, 3, 2, 203]);
});

test('sans solution : rien de pose, score nul', () => {
  const res = run(null);
  assert.deepStrictEqual([res.score, res.reached, res.cost, res.issues.length, res.duration], [0, 0, 0, 0, 0]);
});

test('une solution vide garde tout le budget', () => {
  assert.deepStrictEqual([run('0\n0\n').score, run('0\n0\n').errorCount], [220, 0]);
});

test('les murs arretent le signal, sur tout le rectangle', () => {
  // Un mur en [1, 1] : depuis [0, 0], rayon 2, restent la rangee 0 et la colonne 0.
  const p = Sim.parse('3 3 2\n1 5 100\n0 0\n...\n.#.\n...\n');
  const seen = [];
  Sim.covered(p, 0, 0, (i) => seen.push(i));
  assert.deepStrictEqual(seen, [0, 1, 2, 3, 6]);
  assert.strictEqual(Sim.simulate(p, '0\n1\n0 0\n').score, 1000 * 5 + 95);
});

test('cases que seul un routeur couvre', () => {
  const p = Sim.parse('1 6 1\n1 5 100\n0 0\n......\n');
  const res = Sim.simulate(p, '3\n0 1\n0 2\n0 3\n2\n0 1\n0 3\n');
  assert.deepStrictEqual(res.routers.map((r) => [r.targets, r.only]), [[3, 2], [3, 2]]);
  assert.strictEqual(res.reached, 5);
});

test('solution invalide : chaque faute est signalee', () => {
  const res = run(read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['sim.twice', 'sim.apart', 'out.cell', 'sim.wall', 'sim.off', 'sim.routertwice', 'sim.budget']);
  assert.deepStrictEqual(res.issues.map((i) => i.line), [3, 4, 5, 9, 10, 11, undefined]);
  assert.deepStrictEqual([res.cables, res.routers.length, res.cost], [3, 3, 303]);
});

test('le cable part de la case initiale, de voisine en voisine', () => {
  assert.deepStrictEqual(codes(run('2\n3 8\n3 9\n0\n')), []);
  // Dans l'autre ordre, [3, 9] n'a pas encore de voisine cablee.
  assert.deepStrictEqual(codes(run('2\n3 9\n3 8\n0\n')), ['sim.apart']);
  assert.deepStrictEqual(codes(run('1\n2 7\n0\n')), ['sim.start']);
});

test('nombres annonces faux, lignes illisibles, tolerances', () => {
  const more = run('1\n3 6\n3 8\n1\n3 6\n');
  assert.deepStrictEqual([codes(more), more.cables, more.routers.length], [['out.cables'], 2, 1]);
  assert.deepStrictEqual(codes(run('3\n3 6\n1\n3 6\n')), ['out.cables']);
  assert.deepStrictEqual(codes(run('1\n3 6\n')), ['out.norouters']);
  assert.deepStrictEqual(codes(run('0\n2\n2 7\n')), ['out.routers']);
  assert.deepStrictEqual(codes(run('')), ['out.header']);
  assert.deepStrictEqual(codes(run('1\n3 6 1\n0\n')), ['out.shape']);
  const loose = run('1\r\n3  6\r\n\r\n0 \r\n');
  assert.deepStrictEqual([codes(loose), loose.errorCount, loose.cables], [['out.spacing', 'out.blank'], 0, 1]);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('8 22 3', '8 22 11')), ['in.range', 1]);
  assert.deepStrictEqual(code(text.replace('-########----', '-########---')), ['in.row', 5]);
  assert.deepStrictEqual(code(text.replace('-########----', '-########---x')), ['in.char', 5]);
  assert.deepStrictEqual(code(text + '-\n'), ['in.extra', 12]);
});

test('les quatre instances officielles se lisent', () => {
  const sizes = ['charleston_road', 'rue_de_londres', 'opera', 'lets_go_higher'].map((n) => {
    const p = Sim.parse(read(`donnees/${n}.in`));
    return [p.H, p.W, p.R, p.B, p.targets];
  });
  assert.deepStrictEqual(sizes, [
    [240, 180, 10, 29907, 21942], [559, 404, 10, 21634, 64426],
    [667, 540, 7, 94860, 196899], [872, 975, 5, 2654677, 288108]
  ]);
});
