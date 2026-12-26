# Projet hashcode-visualiseurs

Un visualiseur web par sujet Google Hash Code et une page de résumé, en français et en anglais. Pages statiques pour GitHub Pages : ni serveur, ni compilation.

Les règles communes à tous les projets sont dans `/etc/agents/REGLES.md` ; chaque agent les lit déjà. Ce fichier ne contient que ce qui est propre à ce projet. L'organisation et la marche à suivre pour ajouter un sujet sont dans `README.md`.

## Règles propres à ce projet

- Seulement des visualiseurs : pas de solveur (décision de Yoann, tâche 28).
- Tout texte affiché existe en français et en anglais. `README.md` et `README.en.md` disent la même chose.
- Les pages marchent ouvertes en `file://` : scripts classiques, sans modules ni `fetch`.
- Fichiers de Google dans `donnees/` : jamais modifiés, toujours avec leur `LICENSE` (Apache 2.0). Les exercices pizza ne sont pas dans l'archive de Google : Yoann a décidé (tâche 40) de republier leurs instances, prises dans `pierreavn/google-hashcode-archive` qui n'indique aucune licence, avec `donnees/SOURCE.md` qui le dit ; leurs énoncés restent de simples liens.
- Code en ASCII : écrire les accents normalement, puis `node outils/ascii.mjs <fichiers>`.
- `commun/` sert à tous les sujets : après un changement, relancer tous les tests.

## Publication

GitHub Pages sert `main` à la racine. Les agents ne touchent pas à `main` : une fois les tests réussis, `git push origin HEAD:refs/heads/agents/en-ligne`, et l'orchestrateur fusionne et publie.

## Un visualiseur est fini quand

- la page affiche une instance officielle et propose l'énoncé et toutes les données ;
- elle charge une solution, la montre, calcule le score et signale les erreurs ;
- un test retrouve le score de l'exemple de l'énoncé, ou un score calculé à la main ;
- la plus grosse instance s'ouvre sans bloquer le navigateur ;
- la page et son guide sont dans les deux langues, et le sujet a sa `page` dans `catalogue.js`.

## Tests, sans Node ni Playwright sur la machine

```
docker run --rm -v "$PWD":/app:ro -w /app node:22-alpine node --test
printf 'FROM mcr.microsoft.com/playwright/python:v1.49.0-noble\nRUN pip install -q --break-system-packages playwright==1.49.0\n' | docker build -t hashcode-essai -
docker run --rm -v "$PWD":/app:ro -v /tmp/captures:/captures hashcode-essai python3 /app/tests/navigateur.py /captures
```

## Solutions de référence (hors dépôt)

Delivery : les fichiers `src/busy_day_11.out`, `src/mother_of_all_warehouses_10.out` et `src/redundancy_9.out` de `miraan/google-hash-code-qualification-round` (GitHub) valent 113874, 75871 et 98160 points, comme l'annonce leur auteur. Ses fichiers `*_high_score.out` valent moins. Les solutions de `soliblue/Hashcode-2016-Qualifications` ne terminent aucune commande : le score annoncé là-bas est faux.
