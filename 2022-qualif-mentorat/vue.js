/*
 * Vue du sujet Mentorship and Teamwork : frise des personnes, grille des competences, tableaux et detail.
 */
(function () {
  'use strict';

  var Sim = MentorSim, t = HC.i18n.t, n = HC.i18n.n, rgb = HC.carte.rgb;
  var GREEN = '#00b894', ORANGE = '#f47230', LATE = '#e0a100', BLUE = '#257de0', INK = '#1c2330', RED = '#b3261e';
  var WAIT = '#d3d8e2';
  var MAX_ROWS = 500, MAX_PEOPLE = 1500, MAX_PROJECTS = 250;
  var MAX_CELLS = 4e6; // au-dela, la grille des competences n'est pas dessinee

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  /* Teintes d'une couleur, du niveau 1 au plus haut niveau de l'instance. */
  function shades(hex, count) {
    var v = parseInt(hex.slice(1), 16), from = [v >> 16, (v >> 8) & 255, v & 255], out = [0];
    for (var i = 1; i <= count; i++) {
      var k = 0.45 + 0.55 * (count > 1 ? (i - 1) / (count - 1) : 1);
      out.push(rgb('#' + from.map(function (c) { return (256 + Math.round(255 - (255 - c) * k)).toString(16).slice(1); }).join('')));
    }
    return out;
  }

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: project | person, id, skill }
    var lines, lineOf, demand, top;                  // grille : une ligne par competence, une colonne par personne
    var initial, levels, raised, applied = 0;        // niveaux de depart et a l'instant affiche
    var plain, raisedShades, image = null, painted = false;
    var bars = [], byProject = new Map(); // barres par personne ; projet -> rang parmi les realises
    var order = [], listed = -1, lastTables = 0, dirty = false;

    var frise = HC.frise({
      label: function (r) { return problem.people[r].name; },
      bars: function (r) { return bars[r]; },
      hover: hoverBar, pick: pickBar, overlay: overlay
    });
    var map = HC.carte({ draw: draw, pick: pick, hover: hover });

    var main = document.createElement('div');
    var gantt = add(main, 'section');
    add(gantt, 'h2').dataset.t = 'frise.title';
    gantt.appendChild(frise.el);
    gantt.appendChild(HC.ui.legend([
      { key: 'legend.full', color: GREEN }, { key: 'legend.late', color: LATE },
      { key: 'legend.zero', color: ORANGE }, { key: 'legend.wait', color: WAIT }
    ], 'frise.help').el);
    add(main, 'h2').dataset.t = 'skills.title';
    var note = add(main, 'p');
    note.className = 'muted';
    main.appendChild(map.el);
    var legend = HC.ui.legend([
      { key: 'legend.level', color: BLUE }, { key: 'legend.raised', color: GREEN, solution: true }
    ]);
    main.appendChild(legend.el);

    var detail = document.createElement('div');
    var projects = document.createElement('div');
    var wanted = table(['col.project', 'col.days', 'col.score', 'col.before', 'col.roles']);
    var finished = table(['col.project', 'col.start', 'col.end', 'col.before', 'col.points']);
    projects.appendChild(wanted.wrap);
    projects.appendChild(finished.wrap);
    var people = document.createElement('div');
    var talents = table(['col.person', 'col.skills']);
    var workers = table(['col.person', 'col.count', 'col.work', 'col.waited', 'col.gained']);
    people.appendChild(talents.wrap);
    people.appendChild(workers.wrap);

    function person(c) { return problem.people[c].name; }
    function project(id) { return problem.projects[id]; }
    function skill(k) { return problem.skills[k]; }

    function skillList(c, max) {
      var list = Array.from(problem.people[c].skills);
      return list.slice(0, max).map(function (s) { return skill(s[0]) + ' ' + s[1]; }).join(', ') + (list.length > max ? '...' : '');
    }

    /* Niveaux a l'instant `time`, dans la grille. */
    function levelsNow() {
      var until = Math.floor(time), list = raised;
      if (applied && list[applied - 1].time > until) { levels.set(initial); applied = 0; painted = false; }
      while (applied < list.length && list[applied].time <= until) {
        var up = list[applied++], cell = lineOf[up.skill] * problem.C + up.person;
        levels[cell]++;
        if (painted) image.set(cell, colorOf(cell));
        dirty = true;
      }
    }

    function colorOf(cell) {
      var level = Math.min(top, levels[cell]);
      return levels[cell] > initial[cell] ? raisedShades[level] : plain[level];
    }

    /* Seules les cases qui changent sont recoloriees, sauf au premier dessin et au retour en arriere. */
    function paint() {
      levelsNow();
      if (!painted) {
        for (var i = 0; i < levels.length; i++) image.set(i, colorOf(i));
        painted = dirty = true;
      }
      if (dirty) image.commit();
      dirty = false;
    }

    /* --- Frise --- */

    function hoverBar(r, at, bar) {
      if (!bar) return null;
      var x = result.done[bar.index], p = project(x.id);
      if (bar.wait) return [person(r), t('wait.short', { from: bar.start, to: bar.end - 1, name: p.name })];
      return [person(r), t('one.project', { name: p.name }), t('days.short', { from: x.start, to: x.end - 1 }),
        t('points.short', { points: x.points, score: p.score })];
    }

    function pickBar(r, at, bar) {
      if (r < 0) api.goTo(Math.round(at));
      else select(bar && !bar.wait ? { kind: 'project', id: result.done[bar.index].id } : { kind: 'person', id: r });
    }

    function overlay(ctx, v) {
      if (!selected || !active) return;
      var h = v.rowHeight;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      if (selected.kind === 'person') {
        ctx.strokeRect(v.left, v.y(selected.id), v.width - v.left - 1, Math.max(3, h));
        return;
      }
      var p = project(selected.id), i = byProject.get(selected.id);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = RED;
      ctx.beginPath();
      ctx.moveTo(v.x(p.before), v.top);
      ctx.lineTo(v.x(p.before), v.height);
      ctx.stroke();
      ctx.restore();
      if (i === undefined) return;
      var x = result.done[i];
      x.members.forEach(function (c) {
        ctx.strokeRect(v.x(x.start) - 1, v.y(c), Math.max(3, v.x(x.end) - v.x(x.start) + 1), Math.max(3, h));
      });
    }

    /* --- Grille des competences --- */

    function outline(ctx, v, c, k) {
      var size = Math.max(v.s, 6), x = v.x(c + 0.5) - size / 2, y = v.y(lineOf[k] + 0.5) - size / 2;
      ctx.strokeRect(x, y, size, size);
    }

    function draw(ctx, v) {
      if (!problem || !image) return;
      paint();
      image.blit(ctx, v);
      var seen = v.visible();
      if (v.s >= 8) { // separation des cases
        ctx.fillStyle = '#e3e7ee';
        for (var a = seen.c0; a <= seen.c1; a++) ctx.fillRect(v.x(a), v.y(seen.r0), 1, v.y(seen.r1) - v.y(seen.r0));
        for (var b = seen.r0; b <= seen.r1; b++) ctx.fillRect(v.x(seen.c0), v.y(b), v.x(seen.c1) - v.x(seen.c0), 1);
      }
      if (v.s >= 22) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var r = seen.r0; r < seen.r1; r++) {
          for (var col = seen.c0; col < seen.c1; col++) {
            var level = levels[r * problem.C + col];
            if (!level) continue;
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 3;
            ctx.strokeText(String(level), v.x(col + 0.5), v.y(r + 0.5));
            ctx.fillStyle = INK;
            ctx.fillText(String(level), v.x(col + 0.5), v.y(r + 0.5));
            if (v.s >= 56) {
              var words = person(col) + ', ' + skill(lines[r]);
              ctx.strokeText(words, v.x(col + 0.5), v.y(r) + 9, v.s - 4);
              ctx.fillText(words, v.x(col + 0.5), v.y(r) + 9, v.s - 4);
            }
          }
        }
      }
      if (!selected) return;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      if (selected.kind === 'person') {
        ctx.strokeRect(v.x(selected.id), v.y(0), Math.max(3, v.s), problem.skills.length * v.s);
        if (selected.skill !== undefined) outline(ctx, v, selected.id, selected.skill);
        return;
      }
      var i = byProject.get(selected.id);
      if (i !== undefined) result.done[i].members.forEach(function (c, role) { outline(ctx, v, c, project(selected.id).roles[role].skill); });
    }

    function at(x, y) {
      var c = Math.floor(x), r = Math.floor(y);
      return problem && c >= 0 && c < problem.C && r >= 0 && r < problem.skills.length ? { c: c, k: lines[r] } : null;
    }

    function hover(x, y) {
      var cell = at(x, y);
      if (!cell) return null;
      levelsNow();
      var i = lineOf[cell.k] * problem.C + cell.c;
      return [person(cell.c), t('cell.short', { skill: skill(cell.k), level: levels[i], start: initial[i] }),
        t('cell.demand', { n: demand[cell.k] })];
    }

    function pick(x, y) {
      var cell = at(x, y);
      select(cell ? { kind: 'person', id: cell.c, skill: cell.k } : null);
    }

    /* --- Selection --- */

    function select(s, reveal) {
      selected = s;
      if (reveal) show();
      api.refresh();
    }

    function show() {
      if (selected.kind === 'person') {
        if (image) map.show(selected.skill === undefined ? 0.5 : lineOf[selected.skill] + 0.5, selected.id + 0.5);
        if (active) frise.show(selected.id);
        return;
      }
      var i = byProject.get(selected.id);
      if (i === undefined) return;
      var x = result.done[i];
      frise.show(x.members[0], x.start, x.end);
      if (image) map.show(lineOf[project(selected.id).roles[0].skill] + 0.5, x.members[0] + 0.5);
    }

    /* --- Detail --- */

    function button(parent, label, s) {
      var b = add(parent, 'button', label);
      b.type = 'button';
      b.addEventListener('click', function () { select(s, true); });
      parent.appendChild(document.createTextNode(' '));
    }

    function describeProject(id) {
      var p = project(id), i = byProject.get(id), x = i === undefined ? null : result.done[i];
      add(detail, 'p', t('detail.project', { days: p.days, score: p.score, before: p.before }));
      if (x) {
        add(detail, 'p', t(x.points < p.score ? 'detail.donelate' : 'detail.donefull',
          { from: x.start, to: x.end - 1, points: x.points, late: x.end - p.before })).className = x.points ? '' : 'invalid';
      } else if (active) add(detail, 'p', t('detail.unlisted'));
      var tab = table(x ? ['col.skill', 'col.person', 'col.has', 'col.how'] : ['col.skill', 'col.need']);
      p.roles.forEach(function (role, r) {
        if (!x) return row(tab.body, [skill(role.skill), role.level]);
        var mentor = x.mentors[r];
        var how = [mentor >= 0 ? t('how.mentored', { name: person(mentor) }) : '', x.ups[r] ? t('how.up', { level: x.levels[r] + 1 }) : ''];
        var tr = row(tab.body, [skill(role.skill), person(x.members[r]), x.levels[r] + ' / ' + role.level, how.filter(Boolean).join(', ') || '-']);
        clickable(tr, function () { select({ kind: 'person', id: x.members[r], skill: role.skill }, true); });
      });
      detail.appendChild(tab.wrap);
    }

    function describePerson(c) {
      levelsNow();
      var C = problem.C, known = [];
      if (image) {
        lines.forEach(function (k, r) { if (levels[r * C + c]) known.push([k, initial[r * C + c], levels[r * C + c]]); });
      } else problem.people[c].skills.forEach(function (level, k) { known.push([k, level, level]); });
      var tab = table(active ? ['col.skill', 'col.initial', 'col.level.now'] : ['col.skill', 'col.level']);
      known.forEach(function (s) {
        var tr = row(tab.body, active ? [skill(s[0]), s[1], s[2]] : [skill(s[0]), s[1]]);
        if (s[0] === selected.skill) tr.className = 'selected';
      });
      detail.appendChild(tab.wrap);
      if (!active) return;
      add(detail, 'p', t('detail.person', { projects: result.timelines[c].length, work: result.work[c], wait: result.wait[c] }));
      var list = table(['col.project', 'col.start', 'col.end', 'col.points']);
      result.timelines[c].slice(0, MAX_ROWS).forEach(function (i) {
        var x = result.done[i];
        var tr = row(list.body, [project(x.id).name, n(x.start), n(x.end - 1), n(x.points)]);
        tr.className = x.start > time ? 'done' : '';
        clickable(tr, function () { select({ kind: 'project', id: x.id }, true); });
      });
      detail.appendChild(list.wrap);
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { people: problem.C, projects: problem.P, skills: problem.skills.length }));
      add(detail, 'p', t('detail.ceiling', { points: Sim.ceiling(problem) }));
      if (active) {
        add(detail, 'p', t('detail.result', { done: result.done.length, projects: problem.P, late: result.late }));
        add(detail, 'p', t('detail.learning', { mentored: result.mentored, raised: result.raised.length }));
        var work = 0, wait = 0;
        for (var c = 0; c < problem.C; c++) { work += result.work[c]; wait += result.wait[c]; }
        add(detail, 'p', t('detail.share', { work: work, wait: wait }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      add(detail, 'strong', selected.kind === 'person' ? person(selected.id) : t('one.project', { name: project(selected.id).name }));
      (selected.kind === 'person' ? describePerson : describeProject)(selected.id);
    }

    /* --- Tableaux --- */

    /* Les projets realises autour de l'instant affiche ; reconstruit quand la fenetre change. */
    function listProjects() {
      var next = result.ends.count(time);
      var from = Math.max(0, Math.min(next - (MAX_PROJECTS >> 1), order.length - MAX_PROJECTS));
      if (listed === from) return;
      listed = from;
      finished.body.textContent = '';
      order.slice(from, from + MAX_PROJECTS).forEach(function (i) {
        var x = result.done[i], p = project(x.id);
        var tr = row(finished.body, [p.name, n(x.start), n(x.end - 1), n(p.before), n(x.points)]);
        tr.dataset.index = i;
        clickable(tr, function () { select({ kind: 'project', id: x.id }, true); });
      });
    }

    function updateTables() {
      var chosen = selected && selected.kind === 'project' ? selected.id : -1;
      if (active) {
        listProjects();
        Array.from(finished.body.rows).forEach(function (tr) {
          var x = result.done[Number(tr.dataset.index)];
          tr.className = x.id === chosen ? 'selected' : x.end <= time ? (x.points ? 'done' : 'failed') : '';
        });
      } else Array.from(wanted.body.rows).forEach(function (tr, i) { tr.className = i === chosen ? 'selected' : ''; });
      var body = active ? workers.body : talents.body;
      Array.from(body.rows).forEach(function (tr, c) {
        tr.className = selected && selected.kind === 'person' && selected.id === c ? 'selected' : '';
      });
    }

    /* Ce qui ne depend que de l'instance : colonnes de la grille, demande, niveaux de depart. */
    function prepare() {
      var K = problem.skills.length;
      lines = problem.skills.map(function (_, k) { return k; }).sort(function (a, b) {
        return skill(a).localeCompare(skill(b), undefined, { numeric: true });
      });
      lineOf = new Int32Array(K);
      lines.forEach(function (k, r) { lineOf[k] = r; });
      demand = new Int32Array(K);
      top = 1;
      problem.projects.forEach(function (p) {
        p.roles.forEach(function (r) { demand[r.skill]++; top = Math.max(top, r.level); });
      });
      image = null;
      if (problem.C * K <= MAX_CELLS) {
        initial = new Uint16Array(problem.C * K);
        problem.people.forEach(function (p, c) {
          p.skills.forEach(function (level, k) { initial[lineOf[k] * problem.C + c] = level; top = Math.max(top, level); });
        });
        levels = initial.slice();
        image = HC.carte.image(K, problem.C);
      } else initial = levels = new Uint16Array(0);
      plain = shades(BLUE, top);
      raisedShades = shades(GREEN, top);
      wanted.body.textContent = '';
      problem.projects.slice(0, MAX_ROWS).forEach(function (p, id) {
        clickable(row(wanted.body, [p.name, n(p.days), n(p.score), n(p.before), n(p.roles.length)]), function () {
          select({ kind: 'project', id: id }, true);
        });
      });
      talents.body.textContent = '';
      problem.people.slice(0, MAX_PEOPLE).forEach(function (p, c) {
        clickable(row(talents.body, [p.name, skillList(c, 6)]), function () { select({ kind: 'person', id: c }, true); });
      });
    }

    return {
      main: main,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.projects', el: projects }, { title: 'panel.people', el: people }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        listed = -1;
        if (changed) prepare(); else if (image) levels.set(initial);
        applied = 0;
        painted = false;
        // Sans image de la grille, aucun niveau n'est a suivre.
        raised = image ? r.raised : [];
        legend.show(active);
        note.textContent = t(image ? 'skills.help' : 'skills.big');

        byProject = new Map(r.done.map(function (x, i) { return [x.id, i]; }));
        var free = new Int32Array(p.C);
        bars = p.people.map(function () { return []; });
        r.done.forEach(function (x, i) {
          var color = x.points === p.projects[x.id].score ? GREEN : x.points ? LATE : ORANGE;
          x.members.forEach(function (c) {
            if (x.start > free[c]) bars[c].push({ start: free[c], end: x.start, color: WAIT, index: i, wait: true });
            bars[c].push({ start: x.start, end: x.end, color: color, index: i });
            free[c] = x.end;
          });
        });

        order = r.done.map(function (_, i) { return i; }).sort(function (a, b) { return r.done[a].end - r.done[b].end || a - b; });
        wanted.wrap.hidden = talents.wrap.hidden = active;
        finished.wrap.hidden = workers.wrap.hidden = !active;
        finished.body.textContent = '';
        workers.body.textContent = '';
        if (active) {
          var gained = new Int32Array(p.C);
          r.raised.forEach(function (u) { gained[u.person]++; });
          p.people.slice(0, MAX_PEOPLE).forEach(function (x, c) {
            clickable(row(workers.body, [x.name, n(r.timelines[c].length), n(r.work[c]), n(r.wait[c]), n(gained[c])]), function () {
              select({ kind: 'person', id: c }, true);
            });
          });
        }

        gantt.hidden = !active || !r.done.length;
        frise.setData(gantt.hidden ? 0 : p.C, r.duration);
        map.el.hidden = !image;
        if (changed) { if (image) map.setWorld(p.skills.length, p.C); } else map.redraw();
      },

      render: function (now, playing) {
        time = Math.floor(now);
        note.textContent = t(image ? 'skills.help' : 'skills.big');
        map.redraw();
        if (active) frise.cursor(now);
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateTables();
        describe();
      },

      stats: function (now) {
        if (!active) {
          return [{ label: 'stat.people', value: n(problem.C) }, { label: 'stat.projects', value: n(problem.P) },
            { label: 'stat.skills', value: n(problem.skills.length) }];
        }
        var p = Sim.progress(result, now);
        return [
          { label: 'stat.done', value: n(p.finished) + ' / ' + n(result.done.length) },
          { label: 'stat.running', value: n(p.running) },
          { label: 'stat.busy', value: n(p.busy) + ' / ' + n(problem.C) },
          { label: 'stat.raised', value: n(p.raised) },
          { label: 'stat.score', value: n(p.score) }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        show();
      }
    };
  }

  HC.page({
    id: '2022-qualif-mentorat',
    statement: { file: 'donnees/hashcode_2022_qualification_round.pdf', size: 662954 },
    instances: [
      { file: 'donnees/b_better_start_small.in.txt', size: 11911 },
      { file: 'donnees/a_an_example.in.txt', size: 143 },
      { file: 'donnees/c_collaboration.in.txt', size: 664693 },
      { file: 'donnees/d_dense_schedule.in.txt', size: 216744 },
      { file: 'donnees/e_exceptional_skills.in.txt', size: 772039 },
      { file: 'donnees/f_find_great_mentors.in.txt', size: 3772287 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
