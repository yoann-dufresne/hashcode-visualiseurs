/* Page de resume : une fiche par sujet du catalogue, regroupees par annee. */
(function () {
  'use strict';

  var i18n = HC.i18n, t = i18n.t;
  i18n.add({
    fr: {
      'title': 'Visualiseurs Hash Code', 'sources': 'Sources et licence',
      'progress': '{ready} visualiseurs disponibles sur {total} sujets. Les autres sont \u00e0 venir.',
      'complete': 'Les {total} sujets ont leur visualiseur.',
      'open': 'Ouvrir le visualiseur', 'soon': 'Visualiseur \u00e0 venir',
      'french': 'page en fran\u00e7ais seulement',
      'statement': '\u00e9nonc\u00e9 (PDF en anglais)', 'data': 'donn\u00e9es', 'archive': '\u00e9nonc\u00e9 et donn\u00e9es (archive tierce)'
    },
    en: {
      'title': 'Hash Code visualizers', 'sources': 'Sources and license',
      'progress': '{ready} visualizers available out of {total} problems. The others are coming.',
      'complete': 'All {total} problems have their visualizer.',
      'open': 'Open the visualizer', 'soon': 'Visualizer coming',
      'french': 'page in French only',
      'statement': 'problem statement (PDF)', 'data': 'data sets', 'archive': 'statement and data (third-party archive)'
    }
  });

  var ORDER = ['entrainement', 'qualif', 'finale'];

  function el(parent, tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    parent.appendChild(e);
    return e;
  }

  function link(parent, href, text, cls) {
    el(parent, 'a', cls, text).href = href;
  }

  function card(parent, topic) {
    var box = el(parent, 'article', topic.page ? 'card ready' : 'card');
    box.id = topic.id;
    el(box, 'h3', '', topic.titre);
    el(box, 'div', 'round', t('round.' + topic.manche));
    el(box, 'p', '', topic[i18n.lang]);
    if (!topic.page) el(box, 'p', 'round', t('soon'));
    else {
      link(box, topic.page, t('open'), 'open');
      if (topic.langues.indexOf(i18n.lang) < 0) el(box, 'div', 'round', t('french'));
    }
    var links = el(box, 'div', 'links');
    if (topic.source) link(links, topic.source, t('archive'));
    else {
      link(links, topic.enonce, t('statement'));
      links.appendChild(document.createTextNode(', '));
      link(links, topic.donnees, t('data'));
    }
  }

  function build() {
    document.title = t('title');
    var list = HC.catalogue, root = document.getElementById('topics');
    var ready = list.filter(function (x) { return x.page; }).length;
    document.getElementById('progress').textContent = t(ready < list.length ? 'progress' : 'complete', {
      ready: ready, total: list.length
    });
    root.textContent = '';
    var years = Array.from(new Set(list.map(function (x) { return x.annee; })));
    years.forEach(function (year) {
      var section = el(root, 'section', 'year');
      el(section, 'h2', '', String(year));
      var cards = el(section, 'div', 'cards');
      list.filter(function (x) { return x.annee === year; })
        .sort(function (a, b) { return ORDER.indexOf(a.manche) - ORDER.indexOf(b.manche); })
        .forEach(function (x) { card(cards, x); });
    });
  }

  document.getElementById('top').appendChild(i18n.switcher());
  i18n.apply();
  i18n.onChange(build);
  build();
})();
