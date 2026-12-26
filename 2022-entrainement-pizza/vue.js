/* Vue du sujet One pizza : la pizza, une case par client, les ingredients et le client choisi. */
(function () {
  'use strict';

  var t = HC.i18n.t, n = HC.i18n.n;
  var INK = '#1c2330';
  var PLAIN = '#a9cbf4', STATES = ['#00b894', '#f47230', '#b3261e', '#5b1712'], LIKES = '#257de0', DISLIKES = '#b3261e', FADED = '#e3e7ee';
  var MAX_ROWS = 500, MAX_CHIPS = 200, MIN_COLUMNS = 20;
  var VERDICTS = ['client.state0', 'client.state1', 'client.state2', 'client.state3'];

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function view(api) {
    var problem, result, active = false, columns = 1, image = null;
    var ingredient = null, client = null, likedBy, dislikedBy, popular, dirty = true, shown = '';

    var main = document.createElement('div');
    var top = add(main, 'section');
    var pizzaTitle = add(top, 'h2');
    pizzaTitle.dataset.t = 'pizza.title';
    var pizzaChips = add(top, 'div');
    pizzaChips.className = 'toppings';
    var gridTitle = add(main, 'h2');
    gridTitle.dataset.t = 'grid.title';

    var map = HC.carte({
      draw: draw,
      pick: function (x, y) {
        var c = clientAt(x, y);
        client = c === client ? null : c;
        ingredient = null;
        change();
      },
      hover: function (x, y) {
        var c = clientAt(x, y);
        if (c === null) return null;
        return [t('one.client', { id: c }), t('hover.likes', { list: list(problem.likes[c]) }),
          t('hover.dislikes', { list: list(problem.dislikes[c]) })];
      }
    });
    main.appendChild(map.el);

    var legend = HC.ui.legend([
      { key: 'legend.client', color: PLAIN },
      { key: 'legend.happy', color: STATES[0], solution: true }, { key: 'legend.missing', color: STATES[1], solution: true },
      { key: 'legend.disliked', color: STATES[2], solution: true }, { key: 'legend.both', color: STATES[3], solution: true },
      { key: 'legend.likes', color: LIKES }, { key: 'legend.dislikes', color: DISLIKES }
    ]);

    var detail = document.createElement('div');
    var ingredients = table(['col.ingredient', 'col.likes', 'col.dislikes', 'col.on']);

    function list(ids) {
      return ids.length ? ids.map(function (k) { return problem.names[k]; }).join(', ') : t('client.nothing');
    }

    function clientAt(x, y) {
      var r = Math.floor(y), c = Math.floor(x), i = r * columns + c;
      return !problem || r < 0 || c < 0 || c >= columns || i >= problem.C ? null : i;
    }

    function change() {
      dirty = true;
      api.refresh();
    }

    function chooseIngredient(k) {
      ingredient = ingredient === k ? null : k;
      client = null;
      change();
    }

    function color(c) {
      if (ingredient !== null) {
        return problem.likes[c].indexOf(ingredient) >= 0 ? LIKES : problem.dislikes[c].indexOf(ingredient) >= 0 ? DISLIKES : FADED;
      }
      return active ? STATES[result.state[c]] : PLAIN;
    }

    function paint() {
      var rgb = {};
      for (var c = 0; c < problem.C; c++) {
        var hex = color(c);
        if (rgb[hex] === undefined) rgb[hex] = HC.carte.rgb(hex);
        image.set(c, rgb[hex]);
      }
      image.commit();
    }

    function draw(ctx, v) {
      if (!image) return;
      image.blit(ctx, v);
      var seen = v.visible(), r, c, i;
      if (v.s >= 8) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        for (r = seen.r0; r < seen.r1; r++) {
          for (c = seen.c0; c < seen.c1 && r * columns + c < problem.C; c++) ctx.strokeRect(v.x(c), v.y(r), v.s, v.s);
        }
      }
      if (v.s >= 24) {
        ctx.fillStyle = INK;
        ctx.font = Math.round(v.s * 0.3) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (r = seen.r0; r < seen.r1; r++) {
          for (c = seen.c0; c < seen.c1; c++) {
            i = r * columns + c;
            if (i < problem.C) ctx.fillText(String(i), v.x(c + 0.5), v.y(r + 0.5));
          }
        }
      }
      if (client !== null) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(v.x(client % columns), v.y(Math.floor(client / columns)), v.s, v.s);
      }
    }

    function chip(parent, k, kind) {
      var b = add(parent, 'button', problem.names[k]);
      b.type = 'button';
      b.className = 'chip ' + kind + (k === ingredient ? ' chosen' : '');
      b.addEventListener('click', function () { chooseIngredient(k); });
    }

    function drawPizza() {
      pizzaChips.textContent = '';
      if (!result.chosen.length) add(pizzaChips, 'span', t('pizza.empty')).className = 'muted';
      result.chosen.slice(0, MAX_CHIPS).forEach(function (k) { chip(pizzaChips, k, 'common'); });
      if (result.chosen.length > MAX_CHIPS) add(pizzaChips, 'span', t('more', { n: result.chosen.length - MAX_CHIPS })).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (client !== null) {
        add(detail, 'strong', t('one.client', { id: client }));
        if (active) add(detail, 'p', t(VERDICTS[result.state[client]]));
        [['client.likes', problem.likes[client], 'after'], ['client.dislikes', problem.dislikes[client], 'before']].forEach(function (group) {
          var p = add(detail, 'p', t(group[0]) + ' : ');
          if (!group[1].length) add(p, 'span', t('client.nothing'));
          group[1].forEach(function (k) {
            chip(p, k, !active ? group[2] : result.on[k] ? 'common' : 'after');
          });
        });
        return;
      }
      if (ingredient !== null) {
        add(detail, 'p', t('detail.ingredient', { name: problem.names[ingredient], likes: likedBy[ingredient], dislikes: dislikedBy[ingredient] }));
        return;
      }
      add(detail, 'p', t('detail.instance', { clients: problem.C, ingredients: problem.names.length }));
      add(detail, 'p', t('detail.easy', { n: problem.dislikes.filter(function (d) { return !d.length; }).length }));
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function listIngredients() {
      ingredients.body.textContent = '';
      var shownList = popular;
      if (ingredient !== null && popular.indexOf(ingredient) < 0) shownList = [ingredient].concat(popular);
      shownList.forEach(function (k) {
        var tr = row(ingredients.body, [problem.names[k], n(likedBy[k]), n(dislikedBy[k]), active && result.on[k] ? t('on.yes') : '-']);
        clickable(tr, function () { chooseIngredient(k); });
        if (k === ingredient) tr.className = 'selected';
      });
    }

    function count(lists) {
      var out = new Int32Array(problem.names.length);
      lists.forEach(function (l) { l.forEach(function (k) { out[k]++; }); });
      return out;
    }

    return {
      main: main,
      legend: legend.el,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.ingredients', el: ingredients.wrap }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        ingredient = null;
        client = null;
        dirty = true;
        if (changed) {
          likedBy = count(p.likes);
          dislikedBy = count(p.dislikes);
          popular = Array.from(likedBy.keys()).sort(function (a, b) {
            return likedBy[b] + dislikedBy[b] - likedBy[a] - dislikedBy[a] || a - b;
          }).slice(0, MAX_ROWS);
          columns = Math.max(MIN_COLUMNS, Math.ceil(Math.sqrt(p.C * 1.6)));
          image = HC.carte.image(Math.ceil(p.C / columns), columns);
        }
        top.hidden = !active;
        legend.show(hasSolution);
        if (changed) map.setWorld(Math.ceil(p.C / columns), columns);
      },

      render: function () {
        var key = HC.i18n.lang;
        if (!dirty && key === shown) return;
        dirty = false;
        shown = key;
        paint();
        map.redraw();
        if (active) drawPizza();
        describe();
        listIngredients();
      },

      stats: function () {
        var stats = [{ label: 'stat.clients', value: n(problem.C) }, { label: 'stat.ingredients', value: n(problem.names.length) }];
        if (!active) return stats;
        return [
          { label: 'stat.size', value: n(result.chosen.length) + ' / ' + n(problem.names.length) },
          { label: 'stat.happy', value: n(result.counts[0]) + ' / ' + n(problem.C) },
          { label: 'stat.missing', value: n(result.counts[1]) },
          { label: 'stat.disliked', value: n(result.counts[2]) },
          { label: 'stat.both', value: n(result.counts[3]) }
        ];
      },

      focus: function (issue) {
        if (issue.focus === undefined) return;
        ingredient = issue.focus;
        client = null;
        dirty = true;
      }
    };
  }

  HC.page({
    id: '2022-entrainement-pizza',
    statement: { url: 'https://github.com/pierreavn/google-hashcode-archive/blob/HEAD/archive/2022/practice/hashcode_2022_practice_round.pdf' },
    instances: [
      { file: 'donnees/c_coarse.in.txt', size: 271 },
      { file: 'donnees/a_an_example.in.txt', size: 69 },
      { file: 'donnees/b_basic.in.txt', size: 82 },
      { file: 'donnees/d_difficult.in.txt', size: 478580 },
      { file: 'donnees/e_elaborate.in.txt', size: 425684 }
    ],
    demo: { input: 'donnees/a_an_example.in.txt', output: 'exemples/exemple.out' },
    parse: OneSim.parse,
    simulate: OneSim.simulate,
    view: view
  });
})();
