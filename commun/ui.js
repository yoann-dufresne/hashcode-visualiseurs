/* Petits elements partages par les vues : tableaux, lignes cliquables, textes, legende. */
(function () {
  'use strict';

  var t = function (key, args) { return HC.i18n.t(key, args); };

  HC.ui = {
    /* Tableau a defilement ; columns : cles de texte. Rend { wrap, body }. */
    table: function (columns) {
      var wrap = document.createElement('div');
      wrap.className = 'table';
      var el = document.createElement('table');
      var head = el.createTHead().insertRow();
      columns.forEach(function (key) {
        var th = document.createElement('th');
        th.dataset.t = key;
        th.textContent = t(key);
        head.appendChild(th);
      });
      wrap.appendChild(el);
      return { wrap: wrap, body: el.createTBody() };
    },

    row: function (body, cells) {
      var tr = body.insertRow();
      cells.forEach(function (c) { tr.insertCell().textContent = c; });
      return tr;
    },

    /* Au plus `max` elements, autour de celui d'indice `center`. */
    around: function (list, center, max) {
      var from = Math.max(0, Math.min(center - Math.floor(max / 2), list.length - max));
      return list.slice(from, from + max);
    },

    /* Element qui se clique, a la souris ou au clavier. */
    clickable: function (el, action) {
      el.tabIndex = 0;
      el.addEventListener('click', action);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter') action(); });
    },

    add: function (parent, tag, content) {
      var el = document.createElement(tag);
      if (content !== undefined) el.textContent = content;
      parent.appendChild(el);
      return el;
    },

    /* Pastille de couleur, pour les legendes et les tableaux. */
    swatch: function (color) {
      var el = document.createElement('span');
      el.className = 'swatch';
      el.style.background = color;
      return el;
    },

    /*
     * Legende sous la carte : items = [{ key, color, solution }] ; l'aide de la carte est ajoutee
     * (help : autre cle d'aide, ou null).
     * show(hasSolution) cache les entrees qui n'ont de sens qu'avec une solution.
     */
    legend: function (items, help) {
      var el = document.createElement('ul');
      el.className = 'legend';
      var hidden = [];
      items.forEach(function (item) {
        var li = document.createElement('li');
        li.appendChild(HC.ui.swatch(item.color));
        var label = HC.ui.add(li, 'span', t(item.key));
        label.dataset.t = item.key;
        if (item.solution) hidden.push(li);
        el.appendChild(li);
      });
      if (help !== null) {
        var note = HC.ui.add(el, 'li', t(help || 'map.help'));
        note.className = 'help';
        note.dataset.t = help || 'map.help';
      }
      return { el: el, show: function (has) { hidden.forEach(function (li) { li.hidden = !has; }); } };
    }
  };
})();
