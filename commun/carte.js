/*
 * Carte sur canevas, avec zoom et deplacement. Unite du monde : la case ; [0, 0] en haut a gauche.
 * HC.carte({ draw(ctx, view), pick(x, y, view), hover(x, y, view) -> lignes de texte ou null, max })
 * max : facultatif, plus grand nombre de pixels par case au zoom (60).
 * view : { s (pixels par case), x(colonne), y(rangee), width, height, visible() }.
 *
 * Grandes grilles : HC.carte.image(rangees, colonnes) cree une image d'un pixel par case
 * ({ set(indice, couleur), commit() }), affichee par blit(ctx, view) sans dessiner case par case.
 * La couleur est un nombre rendu par HC.carte.rgb('#rrggbb') ; 0 est transparent.
 */
(function () {
  'use strict';

  var i18n = HC.i18n;
  var MAX_CELL = 60;

  HC.carte = function (options) {
    var maxCell = options.max || MAX_CELL;
    var el = document.createElement('div');
    el.className = 'carte';
    el.innerHTML = '<canvas data-t-label="map.label" role="img"></canvas>' +
      '<div class="carte-zoom">' +
      '<button type="button" data-t-title="map.in" data-t-label="map.in">+</button>' +
      '<button type="button" data-t-title="map.out" data-t-label="map.out">-</button>' +
      '<button type="button" data-t="map.fit"></button></div>' +
      '<div class="bulle" hidden></div>';
    var canvas = el.querySelector('canvas');
    var bubble = el.querySelector('.bulle');
    var buttons = el.querySelectorAll('button');
    var world = { w: 1, h: 1 };
    var view = {
      s: 1, ox: 0, oy: 0, width: 0, height: 0,
      x: function (c) { return c * view.s + view.ox; },
      y: function (r) { return r * view.s + view.oy; },
      /* Cases au moins en partie affichees : rangees [r0, r1[, colonnes [c0, c1[. */
      visible: function () {
        return {
          r0: Math.max(0, Math.floor(-view.oy / view.s)), r1: Math.min(world.h, Math.ceil((view.height - view.oy) / view.s)),
          c0: Math.max(0, Math.floor(-view.ox / view.s)), c1: Math.min(world.w, Math.ceil((view.width - view.ox) / view.s))
        };
      }
    };
    var pointer = null; // dernier survol, en pixels
    var drag = null;
    var queued = false;

    function fitScale() { return Math.min(view.width / world.w, view.height / world.h); }

    function clamp() {
      view.s = Math.max(fitScale(), Math.min(view.s, Math.max(maxCell, fitScale())));
      var w = world.w * view.s, h = world.h * view.s;
      // Au doigt : la page defile tant que la carte entiere est visible.
      canvas.style.touchAction = w > view.width + 1 || h > view.height + 1 ? 'none' : 'pan-y';
      view.ox = w <= view.width ? (view.width - w) / 2 : Math.min(0, Math.max(view.width - w, view.ox));
      view.oy = h <= view.height ? (view.height - h) / 2 : Math.min(0, Math.max(view.height - h, view.oy));
    }

    function zoom(factor, px, py) {
      var c = (px - view.ox) / view.s, r = (py - view.oy) / view.s;
      view.s *= factor;
      clamp();
      view.ox = px - c * view.s;
      view.oy = py - r * view.s;
      clamp();
      redraw();
    }

    function fit() { view.s = 0; clamp(); redraw(); }

    function paint() {
      queued = false;
      if (!view.width) return;
      var ratio = window.devicePixelRatio || 1;
      var w = Math.round(view.width * ratio), h = Math.round(view.height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      var ctx = canvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#e9ecf1';
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(view.ox, view.oy, world.w * view.s, world.h * view.s);
      options.draw(ctx, view);
      showBubble();
    }

    function redraw() {
      if (!queued) { queued = true; requestAnimationFrame(paint); }
    }

    /* La hauteur suit la forme de la grille, sans depasser l'ecran. */
    function resize() {
      var width = el.clientWidth;
      if (!width) return;
      var full = view.width && Math.abs(view.s - fitScale()) < 1e-9;
      view.width = width;
      view.height = Math.round(Math.max(240, Math.min(width * world.h / world.w, window.innerHeight * 0.7)));
      canvas.style.height = view.height + 'px';
      if (full) view.s = 0;
      clamp();
      redraw();
    }

    function showBubble() {
      var lines = pointer && !drag ? options.hover((pointer.x - view.ox) / view.s, (pointer.y - view.oy) / view.s, view) : null;
      bubble.hidden = !lines;
      if (!lines) return;
      bubble.textContent = lines.join('\n');
      var left = pointer.x + 14, top = pointer.y + 14;
      if (left + bubble.offsetWidth > view.width) left = Math.max(0, pointer.x - 14 - bubble.offsetWidth);
      if (top + bubble.offsetHeight > view.height) top = Math.max(0, pointer.y - 14 - bubble.offsetHeight);
      bubble.style.left = left + 'px';
      bubble.style.top = top + 'px';
    }

    function local(e) {
      var box = canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      var p = local(e);
      drag = { x: p.x, y: p.y, ox: view.ox, oy: view.oy, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      pointer = local(e);
      if (drag) {
        var dx = pointer.x - drag.x, dy = pointer.y - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        if (drag.moved) { view.ox = drag.ox + dx; view.oy = drag.oy + dy; clamp(); }
      }
      redraw();
    });
    canvas.addEventListener('pointerup', function (e) {
      var d = drag, p = local(e);
      drag = null;
      if (d && !d.moved) options.pick((p.x - view.ox) / view.s, (p.y - view.oy) / view.s, view);
      if (e.pointerType !== 'mouse') pointer = null;
      redraw();
    });
    canvas.addEventListener('pointercancel', function () { drag = null; pointer = null; redraw(); });
    canvas.addEventListener('pointerleave', function () { if (!drag) { pointer = null; redraw(); } });
    canvas.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return; // sinon la page defile normalement
      e.preventDefault();
      var p = local(e);
      zoom(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.004), p.x, p.y);
    }, { passive: false });
    buttons[0].addEventListener('click', function () { zoom(1.6, view.width / 2, view.height / 2); });
    buttons[1].addEventListener('click', function () { zoom(1 / 1.6, view.width / 2, view.height / 2); });
    buttons[2].addEventListener('click', fit);
    new ResizeObserver(resize).observe(el);
    window.addEventListener('resize', resize);
    i18n.onChange(redraw);

    return {
      el: el,
      redraw: redraw,
      setWorld: function (rows, columns) {
        world = { w: columns, h: rows };
        view.s = 0;
        resize();
        fit();
      },
      /* Cadre une partie de la grille ; "Tout voir" revient a la grille entiere. */
      frame: function (r0, c0, r1, c1) {
        view.s = Math.min(view.width / (c1 - c0), view.height / (r1 - r0));
        clamp();
        view.ox = view.width / 2 - (c0 + c1) / 2 * view.s;
        view.oy = view.height / 2 - (r0 + r1) / 2 * view.s;
        clamp();
        redraw();
      },
      /* Amene un point dans la partie visible, sans changer le zoom. */
      show: function (r, c) {
        var x = view.x(c), y = view.y(r), m = 30;
        if (x < m || x > view.width - m) view.ox += view.width / 2 - x;
        if (y < m || y > view.height - m) view.oy += view.height / 2 - y;
        clamp();
        redraw();
      }
    };
  };

  var LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  HC.carte.rgb = function (hex) {
    var v = parseInt(hex.slice(1), 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    return (LITTLE ? (255 << 24 | b << 16 | g << 8 | r) : (r << 24 | g << 16 | b << 8 | 255)) >>> 0;
  };

  HC.carte.image = function (rows, columns) {
    var canvas = document.createElement('canvas');
    canvas.width = columns;
    canvas.height = rows;
    var ctx = canvas.getContext('2d');
    var data = ctx.createImageData(columns, rows);
    var pixels = new Uint32Array(data.data.buffer);
    return {
      set: function (index, color) { pixels[index] = color; },
      commit: function () { ctx.putImageData(data, 0, 0); },
      blit: function (target, view) {
        // Net quand on agrandit ; lisse quand on reduit, pour ne pas perdre les traits d'une case.
        target.imageSmoothingEnabled = view.s < 1;
        target.drawImage(canvas, view.x(0), view.y(0), columns * view.s, rows * view.s);
      }
    };
  };
})();
