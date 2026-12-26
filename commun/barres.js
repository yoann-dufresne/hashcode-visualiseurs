/*
 * Graphique en barres sur canevas : une barre par element, ou par groupe quand il y en a plus que de
 * pixels. HC.barres({ label (cle de texte), count(), value(i), lit(i) (barre coloree, sinon grise),
 * top(), now() (element encadre, -1 sinon), pick(i), hover(de, a) -> lignes })
 * Un groupe montre en gris sa plus grande valeur, en couleur la plus grande de ses barres colorees.
 * Rend { el, refresh() } ; refresh() apres tout changement.
 */
(function () {
  'use strict';

  var HEIGHT = 130, LEFT = 46, BOTTOM = 6, TOP = 10;

  HC.barres = function (options) {
    var el = document.createElement('div');
    el.className = 'carte';
    var canvas = HC.ui.add(el, 'canvas');
    canvas.setAttribute('role', 'img');
    canvas.dataset.tLabel = options.label;
    canvas.setAttribute('aria-label', HC.i18n.t(options.label));
    var bubble = HC.ui.add(el, 'div');
    bubble.className = 'bulle';
    bubble.hidden = true;
    var width = 0;

    function step() { return (width - LEFT - 6) / Math.max(1, options.count()); }

    function paint() {
      width = el.clientWidth;
      if (!width) return;
      var ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(HEIGHT * ratio);
      canvas.style.height = HEIGHT + 'px';
      var ctx = canvas.getContext('2d'), n = options.count(), w = step(), top = Math.max(1, options.top());
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, HEIGHT);
      var y = function (v) { return HEIGHT - BOTTOM - v / top * (HEIGHT - BOTTOM - TOP); };
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5c6678';
      ctx.fillText(HC.i18n.n(top), LEFT - 4, TOP + 2);
      ctx.fillText('0', LEFT - 4, HEIGHT - BOTTOM - 4);
      var group = Math.max(1, Math.ceil(1 / w));
      function bar(x, value, color) {
        if (value <= 0) return;
        ctx.fillStyle = color;
        ctx.fillRect(x, y(value), Math.max(1, w * group - (w > 4 ? 1 : 0)), HEIGHT - BOTTOM - y(value));
      }
      for (var from = 0; from < n; from += group) {
        var all = 0, lit = 0;
        for (var i = from; i < Math.min(n, from + group); i++) {
          var v = options.value(i);
          if (v > all) all = v;
          if (v > lit && options.lit(i)) lit = v;
        }
        bar(LEFT + from * w, all, '#cdd3de');
        bar(LEFT + from * w, lit, '#257de0');
      }
      var now = options.now ? options.now() : -1;
      if (now >= 0 && now < n) {
        ctx.strokeStyle = '#1c2330';
        ctx.lineWidth = 2;
        ctx.strokeRect(LEFT + now * w, TOP - 4, Math.max(2, w - 1), HEIGHT - BOTTOM - TOP + 6);
      }
    }

    /* Elements sous le pointeur : [de, a[. */
    function under(e) {
      var box = canvas.getBoundingClientRect(), x = e.clientX - box.left, w = step(), n = options.count();
      var from = Math.floor((x - LEFT) / w);
      if (x < LEFT || from >= n) return null;
      return { x: x, from: from, to: Math.min(n, Math.max(from + 1, Math.floor((x - LEFT + 1) / w))) };
    }

    canvas.addEventListener('pointerup', function (e) {
      var at = under(e);
      if (at && options.pick) options.pick(at.from);
    });
    canvas.addEventListener('pointermove', function (e) {
      var at = under(e);
      bubble.hidden = !at;
      if (!at) return;
      bubble.textContent = options.hover(at.from, at.to).join('\n');
      bubble.style.left = Math.max(0, Math.min(at.x + 14, width - bubble.offsetWidth)) + 'px';
      bubble.style.top = '4px';
    });
    canvas.addEventListener('pointerleave', function () { bubble.hidden = true; });
    new ResizeObserver(function () { if (el.clientWidth !== width) paint(); }).observe(el);

    return { el: el, refresh: paint };
  };
})();
