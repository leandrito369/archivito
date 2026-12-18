"""Pruebas E2E reales (Chromium y Firefox) de 0.5A (PR 2/3):
- Colecciones temáticas con vista dedicada y chips navegables (RF-22)
- Procedencia ampliada: lugar, precisión/fecha aproximada y estado físico (RF-23)
- Relación sobre -> cartas/fotos ordenadas, agrupación en Biblioteca general,
  navegación volver-al-sobre, reordenado de hojas y recuperación si el sobre
  pasa a papelera (RF-21).

Sólo usa imágenes PNG sintéticas generadas en memoria.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import unittest

from playwright.sync_api import expect, sync_playwright
from test_browser import png_bytes

ROOT = Path(__file__).resolve().parents[1]
IMG_ENV = png_bytes((188, 152, 108))
IMG_LETTER_1 = png_bytes((212, 188, 146))
IMG_LETTER_2 = png_bytes((175, 198, 214))
IMG_PHOTO = png_bytes((122, 174, 134))

DB_READY = "typeof db !== 'undefined' && db !== null"
ENV_TITLE = "Sobre de Bariloche"
LETTER_TITLE = "Carta de la montaña"
PHOTO_TITLE = "Foto del lago"
COL_VIAJES = "Viajes"
COL_ANIV = "Aniversarios"
SEL_TILES = "#collection .tile"
SEL_EDITOR_WRAP = "#editor-wrap"
SEL_VIEWER_TITLE = "#viewer-title"
SEL_VIEWER_CLOSE = "#viewer-close"
SEL_VIEW_ALL = '[data-view="all"]'
SEL_VIEW_COLLECTIONS = '[data-view="collections"]'
SEL_SEARCH = "#search"
SEL_REVEAL_OVERLAY = "#envelope-reveal-overlay"
SEL_OPEN_ENV = "#viewer-open-envelope"
SEL_BACK_ENV = "#viewer-back-to-envelope"


class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class OrganizationUiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietServer, directory=str(ROOT)))
        cls.thread = Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.http.server_port}/app/"
        cls.playwright = sync_playwright().start()
        cls.engines = {
            "chromium": cls.playwright.chromium.launch(headless=True),
            "firefox": cls.playwright.firefox.launch(headless=True),
        }

    @classmethod
    def tearDownClass(cls):
        for browser in cls.engines.values():
            browser.close()
        cls.playwright.stop()
        cls.http.shutdown()
        cls.http.server_close()

    def open_editor_base(self, page, title, kind, collections, place, condition):
        page.locator("#add-record").click()
        page.locator("#rec-title").fill(title)
        page.locator("#rec-kind").select_option(kind)
        page.locator("#rec-collections").fill(collections)
        page.locator("#rec-place").fill(place)
        if condition:
            page.locator("#rec-condition").select_option(condition)

    def save_editor(self, page):
        page.locator("#editor-save").click()
        expect(page.locator(SEL_EDITOR_WRAP)).to_have_class("dialogback hidden")

    def create_envelope(self, page):
        self.open_editor_base(page, ENV_TITLE, "envelope", COL_VIAJES, "Córdoba", "excellent")
        page.locator("#rec-date").fill("2025-03-10")
        page.locator("#rec-date-precision").select_option("month")
        page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
            "name": "sobre.png", "mimeType": "image/png", "buffer": IMG_ENV,
        })
        self.save_editor(page)

    def create_letter_in_envelope(self, page):
        self.open_editor_base(page, LETTER_TITLE, "letter", f"{COL_VIAJES}, {COL_ANIV}", "Bariloche", "worn")
        page.locator("#rec-date-precision").select_option("approx")
        page.locator("#rec-date-approx").fill("Verano 2025")
        page.locator("#rec-envelope").select_option(label=ENV_TITLE)
        page.locator("#rec-envelope-order").fill("1")
        page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
            "name": "hoja1.png", "mimeType": "image/png", "buffer": IMG_LETTER_1,
        })
        page.locator("#add-page").click()
        page.locator('#page-entries .pageentry').nth(1).locator('input[data-side="front"]').set_input_files({
            "name": "hoja2.png", "mimeType": "image/png", "buffer": IMG_LETTER_2,
        })
        # Reordenar hoja 2 hacia arriba y luego volverla abajo para verificar controles ↑/↓.
        page.locator("#page-entries .pageentry").nth(1).locator(".page-move-up").click()
        page.locator("#page-entries .pageentry").nth(0).locator(".page-move-down").click()
        self.save_editor(page)

    def create_photo_in_envelope(self, page):
        self.open_editor_base(page, PHOTO_TITLE, "photo", COL_VIAJES, "Bariloche", "good")
        page.locator("#rec-envelope").select_option(label=ENV_TITLE)
        page.locator("#rec-envelope-order").fill("2")
        page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
            "name": "foto.png", "mimeType": "image/png", "buffer": IMG_PHOTO,
        })
        self.save_editor(page)

    def verify_collections_view(self, page):
        expect(page.locator("#collections-badge")).to_have_text("2")
        page.locator(SEL_VIEW_COLLECTIONS).click()
        expect(page.locator("#collections-grid .collection-card")).to_have_count(2)
        page.locator(f'#collections-grid .collection-card[data-collection="{COL_VIAJES}"]').click()
        expect(page.locator(SEL_TILES)).to_have_count(3)
        expect(page.locator("#collection-info")).to_contain_text(COL_VIAJES)
        page.locator("#collection-back").click()
        expect(page.locator("#collections-grid .collection-card")).to_have_count(2)

    def verify_envelope_viewer_flow(self, page):
        page.locator(SEL_VIEW_ALL).click()
        expect(page.locator(SEL_TILES)).to_have_count(1)
        page.locator(SEL_TILES).first.click()
        expect(page.locator(SEL_VIEWER_TITLE)).to_have_text(ENV_TITLE)
        expect(page.locator("#viewer-meta")).to_contain_text("Marzo 2025")
        expect(page.locator("#viewer-meta")).to_contain_text("Córdoba")
        expect(page.locator("#viewer-meta")).to_contain_text("Impecable")
        expect(page.locator(SEL_OPEN_ENV)).to_be_visible()
        expect(page.locator("#envelope-seal-btn")).to_be_visible()
        items = page.locator("#viewer-envelope-list .envelope-content-btn")
        expect(items).to_have_count(2)
        expect(items.nth(0)).to_contain_text(f"1. {LETTER_TITLE}")
        expect(items.nth(1)).to_contain_text(f"2. {PHOTO_TITLE}")

        # Disparar animación 3D desde el sello de lacre sobre el sobre y desvelar la carta 1.
        page.locator("#envelope-seal-btn").click()
        overlay = page.locator(SEL_REVEAL_OVERLAY)
        expect(overlay).to_be_visible()
        expect(overlay).to_have_attribute("data-phase", "flipping", timeout=3000)
        sampled_base = overlay.evaluate("el => el.style.getPropertyValue('--env-base').trim()")
        self.assertEqual(sampled_base, "#bc986c")
        expect(overlay).to_have_attribute("data-phase", "opening", timeout=3500)
        expect(page.locator(SEL_VIEWER_TITLE)).to_have_text(LETTER_TITLE, timeout=9000)
        expect(overlay).to_be_hidden()
        expect(page.locator("#viewer-meta")).to_contain_text("Verano 2025")
        expect(page.locator("#viewer-meta")).to_contain_text("Bariloche")
        expect(page.locator("#viewer-meta")).to_contain_text("Con desgaste / dobleces")
        expect(page.locator("#viewer-envelope-bar")).to_be_visible()
        expect(page.locator("#viewer-env-pos")).to_have_text("1 / 2")

        # Pasar al 2do recuerdo dentro del sobre y volver al sobre.
        page.locator("#viewer-env-next").click()
        expect(page.locator(SEL_VIEWER_TITLE)).to_have_text(PHOTO_TITLE)
        expect(page.locator("#viewer-env-pos")).to_have_text("2 / 2")
        page.locator(SEL_BACK_ENV).click()
        expect(page.locator(SEL_VIEWER_TITLE)).to_have_text(ENV_TITLE)

        # Disparar apertura desde el botón lateral "Abrir sobre" y usar "Saltar".
        page.locator(SEL_OPEN_ENV).click()
        expect(page.locator(SEL_REVEAL_OVERLAY)).to_be_visible()
        page.locator("#envelope-reveal-skip").click()
        expect(page.locator(SEL_VIEWER_TITLE)).to_have_text(LETTER_TITLE)

        # Volver al sobre, iniciar animación y cancelar limpiamente con Escape.
        page.locator(SEL_BACK_ENV).click()
        expect(page.locator(SEL_VIEWER_TITLE)).to_have_text(ENV_TITLE)
        page.locator(SEL_OPEN_ENV).click()
        expect(page.locator(SEL_REVEAL_OVERLAY)).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#viewer-wrap")).to_have_class("viewer-back hidden")
        expect(page.locator(SEL_REVEAL_OVERLAY)).to_be_hidden()

    def verify_trash_unhides_children(self, page):
        page.on("dialog", lambda d: d.accept())
        page.locator(SEL_VIEW_ALL).click()
        page.locator(SEL_TILES).first.click()
        page.locator("#delete-record").click()
        # Con el sobre en papelera, sus dos recuerdos reaparecen en Biblioteca.
        expect(page.locator(SEL_TILES)).to_have_count(2)
        page.locator('[data-view="trash"]').click()
        page.locator("#trash-list .trash-restore").first.click()
        page.locator(SEL_VIEW_ALL).click()
        expect(page.locator(SEL_TILES)).to_have_count(1)

    def run_engine(self, browser):
        ctx = browser.new_context()
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        try:
            page.goto(self.base, wait_until="networkidle")
            page.wait_for_function(DB_READY)

            self.create_envelope(page)
            self.create_letter_in_envelope(page)
            self.create_photo_in_envelope(page)

            # En Biblioteca general (sin filtros): solo aparece el sobre con badge "2 recuerdos adentro".
            expect(page.locator("#stat-count")).to_have_text("3")
            expect(page.locator(SEL_TILES)).to_have_count(1)
            expect(page.locator(SEL_TILES).first).to_contain_text("2 recuerdos adentro")

            # Al buscar por lugar o título, las piezas dentro del sobre aparecen con su chip "En: ...".
            page.locator(SEL_SEARCH).fill("Bariloche")
            expect(page.locator(SEL_TILES)).to_have_count(3)
            page.locator(SEL_SEARCH).fill("montaña")
            expect(page.locator(SEL_TILES)).to_have_count(1)
            expect(page.locator(SEL_TILES).first).to_contain_text(f"En: {ENV_TITLE}")
            page.locator(SEL_SEARCH).fill("")
            expect(page.locator(SEL_TILES)).to_have_count(1)

            # En vista Cartas aparece la carta suelta con el chip del sobre.
            page.locator('[data-view="letter"]').click()
            expect(page.locator(SEL_TILES)).to_have_count(1)
            expect(page.locator(SEL_TILES).first).to_contain_text(LETTER_TITLE)

            self.verify_collections_view(page)
            self.verify_envelope_viewer_flow(page)

            # Persistencia tras recarga completa.
            page.reload(wait_until="networkidle")
            page.wait_for_function(DB_READY)
            expect(page.locator("#stat-count")).to_have_text("3")
            expect(page.locator(SEL_TILES)).to_have_count(1)
            expect(page.locator("#collections-badge")).to_have_text("2")

            self.verify_trash_unhides_children(page)
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_organization_ui_chromium(self):
        self.run_engine(self.engines["chromium"])

    def test_organization_ui_firefox(self):
        self.run_engine(self.engines["firefox"])


if __name__ == "__main__":
    unittest.main()
