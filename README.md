# Visualiseurs Hash Code

*[English version](README.en.md)*

**Site : <https://yoann-dufresne.github.io/hashcode-visualiseurs/>**

Un visualiseur de solutions par sujet du concours Google Hash Code (2014 à 2022), et une page de résumé qui les réunit. Un visualiseur affiche les données officielles, rejoue une solution, calcule son score et montre ses erreurs. Il ne résout pas le problème.

| Sujet | Année | Dossier |
|---|---|---|
| Street View Routing (finale) | 2014 | [2014-finale-street-view](2014-finale-street-view) |
| Optimize a Data Center (qualification) | 2015 | [2015-qualif-data-center](2015-qualif-data-center) |
| Loon (finale) | 2015 | [dépôt séparé](https://github.com/yoann-dufresne/hashcode-loon) |
| Delivery (qualification) | 2016 | [2016-qualif-delivery](2016-qualif-delivery) |
| Satellites (finale) | 2016 | [2016-finale-satellites](2016-finale-satellites) |
| Pizza (entraînement) | 2017 | [2017-entrainement-pizza](2017-entrainement-pizza) |
| Streaming videos (qualification) | 2017 | [2017-qualif-videos](2017-qualif-videos) |
| Router placement (finale) | 2017 | [2017-finale-routeurs](2017-finale-routeurs) |
| Self-driving rides (qualification) | 2018 | [2018-qualif-trajets](2018-qualif-trajets) |
| City Plan (finale) | 2018 | [2018-finale-city-plan](2018-finale-city-plan) |
| Photo slideshow (qualification) | 2019 | [2019-qualif-photos](2019-qualif-photos) |
| Compiling Google (finale) | 2019 | [2019-finale-compilation](2019-finale-compilation) |
| More pizza (entraînement) | 2020 | [2020-entrainement-pizza](2020-entrainement-pizza) |
| Book scanning (qualification) | 2020 | [2020-qualif-livres](2020-qualif-livres) |
| Assembling smartphones (finale) | 2020 | [2020-finale-smartphones](2020-finale-smartphones) |
| Even more pizza (entraînement) | 2021 | [2021-entrainement-pizza](2021-entrainement-pizza) |
| Traffic signaling (qualification) | 2021 | [2021-qualif-feux](2021-qualif-feux) |
| Software engineering at scale (finale) | 2021 | [2021-finale-ingenierie](2021-finale-ingenierie) |
| One pizza (entraînement) | 2022 | [2022-entrainement-pizza](2022-entrainement-pizza) |
| Mentorship and Teamwork (qualification) | 2022 | [2022-qualif-mentorat](2022-qualif-mentorat) |
| Santa Tracker (finale) | 2022 | [2022-finale-pere-noel](2022-finale-pere-noel) |

## Usage

Ouvrir `index.html` dans un navigateur récent : ni serveur, ni installation, ni compilation. Le site est en français et en anglais ; le bouton en haut à droite change de langue, `?lang=en` dans l'adresse l'impose. Les fichiers déposés restent sur l'ordinateur.

Chaque page de sujet explique le problème, le format des fichiers et les règles appliquées.

Score en ligne de commande (Node 18 ou plus) :

```
node outils/score.mjs 2016-qualif-delivery entree.in solution.out
```

## Organisation

```
index.html, resume.js   page de résumé
catalogue.js            liste de tous les sujets : titres, descriptions, liens
commun/                 code partagé par tous les visualiseurs
  base.js               lecture stricte des fichiers, liste des problèmes (sans DOM)
  i18n.js, textes.js    choix de la langue, textes communs
  page.js               cadre d'un visualiseur : chargement, lecture animée, chiffres, problèmes
  ui.js                 tableaux et légende
  carte.js              carte avec zoom et déplacement
  frise.js              frise : une ligne par serveur ou personne, le temps en abscisse
  barres.js             graphique en barres
<année>-<manche>-<sujet>/
  index.html            page et guide, dans les deux langues
  sim.js                lecture et simulation (sans DOM)
  vue.js, textes.js     affichage et textes du sujet
  donnees/              données de Google, sans modification, avec leur licence ou leur provenance (et l'énoncé, hors entraînement)
  exemples/, tests/
outils/, tests/         outils et tests communs
```

## Ajouter un sujet

1. Créer le dossier, au nom donné par `id` dans `catalogue.js`, sur le modèle de `2016-qualif-delivery`.
2. Y mettre les fichiers officiels et leur licence, puis lancer `node outils/copier-donnees.mjs`. Cet outil crée les copies `.js`, sans lesquelles les données ne se chargent pas quand la page est ouverte sans serveur.
3. Écrire `sim.js` (`parse` et `simulate`) et ses tests, dont l'exemple de l'énoncé et son score.
4. Écrire `vue.js`. Ce que la page attend d'un sujet est décrit en tête de `commun/page.js`. Un sujet sans déroulement dans le temps renvoie une durée de 0 : les commandes de lecture disparaissent. `commun/ui.js` fournit les tableaux et la légende ; pour une grande grille, `HC.carte.image` (en tête de `commun/carte.js`) évite de dessiner case par case. Pour un planning, `HC.frise` (en tête de `commun/frise.js`) dessine les activités dans le temps.
5. Donner au sujet sa `page` dans `catalogue.js`.

## Tests

```
node --test
python3 tests/navigateur.py    # demande Playwright pour Python
```

## Sources et licence

Les énoncés et les données viennent de l'archive officielle [google/coding-competitions-archive](https://github.com/google/coding-competitions-archive/tree/main/hashcode), sous licence Apache 2.0, copiée dans chaque dossier `donnees/`. Ils ne sont pas modifiés ; les copies `.js` ont le même contenu. La licence ne donne aucun droit sur les marques de Google, et ce site n'est pas un produit de Google.

Les quatre exercices d'entraînement (pizza) ne sont pas dans cette archive. Leurs instances viennent, sans modification, de [pierreavn/google-hashcode-archive](https://github.com/pierreavn/google-hashcode-archive), qui **n'indique aucune licence** (voir `donnees/SOURCE.md` dans chaque dossier). Leurs énoncés ne sont pas reproduits : les pages ont un lien vers cette archive.

## Publication

GitHub Pages, branche `main`, dossier `/ (root)`. Rien à compiler.
