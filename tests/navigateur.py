"""Essai dans un vrai navigateur (voir AGENTS.md).
Usage : python3 tests/navigateur.py [dossier des captures [page...]]
Une page est index.html ou un dossier de sujet ; sans page, tout est essaye. Des pages differentes
peuvent etre essayees en meme temps, par des commandes separees.

Ouvre la page de resume et chaque visualiseur en file://, dans les deux langues, en large et en etroit :
aucune erreur, aucun texte non traduit, aucun debordement. Puis essaie chaque sujet a la main.
"""
import bisect
import pathlib
import random
import re
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
TOPICS = sorted(p.parent.name for p in ROOT.glob('[0-9]*/index.html'))
failures = []


def check(ok, what):
    print('ok   ' if ok else 'ECHEC', what)
    if not ok:
        failures.append(what)


def valid(text):
    """Verdict "valide" : en mot entier, "invalide" le contient."""
    return re.search(r'\bvalide\b', text) is not None


def url(path, lang):
    return f'file://{ROOT}/{path}?lang={lang}'


def shot(page, name):
    if SHOTS:
        page.screenshot(path=str(SHOTS / f'{name}.png'), full_page=True)


def ready(page):
    page.wait_for_function("document.querySelector('#viewer') && !document.querySelector('#viewer').hidden"
                           " && document.querySelector('#message').hidden")


def visit(browser, path, lang, width):
    page = browser.new_page(viewport={'width': width, 'height': 900})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.goto(url(path, lang))
    if path != 'index.html':
        ready(page)
        if page.locator('#demo').count():
            page.click('#demo')
            page.wait_for_function("!document.querySelector('#remove').hidden")
    page.wait_for_timeout(200)
    text = page.inner_text('body')
    # Une cle de texte oubliee s'affiche telle quelle, un champ oublie garde ses accolades.
    raw = re.findall(r'(?<![\w./])(?:app|time|stat|issues|map|sim|out|panel|col|legend|state|detail|cell|hover|what|rows|project|pool|type|ride|vehicle|car|street|junction|sat|photo|collection|place|arm|task|move|one|gift|sleigh|base|detail|weight|kg|junction|light|strips|second|file|server|target|step|frise|graph|lib|book|books|signup|signups|scan|points|days|status|skill|skills|cell|how|person|people|projects|caches|links|link|frise|video|slide|tag|part|chart|transition|gallery|binaries|binary|feature|engineer|service|task|days|state)\.[a-z]\w*|\{\w+\}', text)
    wide = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check(not errors and not raw and wide <= 0 and page.evaluate('document.documentElement.lang') == lang,
          f'{path} {lang} {width}px {errors} {raw} debordement={wide}')
    shot(page, f"{path.split('/')[0].replace('.html', '')}-{lang}-{width}")
    page.close()


def delivery(browser):
    page = browser.new_page(viewport={'width': 1200, 'height': 900})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    folder = ROOT / '2016-qualif-delivery'
    page.goto(url('2016-qualif-delivery/index.html', 'fr'))
    ready(page)

    def stats():
        return page.inner_text('#stats')

    check('sans solution' in stats() and page.locator('#controls').is_hidden(), 'instance seule : pas de solution')
    page.click('#demo')
    page.wait_for_function("document.querySelector('#stats').innerText.includes('194')")
    check(valid(stats()), 'demonstration : 194 points, valide')
    page.keyboard.press('End')
    check('3 / 3' in stats(), 'touche Fin : 3 commandes livrees')
    page.click('#remove')
    page.set_input_files('#file-solution', str(folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 6, 'solution invalide : 6 erreurs')
    page.locator('#issues button', has_text='Drone 0').first.click()
    check('Drone 0' in page.inner_text('#panels') and page.locator('#panels tr.failed').count() > 0, 'clic sur une erreur : drone choisi')
    page.click('.langs button[lang=en]')
    check('invalid' in stats() and 'Error, line' in page.inner_text('#issues'), 'passage en anglais sans perdre la solution')
    page.reload()
    ready(page)
    check(page.evaluate('document.documentElement.lang') == 'en', 'langue gardee au rechargement')

    page.click('#demo')
    page.wait_for_selector('#remove:not([hidden])')
    page.keyboard.press('Home')
    page.click('#play')
    page.wait_for_timeout(1500)
    now = int(page.input_value('#slider'))
    page.click('#play')
    check(0 < now < 50, f'lecture animee : {now} tours en 1,5 s')

    # Plus grande instance : chargement et image par image.
    page.select_option('#instance', 'donnees/redundancy.in')
    page.wait_for_function("document.querySelector('#stats').innerText.includes('1,000')")
    box = page.locator('.carte canvas').bounding_box()
    page.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    page.wait_for_timeout(100)
    check('cell [' in page.inner_text('.bulle'), 'infobulle au survol')
    page.click('.carte-zoom button >> nth=0')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def topic(browser, folder):
    """Ouvre un visualiseur en francais ; rend la page, la liste des erreurs JavaScript et la lecture des chiffres."""
    page = browser.new_page(viewport={'width': 1200, 'height': 900})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url(f'{folder}/index.html', 'fr'))
    ready(page)
    return page, errors, lambda: page.inner_text('#stats')


def data_center(browser):
    folder = '2015-qualif-data-center'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '625' in page.inner_text('#panels'), 'instance seule : inventaire des serveurs')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden")
    check(valid(stats()) and '4 / 5' in stats() and '\n5\n' in stats(), 'demonstration : 5 points, valide')
    page.locator('#panels tbody tr[data-id="1"]').first.click()
    check('capacit\u00e9 garantie 5' in page.inner_text('#panels'), 'clic sur un groupe : detail')
    shot(page, 'data-center-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button').nth(1).click()
    check('Serveur 2' in page.inner_text('#panels') and 'Non plac' in page.inner_text('#panels'), 'clic sur une erreur : serveur choisi')

    # Instance officielle avec une solution qui remplit les rangees dans l'ordre, pour l'affichage.
    page.select_option('#instance', 'donnees/hashcode_2015_qualification_round.txt')
    page.wait_for_function("document.querySelector('#remove').hidden")
    page.set_input_files('#file-solution', files=[{'name': 'plein.out', 'mimeType': 'text/plain',
                                                   'buffer': first_fit(ROOT / folder / 'donnees/hashcode_2015_qualification_round.txt')}])
    page.wait_for_selector('#remove:not([hidden])')
    check(valid(stats()), 'instance officielle : solution de remplissage valide')
    page.locator('.carte canvas').scroll_into_view_if_needed()
    box = page.locator('.carte canvas').bounding_box()
    page.mouse.click(box['x'] + box['width'] * 0.505, box['y'] + box['height'] / 2)
    page.mouse.move(box['x'] + box['width'] * 0.3, box['y'] + box['height'] * 0.3)
    page.wait_for_timeout(100)
    check('rang\u00e9e' in page.inner_text('.bulle'), 'infobulle au survol')
    shot(page, 'data-center-plein')
    page.click('.carte-zoom button >> nth=0')
    page.click('.carte-zoom button >> nth=0')
    page.wait_for_timeout(100)
    shot(page, 'data-center-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def first_fit(path):
    """Charge d'essai : chaque serveur au premier endroit libre, groupes a tour de role."""
    lines = path.read_text().split('\n')
    R, S, U, P, M = map(int, lines[0].split())
    used = {tuple(map(int, line.split())) for line in lines[1:U + 1]}
    out = []
    for i in range(M):
        size = int(lines[U + 1 + i].split()[0])
        spot = next(((r, s) for r in range(R) for s in range(S - size + 1)
                     if all((r, s + k) not in used for k in range(size))), None)
        if spot:
            used.update((spot[0], spot[1] + k) for k in range(size))
        out.append(f'{spot[0]} {spot[1]} {i % P}' if spot else 'x')
    return ('\n'.join(out) + '\n').encode()


def routers(browser):
    folder = '2017-finale-routeurs'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '21\u202f942' in page.inner_text('#panels'), 'instance seule : description du plan')
    shot(page, 'routeurs-instance')
    page.click('#demo')
    page.wait_for_function("document.querySelector('#stats').innerText.includes('35\u202f017')")
    check(valid(stats()) and '35 / ' in stats(), 'demonstration : 35017 points, valide')
    page.locator('#panels tbody tr').first.click()
    check('seul couvre' in page.inner_text('#panels'), 'clic sur un routeur : detail')
    shot(page, 'routeurs-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 7, 'solution invalide : 7 erreurs')
    page.locator('#issues button', has_text='[1, 6]').first.click()
    check('Case [1, 6] : mur' in page.inner_text('#panels'), 'clic sur une erreur : case choisie')

    # Plus grosse instance, avec une charge d'essai : cable en peigne et routeurs reguliers.
    page.select_option('#instance', 'donnees/lets_go_higher.in')
    page.wait_for_function("document.querySelector('#panels').innerText.includes('288\u202f108')")
    start = time.time()
    page.set_input_files('#file-solution', files=[{'name': 'peigne.out', 'mimeType': 'text/plain',
                                                   'buffer': comb(ROOT / folder / 'donnees/lets_go_higher.in')}])
    page.wait_for_selector('#remove:not([hidden])')
    elapsed = time.time() - start
    check(valid(stats()) and elapsed < 5, f'plus grosse instance, solution chargee en {elapsed:.1f} s')
    page.locator('.carte canvas').scroll_into_view_if_needed()
    box = page.locator('.carte canvas').bounding_box()
    page.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    page.wait_for_timeout(100)
    check('case [' in page.inner_text('.bulle'), 'infobulle au survol')
    shot(page, 'routeurs-grande')
    page.locator('#panels tbody tr').nth(3).click()
    for _ in range(6):
        page.click('.carte-zoom button >> nth=0')
    page.locator('#panels tbody tr').nth(3).click()
    page.wait_for_timeout(200)
    shot(page, 'routeurs-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def comb(path):
    """Charge d'essai, sans recherche : cable en peigne, routeurs a pas fixe, dans la limite du budget."""
    lines = path.read_text().split('\n')
    H, W, R = map(int, lines[0].split())
    Pb, Pr, B = map(int, lines[1].split())
    br, bc = map(int, lines[2].split())
    cells, routers, cost = [], [], 0
    for c in list(range(bc - 1, -1, -1)) + list(range(bc + 1, W)):
        cells.append(f'{br} {c}')
        cost += Pb
    for c in range(R, W, 2 * R + 1):
        for rows in (range(br - 1, -1, -1), range(br + 1, H)):
            for r in rows:
                if cost + Pb + Pr > B:
                    break
                if c != bc:
                    cells.append(f'{r} {c}')
                    cost += Pb
                if (r - br) % (2 * R + 1) == 0 and lines[3 + r][c] != '#':
                    routers.append(f'{r} {c}')
                    cost += Pr
    return '\n'.join([str(len(cells)), *cells, str(len(routers)), *routers, '']).encode()


def city_plan(browser):
    folder = '2018-finale-city-plan'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and page.locator('.tile').count() == 3 and page.locator('.carte').is_hidden(),
          'instance seule : les projets, pas de ville')
    page.click('#demo')
    page.wait_for_function("document.querySelector('#stats').innerText.includes('75')")
    check(valid(stats()) and page.locator('.carte').is_visible(), 'demonstration : 75 points, valide')
    page.locator('.carte canvas').scroll_into_view_if_needed()
    box = page.locator('.carte canvas').bounding_box()
    cell = min(box['width'] / 7, box['height'] / 4)
    page.mouse.click(box['x'] + (box['width'] - 7 * cell) / 2 + 1.5 * cell, box['y'] + (box['height'] - 4 * cell) / 2 + 1.5 * cell)
    check('soit 50 points' in page.inner_text('#panels') and '1, 5' in page.inner_text('#panels'), 'clic sur une habitation : ses services')
    shot(page, 'city-demo')
    page.locator('.tile').nth(1).click()
    check('Construit 1 fois' in page.inner_text('#panels'), 'clic sur un projet : detail')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button').first.click()
    check('refus' in page.inner_text('#panels'), 'clic sur une erreur : batiment refuse montre')

    for name in ('c_going_green', 'd_wide_selection'):
        page.select_option('#instance', f'donnees/{name}.in')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes('1\\u202f000 rang')")
        buffer = shelves(ROOT / folder / f'donnees/{name}.in')
        start = time.time()
        page.set_input_files('#file-solution', files=[{'name': 'etageres.out', 'mimeType': 'text/plain', 'buffer': buffer}])
        page.wait_for_selector('#remove:not([hidden])', timeout=60000)
        elapsed = time.time() - start
        check(valid(stats()) and elapsed < 8, f'{name}, {buffer.count(10) - 1} batiments charges en {elapsed:.1f} s')
        shot(page, f'city-{name[0]}')
        page.locator('.carte canvas').scroll_into_view_if_needed()
        box = page.locator('.carte canvas').bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        for _ in range(8):
            page.click('.carte-zoom button >> nth=0')
        page.mouse.click(x, y)
        page.mouse.move(x + 2, y + 2)
        page.wait_for_timeout(200)
        shot(page, f'city-{name[0]}-zoom')
    page.locator('.tile').nth(2).click()
    check(not errors, f'aucune erreur {errors}')
    page.close()


def shelves(path):
    """Charge d'essai, sans recherche : les projets poses en etageres, a tour de role."""
    lines = path.read_text().split('\n')
    H, W, D, B = map(int, lines[0].split())
    sizes, i = [], 1
    for _ in range(B):
        _, h, w, _ = lines[i].split()
        sizes.append((int(h), int(w)))
        i += 1 + int(h)
    out, r, k = [], 0, 0
    while True:
        c, tall = 0, 0
        while True:
            # Un saut de 7 melange habitations et services.
            b = k * 7 % B
            h, w = sizes[b]
            if c + w > W or r + h > H:
                break
            out.append(f'{b} {r} {c}')
            c, tall, k = c + w, max(tall, h), k + 1
        if not tall:
            return '\n'.join([str(len(out)), *out, '']).encode()
        r += tall


def upload(page, name, buffer):
    """Depose une charge d'essai comme solution ; rend le temps de chargement en secondes."""
    start = time.time()
    page.set_input_files('#file-solution', files=[{'name': name, 'mimeType': 'text/plain', 'buffer': buffer}])
    page.wait_for_selector('#remove:not([hidden])', timeout=60000)
    return time.time() - start


def map_point(page, fx=0.5, fy=0.5):
    """Point de la carte, en fractions de sa largeur et de sa hauteur."""
    page.locator('.carte canvas').first.scroll_into_view_if_needed()
    box = page.locator('.carte canvas').first.bounding_box()
    return box['x'] + box['width'] * fx, box['y'] + box['height'] * fy


def rides(browser):
    folder = '2018-qualif-trajets'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '25\u202f000 pas' in page.inner_text('#panels'), 'instance seule : description')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('10')")
    page.keyboard.press('End')
    check(valid(stats()) and '3 / 3' in stats(), 'demonstration : 10 points, 3 courses')
    page.locator('#panels tbody tr').nth(1).click()
    check('2 course(s) attribu' in page.inner_text('#panels'), 'clic sur un vehicule : ses courses')
    shot(page, 'trajets-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 4, 'solution invalide : 4 erreurs')
    page.locator('#issues button', has_text='inconnue').click()
    check('V\u00e9hicule 0' in page.inner_text('#panels'), 'clic sur une erreur : vehicule choisi')

    # Plus grosses instances : les courses distribuees a tour de role.
    for name, vehicles in (('d_metropolis', 400), ('c_no_hurry', 81)):
        page.select_option('#instance', f'donnees/{name}.in')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('10\\u202f000')")
        buffer = ''.join(f'{len(range(v, 10000, vehicles))} ' + ' '.join(map(str, range(v, 10000, vehicles))) + '\n'
                         for v in range(vehicles)).encode()
        elapsed = upload(page, 'tour.out', buffer)
        check(valid(stats()) and elapsed < 5, f'{name}, 10000 courses chargees en {elapsed:.1f} s')
        page.click('#play')
        page.wait_for_timeout(1500)
        page.click('#play')
        check(int(page.input_value('#slider')) > 0, 'lecture animee')
        shot(page, f'trajets-{name[0]}')
        page.locator('#panels tbody tr').nth(2).click()
        for _ in range(4):
            page.click('.carte-zoom button >> nth=0')
        page.mouse.move(*map_point(page))
        page.wait_for_timeout(200)
        check('case [' in page.inner_text('.bulle'), 'infobulle au survol')
        shot(page, f'trajets-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def street_view(browser):
    folder = '2014-finale-street-view'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '17\u202f958' in page.inner_text('#panels'), 'instance seule : description du plan')
    shot(page, 'rues-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('450')")
    page.keyboard.press('End')
    check(valid(stats()) and '2 / 2' in stats(), 'demonstration : 450 m, valide')
    page.locator('#panels tbody tr').nth(1).click()
    check('dont 450 m nouveaux' in page.inner_text('#panels'), 'clic sur une voiture : son parcours')
    shot(page, 'rues-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button', has_text='aucune rue').click()
    check('Voiture 1' in page.inner_text('#panels'), 'clic sur une erreur : voiture choisie')

    # Instance officielle : des voitures qui tournent au hasard pendant toute la duree.
    page.select_option('#instance', 'donnees/paris_54000.txt')
    page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes('17\\u202f958')")
    elapsed = upload(page, 'hasard.out', walks(ROOT / folder / 'donnees/paris_54000.txt'))
    check(valid(stats()) and elapsed < 5, f'Paris, parcours au hasard charges en {elapsed:.1f} s')
    page.click('#play')
    page.wait_for_timeout(2000)
    page.click('#play')
    check(int(page.input_value('#slider')) > 0, 'lecture animee')
    page.click('#last')
    shot(page, 'rues-paris')
    page.locator('#panels tbody tr').nth(0).click()
    check('parcourus' in page.inner_text('#panels'), 'clic sur une voiture : detail')
    for _ in range(6):
        page.click('.carte-zoom button >> nth=0')
    x, y = map_point(page)
    page.mouse.click(x, y)
    found = False
    for dy in range(-150, 150, 5):
        page.mouse.move(x, y + dy)
        page.wait_for_timeout(30)
        if not page.locator('.bulle').is_hidden() and 'Rue ' in page.inner_text('.bulle'):
            page.mouse.click(x, y + dy)
            found = True
            break
    check(found, 'infobulle sur une rue')
    page.wait_for_timeout(200)
    check('Rue ' in page.inner_text('#panels'), 'clic sur une rue : detail')
    shot(page, 'rues-paris-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def walks(path):
    """Charge d'essai, sans recherche : chaque voiture avance au hasard tant qu'il reste du temps."""
    lines = path.read_text().split('\n')
    N, M, T, C, S = map(int, lines[0].split())
    links = [[] for _ in range(N)]
    for line in lines[1 + N:1 + N + M]:
        a, b, d, cost, _ = map(int, line.split())
        links[a].append((b, cost))
        if d == 2:
            links[b].append((a, cost))
    rng = random.Random(1)
    out = [str(C)]
    for _ in range(C):
        route, now = [S], 0
        while True:
            exits = [x for x in links[route[-1]] if now + x[1] <= T]
            if not exits:
                break
            to, cost = rng.choice(exits)
            route.append(to)
            now += cost
        out.append(str(len(route)))
        out.extend(map(str, route))
    return ('\n'.join(out) + '\n').encode()


def satellites(browser):
    folder = '2016-finale-satellites'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '22\u202f875' in page.inner_text('#panels'), 'instance seule : description')
    shot(page, 'satellites-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('200')")
    page.keyboard.press('End')
    check(valid(stats()) and '2 / 3' in stats(), 'demonstration : 200 points, valide')
    page.locator('#panels tbody tr').first.click()
    check('2 photo' not in page.inner_text('#panels') and '1 photo(s) prise(s)' in page.inner_text('#panels'), 'clic sur un satellite : ses photos')
    shot(page, 'satellites-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 4, 'solution invalide : 3 erreurs, 1 avertissement')
    page.locator('#issues button', has_text='hors de port').click()
    check('Satellite 1' in page.inner_text('#panels'), 'clic sur une erreur : satellite choisi')

    for name, places in (('weekend', '22\u202f875'), ('overlap', '16\u202f580')):
        page.select_option('#instance', f'donnees/{name}.in')
        page.wait_for_function(f"document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('{places}')")
        buffer = shots_of(ROOT / folder / f'donnees/{name}.in')
        elapsed = upload(page, 'balayage.out', buffer)
        check(valid(stats()) and elapsed < 8, f'{name}, {buffer.count(10) - 1} photos chargees en {elapsed:.1f} s')
        page.click('#play')
        page.wait_for_timeout(2000)
        page.click('#play')
        check(int(page.input_value('#slider')) > 0, 'lecture animee')
        shot(page, f'satellites-{name}-milieu')
        page.click('#last')
        shot(page, f'satellites-{name}')
        page.locator('.panels section:nth-child(2) tbody tr').nth(3).click()
        check('Satellite 3' in page.inner_text('#panels'), 'clic sur un satellite : detail')
        for _ in range(5):
            page.click('.carte-zoom button >> nth=0')
        page.wait_for_timeout(200)
        shot(page, f'satellites-{name}-zoom')
        page.locator('.panels section:nth-child(3) tbody tr').first.click()
        check('Collection ' in page.inner_text('#panels') and 'Tours permis' in page.inner_text('#panels'), 'clic sur une collection : detail')
        page.click('.carte-zoom button >> nth=2')
        start = time.time()
        page.mouse.move(*map_point(page))
        page.wait_for_timeout(100)
        check('[' in page.inner_text('.bulle'), 'infobulle au survol')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def shots_of(path, limit=250, step=5):
    """Charge d'essai, sans recherche : chaque satellite prend le premier lieu libre qu'il peut viser en passant."""
    lines = iter(path.read_text().split('\n'))
    T = int(next(lines))
    satellites = [tuple(map(int, next(lines).split())) for _ in range(int(next(lines)))]
    cells, size = {}, 10000
    for _ in range(int(next(lines))):
        _, L, R = map(int, next(lines).split())
        for _ in range(L):
            lat, lon = map(int, next(lines).split())
            cells.setdefault((lat // size, lon // size), set()).add((lat, lon))
        for _ in range(R):
            next(lines)
    out, done = [], set()
    for number, (lat0, lon0, v, w, d) in enumerate(satellites):
        last, taken = (0, 0, 0), 0
        for t in range(step, T, step):
            u = (lat0 + 324000 if v > 0 else 324000 - lat0) + abs(v) * t
            passed = 0 if u <= 648000 else (u - 1) // 648000
            rest, odd = u - passed * 648000, passed % 2 == 1
            lat = rest - 324000 if (v > 0) != odd else 324000 - rest
            lon = (lon0 - 15 * t + (648000 if odd else 0) + 648000) % 1296000 - 648000
            found = None
            for i in range((lat - d) // size, (lat + d) // size + 1):
                for j in range((lon - d) // size, (lon + d) // size + 1):
                    for place in cells.get((i, j), ()):
                        a, b = place[0] - lat, place[1] - lon
                        allowed = w * (t - last[0])
                        if (abs(a) <= d and abs(b) <= d and abs(a - last[1]) <= allowed and abs(b - last[2]) <= allowed
                                and place not in done):
                            found = (place, a, b)
                            break
                    if found:
                        break
                if found:
                    break
            if found:
                done.add(found[0])
                out.append(f'{found[0][0]} {found[0][1]} {t} {number}')
                last, taken = (t, found[1], found[2]), taken + 1
                if taken == limit:
                    break
    return ('\n'.join([str(len(out)), *out]) + '\n').encode()


def smartphones(browser):
    folder = '2020-finale-smartphones'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '1\u202f000 t\u00e2ches' in page.inner_text('#panels'), 'instance seule : description')
    shot(page, 'bras-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('/ 3')")
    page.keyboard.press('End')
    check(valid(stats()) and '2 / 3' in stats() and '\n11\n' in stats(), 'demonstration : 11 points, 2 taches')
    page.locator('#panels tbody tr').first.click()
    check('Instruction' in page.inner_text('#panels') or 'bouge plus' in page.inner_text('#panels'), 'clic sur un bras : detail')
    shot(page, 'bras-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button', has_text='occup\u00e9e par le bras').click()
    check('Bras 1' in page.inner_text('#panels') and page.input_value('#slider') == '1', 'clic sur une erreur : juste avant la faute')
    shot(page, 'bras-invalide')

    for name, mounts in (('e_dense_workspace', '1\u202f000'), ('c_few_arms', '1\u202f000'), ('b_single_arm', '10')):
        page.select_option('#instance', f'donnees/{name}.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{mounts} points de fixation')")
        buffer = wandering(ROOT / folder / f'donnees/{name}.txt')
        elapsed = upload(page, 'errance.out', buffer)
        # Aucun choc : au pire des taches que l'errance n'a pas su faire.
        refused = [i for i in page.locator('#issues button').all_inner_texts() if 'non termin' not in i]
        check(not refused and elapsed < 8, f'{name}, {len(buffer) // 1000} Ko charges en {elapsed:.1f} s {refused[:2]}')
        page.click('#play')
        page.wait_for_timeout(2000)
        page.click('#play')
        now = int(page.input_value('#slider'))
        check(now > 100, f'lecture animee : {now} pas en 2 s')
        start = time.time()
        for _ in range(10):
            page.keyboard.press('ArrowRight')
        page.click('#last')
        check(time.time() - start < 5, f'dix pas puis la fin en {time.time() - start:.1f} s')
        shot(page, f'bras-{name[0]}')
        page.locator('.panels section:nth-child(2) tbody tr').first.click()
        check('Fix\u00e9 en' in page.inner_text('#panels'), 'clic sur un bras : detail')
        shot(page, f'bras-{name[0]}-choisi')
        page.locator('.panels section:nth-child(3) tbody tr').nth(5).click()
        check('T\u00e2che 5' in page.inner_text('#panels'), 'clic sur une tache : detail')
        for _ in range(5):
            page.click('.carte-zoom button >> nth=0')
        x, y = map_point(page)
        page.mouse.click(x, y)
        page.mouse.move(x + 1, y + 1)
        page.wait_for_timeout(200)
        shot(page, f'bras-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def wandering(path, seed=1, per_arm=30):
    """Charge d'essai, sans recherche : des bras qui errent au hasard sans rien heurter ; chacun
    recoit ensuite les taches que son errance se trouve avoir faites."""
    a = list(map(int, path.read_text().split()))
    W, H, R, M, T, L = a[:6]
    mounts = [(a[6 + 2 * i], a[7 + 2 * i]) for i in range(M)]
    i, tasks = 6 + 2 * M, []
    for _ in range(T):
        count = a[i + 1]
        tasks.append([(a[i + 2 + 2 * k], a[i + 3 + 2 * k]) for k in range(count)])
        i += 2 + 2 * count
    rng = random.Random(seed)
    arms = [[m] for m in mounts[:R]]
    moves = [[] for _ in arms]
    visits = [{} for _ in arms]  # case -> instants
    busy = set(mounts)
    heading = [(1, 0)] * len(arms)
    letters = {(1, 0): 'R', (-1, 0): 'L', (0, 1): 'U', (0, -1): 'D'}
    for k in range(L):
        for n, arm in enumerate(arms):
            x, y = arm[-1]
            free = [d for d in letters if 0 <= x + d[0] < W and 0 <= y + d[1] < H and (x + d[0], y + d[1]) not in busy]
            if free and (len(arm) < 2 or rng.random() > 0.2):
                d = heading[n] if heading[n] in free and rng.random() < 0.7 else rng.choice(free)
                heading[n] = d
                arm.append((x + d[0], y + d[1]))
                busy.add(arm[-1])
                moves[n].append(letters[d])
            elif len(arm) > 1:
                busy.discard(arm.pop())
                moves[n].append(letters[(arm[-1][0] - x, arm[-1][1] - y)])
            else:
                moves[n].append('W')
            visits[n].setdefault(arm[-1], []).append(k + 1)
    left, out = set(range(T)), []
    for n in range(len(arms)):
        now, mine = 0, []
        while len(mine) < per_arm:
            best, when = None, L + 1
            for task in left:
                at = now
                for point in tasks[task]:
                    times = visits[n].get(point, [])
                    j = bisect.bisect_left(times, at)
                    at = times[j] if j < len(times) else L + 1
                    if at >= when:
                        break
                if at < when:
                    best, when = task, at
            if best is None:
                break
            left.remove(best)
            mine.append(best)
            now = when
        if not mine:
            mine.append(left.pop())  # il en faut une : elle restera inachevee
        x, y = mounts[n]
        out += [f'{x} {y} {len(mine)} {L}', ' '.join(map(str, mine)), ' '.join(moves[n])]
    return '\n'.join([str(len(out) // 3), *out, '']).encode()


def santa(browser):
    folder = '2022-finale-pere-noel'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '1\u202f000 cadeaux' in page.inner_text('#panels'), 'instance seule : description')
    shot(page, 'noel-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('/ 4')")
    page.keyboard.press('End')
    check(valid(stats()) and '3 / 4' in stats() and '\n16\n' in stats(), 'demonstration : 16 points, 3 cadeaux')
    page.keyboard.press('Home')
    check('LoadGift Olivia' in page.inner_text('#panels') and 'Liam' in page.inner_text('.panels section:nth-child(3)'),
          'depart : actions et cadeaux a bord')
    page.locator('.panels section:nth-child(2) tbody tr', has_text='DeliverGift Liam').click()
    check('Cadeau pour Liam' in page.inner_text('#panels') and page.input_value('#slider') == '2', 'clic sur une action : sa seconde')
    shot(page, 'noel-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button', has_text='DeliverGift Emma').click()
    check('Cadeau pour Emma' in page.inner_text('#panels'), 'clic sur une erreur : cadeau choisi')

    for name, gifts in (('c_carousel', '10\u202f000'), ('d_decorated_houses', '5\u202f000'), ('e_excellent_weather', '10\u202f000')):
        page.select_option('#instance', f'donnees/{name}.in.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes("
                               f"'{gifts}')")
        buffer = errands(ROOT / folder / f'donnees/{name}.in.txt')
        elapsed = upload(page, 'courses.out', buffer)
        check(valid(stats()) and elapsed < 5, f'{name}, {buffer.count(10) - 1} actions chargees en {elapsed:.1f} s')
        page.click('#play')
        page.wait_for_timeout(2000)
        page.click('#play')
        check(int(page.input_value('#slider')) > 0, 'lecture animee')
        shot(page, f'noel-{name[0]}-milieu')
        start = time.time()
        for _ in range(10):
            page.keyboard.press('ArrowRight')
        page.click('#last')
        check(time.time() - start < 5, f'dix secondes puis la fin en {time.time() - start:.1f} s')
        delivered = re.search(r'(\d+) / ' + gifts, stats())
        check(delivered and int(delivered.group(1)) > 0, f'des cadeaux livres : {delivered and delivered.group(1)}')
        shot(page, f'noel-{name[0]}')
        page.click('#first')
        page.locator('.panels section:nth-child(3) tbody tr').first.click()
        check('Cadeau pour ' in page.inner_text('#panels'), 'clic sur un cadeau a bord : detail')
        for _ in range(6):
            page.click('.carte-zoom button >> nth=0')
        page.mouse.move(*map_point(page))
        page.wait_for_timeout(200)
        check('(' in page.inner_text('.bulle'), 'infobulle au survol')
        shot(page, f'noel-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def errands(path):
    """Charge d'essai, sans recherche : un aller-retour par cadeau, dans l'ordre du fichier."""
    lines = path.read_text().split('\n')
    T, D, W, G = map(int, lines[0].split())
    speed = min(int(lines[1].split()[1]), 100 if D == 0 else max(1, D))
    out, clock, carrots = [], 0, 0

    def leg(d, plus, minus):
        """Actions et duree pour avancer de d sur un axe, et s'arreter."""
        actions, spent = [], 0
        q, r = divmod(abs(d), speed)
        if d < 0:
            plus, minus = minus, plus
        for v, n in ((speed, q), (r, 1 if r else 0)):
            if v and n:
                actions += [f'Acc{plus} {v}', f'Float {n}', f'Acc{minus} {v}', 'Float 1']
                spent += n + 1
        return actions, spent

    for line in lines[1 + W:1 + W + G]:
        name, _, _, x, y = line.split()
        x, y = int(x), int(y)
        go, there = leg(x, 'Right', 'Left'), leg(y, 'Up', 'Down')
        back, home = leg(-x, 'Right', 'Left'), leg(-y, 'Up', 'Down')
        spent = go[1] + there[1] + back[1] + home[1]
        if clock + spent > T:
            continue
        clock += spent
        actions = go[0] + there[0] + [f'DeliverGift {name}'] + back[0] + home[0]
        need = sum(a.startswith('Acc') for a in actions)
        out += [f'LoadCarrots {need - carrots}'] if need > carrots else []
        carrots = max(carrots, need) - need
        out += [f'LoadGift {name}'] + actions
        if len(out) > 3000:
            break
    return '\n'.join([str(len(out)), *out, '']).encode()


def signals(browser):
    folder = '2021-qualif-feux'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '10\u202f000 carrefours' in page.inner_text('#panels'), 'instance seule : description')
    shot(page, 'feux-instance')
    page.click('#demo')
    page.wait_for_function("document.querySelector('#stats').innerText.includes('1\u202f002')")
    check(valid(stats()) and '0 / 2' in stats(), 'demonstration : 1002 points, valide')
    page.keyboard.press('ArrowRight')
    check('Voitures qui attendent\n1' in stats(), 'seconde 1 : la premiere voiture attend au feu rouge')
    page.locator('.panels section:nth-child(2) tbody tr').first.click()
    check('Carrefour 1' in page.inner_text('#panels') and '2-3 / 3' in page.inner_text('#panels'), 'clic sur un carrefour : ses feux')
    page.wait_for_timeout(100)
    shot(page, 'feux-demo')
    page.keyboard.press('End')
    check('1 / 2' in stats(), 'touche Fin : une voiture arrivee')
    page.locator('.carte canvas').nth(1).scroll_into_view_if_needed()
    box = page.locator('.carte canvas').nth(1).bounding_box()
    page.mouse.click(box['x'] + box['width'] * 0.25, box['y'] + box['height'] * 0.75)
    check('Voiture 0' in page.inner_text('#panels') and page.input_value('#slider') == '1', 'clic sur la frise : voiture et seconde')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button', has_text='rue-de-paris').click()
    check('Carrefour 0' in page.inner_text('#panels'), 'clic sur une erreur : carrefour choisi')

    for name, junctions, points in (('d_daily_commute', '8\u202f000', '1\u202f573\u202f100'), ('b_by_the_ocean', '7\u202f073', '4\u202f566\u202f576'),
                                    ('c_checkmate', '10\u202f000', '1\u202f299\u202f357'), ('e_etoile', '500', '684\u202f769'),
                                    ('f_forever_jammed', '1\u202f662', '819\u202f083')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}.in.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{junctions} carrefours')")
        opened = time.time() - start
        elapsed = upload(page, 'une-seconde.out', one_second(ROOT / folder / f'donnees/{name}.in.txt'))
        check(valid(stats()) and points in stats() and opened < 8 and elapsed < 5,
              f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.click('#play')
        frames = page.evaluate("""new Promise(done => { let n = 0; const start = performance.now();
            (function f() { n++; if (performance.now() - start > 2000) done(n / 2); else requestAnimationFrame(f); })(); })""")
        page.click('#play')
        check(int(page.input_value('#slider')) > 0 and frames > 4, f'lecture animee : {frames:.0f} images par seconde')
        page.evaluate("s => { const e = document.querySelector('#slider'); e.value = s; e.dispatchEvent(new Event('input')); }", 300)
        page.wait_for_timeout(200)
        shot(page, f'feux-{name[0]}')
        page.locator('.panels section:nth-child(2) tbody tr').first.click()
        check('dans le programme' in page.inner_text('#panels'), 'clic sur un carrefour : detail')
        for _ in range(5):
            page.click('.carte-zoom button >> nth=0')
        page.locator('.panels section:nth-child(2) tbody tr').first.click()
        page.mouse.move(*map_point(page))
        page.wait_for_timeout(300)
        shot(page, f'feux-{name[0]}-zoom')
        page.click('.carte-zoom button >> nth=2')
        page.locator('.panels section:nth-child(3) tbody tr').nth(7).click()
        check('Voiture 7' in page.inner_text('#panels'), 'clic sur une voiture : detail')
        page.wait_for_timeout(200)
        shot(page, f'feux-{name[0]}-voiture')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def one_second(path):
    """Charge d'essai, sans recherche : une seconde de vert pour chaque rue prise, dans l'ordre du fichier."""
    lines = path.read_text().split('\n')
    S, V = map(int, lines[0].split()[2:4])
    wanted = {name for line in lines[1 + S:1 + S + V] for name in line.split()[1:-1]}
    lights = {}
    for line in lines[1:1 + S]:
        _, end, name, _ = line.split()
        if name in wanted:
            lights.setdefault(end, []).append(f'{name} 1')
    out = [str(len(lights))]
    for junction, streets in lights.items():
        out += [junction, str(len(streets)), *streets]
    return '\n'.join([*out, '']).encode()


def compilation(browser):
    folder = '2019-finale-compilation'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '6\u202f409 fichiers' in page.inner_text('#panels'), 'instance seule : description')
    check(page.locator('.frise').is_hidden(), 'pas de planning sans solution')
    shot(page, 'compilation-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('/ 6')")
    page.keyboard.press('End')
    check(valid(stats()) and '2 / 3' in stats() and '\n60\n' in stats(), 'demonstration : 60 points, 2 cibles')
    page.locator('.panels section:nth-child(2) tbody tr', has_text='c4').click()
    check('Fichier c4' in page.inner_text('#panels') and '5 s apr' in page.inner_text('#panels'), 'clic sur une cible : detail')
    page.locator('#panels section:nth-child(1) tbody tr').first.click()
    check('Compilation de c4' in page.inner_text('#panels') and 'ligne 7' in page.inner_text('#panels'), 'clic sur une etape : detail')
    page.locator('.frise canvas').scroll_into_view_if_needed()
    box = page.locator('.frise canvas').bounding_box()
    page.mouse.click(box['x'] + box['width'] / 2, box['y'] + 8)
    check(0 < int(page.input_value('#slider')) < 53, 'clic sur l\'axe : instant choisi')
    page.wait_for_timeout(100)
    shot(page, 'compilation-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 6, 'solution invalide : 5 erreurs, 1 avertissement')
    page.locator('#issues button', has_text='Serveur "2"').click()
    check('Fichier c1' in page.inner_text('#panels'), 'clic sur une erreur : fichier choisi')
    upload(page, 'attente.out', b'2\nc0 0\nc2 1\n')
    page.locator('.panels section:nth-child(3) tbody tr').nth(1).click()
    page.locator('.panels section:nth-child(1) tbody tr').first.click()
    check('copie arriv\u00e9e \u00e0 20' in page.inner_text('#panels'), 'une etape qui attend : la copie attendue')
    shot(page, 'compilation-attente')

    for name, files in (('b_narrow', '5\u202f150'), ('c_urgent', '9\u202f896'), ('e_intriguing', '591'), ('f_big', '9\u202f992')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}.in')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{files} fichiers')")
        opened = time.time() - start
        elapsed = upload(page, 'tour.out', round_robin(ROOT / folder / f'donnees/{name}.in'))
        check(valid(stats()) and opened < 8 and elapsed < 8, f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.click('#play')
        frames = page.evaluate("""new Promise(done => { let n = 0; const start = performance.now();
            (function f() { n++; if (performance.now() - start > 2000) done(n / 2); else requestAnimationFrame(f); })(); })""")
        page.click('#play')
        check(int(page.input_value('#slider')) > 0 and frames > 4, f'lecture animee : {frames:.0f} images par seconde')
        page.click('#last')
        shot(page, f'compilation-{name[0]}')
        page.locator('.panels section:nth-child(2) tbody tr').first.click()
        check('Fichier ' in page.inner_text('#panels'), 'clic sur une cible : detail')
        page.locator('.panels section:nth-child(3) tbody tr').first.click()
        check('Serveur 0' in page.inner_text('#panels'), 'clic sur un serveur : detail')
        for _ in range(6):
            page.click('.frise .carte-zoom button >> nth=0')
        box = page.locator('.frise canvas').bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.5, box['y'] + 30)
        page.wait_for_timeout(200)
        shot(page, f'compilation-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def round_robin(path):
    """Charge d'essai, sans recherche : les fichiers utiles aux cibles, dans l'ordre, a tour de role."""
    lines = path.read_text().split('\n')
    C, T, S = map(int, lines[0].split())
    deps = {lines[1 + 2 * i].split()[0]: lines[2 + 2 * i].split()[1:] for i in range(C)}
    need, stack = set(), [line.split()[0] for line in lines[1 + 2 * C:1 + 2 * C + T]]
    while stack:
        name = stack.pop()
        if name not in need:
            need.add(name)
            stack += deps[name]
    out = [f'{name} {i % S}' for i, name in enumerate(n for n in deps if n in need)]
    return '\n'.join([str(len(out)), *out, '']).encode()


def books(browser):
    folder = '2020-qualif-livres'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '100\u202f000 livres' in page.inner_text('#panels'), 'instance seule : description')
    check(page.locator('.frise').is_hidden(), 'pas de frise sans solution')
    page.locator('.panels section:nth-child(2) tbody tr').first.click()
    check('La solution' not in page.inner_text('#panels') and 'Biblioth\u00e8que 0' in page.inner_text('#panels'), 'clic sur une bibliotheque : detail')
    page.wait_for_timeout(100)
    shot(page, 'livres-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('/ 2')")
    page.keyboard.press('End')
    check(valid(stats()) and '2 / 2' in stats() and '\n16\n' in stats(), 'demonstration : 16 points, 2 bibliotheques')
    page.locator('.panels section:nth-child(2) tbody tr:visible').nth(1).click()
    check('4 envoy\u00e9s \u00e0 temps, 3 points' in page.inner_text('#panels'), 'clic sur une inscription : ses envois')
    page.locator('.panels section:nth-child(1) tbody tr').nth(2).click()
    check('Envoy\u00e9 2 fois' in page.inner_text('#panels'), 'clic sur un livre envoye deux fois')
    page.wait_for_timeout(100)
    shot(page, 'livres-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 6, 'solution invalide : 6 erreurs')
    page.locator('#issues button', has_text='n\'a pas le livre').click()
    check('Biblioth\u00e8que 1' in page.inner_text('#panels'), 'clic sur une erreur : bibliotheque choisie')

    for name, count in (('c_incunabula', '10\u202f000'), ('d_tough_choices', '30\u202f000'), ('e_so_many_books', '1\u202f000'),
                        ('f_libraries_of_the_world', '1\u202f000')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{count} biblioth\u00e8ques')")
        opened = time.time() - start
        elapsed = upload(page, 'courtes.out', quickest(ROOT / folder / f'donnees/{name}.txt'))
        check(valid(stats()) and opened < 8 and elapsed < 8, f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.click('#play')
        frames = page.evaluate("""new Promise(done => { let n = 0; const start = performance.now();
            (function f() { n++; if (performance.now() - start > 2000) done(n / 2); else requestAnimationFrame(f); })(); })""")
        page.click('#play')
        check(int(page.input_value('#slider')) > 0 and frames > 4, f'lecture animee : {frames:.0f} images par seconde')
        page.click('#last')
        shot(page, f'livres-{name[0]}')
        page.locator('.panels section:nth-child(2) tbody tr:visible').first.click()
        check('Inscription n' in page.inner_text('#panels'), 'clic sur une inscription : detail')
        for _ in range(6):
            page.click('.carte:not(.frise) .carte-zoom button >> nth=0')
        page.locator('.carte:not(.frise) canvas').scroll_into_view_if_needed()
        box = page.locator('.carte:not(.frise) canvas').bounding_box()
        page.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.5)
        page.mouse.move(box['x'] + box['width'] * 0.5 + 1, box['y'] + box['height'] * 0.5)
        page.wait_for_timeout(200)
        check('Livre ' in page.inner_text('#panels') and 'Livre ' in page.inner_text('.carte:not(.frise) .bulle'), 'clic sur un livre')
        shot(page, f'livres-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def quickest(path):
    """Charge d'essai, sans recherche : les inscriptions les plus courtes d'abord, tous leurs livres."""
    lines = path.read_text().split('\n')
    B, L, D = map(int, lines[0].split())
    order = sorted(range(L), key=lambda i: int(lines[2 + 2 * i].split()[1]))
    out, clock = [], 0
    for i in order:
        clock += int(lines[2 + 2 * i].split()[1])
        if clock >= D:
            break
        ids = lines[3 + 2 * i].split()
        out += [f'{i} {len(ids)}', ' '.join(ids)]
    return '\n'.join([str(len(out) // 2), *out, '']).encode()


def mentorship(browser):
    folder = '2022-qualif-mentorat'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '50 personnes' in page.inner_text('#panels'), 'instance seule : description')
    check(page.locator('.frise').is_hidden(), 'pas de frise sans solution')
    page.locator('.panels section:nth-child(3) tbody tr:visible').first.click()
    check('Comp\u00e9tence' in page.inner_text('.panels section:nth-child(1)'), 'clic sur une personne : ses competences')
    page.wait_for_timeout(100)
    shot(page, 'mentorat-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('/ 3')")
    page.keyboard.press('End')
    check(valid(stats()) and '3 / 3' in stats() and '\n33\n' in stats(), 'demonstration : 33 points, 3 projets')
    page.locator('.panels section:nth-child(2) tbody tr:visible', has_text='Logging').click()
    check('7 jour(s) de retard, 3 points' in page.inner_text('#panels'), 'clic sur un projet : son retard')
    page.locator('.panels section:nth-child(1) tbody tr').first.click()
    check('Au d\u00e9part' in page.inner_text('.panels section:nth-child(1)'), 'clic sur un role : la personne')
    page.locator('.panels section:nth-child(2) tbody tr:visible', has_text='WebServer').click()
    page.wait_for_timeout(100)
    shot(page, 'mentorat-demo')
    page.keyboard.press('Home')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 6, 'solution invalide : 6 erreurs')
    page.locator('#issues button', has_text='Logging : Anna').click()
    check('Projet Logging' in page.inner_text('#panels'), 'clic sur une erreur : projet choisi')

    for name, people in (('c_collaboration', '1\u202f500'), ('d_dense_schedule', '500'), ('e_exceptional_skills', '800'),
                         ('f_find_great_mentors', '1\u202f000')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}.in.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{people} personnes')")
        opened = time.time() - start
        elapsed = upload(page, 'simple.out', easiest(ROOT / folder / f'donnees/{name}.in.txt'))
        check(valid(stats()) and opened < 8 and elapsed < 8, f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.click('#play')
        frames = page.evaluate("""new Promise(done => { let n = 0; const start = performance.now();
            (function f() { n++; if (performance.now() - start > 2000) done(n / 2); else requestAnimationFrame(f); })(); })""")
        page.click('#play')
        check(int(page.input_value('#slider')) > 0 and frames > 4, f'lecture animee : {frames:.0f} images par seconde')
        page.click('#last')
        page.locator('.panels section:nth-child(2) tbody tr:visible').first.click()
        check('jour(s) de travail' in page.inner_text('#panels'), 'clic sur un projet : detail')
        page.wait_for_timeout(200)
        shot(page, f'mentorat-{name[0]}')
        page.click('#first')
        for _ in range(6):
            page.click('.carte:not(.frise) .carte-zoom button >> nth=0')
        page.locator('.carte:not(.frise) canvas').scroll_into_view_if_needed()
        box = page.locator('.carte:not(.frise) canvas').bounding_box()
        page.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.5)
        page.mouse.move(box['x'] + box['width'] * 0.5 + 1, box['y'] + box['height'] * 0.5)
        page.wait_for_timeout(200)
        check('niveau' in page.inner_text('.carte:not(.frise) .bulle'), 'infobulle sur une case')
        shot(page, f'mentorat-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def easiest(path, most=300):
    """Charge d'essai, sans recherche : les projets par echeance, sans mentorat, chaque role au plus tot libre."""
    lines = path.read_text().split('\n')
    C, P = map(int, lines[0].split())
    i, names, levels = 1, [], []
    for _ in range(C):
        name, count = lines[i].split()
        names.append(name)
        levels.append({s: int(v) for s, v in (line.split() for line in lines[i + 1:i + 1 + int(count)])})
        i += 1 + int(count)
    projects = []
    for _ in range(P):
        name, days, _, before, count = lines[i].split()
        roles = [(s, int(v)) for s, v in (line.split() for line in lines[i + 1:i + 1 + int(count)])]
        projects.append((int(before), name, int(days), roles))
        i += 1 + int(count)
    free, out = [0] * C, []
    for _, name, days, roles in sorted(projects):
        team = []
        for skill, level in roles:
            able = [c for c in range(C) if levels[c].get(skill, 0) >= level and c not in team]
            if not able:
                break
            team.append(min(able, key=free.__getitem__))
        if len(team) < len(roles):
            continue
        end = max(free[c] for c in team) + days
        for c, (skill, level) in zip(team, roles):
            free[c] = end
            if levels[c].get(skill, 0) == level:
                levels[c][skill] = level + 1
        out += [name, ' '.join(names[c] for c in team)]
        if len(out) >= 2 * most:
            break
    return '\n'.join([str(len(out) // 2), *out, '']).encode()


def videos(browser):
    folder = '2017-qualif-videos'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '100 vid\u00e9os, 10 points d' in page.inner_text('#panels'), 'instance seule : description')
    check(page.locator('.frise').is_hidden() and page.locator('#controls').is_hidden(), 'sans solution : ni caches ni temps')
    shot(page, 'videos-instance')
    page.click('#demo')
    page.wait_for_function("document.querySelector('#stats').innerText.includes('462\u202f500')")
    check(valid(stats()) and '3 / 3' in stats() and '62,5 %' in stats(), 'demonstration : 462500 points, valide')
    check(page.locator('#controls').is_hidden(), 'sujet sans temps : pas de commandes de lecture')
    page.locator('.panels section:nth-child(2) tbody tr').nth(1).click()
    check('Cache 1' in page.inner_text('.panels section:nth-child(1)'), 'clic sur un cache : detail')
    page.locator('.panels section:nth-child(1) tbody tr').first.click()
    check('Vid\u00e9o 3' in page.inner_text('.panels section:nth-child(1)'), 'clic sur une video du cache : detail')
    page.wait_for_timeout(100)
    shot(page, 'videos-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 7, 'solution invalide : 7 erreurs')
    page.locator('#issues button', has_text='capacit\u00e9').click()
    check('Cache 1' in page.inner_text('.panels section:nth-child(1)'), 'clic sur une erreur : cache choisi')

    for name, count in (('videos_worth_spreading.in', '100 caches'), ('trending_today.in', '100 caches'), ('kittens.in.txt', '500 caches')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{count} de ')")
        opened = time.time() - start
        elapsed = upload(page, 'populaires.out', popular(ROOT / folder / f'donnees/{name}'))
        check(valid(stats()) and opened < 8 and elapsed < 10, f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.wait_for_timeout(200)
        shot(page, f'videos-{name[0]}')
        page.locator('.panels section:nth-child(4) tbody tr').first.click()
        check('copie(s)' in page.inner_text('.panels section:nth-child(1)'), 'clic sur une video : detail')
        page.locator('.panels section:nth-child(3) tbody tr').first.click()
        check('vers le centre de donn\u00e9es' in page.inner_text('.panels section:nth-child(1)'), 'clic sur un point d acces : detail')
        for _ in range(8):
            page.click('.carte:not(.frise) .carte-zoom button >> nth=0')
        page.locator('.carte:not(.frise) canvas').scroll_into_view_if_needed()
        box = page.locator('.carte:not(.frise) canvas').bounding_box()
        page.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.5)
        page.mouse.move(box['x'] + box['width'] * 0.5 + 1, box['y'] + box['height'] * 0.5)
        page.wait_for_timeout(200)
        check('point d' in page.inner_text('.carte:not(.frise) .bulle'), 'infobulle sur une case')
        shot(page, f'videos-{name[0]}-zoom')
        page.locator('.frise canvas').scroll_into_view_if_needed()
        box = page.locator('.frise canvas').bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.3, box['y'] + 30)
        page.wait_for_timeout(100)
        check('Cache ' in page.inner_text('.frise .bulle'), 'infobulle sur un cache')
        shot(page, f'videos-{name[0]}-caches')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def popular(path):
    """Charge d'essai, sans recherche : chaque cache prend les videos les plus demandees par ses voisins."""
    numbers = iter(map(int, path.read_text().split()))
    V, E, R, C, X = (next(numbers) for _ in range(5))
    size = [next(numbers) for _ in range(V)]
    links = []
    for _ in range(E):
        next(numbers)
        links.append([(next(numbers), next(numbers))[0] for _ in range(next(numbers))])
    asked = [{} for _ in range(E)]
    for _ in range(R):
        v, e, count = next(numbers), next(numbers), next(numbers)
        asked[e][v] = asked[e].get(v, 0) + count
    wanted = [{} for _ in range(C)]
    for e in range(E):
        top = sorted(asked[e].items(), key=lambda x: -x[1])[:100]
        for c in links[e]:
            for v, count in top:
                wanted[c][v] = wanted[c].get(v, 0) + count
    out = []
    for c in range(C):
        used, kept = 0, [c]
        for v, _ in sorted(wanted[c].items(), key=lambda x: -x[1]):
            if used + size[v] <= X:
                used += size[v]
                kept.append(v)
        out.append(' '.join(map(str, kept)))
    return '\n'.join([str(C), *out, '']).encode()


def photos(browser):
    folder = '2019-qualif-photos'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '1\u202f000 photos' in page.inner_text('#panels') and page.locator('.slide').count() == 24,
          'instance seule : description et premieres photos')
    page.locator('.slide .chip').first.click()
    check('photo(s) la portent' in page.inner_text('#panels'), 'clic sur une etiquette : ses photos')
    shot(page, 'photos-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('1 / 3')")
    check(valid(stats()), 'demonstration valide')
    page.keyboard.press('End')
    check('3 / 3' in stats() and '\n2\n' in stats(), 'demonstration : 2 points, 3 diapositives')
    text = page.inner_text('#scene')
    check('Seulement avant (1)' in text and 'En commun (1)' in text and 'Seulement apr\u00e8s (2)' in text, 'trois parts de la derniere transition')
    shot(page, 'photos-demo')
    page.locator('.panels section:nth-child(2) tbody tr').nth(1).click()
    check(page.input_value('#slider') == '1', 'clic sur une diapositive : on y va')
    page.click('.langs button[lang=en]')
    check('Only before (2)' in page.inner_text('#scene') and 'horizontal' in page.inner_text('#panels'), 'passage en anglais')
    page.click('.langs button[lang=fr]')
    page.keyboard.press('Home')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 6, 'solution invalide : 6 erreurs')
    page.locator('#issues button', has_text='La photo 1 est verticale').click()
    check('1 / 2' in stats(), 'clic sur une erreur : diapositive precedente')

    for name, count in (('b_lovely_landscapes', '80\u202f000'), ('d_pet_pictures', '90\u202f000'), ('e_shiny_selfies', '80\u202f000')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{count} photos')", timeout=60000)
        opened = time.time() - start
        elapsed = upload(page, 'ordre.out', in_order(ROOT / folder / f'donnees/{name}.txt'))
        check(valid(stats()) and opened < 8 and elapsed < 8, f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.click('#play')
        frames = page.evaluate("""new Promise(done => { let n = 0; const start = performance.now();
            (function f() { n++; if (performance.now() - start > 2000) done(n / 2); else requestAnimationFrame(f); })(); })""")
        page.click('#play')
        check(int(page.input_value('#slider')) > 0 and frames > 4, f'lecture animee : {frames:.0f} images par seconde')
        overview = page.locator('.carte canvas').nth(1)
        overview.scroll_into_view_if_needed()
        box = overview.bounding_box()
        page.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.5)
        page.mouse.move(box['x'] + box['width'] * 0.5 + 1, box['y'] + box['height'] * 0.5)
        page.wait_for_timeout(200)
        half = int(page.input_value('#slider')) / int(page.get_attribute('#slider', 'max'))
        check(0.4 < half < 0.6 and 'moyenne' in page.locator('.carte').nth(1).inner_text(), 'clic sur la courbe : milieu du diaporama')
        page.locator('.tag-part .chip').first.click()
        check('photo(s) la portent' in page.inner_text('#panels'), 'clic sur une etiquette')
        shot(page, f'photos-{name[0]}')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def in_order(path):
    """Charge d'essai, sans recherche : les horizontales dans l'ordre, puis les verticales deux par deux."""
    h, v = [], []
    for i, line in enumerate(path.read_text().split('\n')[1:]):
        if line:
            (h if line[0] == 'H' else v).append(str(i))
    out = h + [f'{v[i]} {v[i + 1]}' for i in range(0, len(v) - 1, 2)]
    return '\n'.join([str(len(out)), *out, '']).encode()


def engineering(browser):
    folder = '2021-finale-ingenierie'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '504 services dans 100 binaires' in page.inner_text('#panels'), 'instance seule : description')
    check(page.locator('.frise').is_hidden(), 'pas de frise sans solution')
    page.locator('.panels section:nth-child(2) tbody tr').first.click()
    check('Difficult\u00e9' in page.inner_text('.panels section:nth-child(1)'), 'clic sur une fonction : ses services')
    shot(page, 'ingenierie-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('/ 2')")
    page.keyboard.press('End')
    check(valid(stats()) and '2 / 2' in stats() and '220' in stats(), 'demonstration : 220 points, 2 fonctions')
    page.locator('.panels section:nth-child(2) tbody tr', has_text='bar').click()
    check('jour 9 : 20 points' in page.inner_text('#panels'), 'clic sur une fonction : son lancement')
    page.locator('.panels section:nth-child(1) tbody tr', has_text='sa').first.click()
    check('Service sa' in page.inner_text('.panels section:nth-child(1)'), 'clic sur un service')
    page.locator('.panels section:nth-child(3) tbody tr').nth(2).click()
    check('Binaire 2' in page.inner_text('.panels section:nth-child(1)') and '3 service(s)' in page.inner_text('.panels section:nth-child(1)'),
          'clic sur un binaire : ses services')
    page.locator('.frise canvas').scroll_into_view_if_needed()
    box = page.locator('.frise canvas').bounding_box()
    page.mouse.click(box['x'] + box['width'] * 0.7, box['y'] + 22 + 33)
    page.wait_for_timeout(100)
    check('difficult\u00e9 1 + 3 service(s) du binaire + 1 ing\u00e9nieur(s) d\u00e9j\u00e0 l\u00e0 = 5 jour(s)' in page.inner_text('#panels'),
          'clic sur une barre : calcul de la duree')
    shot(page, 'ingenierie-demo')
    page.keyboard.press('Home')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 6, 'solution invalide : 6 erreurs')
    page.locator('#issues button', has_text='impossible de coder bar').click()
    check('Ing\u00e9nieur 1' in page.inner_text('.panels section:nth-child(1)'), 'clic sur une erreur : ingenieur choisi')

    for name, count in (('c_constrained_optimisation', '1\u202f000 fonctions'), ('d_distinction', '10\u202f000 fonctions'),
                        ('e_expectation_maximisation', '100 fonctions'), ('f_five_thousand', '5\u202f000 fonctions'),
                        ('b_breadth_of_choice', '1\u202f000 fonctions')):
        start = time.time()
        page.select_option('#instance', f'donnees/{name}.in.txt')
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#panels').innerText.includes("
                               f"'{count}.')")
        opened = time.time() - start
        elapsed = upload(page, 'chargee.out', busy(ROOT / folder / f'donnees/{name}.in.txt'))
        check(valid(stats()) and opened < 8 and elapsed < 8, f'{name} ouverte en {opened:.1f} s, solution chargee en {elapsed:.1f} s')
        page.click('#play')
        frames = page.evaluate("""new Promise(done => { let n = 0; const start = performance.now();
            (function f() { n++; if (performance.now() - start > 2000) done(n / 2); else requestAnimationFrame(f); })(); })""")
        page.click('#play')
        check(int(page.input_value('#slider')) > 0 and frames > 4, f'lecture animee : {frames:.0f} images par seconde')
        page.click('#last')
        page.locator('.panels section:nth-child(2) tbody tr').first.click()
        check('Lanc\u00e9e au jour' in page.inner_text('#panels'), 'clic sur une fonction lancee')
        page.wait_for_timeout(200)
        shot(page, f'ingenierie-{name[0]}')
        for _ in range(8):
            page.click('.carte:not(.frise) .carte-zoom button >> nth=0')
        page.locator('.carte:not(.frise) canvas').scroll_into_view_if_needed()
        box = page.locator('.carte:not(.frise) canvas').bounding_box()
        page.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.5)
        page.mouse.move(box['x'] + box['width'] * 0.5 + 1, box['y'] + box['height'] * 0.5)
        page.wait_for_timeout(200)
        check('service(s)' in page.inner_text('.carte:not(.frise) .bulle'), 'infobulle sur un binaire')
        shot(page, f'ingenierie-{name[0]}-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def busy(path, most=600):
    """Charge d'essai, sans recherche : l'ingenieur 0 cree un binaire et y deplace le premier service ; les autres
    prennent les fonctions a tour de role, celles qui touchent le moins de binaires d'abord."""
    lines = iter(path.read_text().split('\n'))
    L, G, S, B, F, N = map(int, next(lines).split())
    services, home = [], {}
    for _ in range(S):
        name, b = next(lines).split()
        services.append(name)
        home[name] = int(b)
    features = []
    for _ in range(F):
        name, _, _, users = next(lines).split()
        features.append((name, int(users), next(lines).split()))
    order = sorted(features, key=lambda f: (len({home[s] for s in f[2]}), -f[1]))
    wait = min(L, N + max(1, sum(b == home[services[0]] for b in home.values())))
    home[services[0]] = B
    plans = [['new', f'move {services[0]} {B}']] + [[f'wait {wait}'] for _ in range(min(G, 200) - 1)]
    for i, (name, _, needed) in enumerate(order[:most]):
        plan = plans[i % len(plans)]
        for b in sorted({home[s] for s in needed}):
            if len(plan) < L:
                plan.append(f'impl {name} {b}')
    out = [str(len(plans))]
    for plan in plans:
        out += [str(len(plan)), *plan]
    return '\n'.join(out + ['']).encode()


def pizza_cut(browser):
    folder = '2017-entrainement-pizza'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '200 x 250' in stats(), 'instance seule : la pizza')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden")
    page.keyboard.press('End')
    check(valid(stats()) and '15' in stats() and '3 / 3' in stats(), 'demonstration : 15 points, 3 parts')
    page.locator('#panels tbody tr').nth(1).click()
    check('Part 1 : de [0, 2]' in page.inner_text('#panels'), 'clic sur une part : detail')
    shot(page, 'pizza-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button').first.click()
    page.wait_for_timeout(100)
    shot(page, 'pizza-erreur')

    page.select_option('#instance', 'donnees/big.in')
    page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('1000 x 1000')"
                           " || document.querySelector('#stats').innerText.includes('1\u202f000 x 1\u202f000')")
    buffer = strips(ROOT / folder / 'donnees/big.in')
    elapsed = upload(page, 'bandes.out', buffer)
    check(valid(stats()) and elapsed < 8, f'big, {buffer.count(10) - 1} parts chargees en {elapsed:.1f} s')
    page.click('#play')
    page.wait_for_timeout(1500)
    page.click('#play')
    check(int(page.input_value('#slider')) > 0, 'lecture animee')
    page.keyboard.press('End')
    shot(page, 'pizza-grande')
    for _ in range(9):
        page.click('.carte-zoom button >> nth=0')
    page.mouse.move(*map_point(page))
    page.wait_for_timeout(200)
    check('case [' in page.inner_text('.bulle'), 'infobulle au survol')
    shot(page, 'pizza-zoom')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def strips(path):
    """Charge d'essai, sans recherche : des bandes horizontales de H cases, gardees si elles sont valides."""
    lines = path.read_text().split('\n')
    R, C, L, H = map(int, lines[0].split())
    out = [f'{r} {c} {r} {c + H - 1}' for r in range(R) for c in range(0, C - H + 1, H)
           if L <= lines[r + 1][c:c + H].count('M') <= H - L]
    return '\n'.join([str(len(out)), *out, '']).encode()


def more_pizza(browser):
    folder = '2020-entrainement-pizza'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '4\u202f500' in stats(), 'instance seule : les sortes de pizza')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden")
    page.keyboard.press('End')
    check(valid(stats()) and '16 / 17' in stats() and '3 / 3' in stats(), 'demonstration : 16 points, 3 pizzas')
    page.locator('#panels tbody tr').nth(1).click()
    check('Pizza 2' in page.inner_text('#scene'), 'clic sur une pizza de la commande : detail')
    shot(page, 'more-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 5, 'solution invalide : 5 erreurs')
    page.locator('#issues button').last.click()
    page.wait_for_timeout(100)
    check('Pizza 1' in page.inner_text('#scene'), 'clic sur une erreur : pizza montree')
    page.select_option('#instance', 'donnees/e_also_big.in')
    page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('10\\u202f000')")
    lines = (ROOT / folder / 'donnees/e_also_big.in').read_text().split('\n')
    most, sizes = int(lines[0].split()[0]), list(map(int, lines[1].split()))
    picks, total = [], 0
    for i in range(len(sizes) - 1, -1, -1):
        if total + sizes[i] <= most:
            picks.append(i)
            total += sizes[i]
    elapsed = upload(page, 'glouton.out', f'{len(picks)}\n{" ".join(map(str, picks))}\n'.encode())
    page.keyboard.press('End')
    check(valid(stats()) and elapsed < 5, f'e_also_big, {len(picks)} pizzas chargees en {elapsed:.1f} s')
    page.mouse.move(*map_point(page))
    page.wait_for_timeout(100)
    check('Pizzas ' in page.inner_text('.bulle'), 'infobulle au survol')
    shot(page, 'more-grande')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def even_pizza(browser):
    folder = '2021-entrainement-pizza'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '500' in stats(), 'instance seule : les pizzas')
    shot(page, 'even-instance')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden")
    page.keyboard.press('End')
    check(valid(stats()) and '65' in stats() and '2 / 2' in stats(), 'demonstration : 65 points, 2 livraisons')
    check('7 x 7 = 49' in page.inner_text('#scene'), 'livraison affichee : 49 points')
    page.locator('#scene .chip:visible', has_text='mushroom').first.click()
    check('mushroom figure sur 3' in page.inner_text('#panels'), 'clic sur un ingredient : detail')
    shot(page, 'even-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 7, 'solution invalide : 7 erreurs')
    page.locator('#issues button').last.click()
    for name in ('c_many_ingredients', 'e_many_teams'):
        page.select_option('#instance', f'donnees/{name}.in')
        start = time.time()
        page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#message').hidden"
                               f" && document.querySelector('#name-problem').innerText !== ''")
        page.wait_for_function("document.querySelector('#stats').innerText.includes('10\\u202f000')"
                               " || document.querySelector('#stats').innerText.includes('100\\u202f000')", timeout=60000)
        opened = time.time() - start
        buffer = pizzas_in_order(ROOT / folder / f'donnees/{name}.in')
        elapsed = upload(page, 'ordre.out', buffer)
        page.keyboard.press('End')
        check(valid(stats()) and opened < 10 and elapsed < 8, f'{name} ouverte en {opened:.1f} s, solution en {elapsed:.1f} s')
        shot(page, f'even-{name[0]}')
    page.click('#first')
    page.click('#play')
    page.wait_for_timeout(1500)
    page.click('#play')
    check(int(page.input_value('#slider')) > 0, 'lecture animee')
    check(not errors, f'aucune erreur {errors}')
    page.close()


def pizzas_in_order(path):
    """Charge d'essai, sans recherche : les pizzas dans l'ordre, les equipes de 4 d'abord."""
    M, *teams = map(int, path.read_text().split('\n')[0].split())
    out, used = [], 0
    for size, count in ((4, teams[2]), (3, teams[1]), (2, teams[0])):
        for _ in range(count):
            if used + size <= M:
                out.append(' '.join(map(str, [size, *range(used, used + size)])))
                used += size
    return '\n'.join([str(len(out)), *out, '']).encode()


def one_pizza(browser):
    folder = '2022-entrainement-pizza'
    page, errors, stats = topic(browser, folder)
    check('sans solution' in stats() and '10' in stats(), 'instance seule : les clients')
    page.click('#demo')
    page.wait_for_function("!document.querySelector('#remove').hidden")
    check(valid(stats()) and '2 / 3' in stats(), 'demonstration : 2 points')
    cell = page.locator('.carte canvas').bounding_box()['width'] / 20
    x, y = map_point(page, 0, 0)
    page.mouse.click(x + 1.5 * cell, y + cell / 2 + (page.locator('.carte canvas').bounding_box()['height'] - cell) / 2)
    check('Client 1' in page.inner_text('#panels') and 'il manque' in page.inner_text('#panels'), 'clic sur un client : detail')
    page.locator('#panels tbody tr', has_text='basil').first.click()
    check('aim\u00e9 par 1 client(s), d\u00e9test\u00e9 par 1' in page.inner_text('#panels'), 'clic sur un ingredient : qui le cite')
    shot(page, 'one-demo')
    page.click('#remove')
    page.set_input_files('#file-solution', str(ROOT / folder / 'exemples/invalide.out'))
    page.wait_for_selector('#issues button')
    check('invalide' in stats() and page.locator('#issues button').count() == 4, 'solution invalide : 4 erreurs')
    page.locator('#issues button', has_text='deux fois').click()
    check('basil : aim' in page.inner_text('#panels'), 'clic sur une erreur : ingredient montre')
    page.select_option('#instance', 'donnees/d_difficult.in.txt')
    page.wait_for_function("document.querySelector('#remove').hidden && document.querySelector('#stats').innerText.includes('9\\u202f368')")
    lines = (ROOT / folder / 'donnees/d_difficult.in.txt').read_text().strip().split('\n')[1:]
    liked = dict.fromkeys(w for line in lines[::2] for w in line.split()[1:])
    hated = {w for line in lines[1::2] for w in line.split()[1:]}
    chosen = [w for w in liked if w not in hated]
    elapsed = upload(page, 'sans-haine.out', f'{len(chosen)} {" ".join(chosen)}\n'.encode())
    check(valid(stats()) and elapsed < 5, f'd_difficult, {len(chosen)} ingredients charges en {elapsed:.1f} s')
    page.mouse.move(*map_point(page))
    page.wait_for_timeout(100)
    check('Client ' in page.inner_text('.bulle'), 'infobulle au survol')
    shot(page, 'one-grande')
    check(not errors, f'aucune erreur {errors}')
    page.close()


TRIALS = {
    '2022-entrainement-pizza': one_pizza,
    '2021-entrainement-pizza': even_pizza,
    '2020-entrainement-pizza': more_pizza,
    '2017-entrainement-pizza': pizza_cut,
    '2021-finale-ingenierie': engineering,
    '2019-qualif-photos': photos,
    '2017-qualif-videos': videos,
    '2022-qualif-mentorat': mentorship,
    '2020-qualif-livres': books,
    '2019-finale-compilation': compilation,
    '2014-finale-street-view': street_view, '2015-qualif-data-center': data_center, '2016-finale-satellites': satellites,
    '2016-qualif-delivery': delivery, '2017-finale-routeurs': routers, '2018-finale-city-plan': city_plan,
    '2018-qualif-trajets': rides, '2020-finale-smartphones': smartphones, '2021-qualif-feux': signals,
    '2022-finale-pere-noel': santa
}

with sync_playwright() as p:
    browser = p.chromium.launch()
    check(sorted(TRIALS) == TOPICS, 'chaque sujet a son essai')
    pages = sys.argv[2:] or ['index.html'] + TOPICS
    for name in pages:
        for lang in ('fr', 'en'):
            for width in (1200, 390):
                visit(browser, name if name == 'index.html' else f'{name}/index.html', lang, width)
        if name in TRIALS:
            TRIALS[name](browser)
    browser.close()

print(f'{len(failures)} echec(s)')
sys.exit(1 if failures else 0)
