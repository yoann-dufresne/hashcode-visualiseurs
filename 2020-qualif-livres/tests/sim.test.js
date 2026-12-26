'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const load = (name) => Sim.parse(read(`donnees/${name}.txt`));
const official = ['a_example', 'b_read_on', 'c_incunabula', 'd_tough_choices', 'e_so_many_books', 'f_libraries_of_the_world'];

/* Solution simple : les inscriptions les plus courtes d'abord, tant qu'il reste du temps, tous les livres. */
function quickest(p) {
  const order = p.libs.map((_, i) => i).sort((a, b) => p.libs[a].T - p.libs[b].T || a - b);
  const out = [];
  let clock = 0;
  for (const i of order) {
    clock += p.libs[i].T;
    if (clock >= p.D) break;
    const books = [...p.libs[i].books].sort((a, b) => p.scores[b] - p.scores[a] || a - b);
    out.push(`${i} ${books.length}`, books.join(' '));
  }
  return [out.length / 2, ...out].join('\n') + '\n';
}

/* Calcul naif, jour par jour : l'enonce lu a la lettre. */
function naive(p, text) {
  const lines = text.trim().split('\n');
  const queue = [], sending = [], scanned = new Set();
  for (let i = 1; i < lines.length; i += 2) {
    queue.push({ lib: p.libs[Number(lines[i].split(' ')[0])], books: lines[i + 1].split(' ').map(Number), next: 0 });
  }
  let current = null, left = 0;
  for (let day = 0; day < p.D; day++) {
    if (current && left === 0) { sending.push(current); current = null; }
    if (!current && queue.length) { current = queue.shift(); left = current.lib.T; }
    for (const s of sending) {
      for (let k = 0; k < s.lib.M && s.next < s.books.length; k++) scanned.add(s.books[s.next++]);
    }
    if (current) left--;
  }
  return [...scanned].reduce((sum, b) => sum + p.scores[b], 0);
}

test('exemple de l\'enonce : 16 points, et les jours qu\'il detaille', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [16, 0, 0, 7]);
  assert.deepStrictEqual(res.signups.map((s) => [s.lib, s.start, s.ready, s.scanned, s.points]), [[1, 0, 3, 3, 13], [0, 3, 5, 4, 3]]);
  // Livres 5, 2, 3, 0 et 1 aux jours 3, 4, 5, 5 et 5 ; les livres 2 et 3 partent deux fois ; le 4 trop tard.
  assert.deepStrictEqual([...res.firstDay], [5, 5, 4, 5, -1, 3]);
  assert.deepStrictEqual([res.distinct, res.duplicates, res.late], [5, 2, 1]);
  assert.deepStrictEqual([...res.scoreAt], [0, 0, 0, 0, 4, 7, 16, 16]);
  assert.deepStrictEqual([...res.busy], [0, 0, 0, 1, 1, 2, 1, 0]);
  assert.strictEqual(Sim.signed(res, 4), 1);
});

test('sans solution : aucun probleme, rien de scanne ; plafond de l\'exemple', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration, res.signups.length], [0, 0, 0, 0]);
  const top = Sim.ceiling(example);
  assert.deepStrictEqual([top.points, top.books, [...top.copies]], [21, 6, [2, 1, 2, 2, 1, 1]]);
});

test('solution invalide : elements fautifs signales et ignores', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.toomany', 'sim.twice', 'sim.again', 'sim.lib', 'sim.notin', 'sim.book']);
  assert.deepStrictEqual(res.signups.map((s) => [s.lib, [...s.books]]), [[0, [0, 1]], [1, [5]]]);
});

test('lecture de la solution : vide, en-tete, lignes manquantes, inscription trop tardive', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1 2\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0 1\n')), ['out.nobooks']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0 2\n1\n')), ['out.count']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0 0\n\n')), ['out.nobooks']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n1 1\n')), ['out.more']);
  const short = Sim.parse(read('exemples/exemple.in').replace('6 2 7', '6 2 5'));
  const res = Sim.simulate(short, read('exemples/exemple.out'));
  assert.deepStrictEqual([codes(res), res.errorCount, res.score], [['sim.late'], 0, 4 + 3]);
});

test('instances officielles : lues, et d\'accord avec le calcul jour par jour', () => {
  for (const name of official) {
    const p = load(name), text = quickest(p);
    const res = Sim.simulate(p, text);
    assert.strictEqual(res.errorCount, 0, name);
    assert.ok(res.score > 0 && res.score <= Sim.ceiling(p).points, name);
    if (name !== 'c_incunabula') assert.strictEqual(res.score, naive(p, text), name);
  }
});

test('la plus grosse instance se lit et se joue vite', () => {
  const start = Date.now();
  const p = load('f_libraries_of_the_world');
  Sim.simulate(p, quickest(p));
  Sim.ceiling(p);
  assert.ok(Date.now() - start < 5000);
});
