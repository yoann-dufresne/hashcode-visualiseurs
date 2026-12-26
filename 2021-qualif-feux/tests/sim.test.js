'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');
const Plan = require('../plan.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const official = ['a_an_example', 'b_by_the_ocean', 'c_checkmate', 'd_daily_commute', 'e_etoile', 'f_forever_jammed'];
const load = (name) => Sim.parse(read(`donnees/${name}.in.txt`));

/* Solution simple : une seconde de vert par rue, dans l'ordre du fichier ; `used` : rues prises seulement. */
function oneSecond(p, used) {
  const wanted = new Set(p.cars.flatMap((c) => [...c.slice(0, -1)]));
  const lights = new Map();
  p.streets.forEach((s, i) => {
    if (used && !wanted.has(i)) return;
    if (!lights.has(s.to)) lights.set(s.to, []);
    lights.get(s.to).push(`${s.name} 1`);
  });
  return [lights.size, ...[...lights].flatMap(([id, list]) => [id, list.length, ...list])].join('\n') + '\n';
}

/* Calcul naif, seconde par seconde, avec de vraies files : l'enonce lu a la lettre. */
function naive(p, schedules) {
  const queues = p.streets.map(() => []), arrivals = Array.from({ length: p.D + 1 }, () => []);
  const active = schedules.map((l) => l && l.length ? l.flatMap((x) => Array(x.duration).fill(x.street)) : null).filter(Boolean);
  p.cars.forEach((c, id) => queues[c[0]].push([id, 0]));
  let score = 0;
  for (let t = 0; t <= p.D; t++) {
    for (const [id, k] of arrivals[t]) {
      if (k === p.cars[id].length - 1) score += p.F + p.D - t; else queues[p.cars[id][k]].push([id, k]);
    }
    for (const cycle of active) {
      const car = queues[cycle[t % cycle.length]].shift();
      if (!car) continue;
      const [id, k] = car, then = t + p.streets[p.cars[id][k + 1]].length;
      if (then <= p.D) arrivals[then].push([id, k + 1]);
    }
  }
  return score;
}

test('exemple de l\'enonce : 1002 points, et les instants qu\'il detaille', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [1002, 0, 0, 6]);
  const [first, second] = res.journeys;
  // Premiere voiture : feu rouge a T = 1, passe a T = 2, puis a T = 5 ; elle finirait a T = 7.
  assert.deepStrictEqual([[...first.arrive], [...first.cross], first.end], [[0, 1, 5, -1], [0, 2, 5, -1], -1]);
  assert.deepStrictEqual([[...second.arrive], [...second.cross], second.end, second.points], [[0, 3, 4], [0, 3, -1], 4, 1002]);
  assert.deepStrictEqual(res.total, { wait: 1, arrived: 1, blocked: 0, late: 1 });
});

test('sans solution : aucun probleme, toutes les voitures au depart', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration], [0, 0, 0]);
  assert.deepStrictEqual(res.journeys.map((j) => Sim.carAt(example, j, 0).phase), ['queue', 'queue']);
  assert.strictEqual(Sim.simulate(example, '0\n').total.blocked, 2);
});

test('figure 2 : une voiture par seconde de vert, les autres attendent le cycle suivant', () => {
  // a : 2 s de vert, 3 voitures ; b : 3 s de vert, 2 voitures.
  const p = Sim.parse('20 4 3 5 10\n0 2 aaa 1\n1 2 bbb 1\n2 3 ccc 1\n' + '2 aaa ccc\n'.repeat(3) + '2 bbb ccc\n'.repeat(2));
  const res = Sim.simulate(p, '1\n2\n2\naaa 2\nbbb 3\n');
  assert.deepStrictEqual(res.journeys.map((j) => j.cross[0]), [0, 1, 5, 2, 3]);
  assert.strictEqual(res.score, 5 * 30 - (1 + 2 + 6 + 3 + 4));
  assert.deepStrictEqual([Sim.isGreen(res.lights[0], 1), Sim.isGreen(res.lights[0], 2), Sim.isGreen(res.lights[0], 5.5)], [true, false, true]);
});

test('arriver exactement a la fin compte, une seconde plus tard non', () => {
  const run = (D) => Sim.simulate(Sim.parse(`${D} 3 2 1 10\n0 1 aaa 1\n1 2 bbb 4\n2 aaa bbb\n`), '1\n1\n1\naaa 1\n');
  assert.deepStrictEqual([run(4).score, run(4).total.arrived], [10, 1]);
  assert.strictEqual(run(5).score, 11);
  const short = Sim.simulate(Sim.parse('4 3 3 2 10\n0 1 aaa 1\n1 2 bbb 4\n2 0 zzz 1\n2 aaa bbb\n2 aaa bbb\n'), '1\n1\n1\naaa 1\n');
  assert.deepStrictEqual([short.score, short.total.late], [10, 1]);
});

test('erreurs et tolerances', () => {
  const run = (text) => Sim.simulate(example, text);
  const bad = run(read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(bad), ['sim.elsewhere', 'sim.duration', 'sim.street', 'sim.again', 'sim.junction']);
  assert.deepStrictEqual(bad.issues.map((i) => i.line), [5, 6, 10, 11, 14]);
  assert.deepStrictEqual(bad.schedules.map((l) => l && l.length), [1, 1, null, null]);
  assert.deepStrictEqual(codes(run('')), ['out.end']);
  assert.deepStrictEqual(codes(run('x\n')), ['out.single']);
  assert.deepStrictEqual(codes(run('1\n0\n2\nrue-de-londres 1\n')), ['out.end']);
  assert.deepStrictEqual(codes(run('2\n0\n2\nrue-de-londres 1\n1\n1\nrue-d-athenes 1\n')), ['out.short']);
  assert.deepStrictEqual(codes(run('1\n0\n1\nrue-de-londres\n')), ['out.light']);
  assert.deepStrictEqual(codes(run('1\n0\n0\n')), ['sim.empty']);
  assert.deepStrictEqual(codes(run('1\n1\n2\nrue-d-athenes 1\nrue-d-athenes 1\n')), ['sim.twice']);
  assert.deepStrictEqual(codes(run('1\n0\n1\nrue-de-londres 7\n')), ['sim.duration']);
  assert.deepStrictEqual(codes(run('0\n1\n')), ['out.more']);
  assert.deepStrictEqual(codes(run('5\n')), ['out.toomany', 'out.end']);
  const loose = run(read('exemples/exemple.out').replace('rue-d-athenes 2', 'rue-d-athenes  2').replace(/\n/g, '\r\n') + '\r\n');
  assert.deepStrictEqual([codes(loose), loose.score], [['out.spacing'], 1002]);
  assert.deepStrictEqual(codes(run('1\n\n0\n1\nrue-de-londres 1\n')), ['out.blank']);
});

test('etat au cours du temps', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  const at = (id, time) => { const a = Sim.carAt(example, res.journeys[id], time); return [a.phase, example.streets[a.street].name, a.part]; };
  assert.deepStrictEqual(at(0, 0), ['drive', 'rue-d-amsterdam', 0]);
  assert.deepStrictEqual(at(0, 1), ['queue', 'rue-d-amsterdam', 1]);
  assert.deepStrictEqual(at(0, 3.5), ['drive', 'rue-de-moscou', 0.5]);
  assert.deepStrictEqual(at(0, 6), ['drive', 'rue-de-rome', 0.5]);
  assert.deepStrictEqual(at(1, 4), ['done', 'rue-de-londres', 1]);
  assert.deepStrictEqual([3, 4].map((t) => Sim.progress(res, t)), [{ cars: 0, score: 0 }, { cars: 1, score: 1002 }]);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('2 0 rue', '4 0 rue')), ['in.range', 2]);
  assert.deepStrictEqual(code(text.replace('rue-de-londres 1', 'rue-de-londres')), ['in.fields', 2]);
  assert.deepStrictEqual(code(text.replace('rue-d-amsterdam 1', 'rue-de-londres 1')), ['in.twice', 3]);
  assert.deepStrictEqual(code(text.replace('rue-d-amsterdam 1', 'Rue 1')), ['in.name', 3]);
  assert.deepStrictEqual(code(text.replace('3 rue-d-athenes', '3 rue-de-paris')), ['in.unknown', 8]);
  assert.deepStrictEqual(code(text.replace('3 rue-d-athenes', '3 rue-de-rome')), ['in.path', 8]);
  assert.deepStrictEqual(code(text.replace('3 rue-d-athenes', '4 rue-d-athenes')), ['in.fields', 8]);
  assert.deepStrictEqual(code(text + '1\n'), ['in.extra', 9]);
});

test('instances officielles : lecture, et meme score que le calcul naif', () => {
  const found = official.map((name) => {
    const p = load(name);
    const all = Sim.simulate(p, oneSecond(p, false)), used = Sim.simulate(p, oneSecond(p, true));
    assert.strictEqual(all.score, naive(p, all.schedules), name);
    assert.strictEqual(used.score, naive(p, used.schedules), name);
    assert.ok(used.score <= Sim.ceiling(p) && !used.errorCount && !used.total.blocked, name);
    return [p.D, p.I, p.S, p.V, p.F, all.score, used.score];
  });
  assert.deepStrictEqual(found, [
    [6, 4, 5, 2, 1000, 1001, 1001], [5070, 7073, 9102, 1000, 1000, 4565642, 4566576],
    [1640, 10000, 35030, 1000, 100, 1231878, 1299357], [8071, 8000, 95928, 1000, 1000, 969685, 1573100],
    [676, 500, 998, 1000, 500, 661797, 684769], [1992, 1662, 10000, 1000, 500, 455737, 819083]
  ]);
});

test('plan : chaque carrefour a une place, toujours la meme, et rien n\'est superpose', () => {
  for (const name of ['a_an_example', 'b_by_the_ocean', 'e_etoile']) {
    const p = load(name), plan = Plan.plan(p), places = new Set();
    for (let i = 0; i < p.I; i++) {
      assert.ok(plan.x[i] >= 0 && plan.x[i] <= plan.width && plan.y[i] >= 0 && plan.y[i] <= plan.height, `${name} ${i}`);
      places.add(`${plan.x[i].toFixed(3)} ${plan.y[i].toFixed(3)}`);
    }
    assert.strictEqual(places.size, p.I, name);
    assert.deepStrictEqual(Plan.plan(p), plan);
  }
});
