'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const names = ['weekend', 'constellation', 'overlap', 'forever_alone'];

/* Les regles de l'enonce, appliquees tour apres tour. */
function* steps(satellite) {
  let { lat, lon, v } = satellite;
  for (let t = 0; ; t++) {
    yield { lat, lon, v };
    if (lat + v > 324000) { lat = 648000 - (lat + v); lon = -648000 + (lon - 15); v = -v; }
    else if (lat + v < -324000) { lat = -648000 - (lat + v); lon = -648000 + (lon - 15); v = -v; }
    else { lat += v; lon -= 15; }
    while (lon < -648000) lon += 1296000;
    while (lon > 647999) lon -= 1296000;
  }
}

function followsTheRules(satellite, turns) {
  const it = steps(satellite);
  for (let t = 0; t < turns; t++) {
    const expected = it.next().value, got = Sim.satelliteAt(satellite, t);
    if (got.lat !== expected.lat || got.lon !== expected.lon || got.v !== expected.v) assert.deepStrictEqual({ t, ...got }, { t, ...expected });
  }
}

test('la position directe suit les regles tour par tour, poles atteints et passes compris', () => {
  for (const lat of [-324000, -323900, 0, 323900, 324000]) {
    for (const v of [100, -100, 500, -500, 324000 / 1000, -117]) followsTheRules({ lat, lon: -647999, v }, 20000);
  }
  // Sur toute la duree d'une instance, pour quelques satellites officiels.
  const p = Sim.parse(read('donnees/forever_alone.in'));
  followsTheRules(p.satellites[0], p.T);
  for (const s of Sim.parse(read('donnees/weekend.in')).satellites.slice(0, 5)) followsTheRules(s, 50000);
});

test('exemple de positions de l\'enonce (la longitude au tour 3600 suit les regles, pas le texte)', () => {
  const s = { lat: 176400, lon: 7200, v: 120 };
  assert.deepStrictEqual(Sim.satelliteAt(s, 1), { lat: 176520, lon: 7185, v: 120 });
  assert.deepStrictEqual(Sim.satelliteAt(s, 3600), { lat: 39600, lon: 601200, v: -120 });
});

test('exemple de l\'enonce : 200 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [200, 0, 0, 3599]);
  assert.deepStrictEqual(res.collections.map((c) => [c.missing, c.done]), [[0, 12], [0, 18], [2, Infinity]]);
  assert.deepStrictEqual(res.satellites.map((l) => l.map((p) => [p.t, p.dlat, p.dlon])), [[[18, 489, 230]], [[12, -442, 267]]]);
});

test('sans solution : aucun probleme, score nul', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length], [0, 0]);
});

// Un satellite immobile en longitude n'existe pas : on vise relativement a sa position au tour t.
const one = (ranges = '0 999', w = 50, d = 500) => Sim.parse(`1000\n1\n0 0 100 ${w} ${d}\n2\n10 1 1\n1000 -100\n${ranges}\n20 2 1\n1000 -100\n2000 -300\n0 999\n`);
const photos = (problem, ...lines) => Sim.simulate(problem, [lines.length, ...lines].join('\n') + '\n');

test('portee, vitesse de la camera, une photo par tour', () => {
  // Au tour 10 le satellite est en [1000, -150] ; au tour 20 en [2000, -300].
  const ok = photos(one(), '1000 -100 10 0', '2000 -300 20 0');
  assert.deepStrictEqual([ok.score, ok.errorCount], [30, 0]);
  assert.deepStrictEqual(codes(photos(one(), '2000 -300 10 0')), ['sim.reach']);
  // Au tour 1, viser a 50 de cote est permis, a 51 non.
  assert.deepStrictEqual(codes(photos(one(), '150 -15 1 0')), ['sim.nowhere']);
  assert.deepStrictEqual(codes(photos(one(), '151 -15 1 0')), ['sim.slew']);
  // La photo refusee ne bouge pas la camera.
  assert.deepStrictEqual(codes(photos(one('0 999', 10), '1500 -150 10 0', '2000 -300 20 0')), ['sim.slew']);
  assert.deepStrictEqual(codes(photos(one(), '2000 -300 20 0', '2000 -300 20 0')), ['sim.same']);
  // Les lignes sont rangees par tour avant d'etre verifiees.
  assert.strictEqual(photos(one(), '2000 -300 20 0', '1000 -100 10 0').score, 30);
});

test('plages de tours : bornes comprises, et une collection a la fois', () => {
  assert.strictEqual(photos(one('10 10'), '1000 -100 10 0').score, 10);
  const out = photos(one('11 999'), '1000 -100 10 0', '2000 -300 20 0');
  assert.deepStrictEqual([out.score, out.errorCount], [20, 0]);
  assert.deepStrictEqual([10, 19, 20].map((t) => Sim.placeState(out, 0, t)), ['partial', 'partial', 'done']);
  const only = photos(one('11 999'), '1000 -100 10 0');
  assert.strictEqual(Sim.placeState(only, 0, 999), 'partial'); // utile a la seconde collection
  assert.strictEqual(Sim.placeState(only, 1, 999), 'pending');
  assert.deepStrictEqual([9, 19, 20].map((t) => Sim.progress(out, t).score), [0, 0, 20]);
});

test('l\'antimeridien : la visee passe par le plus court', () => {
  const p = Sim.parse('100\n1\n0 -647990 100 200 1000\n1\n5 1 1\n100 647990\n0 99\n');
  const res = Sim.simulate(p, '1\n100 647990 1 0\n');
  assert.deepStrictEqual([res.score, res.satellites[0][0].dlon], [5, -5]);
});

test('erreurs de format', () => {
  const go = (text) => codes(Sim.simulate(one(), text));
  assert.deepStrictEqual(go(''), ['out.header']);
  assert.deepStrictEqual(go('1\n1000 -100 10\n'), ['out.count']);
  assert.deepStrictEqual(go('1\n1000 x 10 0\n'), ['out.int']);
  assert.deepStrictEqual(go('1\n1000 -100 1000 0\n'), ['out.range']);
  assert.deepStrictEqual(go('1\n1000 -100 10 1\n'), ['out.range']);
  assert.deepStrictEqual(go('2\n1000 -100 10 0\n'), ['out.total']);
  assert.deepStrictEqual(go('4\n' + '1000 -100 10 0\n'.repeat(4)), ['out.toomany', 'sim.same', 'sim.same', 'sim.same']);
  const loose = Sim.simulate(one(), '1\r\n 1000  -100 10 0\r\n\r\n');
  assert.deepStrictEqual([codes(loose), loose.score], [['out.spacing', 'out.blank'], 10]);
  const missing = Sim.simulate(one(), '1000 -100 10 0\n');
  assert.deepStrictEqual([codes(missing), missing.score], [['out.header'], 10]);
});

test('l\'exemple invalide donne les erreurs attendues', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.range', 'sim.slew', 'sim.reach', 'sim.nowhere']);
  assert.deepStrictEqual([res.errorCount, res.warningCount, res.score], [3, 1, 0]);
});

test('fichier d\'entree refuse', () => {
  const code = (text) => { try { Sim.parse(text); } catch (e) { return [e.code, e.args.line]; } return null; };
  const text = read('exemples/exemple.in');
  assert.deepStrictEqual(code(''), ['in.end', 1]);
  assert.deepStrictEqual(code(text.replace('300 50 500', '30 50 500')), ['in.slow', 3]);
  assert.deepStrictEqual(code(text.replace('175958 8387', '310000 8387')), ['in.range', 7]);
  assert.deepStrictEqual(code(text.replace('0 900', '900 0')), ['in.range', 11]);
  assert.deepStrictEqual(code(text + '1\n'), ['in.extra', 17]);
});

test('les quatre instances officielles se lisent', () => {
  const sizes = names.map((n) => {
    const p = Sim.parse(read(`donnees/${n}.in`));
    return [p.T, p.satellites.length, p.collections.length, p.locations.length, p.entries];
  });
  assert.deepStrictEqual(sizes, [[172800, 40, 1400, 22875, 22877], [259200, 25, 1024, 16803, 16805],
    [604800, 32, 2048, 16580, 34149], [604800, 1, 1024, 1024, 1024]]);
});
