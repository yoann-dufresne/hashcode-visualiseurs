/*
 * Score d'une solution, sans navigateur.
 * Usage : node outils/score.mjs 2016-qualif-delivery entree.in solution.out
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [topic, input, output] = process.argv.slice(2);
if (!output) {
  console.error('Usage : node outils/score.mjs <sujet> <entree> <solution>');
  process.exit(2);
}
const Sim = createRequire(import.meta.url)(path.join(root, topic, 'sim.js'));
const res = Sim.simulate(Sim.parse(fs.readFileSync(input, 'utf8')), fs.readFileSync(output, 'utf8'));
console.log(`score ${res.score}, ${res.errorCount} erreur(s), ${res.warningCount} avertissement(s)`);
for (const i of res.issues.slice(0, 5)) console.log(i.severity, i.line ?? '', i.code, JSON.stringify(i.args));
process.exitCode = res.errorCount ? 1 : 0;
