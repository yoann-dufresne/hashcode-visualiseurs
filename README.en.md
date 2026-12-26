# Hash Code visualizers

*[Version française](README.md)*

**Website: <https://yoann-dufresne.github.io/hashcode-visualiseurs/>**

One solution visualizer per problem of the Google Hash Code contest (2014 to 2022), and a summary page that brings them together. A visualizer shows the official data, replays a solution, computes its score and points out its mistakes. It does not solve the problem.

| Problem | Year | Folder |
|---|---|---|
| Street View Routing (final round) | 2014 | [2014-finale-street-view](2014-finale-street-view) |
| Optimize a Data Center (qualification round) | 2015 | [2015-qualif-data-center](2015-qualif-data-center) |
| Loon (final round) | 2015 | [separate repository](https://github.com/yoann-dufresne/hashcode-loon) (in French) |
| Delivery (qualification round) | 2016 | [2016-qualif-delivery](2016-qualif-delivery) |
| Satellites (final round) | 2016 | [2016-finale-satellites](2016-finale-satellites) |
| Pizza (practice round) | 2017 | [2017-entrainement-pizza](2017-entrainement-pizza) |
| Streaming videos (qualification round) | 2017 | [2017-qualif-videos](2017-qualif-videos) |
| Router placement (final round) | 2017 | [2017-finale-routeurs](2017-finale-routeurs) |
| Self-driving rides (qualification round) | 2018 | [2018-qualif-trajets](2018-qualif-trajets) |
| City Plan (final round) | 2018 | [2018-finale-city-plan](2018-finale-city-plan) |
| Photo slideshow (qualification round) | 2019 | [2019-qualif-photos](2019-qualif-photos) |
| Compiling Google (final round) | 2019 | [2019-finale-compilation](2019-finale-compilation) |
| More pizza (practice round) | 2020 | [2020-entrainement-pizza](2020-entrainement-pizza) |
| Book scanning (qualification round) | 2020 | [2020-qualif-livres](2020-qualif-livres) |
| Assembling smartphones (final round) | 2020 | [2020-finale-smartphones](2020-finale-smartphones) |
| Even more pizza (practice round) | 2021 | [2021-entrainement-pizza](2021-entrainement-pizza) |
| Traffic signaling (qualification round) | 2021 | [2021-qualif-feux](2021-qualif-feux) |
| Software engineering at scale (final round) | 2021 | [2021-finale-ingenierie](2021-finale-ingenierie) |
| One pizza (practice round) | 2022 | [2022-entrainement-pizza](2022-entrainement-pizza) |
| Mentorship and Teamwork (qualification round) | 2022 | [2022-qualif-mentorat](2022-qualif-mentorat) |
| Santa Tracker (final round) | 2022 | [2022-finale-pere-noel](2022-finale-pere-noel) |

## Usage

Open `index.html` in a recent browser: no server, no installation, no build step. The site is in French and English; the button at the top right switches language, and `?lang=en` in the address forces it. The files you drop stay on your computer.

Each problem page explains the problem, the file formats and the rules applied.

Score from the command line (Node 18 or later):

```
node outils/score.mjs 2016-qualif-delivery input.in solution.out
```

## Layout

```
index.html, resume.js   summary page
catalogue.js            list of all problems: titles, descriptions, links
commun/                 code shared by all visualizers
  base.js               strict file reading, list of issues (no DOM)
  i18n.js, textes.js    language choice, shared texts
  page.js               visualizer frame: loading, playback, figures, issues
  ui.js                 tables and legend
  carte.js              map with zoom and pan
  frise.js              timeline: one row per server or person, time along the axis
  barres.js             bar chart
<year>-<round>-<problem>/
  index.html            page and guide, in both languages
  sim.js                parsing and simulation (no DOM)
  vue.js, textes.js     display and texts of the problem
  donnees/              Google's data, unmodified, with their license or source (and the statement, except practice)
  exemples/, tests/
outils/, tests/         shared tools and tests
```

## Adding a problem

1. Create the folder, named after the `id` in `catalogue.js`, following `2016-qualif-delivery`.
2. Add the official files and their license, then run `node outils/copier-donnees.mjs`. This tool creates the `.js` copies, without which the data cannot load when the page is opened without a server.
3. Write `sim.js` (`parse` and `simulate`) and its tests, including the example from the problem statement and its score.
4. Write `vue.js`. What the page expects from a problem is described at the top of `commun/page.js`. A problem that does not unfold over time returns a duration of 0: the playback controls disappear. `commun/ui.js` provides tables and the legend; for a large grid, `HC.carte.image` (described at the top of `commun/carte.js`) avoids drawing cell by cell. For a schedule, `HC.frise` (described at the top of `commun/frise.js`) draws activities over time.
5. Give the problem its `page` in `catalogue.js`.

## Tests

```
node --test
python3 tests/navigateur.py    # needs Playwright for Python
```

## Sources and license

Problem statements and data come from the official archive [google/coding-competitions-archive](https://github.com/google/coding-competitions-archive/tree/main/hashcode), under the Apache 2.0 license, copied into each `donnees/` folder. They are not modified; the `.js` copies have the same content. The license grants no rights to Google's trademarks, and this site is not a Google product.

The four practice problems (pizza) are not part of that archive. Their data sets come, unmodified, from [pierreavn/google-hashcode-archive](https://github.com/pierreavn/google-hashcode-archive), which **states no license** (see `donnees/SOURCE.md` in each folder). Their statements are not reproduced: the pages link to that archive.

## Publishing

GitHub Pages, `main` branch, `/ (root)` folder. Nothing to build.
