/*
 * Cree la copie `<fichier>.js` de chaque fichier de donnees, lue par les pages (voir commun/page.js).
 * Usage : node outils/copier-donnees.mjs            ecrit les copies
 *         node outils/copier-donnees.mjs --verifier  signale celles qui manquent ou different
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--verifier');
let bad = 0;

for (const topic of fs.readdirSync(root).filter((d) => /^\d{4}-/.test(d))) {
  for (const folder of ['donnees', 'exemples']) {
    const dir = path.join(root, topic, folder);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir).filter((n) => /\.(in|out|txt)$|^[a-z]_example$/.test(n))) {
      const text = fs.readFileSync(path.join(dir, name), 'utf8');
      const copy = `HC.donnees[${JSON.stringify(`${folder}/${name}`)}] = ${JSON.stringify(text)};\n`;
      const target = path.join(dir, `${name}.js`);
      if (!check) fs.writeFileSync(target, copy);
      else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== copy) {
        console.log(`a refaire : ${path.relative(root, target)}`);
        bad++;
      }
    }
  }
}
process.exitCode = bad ? 1 : 0;
