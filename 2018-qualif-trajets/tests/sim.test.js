'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);

test('exemple de l\'enonce : 10 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [10, 0, 0, 10]);
  assert.deepStrictEqual(res.trips.map((t) => [t.vehicle, t.start, t.end, t.points]), [[0, 2, 6, 6], [1, 5, 7, 2], [1, 2, 4, 2]]);
  assert.deepStrictEqual(res.total, { distance: 8, bonus: 2, onTime: 3, late: 0, ignored: 0, unassigned: 0 });
});

test('sans solution : aucun probleme, score nul', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.total.unassigned], [0, 0, 3]);
});

test('echeance, retard et fin de la simulation', () => {
  // Une voiture, une course de 3 blocs depuis [0, 2] : elle y est au pas 2 et finit au pas 5.
  const run = (earliest, latest, T = 10) => Sim.simulate(Sim.parse(`1 9 1 1 7 ${T}\n0 2 0 5 ${earliest} ${latest}\n`), '1 0\n');
  assert.strictEqual(run(0, 5).score, 3);
  assert.strictEqual(run(2, 5).score, 10); // bonus : partie au plus tot
  assert.deepStrictEqual([run(0, 4).score, run(0, 4).total.late, run(0, 4).errorCount], [0, 1, 0]);
  const short = run(0, 4, 4);
  assert.deepStrictEqual([short.score, short.total.late, short.doneTimes], [0, 1, []]);
  const none = Sim.simulate(Sim.parse('1 9 1 2 7 3\n0 0 0 3 0 3\n0 1 0 2 0 3\n'), '2 0 1\n');
  assert.deepStrictEqual([none.score, none.total.ignored, none.vehicles[0].trips.length], [10, 1, 1]);
});

test('erreurs et tolerances', () => {
  const run = (text) => Sim.simulate(example, text);
  const bad = run('2 0 5\n3 0 1\n1 2\n');
  assert.deepStrictEqual(codes(bad), ['sim.unknown', 'out.count', 'sim.twice', 'out.fleet']);
  assert.deepStrictEqual(bad.issues.map((i) => i.line), [1, 2, 2, undefined]);
  assert.deepStrictEqual(bad.vehicles.map((v) => v.rides), [[0], [1]]);
  assert.deepStrictEqual(codes(run('1 x\n0\n')), ['out.int']);
  assert.deepStrictEqual(codes(run('0\n')), ['out.fleet']);
  assert.deepStrictEqual(codes(run('')), ['out.fleet']);
  const loose = run('1  0\r\n2 2 1\r\n\r\n');
  assert.deepStrictEqual([codes(loose), loose.score], [['out.spacing'], 10]);
  assert.deepStrictEqual(codes(run('1 0\n\n2 2 1\n')), ['out.blank']);
});

test('etat au cours du temps', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  const at = (id, time) => { const v = Sim.vehicleAt(example, res, id, time); return [v.r, v.c, v.phase]; };
  assert.deepStrictEqual(at(0, 0), [0, 0, 'wait']); // course 0 : depart au depot, au pas 2
  assert.deepStrictEqual(at(0, 2), [0, 0, 'ride']);
  assert.deepStrictEqual(at(0, 4), [1, 1, 'ride']); // une rangee, puis les colonnes
  assert.deepStrictEqual(at(0, 6), [1, 3, 'end']);
  assert.deepStrictEqual(at(1, 1), [1, 0, 'go']);
  assert.deepStrictEqual([0, 2, 6].map((t) => Sim.rideState(res, 0, t)), ['waiting', 'going', 'done']);
  assert.deepStrictEqual([3, 4, 6, 7, 10].map((t) => Sim.progress(res, t).score), [0, 2, 8, 10, 10]);
  assert.strictEqual(Sim.progress(res, 10).rides, 3);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('3 4 2 3 2 10', '3 4 2 3 2')), ['in.count', 1]);
  assert.deepStrictEqual(code(text.replace('0 0 1 3', '0 0 1 4')), ['in.range', 2]);
  assert.deepStrictEqual(code(text.replace('0 0 1 3', '0 0 0 0')), ['in.samecell', 2]);
  assert.deepStrictEqual(code(text + '1\n'), ['in.extra', 5]);
});

test('les cinq instances officielles se lisent', () => {
  const sizes = ['a_example', 'b_should_be_easy', 'c_no_hurry', 'd_metropolis', 'e_high_bonus'].map((n) => {
    const p = Sim.parse(read(`donnees/${n}.in`));
    return [p.R, p.C, p.F, p.N, p.B, p.T];
  });
  assert.deepStrictEqual(sizes, [[3, 4, 2, 3, 2, 10], [800, 1000, 100, 300, 25, 25000], [3000, 2000, 81, 10000, 1, 200000],
    [10000, 10000, 400, 10000, 2, 50000], [1500, 2000, 350, 10000, 1000, 150000]]);
});
