/*
 * Langue de la page (fr ou en) et textes. A charger dans <head>, avant l'affichage.
 * Choix de la langue : ?lang=en dans l'adresse, puis dernier choix, puis navigateur.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else { root.HC = root.HC || {}; root.HC.i18n = factory(root); }
})(typeof self !== 'undefined' ? self : this, function (window) {
  'use strict';

  var LANGS = ['fr', 'en'];
  var dicts = { fr: {}, en: {} };
  var api = { lang: 'fr', langs: LANGS };
  var listeners = [];

  /* Ajoute des textes ; ceux d'un sujet remplacent les textes communs de meme cle. */
  api.add = function (texts) {
    LANGS.forEach(function (l) { Object.assign(dicts[l], texts[l]); });
  };

  api.n = function (value) {
    return value.toLocaleString(api.lang === 'fr' ? 'fr-FR' : 'en-GB');
  };

  /* Les nombres sont mis en forme ; "@cle" est traduit ; le reste est repris tel quel. */
  api.t = function (key, args) {
    var dict = dicts[api.lang];
    var text = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
    return text.replace(/\{(\w+)\}/g, function (all, name) {
      var v = args ? args[name] : undefined;
      if (v === undefined) return all;
      if (typeof v === 'number') return api.n(v);
      v = String(v);
      return v[0] === '@' && dict[v.slice(1)] !== undefined ? dict[v.slice(1)] : v;
    });
  };

  if (!window) return api;

  function stored() {
    try { return window.localStorage.getItem('hc-lang'); } catch (e) { return null; }
  }

  function pick() {
    var asked = new URLSearchParams(window.location.search).get('lang');
    var nav = (window.navigator.language || 'fr').slice(0, 2) === 'fr' ? 'fr' : 'en';
    return [asked, stored(), nav].find(function (l) { return LANGS.indexOf(l) >= 0; });
  }

  /* Attribut data-t : cle du texte ; data-t-title, data-t-label : infobulle, nom accessible. */
  api.apply = function (rootNode) {
    (rootNode || window.document).querySelectorAll('[data-t], [data-t-title], [data-t-label]').forEach(function (el) {
      if (el.dataset.t) el.textContent = api.t(el.dataset.t);
      if (el.dataset.tTitle) el.title = api.t(el.dataset.tTitle);
      if (el.dataset.tLabel) el.setAttribute('aria-label', api.t(el.dataset.tLabel));
    });
  };

  api.set = function (lang) {
    api.lang = lang;
    window.document.documentElement.lang = lang;
    try { window.localStorage.setItem('hc-lang', lang); } catch (e) { /* navigation privee */ }
    var url = new URL(window.location.href);
    if (url.searchParams.has('lang')) {
      url.searchParams.set('lang', lang);
      try { window.history.replaceState(null, '', url); } catch (e) { /* file:// */ }
    }
    api.apply();
    listeners.forEach(function (f) { f(lang); });
  };

  api.onChange = function (f) { listeners.push(f); };

  /* Boutons de choix de la langue. */
  api.switcher = function () {
    var nav = window.document.createElement('div');
    nav.className = 'langs';
    var names = { fr: 'Fran\u00e7ais', en: 'English' };
    var buttons = LANGS.map(function (l) {
      var b = window.document.createElement('button');
      b.type = 'button';
      b.lang = l;
      b.textContent = names[l];
      b.addEventListener('click', function () { api.set(l); });
      nav.appendChild(b);
      return b;
    });
    function mark() {
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.lang === api.lang)); });
    }
    api.onChange(mark);
    mark();
    return nav;
  };

  api.lang = pick();
  window.document.documentElement.lang = api.lang;
  return api;
});
