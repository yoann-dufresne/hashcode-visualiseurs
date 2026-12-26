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

test('exemple de l\'enonce : score 5, capacites garanties 5 et 5', () => {
  const res = run(read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount], [5, 0, 0]);
  assert.deepStrictEqual(res.pools.map((p) => [p.total, p.guaranteed, p.worstRow]), [[15, 5, 0], [15, 5, 1]]);
  assert.deepStrictEqual([res.placed, res.used, res.capacity, res.limiting], [4, 9, 30, [0, 1]]);
});

test('sans solution : rien de place, score nul, aucun probleme', () => {
  const res = run(null);
  assert.deepStrictEqual([res.score, res.placed, res.issues.length, res.duration], [0, 0, 0, 0]);
});

test('solution invalide : chaque faute est signalee et sans effet', () => {
  const res = run(read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['sim.unavailable', 'sim.beyond', 'sim.overlap', 'out.row', 'out.total']);
  assert.deepStrictEqual(res.issues.map((i) => i.line), [1, 3, 4, 5, undefined]);
  // Seul le serveur 1 reste, dans le groupe 1 : sa rangee tombee, le groupe n'a plus rien.
  assert.deepStrictEqual([res.placed, res.pools[0].total, res.pools[1].total, res.pools[1].guaranteed, res.score], [1, 0, 10, 0, 0]);
});

test('format : valeurs hors limites, lignes illisibles, tolerances', () => {
  assert.deepStrictEqual(codes(run('0 5 0\n0 1 2\n0 1\ny\nx\n')), ['out.slot', 'out.pool', 'out.shape', 'out.shape']);
  const loose = run('0 1 0\r\n1  0 1 \r\n\r\n1 3 0\r\n0 4 1\r\nx\r\n');
  assert.deepStrictEqual([codes(loose), loose.errorCount, loose.score], [['out.spacing', 'out.blank'], 0, 5]);
  assert.deepStrictEqual(codes(run('x\nx\n')), ['out.total']);
  assert.deepStrictEqual(codes(run('x\nx\nx\nx\nx\nx\n')), ['out.total']);
});

test('un groupe entier sur une rangee ne garantit rien', () => {
  assert.strictEqual(run('0 1 0\nx\nx\n0 4 0\nx\n').pools[0].guaranteed, 0);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('2 5 1 2 5', '2 5 1 2')), ['in.count', 1]);
  assert.deepStrictEqual(code(text.replace('0 0\n', '2 0\n')), ['in.range', 2]);
  assert.deepStrictEqual(code(text.replace('3 10\n', '6 10\n')), ['in.range', 3]);
  assert.deepStrictEqual(code(text + '1 1\n'), ['in.extra', 8]);
});

test('l\'instance officielle se lit', () => {
  const p = Sim.parse(read('donnees/hashcode_2015_qualification_round.txt'));
  assert.deepStrictEqual([p.R, p.S, p.P, p.unavailable, p.servers.length], [16, 100, 45, 80, 625]);
});
