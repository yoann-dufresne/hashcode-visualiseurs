/*
 * Le code du depot est en ASCII. On peut ecrire les accents normalement, puis lancer cet outil :
 * il les remplace par \uXXXX dans les .js et par &#NNN; dans les .html.
 * Usage : node outils/ascii.mjs fichier...
 */
import fs from 'node:fs';

for (const file of process.argv.slice(2)) {
  const html = file.endsWith('.html');
  const text = fs.readFileSync(file, 'utf8');
  const out = html
    ? text.replace(/[^\x00-\x7f]/gu, (c) => `&#${c.codePointAt(0)};`)
    : text.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  if (out !== text) fs.writeFileSync(file, out);
}
