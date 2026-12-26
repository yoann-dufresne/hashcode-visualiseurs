'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const run = (actions) => Sim.simulate(example, `${actions.length}\n${actions.join('\n')}\n`);
const at = (res, time) => { const s = Sim.sleighAt(res, time); return [s.x, s.y, s.vx, s.vy, s.carrots, s.weight]; };

test('exemple de l\'enonce : 16 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration, res.end], [16, 0, 0, 15, 11]);
  assert.deepStrictEqual(res.deliveries.map((d) => [example.gifts[d.gift].name, d.time, d.x, d.y]),
    [['Olivia', 1, 4, 0], ['Liam', 2, 8, 2], ['Bob', 11, 0, -102]]);
  assert.deepStrictEqual(res.total, { carrots: 10, used: 8, maxSpeed: 20 });
});

test('trajectoire de l\'exemple, seconde par seconde', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  const places = [0, 1, 2, 3, 4, 5, 6, 7, 11, 15].map((t) => at(res, t).slice(0, 2));
  assert.deepStrictEqual(places, [[0, 0], [4, 0], [8, 2], [4, 4], [0, 2], [0, 0], [0, -8], [0, -22], [0, -102], [0, -102]]);
  assert.deepStrictEqual(at(res, 0), [0, 0, 4, 0, 9, 29]); // etat apres les actions de la seconde 0
  assert.deepStrictEqual(at(res, 9), [0, -62, 0, -20, 2, 17]);
  assert.deepStrictEqual(Sim.sleighAt(res, 7.5).y, -32);
  assert.deepStrictEqual([0, 1, 2, 11].map((t) => Sim.sleighAt(res, t).score), [0, 1, 6, 16]);
  const bob = example.byName.get('Bob');
  assert.deepStrictEqual([0, 3, 4, 10, 11].map((t) => Sim.giftState(res, bob, t)), ['waiting', 'waiting', 'aboard', 'aboard', 'delivered']);
});

test('sans solution : aucun probleme, score nul', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, at(res, 15)], [0, 0, [0, 0, 0, 0, 0, 0]]);
});

test('acceleration permise selon le poids, carotte mangee comprise', () => {
  assert.deepStrictEqual([0, 15, 16, 30, 45, 60, 61].map((w) => Sim.maxAccel(example, w)), [8, 8, 6, 6, 4, 2, 0]);
  assert.deepStrictEqual(codes(run(['LoadCarrots 16', 'AccUp 8'])), ['sim.accel']);
  assert.deepStrictEqual(codes(run(['LoadCarrots 16', 'AccUp 6', 'Float 1', 'AccUp 8'])), []); // 15 kg
  assert.deepStrictEqual(codes(run(['LoadCarrots 61', 'AccUp 1'])), ['sim.accel']);
  assert.deepStrictEqual(codes(run(['LoadCarrots 61', 'AccUp 0', 'Float 1', 'AccUp 1'])), []); // 0 reste permis et mange une carotte : 60 kg
});

test('portee : bornes comprises, distance euclidienne', () => {
  assert.deepStrictEqual([[3, 0], [2, 2], [1, 3], [0, -3], [0, 4]].map(([x, y]) => Sim.within(x, y, 3)), [true, true, false, true, false]);
  assert.ok(Sim.within(0, 0, 0) && !Sim.within(1, 0, 0));
  const res = run(['LoadCarrots 2', 'AccRight 3', 'Float 1', 'LoadCarrots 1', 'AccUp 1', 'Float 1', 'LoadCarrots 1']);
  assert.deepStrictEqual(res.issues.map((i) => [i.code, i.args.distance, i.line]), [['sim.farbase', 6.1, 8]]);
});

test('actions fautives sans effet', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, read('exemples/invalide.out'))),
    ['sim.nocarrot', 'sim.again', 'sim.farbase', 'sim.notloaded', 'sim.time']);
  const late = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual([late.end, at(late, 15)], [15, [120, 0, 8, 0, 2, 2]]); // Float 9 arrete a la seconde 15
  assert.deepStrictEqual(codes(run(['Float 15', 'Float 1'])), ['sim.time']);
  assert.deepStrictEqual([codes(run(['Float 99'])), run(['Float 99']).end], [['sim.time'], 15]);
  assert.deepStrictEqual(codes(run(['Float 15', 'LoadCarrots 1'])), []); // charger a la derniere seconde reste permis
  assert.deepStrictEqual(codes(run(['LoadGift Olivia', 'LoadGift Olivia', 'LoadGift Zoe', 'DeliverGift Olivia'])),
    ['sim.loaded', 'sim.unknown', 'sim.far']);
  assert.deepStrictEqual(codes(run(['LoadGift Olivia', 'LoadCarrots 1', 'AccRight 5', 'Float 1', 'DeliverGift Olivia', 'DeliverGift Olivia'])),
    ['sim.delivered']);
  assert.deepStrictEqual(codes(run(['Jump 1', 'Float', 'Float 0', 'Float 1.5', 'AccUp -1', 'LoadCarrots 2000000', 'Float 1 2'])),
    ['out.action', 'out.args', 'out.value', 'out.value', 'out.value', 'out.value', 'out.args']);
});

test('forme du fichier de solution', () => {
  const check = (text) => codes(Sim.simulate(example, text));
  assert.deepStrictEqual(check(''), ['out.empty']);
  assert.deepStrictEqual(check('0\n'), []);
  assert.deepStrictEqual(check('2\nFloat 1\n'), ['out.count']);
  assert.deepStrictEqual(check('x\nFloat 1\n'), ['out.first']);
  assert.deepStrictEqual(check('Float 1\n'), ['out.first']); // premiere ligne oubliee
  assert.deepStrictEqual(check('2\r\nFloat  1\r\n\r\nFloat 1\r\n\r\n'), ['out.spacing', 'out.blank']);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('15 3 4 4', '15 3 4')), ['in.count', 1]);
  assert.deepStrictEqual(code(text.replace('30 6', '10 6')), ['in.range', 3]);
  assert.deepStrictEqual(code(text.replace('Olivia 1 10 5 1', 'Olivia 1 10 5')), ['in.gift', 6]);
  assert.deepStrictEqual(code(text.replace('Emma', 'Olivia')), ['in.name', 7]);
  assert.deepStrictEqual(code(text.replace('10 -10 1', '10 -10 x')), ['in.int', 7]);
  assert.deepStrictEqual(code(text + '\nZoe 1 1 1 1\n'), ['in.extra', 10]);
});

test('les six instances officielles se lisent', () => {
  const sizes = ['a_an_example', 'b_better_hurry', 'c_carousel', 'd_decorated_houses', 'e_excellent_weather', 'f_festive_flyover'].map((n) => {
    const p = Sim.parse(read(`donnees/${n}.in.txt`));
    return [p.T, p.D, p.ranges.length, p.G];
  });
  assert.deepStrictEqual(sizes, [[15, 3, 4, 4], [450, 100, 5, 1000], [5000, 10, 3, 10000], [10000, 0, 1, 5000], [1200, 30, 7, 10000], [600, 20, 3, 10000]]);
});
