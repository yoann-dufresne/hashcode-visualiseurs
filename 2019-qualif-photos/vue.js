/*
 * Vue du sujet Photo slideshow : la transition affichee (deux diapositives et leurs etiquettes en
 * trois parts), la courbe des interets, tableaux et detail.
 */
(function () {
  'use strict';

  var Sim = PhotoSim, t = HC.i18n.t, n = HC.i18n.n;
  var INK = '#1c2330', GRID = '#e3e7ee', MUTED = '#5c6678', BLUE = '#257de0', PALE = '#a9cbf4', ORANGE = '#f47230';
  var MAX_ROWS = 500, FIRST = 24, NEAR = 41;

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  /*
   * Courbe des interets sur un canevas : une barre par transition, ou par groupe quand il y en a plus
   * que de pixels (barre pleine : moyenne ; pale : maximum). options : range() -> [de, a[,
   * factors(), top(), now() (transition affichee, -1 sinon), pick(i), hover(de, a) -> lignes, values.
   */
  function chart(options) {
    var el = document.createElement('div');
    el.className = 'carte';
    var canvas = add(el, 'canvas');
    canvas.setAttribute('role', 'img');
    canvas.dataset.tLabel = options.label;
    canvas.setAttribute('aria-label', t(options.label));
    var bubble = add(el, 'div');
    bubble.className = 'bulle';
    bubble.hidden = true;
    var HEIGHT = 120, LEFT = 34, BOTTOM = 18, TOP = 14;
    var width = 0, base = document.createElement('canvas'), stale = true;

    function span() {
      var r = options.range();
      return { from: r[0], to: r[1], w: (width - LEFT - 6) / Math.max(1, r[1] - r[0]) };
    }

    function y(value) { return HEIGHT - BOTTOM - value / options.top() * (HEIGHT - BOTTOM - TOP); }

    function drawBase(ratio) {
      base.width = canvas.width;
      base.height = canvas.height;
      var ctx = base.getContext('2d'), s = span(), factors = options.factors(), top = options.top();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, HEIGHT);
      ctx.font = '11px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      [0, top].forEach(function (v) {
        ctx.fillStyle = GRID;
        ctx.fillRect(LEFT, y(v), width - LEFT, 1);
        ctx.fillStyle = MUTED;
        ctx.fillText(n(v), LEFT - 5, y(v));
      });
      ctx.textAlign = 'left';
      ctx.fillText(n(s.from + 1), LEFT, HEIGHT - 8);
      ctx.textAlign = 'right';
      ctx.fillText(n(s.to), width - 6, HEIGHT - 8);
      if (s.w >= 1) {
        ctx.textAlign = 'center';
        for (var i = s.from; i < s.to; i++) {
          var x = LEFT + (i - s.from) * s.w;
          // Une transition qui ne rapporte rien reste visible.
          ctx.fillStyle = factors[i] ? BLUE : ORANGE;
          ctx.fillRect(x, factors[i] ? y(factors[i]) : y(0) - 2, Math.max(1, s.w - 1), factors[i] ? y(0) - y(factors[i]) : 2);
          if (options.values && s.w >= 11) {
            ctx.fillStyle = INK;
            ctx.fillText(String(factors[i]), x + s.w / 2, y(factors[i]) - 7);
          }
        }
      } else {
        var count = s.to - s.from, pixels = Math.floor(width - LEFT - 6);
        for (var p = 0; p < pixels; p++) {
          var a = s.from + Math.floor(p * count / pixels), b = s.from + Math.max(Math.floor((p + 1) * count / pixels), 1);
          var sum = 0, max = 0;
          for (var k = a; k < b; k++) { sum += factors[k]; max = Math.max(max, factors[k]); }
          ctx.fillStyle = PALE;
          ctx.fillRect(LEFT + p, y(max), 1, y(0) - y(max));
          ctx.fillStyle = BLUE;
          var mean = sum / Math.max(1, b - a);
          ctx.fillRect(LEFT + p, y(mean), 1, y(0) - y(mean));
        }
      }
      stale = false;
    }

    function paint() {
      if (!width || el.hidden) return;
      var ratio = window.devicePixelRatio || 1;
      var w = Math.round(width * ratio), h = Math.round(HEIGHT * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; stale = true; }
      if (stale) drawBase(ratio);
      var ctx = canvas.getContext('2d'), s = span(), now = options.now();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (now < s.from || now >= s.to) return;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(LEFT + (now - s.from) * s.w, TOP - 4, Math.max(2, s.w - 1), HEIGHT - BOTTOM - TOP + 8);
    }

    function resize() {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      canvas.style.height = HEIGHT + 'px';
      stale = true;
      paint();
    }

    /* Transitions sous le pointeur : [de, a[. */
    function under(e) {
      var box = canvas.getBoundingClientRect(), x = e.clientX - box.left, s = span();
      var from = s.from + Math.floor((x - LEFT) / s.w);
      var to = s.from + Math.max(Math.floor((x - LEFT + 1) / s.w), from - s.from + 1);
      return x < LEFT || from >= s.to ? null : { x: x, y: e.clientY - box.top, from: from, to: Math.min(to, s.to) };
    }

    canvas.addEventListener('pointerup', function (e) {
      var at = under(e);
      if (at) options.pick(at.from);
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
    new ResizeObserver(resize).observe(el);
    HC.i18n.onChange(function () { stale = true; });

    return { el: el, redraw: paint, refresh: function () { stale = true; resize(); paint(); } };
  }

  function view(api) {
    var problem, result, active = false;
    var time = 0, tag = null, shown = '', filled = '', tagCount, popular, histogram, lastPanels = 0;

    var main = document.createElement('div');

    /* Sans solution : les premieres photos. */
    var gallery = add(main, 'section');
    var galleryTitle = add(gallery, 'h2');
    var cards = add(gallery, 'div');
    cards.className = 'slides-first';

    /* Avec solution : la transition, puis les courbes. */
    var show = add(main, 'section');
    var pair = add(show, 'div');
    pair.className = 'slides-pair';
    var parts = add(show, 'div');
    parts.className = 'tag-parts';
    var verdict = add(show, 'p');
    verdict.className = 'transition-verdict';
    var nearTitle = add(show, 'h2');
    nearTitle.dataset.t = 'chart.near';
    var near = chart({
      label: 'chart.near', values: true,
      range: function () {
        var from = Math.max(0, Math.min(time - 1 - (NEAR >> 1), result.duration - NEAR));
        return [from, Math.min(result.duration, from + NEAR)];
      },
      factors: function () { return result.factors; },
      top: function () { return Math.max(1, result.best); },
      now: function () { return time - 1; },
      pick: function (i) { api.goTo(i + 1); },
      hover: hoverChart
    });
    show.appendChild(near.el);
    var allTitle = add(show, 'h2');
    allTitle.dataset.t = 'chart.all';
    var all = chart({
      label: 'chart.all',
      range: function () { return [0, result.duration]; },
      factors: function () { return result.factors; },
      top: function () { return Math.max(1, result.best); },
      now: function () { return time - 1; },
      pick: function (i) { api.goTo(i + 1); },
      hover: hoverChart
    });
    show.appendChild(all.el);
    var help = add(show, 'p');
    help.className = 'muted';
    help.dataset.t = 'chart.help';

    var detail = document.createElement('div');
    var photos = table(['col.photo', 'col.orientation', 'col.count', 'col.tags']);
    var tags = table(['col.tag', 'col.photos']);
    var factors = table(['col.factor', 'col.transitions', 'col.total']);
    var slides = table(['col.slide', 'col.ids', 'col.count', 'col.factor', 'col.cumulated']);

    function tagsOf(p) { return problem.tags.subarray(problem.start[p], problem.start[p + 1]); }
    function orientation(p) { return t(problem.vertical[p] ? 'photo.vertical' : 'photo.horizontal'); }
    function names(list, max) {
      var out = Array.from(list.slice(0, max), function (k) { return problem.names[k]; }).join(', ');
      return out + (list.length > max ? '...' : '');
    }

    function chip(parent, k, kind) {
      var b = add(parent, 'button', problem.names[k]);
      b.type = 'button';
      b.className = 'chip ' + kind + (k === tag ? ' chosen' : '');
      b.addEventListener('click', function () {
        tag = tag === k ? null : k;
        shown = '';
        api.refresh();
      });
    }

    /* Dessin d'une photo : un rectangle couche ou debout, avec son numero. */
    function frame(parent, p) {
      var box = add(parent, 'span');
      box.className = 'photo-frame' + (problem.vertical[p] ? ' upright' : '');
      // Une teinte par numero, pour reconnaitre une photo d'une transition a l'autre.
      box.style.background = 'hsl(' + (p * 137) % 360 + ', 55%, 82%)';
      add(box, 'span', n(p));
    }

    function slideCard(k) {
      var s = result.slides[k], card = document.createElement('div');
      card.className = 'slide';
      add(card, 'strong', t('one.slide', { id: k }));
      var frames = add(card, 'div');
      s.photos.forEach(function (p) { frame(frames, p); });
      add(card, 'span', t('slide.tags', { n: s.tags.length, line: s.line })).className = 'muted';
      return card;
    }

    function part(key, list, kind, low) {
      var box = add(parts, 'div');
      box.className = 'tag-part' + (low ? ' low' : '');
      add(box, 'strong', t(key, { n: list.length }));
      var chips = add(box, 'div');
      list.forEach(function (k) { chip(chips, k, kind); });
    }

    /* La diapositive `time`, a cote de la precedente. */
    function transition() {
      pair.textContent = '';
      parts.textContent = '';
      var k = Math.min(time, result.slides.length - 1);
      if (k < 0) { verdict.textContent = t('slide.none'); return; }
      if (k === 0) {
        pair.appendChild(slideCard(0));
        var first = add(parts, 'div');
        first.className = 'tag-part';
        add(first, 'strong', t('slide.first', { n: result.slides[0].tags.length }));
        var chips = add(first, 'div');
        result.slides[0].tags.forEach(function (x) { chip(chips, x, 'common'); });
        verdict.textContent = t('slide.start');
        return;
      }
      var s = Sim.split(result.slides[k - 1].tags, result.slides[k].tags), x = result.factors[k - 1];
      pair.appendChild(slideCard(k - 1));
      pair.appendChild(slideCard(k));
      part('part.before', s.only, 'before', s.only.length === x);
      part('part.common', s.common, 'common', s.common.length === x);
      part('part.after', s.next, 'after', s.next.length === x);
      verdict.textContent = t('transition.verdict', { common: s.common.length, before: s.only.length, after: s.next.length, x: x });
    }

    function hoverChart(from, to) {
      if (to - from === 1) return [t('one.transition', { id: from + 1 }), t('chart.factor', { x: result.factors[from] })];
      var sum = 0, max = 0;
      for (var i = from; i < to; i++) { sum += result.factors[i]; max = Math.max(max, result.factors[i]); }
      return [t('chart.group', { from: from + 1, to: to }), t('chart.summary', { mean: Math.round(10 * sum / (to - from)) / 10, max: max })];
    }

    function card(p) {
      var el = document.createElement('div');
      el.className = 'slide';
      frame(add(el, 'div'), p);
      add(el, 'span', orientation(p)).className = 'muted';
      var chips = add(el, 'div');
      tagsOf(p).forEach(function (k) { chip(chips, k, 'common'); });
      return el;
    }

    /* --- Detail et tableaux --- */

    function describeTag() {
      add(detail, 'strong', t('one.tag', { name: problem.names[tag] }));
      add(detail, 'p', t('detail.tag', { n: tagCount[tag] }));
      var holders = [], p, i;
      for (p = 0; p < problem.N; p++) {
        for (i = problem.start[p]; i < problem.start[p + 1]; i++) {
          if (problem.tags[i] === tag) { holders.push(p); break; }
        }
      }
      var tab = table(active ? ['col.photo', 'col.orientation', 'col.slide'] : ['col.photo', 'col.orientation', 'col.tags']);
      holders.slice(0, MAX_ROWS).forEach(function (p) {
        var k = active ? result.slideOf[p] : -1;
        var tr = row(tab.body, [n(p), orientation(p), active ? (k < 0 ? '-' : n(k)) : names(tagsOf(p), 8)]);
        if (k >= 0) clickable(tr, function () { api.goTo(k); });
      });
      detail.appendChild(tab.wrap);
    }

    function describeInstance() {
      var vertical = problem.vertical.reduce(function (a, b) { return a + b; }, 0);
      add(detail, 'p', t('detail.instance', { photos: problem.N, h: problem.N - vertical, v: vertical, tags: problem.names.length }));
      add(detail, 'p', t('detail.ceiling', { points: Sim.ceiling(problem) }));
      if (active) {
        add(detail, 'p', t('detail.result', { slides: result.slides.length, photos: result.photos, unused: problem.N - result.photos }));
        if (result.duration) {
          add(detail, 'p', t('detail.zeros', { n: result.zeros[result.duration], total: result.duration, mean: Math.round(100 * result.score / result.duration) / 100 }));
        }
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (tag === null) describeInstance(); else describeTag();
    }

    /* Les diapositives autour de celle affichee. */
    function listSlides() {
      slides.body.textContent = '';
      var from = Math.max(0, Math.min(time - 100, result.slides.length - 200));
      result.slides.slice(from, from + 200).forEach(function (s, i) {
        var k = from + i;
        var tr = row(slides.body, [n(k), s.photos.map(n).join(' + '), n(s.tags.length),
          k ? n(result.factors[k - 1]) : '-', n(result.sums[k])]);
        clickable(tr, function () { api.goTo(k); });
        if (k === time) tr.className = 'selected';
      });
      var current = slides.body.querySelector('.selected');
      if (current) slides.wrap.scrollTop = current.offsetTop - slides.wrap.clientHeight / 2;
    }

    /* Ce qui ne depend que de l'instance. */
    function prepare() {
      tagCount = new Int32Array(problem.names.length);
      for (var i = 0; i < problem.tags.length; i++) tagCount[problem.tags[i]]++;
      popular = Array.from(tagCount.keys()).sort(function (a, b) { return tagCount[b] - tagCount[a] || a - b; }).slice(0, MAX_ROWS);
    }

    function fill() {
      filled = HC.i18n.lang;
      photos.body.textContent = '';
      for (var p = 0; p < Math.min(problem.N, MAX_ROWS); p++) {
        row(photos.body, [n(p), orientation(p), n(tagsOf(p).length), names(tagsOf(p), 8)]);
      }
      tags.body.textContent = '';
      popular.forEach(function (k) {
        clickable(row(tags.body, [problem.names[k], n(tagCount[k])]), function () {
          tag = k;
          shown = '';
          api.refresh();
        });
      });
      cards.textContent = '';
      for (var q = 0; q < Math.min(problem.N, FIRST); q++) cards.appendChild(card(q));
      galleryTitle.textContent = t('gallery.title', { n: Math.min(problem.N, FIRST), total: problem.N });
      if (!active) return;
      histogram = new Float64Array(result.best + 1);
      for (var i = 0; i < result.duration; i++) histogram[result.factors[i]]++;
      factors.body.textContent = '';
      histogram.forEach(function (count, x) { row(factors.body, [n(x), n(count), n(x * count)]); });
    }

    return {
      main: main,
      panels: [
        { title: 'panel.detail', el: detail }, { title: 'panel.slides', el: slides.wrap, solution: true },
        { title: 'panel.factors', el: factors.wrap, solution: true },
        { title: 'panel.tags', el: tags.wrap }, { title: 'panel.photos', el: photos.wrap }
      ],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        tag = null;
        shown = '';
        lastPanels = 0;
        if (changed) prepare();
        gallery.hidden = active;
        show.hidden = !active;
        fill();
        nearTitle.hidden = near.el.hidden = allTitle.hidden = all.el.hidden = help.hidden = !r.duration;
        if (active && r.duration) { near.refresh(); all.refresh(); }
      },

      render: function (now, playing) {
        var k = Math.floor(now), key = [k, tag, HC.i18n.lang].join(' ');
        var clock = performance.now(), moved = k !== time;
        time = k;
        if (filled !== HC.i18n.lang) fill();
        if (active) {
          if (key !== shown) transition();
          if (result.duration) {
            if (moved) near.refresh(); else near.redraw();
            all.redraw();
          }
        } else if (key !== shown) {
          Array.from(cards.querySelectorAll('.chip')).forEach(function (b) {
            b.classList.toggle('chosen', tag !== null && b.textContent === problem.names[tag]);
          });
        }
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        if (playing && clock - lastPanels < 250) return;
        lastPanels = clock;
        shown = key;
        if (active) listSlides();
        describe();
      },

      stats: function (now) {
        if (!active) {
          var vertical = problem.vertical.reduce(function (a, b) { return a + b; }, 0);
          return [{ label: 'stat.photos', value: n(problem.N) }, { label: 'stat.horizontal', value: n(problem.N - vertical) },
            { label: 'stat.vertical', value: n(vertical) }, { label: 'stat.tags', value: n(problem.names.length) }];
        }
        var k = Math.min(now, result.duration);
        return [
          { label: 'stat.slide', value: result.slides.length ? n(k + 1) + ' / ' + n(result.slides.length) : '0' },
          { label: 'stat.factor', value: k ? n(result.factors[k - 1]) : '-' },
          { label: 'stat.zeros', value: n(result.zeros[k]) },
          { label: 'stat.used', value: n(result.photos) + ' / ' + n(problem.N) },
          { label: 'stat.score', value: n(result.sums[k]) }
        ];
      },

      /* La page va ensuite a l'instant du probleme : la diapositive d'avant la ligne fautive. */
      focus: function () {
        tag = null;
        shown = '';
      }
    };
  }

  HC.page({
    id: '2019-qualif-photos',
    statement: { file: 'donnees/hashcode_2019_qualification_round.pdf', size: 150082 },
    instances: [
      { file: 'donnees/c_memorable_moments.txt', size: 47944 },
      { file: 'donnees/a_example.txt', size: 70 },
      { file: 'donnees/b_lovely_landscapes.txt', size: 9039625 },
      { file: 'donnees/d_pet_pictures.txt', size: 3958229 },
      { file: 'donnees/e_shiny_selfies.txt', size: 6416915 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
