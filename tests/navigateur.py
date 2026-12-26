"""Essai dans un vrai navigateur (voir AGENTS.md). Usage : python3 tests/navigateur.py [dossier des captures]

Ouvre la page de resume et chaque visualiseur en file://, dans les deux langues, en large et en etroit :
aucune erreur, aucun texte non traduit, aucun debordement. Puis essaie Delivery a la main.
"""
import pathlib
import re
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
TOPICS = sorted(p.parent.name for p in ROOT.glob('[0-9]*/index.html'))
failures = []


def check(ok, what):
    print('ok   ' if ok else 'ECHEC', what)
    if not ok:
        failures.append(what)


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
    raw = re.findall(r'(?<![\w./])(?:app|time|stat|issues|map|sim|out|panel|col|legend|state)\.[a-z]\w*|\{\w+\}', text)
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
    check('valide' in stats(), 'demonstration : 194 points, valide')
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


with sync_playwright() as p:
    browser = p.chromium.launch()
    for path in ['index.html'] + [f'{t}/index.html' for t in TOPICS]:
        for lang in ('fr', 'en'):
            for width in (1200, 390):
                visit(browser, path, lang, width)
    delivery(browser)
    browser.close()

print(f'{len(failures)} echec(s)')
sys.exit(1 if failures else 0)
