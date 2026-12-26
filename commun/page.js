/*
 * Cadre commun des visualiseurs : chargement des fichiers, lecture animee, chiffres,
 * liste des problemes, choix de la langue. Chaque sujet fournit sa simulation et sa vue.
 *
 * HC.page({
 *   id,                    identifiant du sujet dans catalogue.js
 *   statement: { file, size },   ou { url } quand l'enonce n'est pas republie (lien externe)
 *   instances: [{ file, size }],   la premiere est affichee d'emblee
 *   demo: { input, output },       fichiers de la demonstration
 *   parse(text) -> problem         leve HC.base.InputError si le fichier est refuse
 *   simulate(problem, text) -> result   text est null sans solution
 *       result : { duration (0 si le sujet n'a pas de temps), score, issues, errorCount, warningCount }
 *   view(api) -> {
 *       main, legend,              elements affiches sous les chiffres
 *       panels: [{ title, el, solution }],   solution : cache tant qu'aucune n'est chargee
 *       load(problem, result, hasSolution),
 *       render(time, playing),     time peut etre fractionnaire pendant la lecture
 *       stats(time) -> [{ label, value, solution }],
 *       focus(issue) }             facultatif : clic sur un probleme
 * })
 * api donne a la vue : { goTo(time), refresh() }.
 *
 * Les fichiers officiels sont lus dans leur copie `<fichier>.js` (outils/copier-donnees.mjs),
 * chargee a la demande : la page marche ainsi sans serveur, ouverte en file://.
 */
(function () {
  'use strict';

  var i18n = HC.i18n, t = i18n.t;
  var RATES = [2, 5, 20, 100, 500, 2000, 10000];

  /* Les vitesses proposees : au-dela de RATES, assez pour passer `total` en deux minutes. */
  function ratesFor(total) {
    var rates = RATES.slice();
    while (total / rates[rates.length - 1] > 120) rates.push(rates[rates.length - 1] * 5);
    return rates;
  }
  HC.donnees = HC.donnees || {}; // rempli par les fichiers `<fichier>.js`

  function sizeText(bytes) {
    var big = bytes >= 1e6;
    var n = bytes / (big ? 1e6 : 1e3);
    return t(big ? 'size.mb' : 'size.kb', { n: big ? Math.round(n * 10) / 10 : Math.max(1, Math.round(n)) });
  }

  function baseName(path) { return path.split('/').pop(); }

  function fetchData(file) {
    if (HC.donnees[file] !== undefined) return Promise.resolve(HC.donnees[file]);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = file + '.js';
      s.onload = function () {
        if (HC.donnees[file] === undefined) reject(new Error(file)); else resolve(HC.donnees[file]);
      };
      s.onerror = function () { reject(new Error(file)); };
      document.head.appendChild(s);
    });
  }

  var SHELL =
    '<header>' +
    '<nav class="top"><a href="../index.html" data-t="nav.all"></a></nav>' +
    '<h1><b></b> <span id="subtitle"></span></h1>' +
    '<div class="loaders">' +
    '<label class="choice"><strong data-t="app.instance"></strong><select id="instance"></select></label>' +
    '<label class="drop" id="drop-problem"><strong data-t="app.input"></strong><span id="name-problem"></span><input type="file" id="file-problem"></label>' +
    '<label class="drop" id="drop-solution"><strong data-t="app.solution"></strong><span id="name-solution"></span><input type="file" id="file-solution"></label>' +
    '<button type="button" id="demo" data-t="app.demo"></button>' +
    '<button type="button" id="remove" data-t="app.remove" hidden></button>' +
    '</div>' +
    '<p class="downloads"><span data-t="app.download"></span> <span id="files"></span> <a href="#guide" data-t="app.guide"></a></p>' +
    '<p id="message" role="alert" hidden></p>' +
    '</header>' +
    '<main id="viewer" hidden>' +
    '<div class="controls" id="controls">' +
    '<button type="button" id="first" data-t-title="time.first" data-t-label="time.first">&#9198;&#xFE0E;</button>' +
    '<button type="button" id="prev" data-t-title="time.prev" data-t-label="time.prev">&#9664;&#xFE0E;</button>' +
    '<button type="button" id="play" data-t-title="time.playpause"></button>' +
    '<button type="button" id="next" data-t-title="time.next" data-t-label="time.next">&#9654;&#xFE0E;</button>' +
    '<button type="button" id="last" data-t-title="time.last" data-t-label="time.last">&#9197;&#xFE0E;</button>' +
    '<input type="range" id="slider" min="0" value="0" data-t-label="time.slider">' +
    '<output id="now"></output>' +
    '<label><span data-t="time.speed"></span> <select id="speed"></select></label>' +
    '</div>' +
    '<dl class="stats" id="stats"></dl>' +
    '<div id="scene"></div>' +
    '<div class="panels" id="panels"><section><h2 data-t="issues.title"></h2><p id="issue-summary"></p><ol id="issues"></ol></section></div>' +
    '</main>';

  HC.page = function (config) {
    var topic = HC.catalogue.find(function (x) { return x.id === config.id; });
    var app = document.getElementById('app');
    app.innerHTML = SHELL;
    var $ = function (id) { return document.getElementById(id); };
    app.querySelector('nav').appendChild(i18n.switcher());
    app.querySelector('h1 b').textContent = topic.titre;

    var state = {
      source: null,        // instance officielle choisie, ou null
      problem: null, problemName: '', solution: null, solutionName: '',
      result: null, time: 0, playing: false, lastFrame: 0,
      message: null, request: 0
    };

    var view = config.view({ goTo: function (time) { stop(); goTo(time); }, refresh: function () { render(); } });
    $('scene').appendChild(view.main);
    if (view.legend) $('scene').appendChild(view.legend);
    var solutionPanels = [];
    (view.panels || []).forEach(function (p) {
      var section = document.createElement('section');
      var h = document.createElement('h2');
      h.dataset.t = p.title;
      section.appendChild(h);
      section.appendChild(p.el);
      if (p.solution) solutionPanels.push(section);
      $('panels').insertBefore(section, $('panels').lastElementChild);
    });

    /* --- Textes qui dependent de la langue --- */

    function showMessage(code, args) {
      state.message = code ? { code: code, args: args } : null;
      $('message').hidden = !code;
      $('message').textContent = code ? t(code, args) : '';
    }

    function link(parent, href, text, download) {
      var a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      if (download) a.setAttribute('download', '');
      parent.appendChild(a);
      parent.appendChild(document.createTextNode(', '));
    }

    function names() {
      document.title = topic.titre + ' - ' + t('app.subtitle', { year: String(topic.annee), round: '@round.' + topic.manche });
      $('subtitle').textContent = t('app.subtitle', { year: String(topic.annee), round: '@round.' + topic.manche });
      var shown = state.problem || !state.problemName ? state.problemName : t('app.refused', { name: state.problemName });
      $('name-problem').textContent = state.source || !shown ? t('app.choose') : shown;
      $('name-solution').textContent = state.solution === null ? t('app.choose') : state.solutionName;
      $('remove').hidden = state.solution === null;

      var select = $('instance');
      select.textContent = '';
      config.instances.forEach(function (i) { select.add(new Option(baseName(i.file), i.file)); });
      select.value = state.source || '';
      if (state.problemName && select.selectedIndex < 0) { // demonstration ou fichier personnel
        var own = new Option(state.source ? t('app.instance.demo', { name: shown }) : t('app.instance.own', { name: shown }), '', true, true);
        own.disabled = true;
        select.add(own);
      }

      var files = $('files');
      files.textContent = '';
      config.instances.forEach(function (i) {
        link(files, i.file, baseName(i.file), true);
        files.lastChild.textContent = ' (' + sizeText(i.size) + '), ';
      });
      var statement = config.statement;
      link(files, statement.url || statement.file,
        statement.url ? t('app.statement.url') : t('app.statement', { size: sizeText(statement.size) }));
      files.lastChild.textContent = '.';

      var speed = $('speed'), chosen = speed.value;
      speed.textContent = '';
      ratesFor(state.result ? state.result.duration : 0).forEach(function (r) { speed.add(new Option(t('time.rate', { n: r }), r)); });
      if (chosen) speed.value = chosen;
      $('play').textContent = t(state.playing ? 'time.pause' : 'time.play');
    }

    function buildIssues() {
      var res = state.result, list = $('issues'), summary;
      list.textContent = '';
      if (state.solution === null) summary = t('issues.nosolution');
      else if (!res.errorCount && !res.warningCount) summary = t('issues.none');
      else {
        summary = t('issues.count', { errors: res.errorCount, warnings: res.warningCount });
        if (res.errorCount) summary += ' ' + t('issues.refused');
        if (res.errorCount + res.warningCount > res.issues.length) summary += ' ' + t('issues.cut', { n: res.issues.length });
      }
      $('issue-summary').textContent = summary;
      if (state.solution === null) return;
      res.issues.forEach(function (issue) {
        var li = document.createElement('li');
        li.className = issue.severity;
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = t(issue.severity === 'error' ? 'issues.error' : 'issues.warning') +
          (issue.line ? ', ' + t('issues.line', { line: issue.line }) : '') + ' - ' + t(issue.code, issue.args);
        b.addEventListener('click', function () {
          stop();
          if (view.focus) view.focus(issue);
          if (issue.time !== undefined) goTo(issue.time); else render();
        });
        li.appendChild(b);
        list.appendChild(li);
      });
    }

    /* --- Chargement --- */

    function reset() {
      stop();
      state.time = 0;
      if (!state.problem) { state.result = null; $('viewer').hidden = true; names(); return; }
      state.result = config.simulate(state.problem, state.solution);
      var has = state.solution !== null, total = state.result.duration;
      $('viewer').hidden = false;
      $('controls').hidden = !has || !total;
      $('slider').max = total;
      solutionPanels.forEach(function (s) { s.hidden = !has; });
      names();
      // Vitesse de depart : la solution entiere en une minute environ.
      $('speed').value = ratesFor(total).reduce(function (best, r) {
        return Math.abs(Math.log(r * 60 / (total || 1))) < Math.abs(Math.log(best * 60 / (total || 1))) ? r : best;
      });
      view.load(state.problem, state.result, has);
      buildIssues();
      render();
    }

    /* Une nouvelle instance retire la solution, faite pour une autre. */
    function setProblem(text, name, source) {
      state.request++;
      state.solution = null;
      state.source = source || null;
      state.problemName = name;
      showMessage(null);
      try {
        state.problem = config.parse(text);
      } catch (e) {
        state.problem = null;
        if (e.code) showMessage(e.code, e.args); else throw e;
      }
      reset();
    }

    function setSolution(text, name) {
      state.solution = text;
      state.solutionName = name;
      reset();
    }

    function official(file, output) {
      var request = ++state.request;
      showMessage('app.loading');
      Promise.all([fetchData(file), output ? fetchData(output) : null]).then(function (texts) {
        if (request !== state.request) return; // un autre choix a ete fait entre-temps
        setProblem(texts[0], baseName(file), file);
        if (output) setSolution(texts[1], baseName(output));
      }, function (e) {
        if (request === state.request) showMessage('app.load.failed', { name: e.message });
      });
    }

    function looksLikeInput(text, name) {
      try { config.parse(text); return true; } catch (e) { return /\.in(\.txt)?$/i.test(name); }
    }

    function readFiles(files, kind) {
      Promise.all(Array.from(files).map(function (f) {
        return f.text().then(function (text) {
          return { text: text, name: f.name, input: kind ? kind === 'problem' : looksLikeInput(text, f.name) };
        });
      })).then(function (loaded) {
        // L'entree d'abord : la solution est rejouee dessus.
        loaded.sort(function (a, b) { return b.input - a.input; });
        loaded.forEach(function (l) { (l.input ? setProblem : setSolution)(l.text, l.name); });
      }, function (e) { showMessage('app.read.failed', { message: e.message }); });
    }

    ['problem', 'solution'].forEach(function (kind) {
      var input = $('file-' + kind), zone = $('drop-' + kind);
      input.addEventListener('change', function () {
        if (input.files.length) readFiles(input.files, kind);
        input.value = ''; // permet de recharger le meme fichier apres modification
      });
      zone.addEventListener('dragover', function () { zone.classList.add('over'); });
      zone.addEventListener('dragleave', function () { zone.classList.remove('over'); });
    });
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      e.preventDefault();
      var zone = e.target.closest ? e.target.closest('.drop') : null, files = e.dataTransfer.files;
      document.querySelectorAll('.drop').forEach(function (z) { z.classList.remove('over'); });
      // Une zone impose le type ; ailleurs, ou avec plusieurs fichiers, on le devine.
      if (files.length) readFiles(files, zone && files.length === 1 ? zone.id.replace('drop-', '') : null);
    });
    $('instance').addEventListener('change', function () { official($('instance').value); });
    $('demo').addEventListener('click', function () { official(config.demo.input, config.demo.output); });
    $('remove').addEventListener('click', function () { state.solution = null; reset(); });

    /* --- Temps --- */

    function render() {
      if (!state.result) return;
      var total = state.result.duration, whole = Math.floor(state.time);
      $('slider').value = whole;
      $('now').textContent = t('time.now', { t: whole, total: total });

      var has = state.solution !== null;
      var stats = view.stats(whole).filter(function (s) { return has || !s.solution; });
      stats.push({ label: 'stat.final', value: has ? i18n.n(state.result.score) : '-' });
      var verdict = !has ? 'none' : state.result.errorCount ? 'invalid' : 'valid';
      stats.push({ label: 'stat.verdict', value: t('verdict.' + verdict), cls: verdict });
      var dl = $('stats');
      while (dl.children.length > stats.length) dl.lastChild.remove();
      stats.forEach(function (s, i) {
        var div = dl.children[i];
        if (!div) {
          div = document.createElement('div');
          div.appendChild(document.createElement('dt'));
          div.appendChild(document.createElement('dd'));
          dl.appendChild(div);
        }
        div.firstChild.textContent = t(s.label);
        div.lastChild.textContent = s.value;
        div.lastChild.className = s.cls || '';
      });
      view.render(state.time, state.playing);
    }

    function goTo(time) {
      if (!state.result) return;
      state.time = Math.max(0, Math.min(state.result.duration, time));
      render();
    }

    function stop() {
      if (!state.playing) return;
      state.playing = false;
      state.time = Math.floor(state.time);
      $('play').textContent = t('time.play');
    }

    function frame(now) {
      if (!state.playing) return;
      // Un onglet reste en arriere-plan ne doit pas faire sauter le temps.
      var elapsed = Math.min(now - state.lastFrame, 250);
      state.lastFrame = now;
      goTo(state.time + elapsed * Number($('speed').value) / 1000);
      if (state.time >= state.result.duration) { stop(); render(); return; }
      requestAnimationFrame(frame);
    }

    function togglePlay() {
      if (state.playing) { stop(); render(); return; }
      if (state.time >= state.result.duration) state.time = 0;
      state.playing = true;
      state.lastFrame = performance.now();
      $('play').textContent = t('time.pause');
      requestAnimationFrame(frame);
    }

    function move(f) { return function () { stop(); goTo(f()); }; }
    var actions = {
      ' ': togglePlay,
      ArrowLeft: move(function () { return state.time - 1; }),
      ArrowRight: move(function () { return state.time + 1; }),
      Home: move(function () { return 0; }),
      End: move(function () { return state.result.duration; })
    };
    $('play').addEventListener('click', togglePlay);
    $('first').addEventListener('click', actions.Home);
    $('prev').addEventListener('click', actions.ArrowLeft);
    $('next').addEventListener('click', actions.ArrowRight);
    $('last').addEventListener('click', actions.End);
    $('slider').addEventListener('input', move(function () { return Number($('slider').value); }));
    document.addEventListener('keydown', function (e) {
      if ($('viewer').hidden || $('controls').hidden || e.ctrlKey || e.altKey || e.metaKey) return;
      // Les champs gardent leurs touches ; les boutons et les liens, seulement l'espace.
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) || (e.key === ' ' && /^(BUTTON|A)$/.test(e.target.tagName))) return;
      if (actions[e.key]) { e.preventDefault(); actions[e.key](); }
    });

    i18n.onChange(function () {
      names();
      if (state.message) showMessage(state.message.code, state.message.args);
      if (state.result) { buildIssues(); render(); }
    });

    i18n.apply();
    names();
    official(config.instances[0].file);
  };
})();
