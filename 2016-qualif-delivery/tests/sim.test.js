'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const run = (problem, ...commands) => Sim.simulate(problem, [commands.length, ...commands].join('\n') + '\n');
const codes = (res) => res.issues.map((i) => i.code);

// Un entrepot en [0, 0] (2 produits 0, 0 produit 1), un autre en [0, 3] ; une commande en [0, 4].
function small({ D = 1, T = 20, load = 10, stock = '2 0', items = '0' } = {}) {
  return Sim.parse(`5 10 ${D} ${T} ${load}\n2\n4 6\n2\n0 0\n${stock}\n0 3\n0 1\n1\n0 4\n${items.split(' ').length}\n${items}\n`);
}

test('exemple de l\'enonce : 194 points, tours de livraison 18, 25 et 10', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount], [194, 0, 0]);
  assert.deepStrictEqual(res.orders.map((o) => [o.done, o.score]), [[18, 64], [25, 50], [10, 80]]);
});

test('sans solution : aucun probleme, score nul', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration], [0, 0, 50]);
});

test('les distances sont arrondies au-dessus', () => {
  assert.strictEqual(Sim.flightTime({ r: 0, c: 0 }, { r: 3, c: 4 }), 5);
  assert.strictEqual(Sim.flightTime({ r: 0, c: 0 }, { r: 1, c: 1 }), 2);
  assert.strictEqual(Sim.flightTime({ r: 2, c: 2 }, { r: 2, c: 2 }), 0);
});

test('dernier tour : 1 point ; un tour de plus : refuse', () => {
  // Chargement au tour 0, vol de 4 tours, livraison au tour 5.
  const ok = run(small({ T: 6 }), '0 L 0 0 1', '0 D 0 0 1');
  assert.deepStrictEqual([ok.orders[0].done, ok.score, ok.errorCount], [5, 17, 0]);
  const late = run(small({ T: 5 }), '0 L 0 0 1', '0 D 0 0 1', '0 W 1');
  assert.deepStrictEqual(codes(late), ['sim.late']);
  assert.strictEqual(late.issues[0].args.ignored, 2);
  assert.strictEqual(late.score, 0);
  assert.strictEqual(run(small({ T: 200 }), '0 W 194', '0 L 0 0 1', '0 D 0 0 1').score, 1);
});

test('un depot passe avant un chargement du meme tour, quel que soit l\'ordre du fichier', () => {
  // Drone 0 depose en [0, 3] au tour 4 ; drone 1 y charge le meme produit au tour 4.
  const res = run(small({ D: 2 }), '1 W 1', '1 L 1 0 1', '1 D 0 0 1', '0 L 0 0 1', '0 U 1 0 1');
  assert.deepStrictEqual([res.errorCount, res.orders[0].done], [0, 6]);
  // Un tour plus tot, le produit n'est pas encore la.
  assert.deepStrictEqual(codes(run(small({ D: 2 }), '1 L 1 0 1', '0 L 0 0 1', '0 U 1 0 1')), ['sim.stock']);
});

test('stock, charge, contenu du drone et commande depassee', () => {
  assert.deepStrictEqual(codes(run(small(), '0 L 0 0 3')), ['sim.stock']);
  assert.deepStrictEqual(codes(run(small({ stock: '3 0' }), '0 L 0 0 3')), ['sim.heavy']); // 12 pour 10
  assert.deepStrictEqual(codes(run(small(), '0 D 0 0 1')), ['sim.cargo']);
  assert.deepStrictEqual(codes(run(small(), '0 L 0 0 2', '0 D 0 0 2')), ['sim.toomany']);
  assert.deepStrictEqual(codes(run(small(), '0 L 1 1 1', '0 D 0 1 1')), ['sim.toomany']); // produit non commande
});

test('une action refusee garde son trajet et sa duree', () => {
  const res = run(small(), '0 L 1 0 1', '0 L 0 0 1', '0 D 0 0 1');
  assert.deepStrictEqual(codes(res), ['sim.stock']);
  assert.strictEqual(res.orders[0].done, 12); // 3 + 1 + 3 + 1 + 4 tours, livraison au tour 12
});

test('format : lignes illisibles, nombre d\'ordres, tolerances', () => {
  const bad = run(small(), '0 X 0 0 1', '0 L 0 0', '1 L 0 0 1', '0 L 2 0 1', '0 D 1 0 1', '0 L 0 2 1', '0 L 0 0 0', '0 W -1');
  assert.deepStrictEqual(codes(bad), ['out.kind', 'out.count', 'out.drone', 'out.warehouse', 'out.order', 'out.type', 'out.positive', 'out.positive']);
  assert.deepStrictEqual(bad.issues.map((i) => i.line), [2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepStrictEqual(codes(Sim.simulate(small(), '3\n0 W 1\n')), ['out.total']);
  assert.deepStrictEqual(codes(Sim.simulate(small(), '')), ['out.header']);
  const missing = Sim.simulate(small(), '0 L 0 0 1\n0 D 0 0 1\n');
  assert.deepStrictEqual([codes(missing), missing.orders[0].done], [['out.header'], 5]);
  const loose = Sim.simulate(small(), '2\r\n0  L 0 0 1\r\n0 D 0 0 1 \r\n\r\n');
  assert.deepStrictEqual([codes(loose), loose.errorCount, loose.orders[0].done], [['out.spacing', 'out.blank'], 0, 5]);
});

test('l\'exemple invalide donne les erreurs attendues', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res).sort(), ['out.total', 'sim.cargo', 'sim.cargo', 'sim.late', 'sim.stock', 'sim.stock']);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('100 5 450', '100 5')), ['in.count', 3]);
  assert.deepStrictEqual(code(text.replace('100 5 450', '100 5 501')), ['in.range', 3]);
  assert.deepStrictEqual(code(text.replace('5 5\n', '0 0\n')), ['in.samecell', 7]);
  assert.deepStrictEqual(code(text + '1\n'), ['in.extra', 19]);
  assert.strictEqual(code(text + '\n'), null);
});

test('etat au cours du temps : drone, bord, stock, commande, score', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  const at = (id, time) => { const d = Sim.droneAt(example, res, id, time); return [d.r, d.c, d.phase, d.load]; };
  assert.deepStrictEqual(at(0, 0), [0, 0, 'act', 0]);
  assert.deepStrictEqual(at(0, 2), [0, 0, 'fly', 105]);
  assert.deepStrictEqual(at(0, 3), [0.5, 0.5, 'fly', 105]);
  assert.deepStrictEqual(at(0, 4), [1, 1, 'act', 105]);
  assert.deepStrictEqual(at(0, 5).slice(3), [5]);
  assert.deepStrictEqual(at(0, 50), [1, 1, 'end', 5]);
  assert.deepStrictEqual(at(2, 10), [0, 0, 'idle', 0]);
  assert.deepStrictEqual([...Sim.cargoAt(res, 0, 2)], [[0, 1], [1, 1]]);
  assert.deepStrictEqual(Sim.stockAt(example, res, 0, 0), [5, 1, 0]);
  assert.deepStrictEqual(Sim.stockAt(example, res, 0, 50), [3, 0, 0]);
  assert.deepStrictEqual([...Sim.deliveredAt(res, 0, 18)], [[0, 1]]);
  assert.deepStrictEqual([18, 19, 50].map((t) => Sim.progress(res, t).score), [80, 144, 194]);
});

test('les trois instances officielles se lisent', () => {
  const sizes = ['busy_day', 'mother_of_all_warehouses', 'redundancy'].map((n) => {
    const p = Sim.parse(read(`donnees/${n}.in`));
    return [p.R, p.C, p.D, p.T, p.warehouses.length, p.orders.length];
  });
  assert.deepStrictEqual(sizes, [[400, 600, 30, 112993, 10, 1250], [240, 400, 20, 144612, 1, 800], [300, 500, 30, 145416, 16, 1000]]);
});
