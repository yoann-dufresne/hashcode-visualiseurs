'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Sim = require('../sim.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const example = Sim.parse(read('exemples/exemple.in'));
const codes = (res) => res.issues.map((i) => i.code);
const official = { me_at_the_zoo: 'in', videos_worth_spreading: 'in', trending_today: 'in', kittens: 'in.txt' };
const load = (name) => Sim.parse(read(`donnees/${name}.${official[name]}`));

/* Charge d'essai, sans recherche : chaque cache prend les videos les plus demandees par ses voisins. */
function popular(p) {
  const wanted = Array.from({ length: p.C }, () => new Map());
  for (let r = 0; r < p.R; r++) {
    const e = p.endpoint[r];
    for (let l = p.linkStart[e]; l < p.linkStart[e + 1]; l++) {
      const m = wanted[p.linkCache[l]];
      m.set(p.video[r], (m.get(p.video[r]) || 0) + p.count[r]);
    }
  }
  const out = wanted.map((m, c) => {
    const kept = [c];
    let used = 0;
    for (const [v] of [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
      if (used + p.size[v] <= p.X) { used += p.size[v]; kept.push(v); }
    }
    return kept.join(' ');
  });
  return [p.C, ...out].join('\n') + '\n';
}

/* Calcul naif, depuis le texte de la solution : la meilleure latence de chaque demande. */
function naive(p, text) {
  const held = new Map();
  for (const line of text.trim().split('\n').slice(1)) {
    const [c, ...videos] = line.split(' ').map(Number);
    held.set(c, new Set(videos));
  }
  let saved = 0;
  for (let r = 0; r < p.R; r++) {
    const e = p.endpoint[r];
    let best = p.dc[e];
    for (let l = p.linkStart[e]; l < p.linkStart[e + 1]; l++) {
      if (held.get(p.linkCache[l])?.has(p.video[r])) best = Math.min(best, p.linkLatency[l]);
    }
    saved += p.count[r] * (p.dc[e] - best);
  }
  return Math.floor(saved * 1000 / p.total);
}

test('exemple de l\'enonce : 462 500 points', () => {
  const res = Sim.simulate(example, read('exemples/exemple.out'));
  assert.deepStrictEqual([res.score, res.errorCount, res.warningCount, res.duration], [462500, 0, 0, 0]);
  assert.strictEqual(res.saved, 1500 * 700 + 1000 * 800);
  assert.deepStrictEqual([res.used, res.placed, res.served, res.megabytes], [3, 5, 2500, 80 + 80 + 100]);
  // La video 3 vient du cache 1 (300 ms), la video 1 du cache 2 (200 ms).
  assert.deepStrictEqual(res.caches[1].videos, [3, 1]);
  assert.deepStrictEqual([...res.caches[1].served], [1500, 0]);
  assert.deepStrictEqual([...res.caches[2].served], [0, 1000]);
  assert.strictEqual(res.idle, 3);
});

test('sans solution : aucun probleme, aucun cache rempli', () => {
  const res = Sim.simulate(example, null);
  assert.deepStrictEqual([res.score, res.issues.length, res.duration, res.caches], [0, 0, 0, null]);
  // 1500 x 900 + 1000 x 900 sur 4000 demandes : la video 4 est trop grosse, le point d'acces 1 sans cache.
  assert.strictEqual(Sim.ceiling(example), 562500);
});

test('solution invalide : ce qui est fautif est ignore', () => {
  const res = Sim.simulate(example, read('exemples/invalide.out'));
  assert.deepStrictEqual(codes(res), ['out.toomany', 'out.more', 'sim.twice', 'sim.video', 'sim.capacity', 'sim.again', 'sim.cache']);
});

test('lecture de la solution : vide, en-tete, lignes manquantes ou en trop', () => {
  assert.deepStrictEqual(codes(Sim.simulate(example, '')), ['out.empty']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0 2\n')), ['out.header']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n')), ['out.short']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '0\n0 2\n')), ['out.more']);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0\n')), []);
  assert.deepStrictEqual(codes(Sim.simulate(example, '1\n0  2\n\n')), ['out.spacing']);
  assert.strictEqual(Sim.simulate(example, '0\n').errorCount, 0);
});

test('une video qui ne tient pas est ecartee, les suivantes restent', () => {
  const res = Sim.simulate(example, '1\n0 4 2 3\n');
  assert.deepStrictEqual(codes(res), ['sim.capacity']);
  assert.deepStrictEqual(res.issues[0].args, { cache: 0, total: 220, max: 100, count: 2 });
  assert.deepStrictEqual(res.caches[0].videos, [2]);
});

test('instances officielles : lues, et d\'accord avec le calcul demande par demande', () => {
  for (const name of Object.keys(official)) {
    const p = load(name), text = popular(p);
    const res = Sim.simulate(p, text);
    assert.strictEqual(res.errorCount, 0, name);
    assert.ok(res.score > 0 && res.score <= Sim.ceiling(p), name);
    assert.strictEqual(res.score, naive(p, text), name);
  }
});

test('la plus grosse instance se lit et se joue vite', () => {
  const p = load('kittens'), text = popular(p);
  const start = Date.now();
  Sim.simulate(load('kittens'), text);
  assert.ok(Date.now() - start < 8000);
});
