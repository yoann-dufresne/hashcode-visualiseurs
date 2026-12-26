/* Regles communes a tout le depot : textes, catalogue, copies de donnees, ASCII. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const catalogue = require('../catalogue.js');
const common = require('../commun/textes.js');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const local = catalogue.filter((t) => t.page && !/^https:/.test(t.page));
const folders = fs.readdirSync(root).filter((d) => /^\d{4}-/.test(d));
const holes = (s) => (s.match(/\{\w+\}/g) || []).sort();

function files(dir = '') {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const name = path.join(dir, e.name);
    return e.isDirectory() ? (e.name === '.git' ? [] : files(name)) : [name];
  });
}

test('chaque dossier de sujet est au catalogue, et inversement', () => {
  assert.deepStrictEqual(local.map((t) => t.id).sort(), folders.sort());
  for (const t of local) assert.ok(fs.existsSync(path.join(root, t.page)), t.page);
});

test('catalogue : 17 sujets officiels et 4 exercices, decrits dans les deux langues', () => {
  assert.strictEqual(catalogue.filter((t) => t.manche !== 'entrainement').length, 17);
  assert.strictEqual(catalogue.filter((t) => t.manche === 'entrainement').length, 4);
  assert.strictEqual(new Set(catalogue.map((t) => t.id)).size, 21);
  for (const t of catalogue) assert.ok(t.fr && t.en && (t.source || (t.enonce && t.donnees)), t.id);
});

test('textes : memes cles et memes champs en francais et en anglais', () => {
  for (const texts of [common, ...folders.map((f) => require(path.join(root, f, 'textes.js')))]) {
    assert.deepStrictEqual(Object.keys(texts.fr).sort(), Object.keys(texts.en).sort());
    for (const key of Object.keys(texts.fr)) assert.deepStrictEqual(holes(texts.fr[key]), holes(texts.en[key]), key);
  }
});

test('textes : chaque cle citee dans le code existe', () => {
  for (const folder of ['commun', ...folders]) {
    const known = { ...common.fr, ...(folder === 'commun' ? {} : require(path.join(root, folder, 'textes.js')).fr) };
    for (const name of fs.readdirSync(path.join(root, folder)).filter((n) => n.endsWith('.js') && n !== 'textes.js')) {
      const code = read(folder, name);
      const used = [
        ...code.matchAll(/data-t(?:-title|-label)?="([^"]+)"/g),
        ...code.matchAll(/(?:\bt|report|refuse|InputError|fail)\((?:'(?:error|warning)', )?'([a-z]+(?:\.\w+)*)'/g),
        ...code.matchAll(/'@([\w.]+[\w])'/g)
      ].map((m) => m[1]).filter((key) => key !== 'error' && key !== 'warning');
      for (const key of used) assert.ok(key in known, `${folder}/${name} : ${key}`);
    }
  }
});

test('chaque sujet a sa page dans les deux langues, sa licence et son enonce', () => {
  for (const f of folders) {
    const html = read(f, 'index.html');
    assert.strictEqual((html.match(/data-lang="fr"/g) || []).length, (html.match(/data-lang="en"/g) || []).length);
    const data = fs.readdirSync(path.join(root, f, 'donnees'));
    if (catalogue.find((t) => t.id === f).manche === 'entrainement') {
      // Exercices d'entrainement : aucune licence indiquee a la source, l'enonce n'est pas republie.
      assert.match(read(f, 'donnees', 'SOURCE.md'), /pierreavn\/google-hashcode-archive/);
      assert.ok(!data.some((n) => n.endsWith('.pdf') || n === 'LICENSE'), f);
    } else {
      assert.match(read(f, 'donnees', 'LICENSE'), /Apache License/);
      assert.ok(data.some((n) => n.endsWith('.pdf')), f);
    }
    // Les tailles affichees sont celles des fichiers.
    for (const m of read(f, 'vue.js').matchAll(/file: '([^']+)', size: (\d+)/g)) {
      assert.strictEqual(fs.statSync(path.join(root, f, m[1])).size, Number(m[2]), m[1]);
    }
  }
});

test('les copies de donnees sont a jour (outils/copier-donnees.mjs)', () => {
  const res = spawnSync(process.execPath, [path.join(root, 'outils', 'copier-donnees.mjs'), '--verifier'], { encoding: 'utf8' });
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
});

test('le code est en ASCII (outils/ascii.mjs), sans tiret long ailleurs', () => {
  for (const f of files()) {
    if (/\.(js|mjs|html|css|py)$/.test(f)) assert.doesNotMatch(read(f), /[^\x00-\x7f]/, f);
    if (/\.md$/.test(f)) assert.doesNotMatch(read(f), /[\u2013\u2014\u2212]/, f);
  }
});
