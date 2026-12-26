/*
 * Frise sur canevas : des lignes (serveurs, personnes...), le temps de gauche a droite, une barre par
 * activite. Zoom, deplacement, curseur du temps. Seules les barres visibles sont dessinees.
 * HC.frise({
 *   label(row) -> texte de la ligne,
 *   bars(row) -> [{ start, end, color }], triees et sans chevauchement,
 *   hover(row, time, bar) -> lignes de texte ou null (bar : la barre sous le pointeur, ou null),
 *   pick(row, time, bar),            row vaut -1 pour un clic sur l'axe du temps
 *   overlay(ctx, view) })            facultatif : marques dessinees par-dessus
 * Rend { el, setData(rows, end), redraw(), refresh(), cursor(time|null), show(row, start, end) }.
 * view : { x(time), y(row), rowHeight, width, height, left, top }.
 * redraw() apres un changement de selection, refresh() quand les barres ont change.
 */
(function () {
  'use strict';

  var i18n = HC.i18n;
  var AXIS = 22, MAX_ROW = 28, MAX_UNIT = 40, FONT = '11px system-ui, sans-serif';

  /* Premier pas de la forme 1, 2 ou 5 x 10^k d'au moins `min`. */
  function step(min) {
    var p = Math.pow(10, Math.floor(Math.log10(Math.max(min, 1))));
    return [1, 2, 5, 10].map(function (k) { return k * p; }).find(function (s) { return s >= min; });
  }

  /* Indice de la premiere barre qui finit apres `time`. */
  function first(bars, time) {
    var lo = 0, hi = bars.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (bars[mid].end <= time) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  HC.frise = function (options) {
    var el = document.createElement('div');
    el.className = 'carte frise';
    el.innerHTML = '<div class="carte-zoom">' +
      '<button type="button" data-t-title="map.in" data-t-label="map.in">+</button>' +
      '<button type="button" data-t-title="map.out" data-t-label="map.out">-</button>' +
      '<button type="button" data-t="map.fit"></button></div>' +
      '<div class="frise-zone"><canvas data-t-label="frise.label" role="img"></canvas><div class="bulle" hidden></div></div>';
    var zone = el.querySelector('.frise-zone');
    var canvas = zone.querySelector('canvas');
    var bubble = zone.querySelector('.bulle');
    var buttons = el.querySelectorAll('button');
    var base = document.createElement('canvas'), stale = true;

    var rows = 0, end = 1;
    var zoom = 1, t0 = 0, r0 = 0;     // bord gauche (temps) et premiere ligne, fractionnaires
    var width = 0, height = 0, left = 60;
    var sx = 1, sy = 1;               // pixels par unite de temps, pixels par ligne
    var time = null, pointer = null, drag = null, queued = false;

    var view = {
      x: function (t) { return left + (t - t0) * sx; },
      y: function (r) { return AXIS + (r - r0) * sy; },
      rowHeight: 0, width: 0, height: 0, left: 0, top: AXIS
    };

    function plotWidth() { return Math.max(1, width - left - 6); }
    function natural() { return Math.min(rows * 22, Math.min(480, window.innerHeight * 0.65)); }
    function plotHeight() { return Math.max(1, height - AXIS); }
    function fitX() { return plotWidth() / end; }
    function fitY() { return Math.min(MAX_ROW, plotHeight() / Math.max(1, rows)); }
    function maxZoom() { return Math.max(1, MAX_UNIT / fitX(), MAX_ROW / fitY()); }

    function clamp() {
      zoom = Math.max(1, Math.min(zoom, maxZoom()));
      sx = fitX() * zoom;
      sy = Math.min(MAX_ROW, fitY() * zoom);
      t0 = Math.max(0, Math.min(t0, end - plotWidth() / sx));
      r0 = Math.max(0, Math.min(r0, rows - plotHeight() / sy));
      // Au doigt : la page defile tant que la frise entiere est visible.
      canvas.style.touchAction = zoom > 1.001 ? 'none' : 'pan-y';
    }

    function labelsWidth() {
      var ctx = canvas.getContext('2d');
      ctx.font = FONT;
      var widest = 0, every = Math.max(1, Math.floor(rows / 200));
      for (var r = 0; r < rows; r += every) widest = Math.max(widest, ctx.measureText(options.label(r)).width);
      return Math.round(Math.max(28, Math.min(widest + 12, Math.max(60, width * 0.28))));
    }

    function drawBase() {
      var ratio = window.devicePixelRatio || 1;
      base.width = canvas.width;
      base.height = canvas.height;
      var ctx = base.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.font = FONT;
      ctx.textBaseline = 'middle';

      var tick = step(70 / sx), last = t0 + plotWidth() / sx;
      ctx.textAlign = 'center';
      for (var t = Math.ceil(t0 / tick) * tick; t <= last; t += tick) {
        var x = view.x(t);
        ctx.fillStyle = '#e3e7ee';
        ctx.fillRect(x, AXIS - 4, 1, plotHeight() + 4);
        ctx.fillStyle = '#5c6678';
        var words = i18n.n(t), half = ctx.measureText(words).width / 2;
        ctx.fillText(words, Math.max(half, Math.min(width - half, x)), AXIS / 2 - 1);
      }

      var from = Math.floor(r0), to = Math.min(rows, Math.ceil(r0 + plotHeight() / sy));
      var tall = sy >= 4 ? sy - Math.max(1, sy * 0.18) : Math.max(1, sy);
      var every = Math.max(1, Math.ceil(13 / sy));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, AXIS, width, plotHeight());
      ctx.clip();
      for (var r = from; r < to; r++) {
        var y = view.y(r);
        if (sy >= 8 && r % 2) {
          ctx.fillStyle = 'rgba(92, 102, 120, 0.06)';
          ctx.fillRect(left, y, plotWidth(), sy);
        }
        var bars = options.bars(r), drawn = -Infinity, color = '';
        for (var i = first(bars, t0); i < bars.length && bars[i].start < last; i++) {
          var bar = bars[i], a = Math.max(left, view.x(bar.start)), b = Math.min(width, view.x(bar.end));
          var w = Math.max(1, b - a);
          if (a + w <= drawn + 0.5) continue; // deja couvert par la barre precedente
          if (bar.color !== color) ctx.fillStyle = color = bar.color;
          ctx.fillRect(a, y + (sy - tall) / 2, w > 3 ? w - 1 : w, tall);
          drawn = a + w;
        }
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1c2330';
      for (var k = Math.floor(from / every) * every; k < to; k += every) {
        var mid = view.y(k) + sy / 2;
        if (mid > AXIS + 3 && mid < height - 3) ctx.fillText(options.label(k), left - 5, mid, left - 7);
      }
      ctx.restore();
      ctx.fillStyle = '#d8dde6';
      ctx.fillRect(0, AXIS - 1, width, 1);
      ctx.fillRect(left - 1, 0, 1, height);
      stale = false;
    }

    function paint() {
      queued = false;
      if (!width || !rows) return;
      var ratio = window.devicePixelRatio || 1;
      var w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; stale = true; }
      view.rowHeight = sy;
      view.width = width;
      view.height = height;
      view.left = left;
      if (stale) drawBase();
      var ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, 0, width - left, height);
      ctx.clip();
      if (time !== null) { // l'avenir est voile
        var x = Math.max(left, view.x(time));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
        ctx.fillRect(x, AXIS, width - x, height - AXIS);
      }
      if (options.overlay) options.overlay(ctx, view);
      if (time !== null && view.x(time) >= left - 1) {
        ctx.fillStyle = '#1c2330';
        ctx.fillRect(Math.min(width - 2, view.x(time) - 1), 0, 2, height);
      }
      ctx.restore();
      showBubble();
    }

    function redraw() {
      if (!queued) { queued = true; requestAnimationFrame(paint); }
    }

    function refresh() { stale = true; redraw(); }

    function resize() {
      var w = el.clientWidth;
      if (!w || !rows) return;
      var tall = Math.round(Math.max(60, natural())) + AXIS;
      if (w === width && tall === height) return;
      width = w;
      height = tall;
      canvas.style.height = height + 'px';
      left = labelsWidth();
      clamp();
      refresh();
    }

    /* Zoom en gardant sous le pointeur le meme instant et la meme ligne. */
    function scale(factor, px, py) {
      var t = t0 + (px - left) / sx, r = r0 + (py - AXIS) / sy;
      zoom *= factor;
      clamp();
      t0 = t - (px - left) / sx;
      r0 = r - (py - AXIS) / sy;
      clamp();
      refresh();
    }

    function locate(x, y) {
      var t = Math.max(0, Math.min(end, t0 + (x - left) / sx));
      var row = y < AXIS ? -1 : Math.floor(r0 + (y - AXIS) / sy);
      var bar = null;
      if (row >= 0 && row < rows && x >= left) {
        var bars = options.bars(row), slack = 2 / sx, i = first(bars, t - slack);
        // La barre sous le pointeur, sinon la plus proche a deux pixels pres.
        for (; i < bars.length && bars[i].start <= t + slack; i++) {
          bar = bars[i];
          if (bar.end > t) break;
        }
      }
      return { row: row < rows ? row : -1, time: t, bar: bar };
    }

    function showBubble() {
      var lines = null;
      if (pointer && !drag && pointer.y >= AXIS && pointer.x >= 0) {
        var at = locate(pointer.x, pointer.y);
        if (at.row >= 0) lines = options.hover(at.row, at.time, at.bar);
      }
      bubble.hidden = !lines;
      if (!lines) return;
      bubble.textContent = lines.join('\n');
      var l = pointer.x + 14, top = pointer.y + 14;
      if (l + bubble.offsetWidth > width) l = Math.max(0, pointer.x - 14 - bubble.offsetWidth);
      if (top + bubble.offsetHeight > height) top = Math.max(0, pointer.y - 14 - bubble.offsetHeight);
      bubble.style.left = l + 'px';
      bubble.style.top = top + 'px';
    }

    function local(e) {
      var box = canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      var p = local(e);
      drag = { x: p.x, y: p.y, t0: t0, r0: r0, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      pointer = local(e);
      if (drag) {
        var dx = pointer.x - drag.x, dy = pointer.y - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        if (drag.moved) { t0 = drag.t0 - dx / sx; r0 = drag.r0 - dy / sy; clamp(); stale = true; }
      }
      redraw();
    });
    canvas.addEventListener('pointerup', function (e) {
      var d = drag, p = local(e);
      drag = null;
      if (d && !d.moved) {
        var at = locate(p.x, p.y);
        options.pick(at.row, at.time, at.bar);
      }
      if (e.pointerType !== 'mouse') pointer = null;
      redraw();
    });
    canvas.addEventListener('pointercancel', function () { drag = null; pointer = null; redraw(); });
    canvas.addEventListener('pointerleave', function () { if (!drag) { pointer = null; redraw(); } });
    canvas.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return; // sinon la page defile normalement
      e.preventDefault();
      var p = local(e);
      scale(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.006), p.x, p.y);
    }, { passive: false });
    buttons[0].addEventListener('click', function () { scale(2, left + plotWidth() / 2, AXIS + plotHeight() / 2); });
    buttons[1].addEventListener('click', function () { scale(0.5, left + plotWidth() / 2, AXIS + plotHeight() / 2); });
    buttons[2].addEventListener('click', function () { zoom = 1; t0 = r0 = 0; clamp(); refresh(); });
    new ResizeObserver(resize).observe(el);
    window.addEventListener('resize', resize);
    i18n.onChange(function () { width = 0; resize(); });

    return {
      el: el,
      redraw: redraw,
      refresh: refresh,
      setData: function (rowCount, duration) {
        rows = rowCount;
        end = Math.max(1, duration);
        zoom = 1;
        t0 = r0 = 0;
        width = 0;
        el.hidden = !rows;
        resize();
      },
      cursor: function (t) {
        time = t;
        redraw();
      },
      /* Rend visible la ligne `row` entre `start` et `stop` ; agrandit si la barre est trop fine. */
      show: function (row, start, stop) {
        if (!width) return;
        if (start !== undefined) {
          var wide = (stop - start) * sx;
          if (wide < 8) zoom *= 40 / Math.max(wide, 40 / maxZoom());
        }
        if (sy < 6) zoom = Math.max(zoom, 10 / fitY());
        clamp();
        if (row < r0 || row + 1 > r0 + plotHeight() / sy) r0 = row + 0.5 - plotHeight() / sy / 2;
        if (start !== undefined && (start < t0 || stop > t0 + plotWidth() / sx)) {
          t0 = (stop - start) * sx > plotWidth() ? start : (start + stop) / 2 - plotWidth() / sx / 2;
        }
        clamp();
        refresh();
      }
    };
  };
})();
