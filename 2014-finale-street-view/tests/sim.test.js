'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
/* Une liste de carrefours par voiture. */
const run = (problem, ...routes) => Sim.simulate(problem,
  [routes.length, ...routes.flatMap((r) => [r.length, ...r])].join('\n') + '\n');

test('exemple de l\'enonce : les deux rues, 250 + 200 = 450 m (calcul a la main)', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [450, 0, 0, 3000]);
  assert.deepStrictEqual(res.cars.map((c) => [c.gain, c.distance, c.end]), [[0, 0, 0], [450, 450, 75]]);
});

test('sans solution : aucun probleme, score nul', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length], [0, 0]);
});

// Triangle : 0-1 (10 s, 100 m), 1-2 (10 s, 200 m), 2-0 a sens unique (10 s, 400 m).
const triangle = (T = 100) => Sim.parse(`3 3 ${T} 2 0\n0 0\n0 1\n1 0\n0 1 2 10 100\n1 2 2 10 200\n2 0 1 10 400\n`);

test('une rue ne compte qu\'une fois, quel que soit le sens ou la voiture', () => {
  const res = run(triangle(), [0, 1, 0, 1], [0, 1, 2, 0]);
  assert.deepStrictEqual([res.score, res.errorCount], [700, 0]);
  // Rue 0 : les deux voitures arrivent a 10 s, la voiture 0 la garde.
  assert.deepStrictEqual([...res.by], [0, 1, 1]);
  assert.deepStrictEqual(res.cars.map((c) => c.gain), [100, 600]);
  assert.deepStrictEqual([9, 10, 20, 30].map((t) => Sim.progress(res, t).score), [0, 100, 300, 700]);
});

test('le trajet doit finir a T au plus tard', () => {
  assert.strictEqual(run(triangle(20), [0, 1, 2], [0]).errorCount, 0);
  const late = run(triangle(19), [0, 1, 2, 0], [0]);
  assert.deepStrictEqual([codes(late), late.score, late.issues[0].args.ignored], [['sim.late'], 100, 2]);
});

test('erreurs de parcours', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['sim.start', 'sim.unknown', 'sim.oneway', 'sim.oneway', 'sim.nostreet']);
  assert.deepStrictEqual([res.score, res.cars[1].moves.length], [250, 3]);
  // A contresens : le trajet prend son temps mais ne compte pas.
  const wrong = run(triangle(), [0, 2], [0]);
  assert.deepStrictEqual([codes(wrong), wrong.score, wrong.cars[0].end], [['sim.oneway'], 0, 10]);
});

test('erreurs de format', () => {
  const go = (text) => codes(Sim.simulate(triangle(), text));
  assert.deepStrictEqual(go(''), ['out.header']);
  assert.deepStrictEqual(go('x\n'), ['out.int']);
  assert.deepStrictEqual(go('1\n1\n0\n'), ['out.fleet']);
  assert.deepStrictEqual(go('2\n1\n0\n'), ['out.end']);
  assert.deepStrictEqual(go('2\n0\n1\n0\n'), ['out.visits']);
  assert.deepStrictEqual(go('2\n2\n0\n'), ['out.end']);
  assert.deepStrictEqual(go('2\n1\n0\n1\n0\n7\n'), ['out.extra']);
  const loose = Sim.simulate(triangle(), '2\r\n\r\n2\r\n 0\r\n1\r\n1\r\n0\r\n\r\n');
  assert.deepStrictEqual([codes(loose), loose.score], [['out.blank', 'out.spacing'], 100]);
});

test('etat au cours du temps', () => {
  const res = run(triangle(), [0, 1, 2], [0]);
  const at = (time) => { const c = Sim.carAt(triangle(), res, 0, time); return [c.from, c.to, c.k, c.driving]; };
  assert.deepStrictEqual(at(0), [0, 1, 0, true]);
  assert.deepStrictEqual(at(15), [1, 2, 0.5, true]);
  assert.deepStrictEqual(at(100), [1, 2, 1, false]);
  assert.strictEqual(Sim.carAt(triangle(), res, 1, 50).move, null);
  assert.deepStrictEqual(Sim.passes(res, 0).map((p) => [p.car, p.move.end]), [[0, 10]]);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('48.8582', 'x')), ['in.number', 2]);
  assert.deepStrictEqual(code(text.replace('48.8582', '91')), ['in.range', 2]);
  assert.deepStrictEqual(code(text.replace('0 1 1 30', '1 1 1 30')), ['in.loop', 5]);
  assert.deepStrictEqual(code(text.replace('1 2 2 45', '1 0 2 45')), ['in.twice', 6]);
  assert.deepStrictEqual(code(text + '1\n'), ['in.extra', 7]);
});

test('l\'instance officielle se lit : Paris', () => {
  const p = Sim.parse(read('donnees/paris_54000.txt'));
  assert.deepStrictEqual([p.N, p.M, p.T, p.C, p.S, p.length], [11348, 17958, 54000, 8, 4516, 1967444]);
});
