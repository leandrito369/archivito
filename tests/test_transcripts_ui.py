"""Pruebas E2E en navegador real (Chromium y Firefox) de 0.5B PR 1/3 (RF-27):
transcripción manual editable por cara (frente/reverso y multi-hoja), búsqueda
en biblioteca (incluyendo cartas dentro de sobres), persistencia en IndexedDB
y conservación al editar metadatos del recuerdo.
"""
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_browser import png_bytes

APP_DIR = Path(__file__).resolve().parent.parent / "app"

IMG_ENV = png_bytes((182, 160, 128))
IMG_P1_FRONT = png_bytes((220, 200, 165))
IMG_P1_BACK = png_bytes((208, 190, 158))
IMG_P2_FRONT = png_bytes((212, 198, 174))

DB_READY = "typeof db !== 'undefined' && db !== null"
ENV_TITLE = "Sobre azul"
LETTER_TITLE = "Carta del faro"
SEL_TILES = "#collection .tile"
SEL_EDITOR_WRAP = "#editor-wrap"
SEL_SEARCH = "#search"


class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class TranscriptsUiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(QuietServer, directory=str(APP_DIR))
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.http.server_address[1]
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}/index.html"
        cls.playwright = sync_playwright().start()
        cls.engines = {
            "chromium": cls.playwright.chromium.launch(),
            "firefox": cls.playwright.firefox.launch(),
        }

    @classmethod
    def tearDownClass(cls):
        for browser in cls.engines.values():
            browser.close()
        cls.playwright.stop()
        cls.http.shutdown()
        cls.http.server_close()

    def seed_envelope_and_letter(self, page):
        # 1. Crear sobre
        page.locator("#add-record").click()
        page.locator("#rec-title").fill(ENV_TITLE)
        page.locator("#rec-kind").select_option("envelope")
        page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
            "name": "sobre.png", "mimeType": "image/png", "buffer": IMG_ENV,
        })
        page.locator("#editor-save").click()
        expect(page.locator(SEL_EDITOR_WRAP)).to_have_class("dialogback hidden")

        # 2. Crear carta de 2 hojas (hoja 1 frente+reverso, hoja 2 frente) dentro del sobre
        page.locator("#add-record").click()
        page.locator("#rec-title").fill(LETTER_TITLE)
        page.locator("#rec-kind").select_option("letter")
        env_id = page.locator("#rec-envelope option").nth(1).get_attribute("value")
        page.locator("#rec-envelope").select_option(env_id)
        page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
            "name": "h1-frente.png", "mimeType": "image/png", "buffer": IMG_P1_FRONT,
        })
        page.locator('#page-entries input[type="file"]').nth(1).set_input_files({
            "name": "h1-reverso.png", "mimeType": "image/png", "buffer": IMG_P1_BACK,
        })
        page.locator("#add-page").click()
        page.locator('#page-entries input[type="file"]').nth(2).set_input_files({
            "name": "h2-frente.png", "mimeType": "image/png", "buffer": IMG_P2_FRONT,
        })
        page.locator("#editor-save").click()
        expect(page.locator(SEL_EDITOR_WRAP)).to_have_class("dialogback hidden")

    def save_active_transcript(self, page, text):
        page.locator("#transcript-edit").click()
        expect(page.locator("#transcript-form")).to_be_visible()
        page.locator("#viewer-transcript-input").fill(text)
        page.locator("#transcript-save").click()
        expect(page.locator("#transcript-form")).to_be_hidden()

    def run_engine(self, browser):
        ctx = browser.new_context()
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        try:
            page.goto(self.base, wait_until="networkidle")
            page.wait_for_function(DB_READY)
            self.seed_envelope_and_letter(page)

            # Abrir la carta directamente desde la vista Cartas
            page.locator('[data-view="letter"]').click()
            expect(page.locator(SEL_TILES)).to_have_count(1)
            page.locator(SEL_TILES).first.click()
            expect(page.locator("#viewer-transcript-section")).to_be_visible()
            expect(page.locator("#viewer-transcript-pos")).to_have_text("Hoja 1 · Frente")
            expect(page.locator("#viewer-transcript-body")).to_contain_text("Sin transcripción")

            # Transcribir Hoja 1 Frente
            self.save_active_transcript(page, "Querida,\nCaminamos hasta el faro viejo.")
            expect(page.locator("#viewer-transcript-body")).to_contain_text("faro viejo")
            expect(page.locator("#transcript-tab-front")).to_have_text("Frente •")
            expect(page.locator("#transcript-copy")).to_be_visible()

            # Cambiar a Reverso desde la pestaña y transcribir Hoja 1 Reverso
            page.locator("#transcript-tab-back").click()
            expect(page.locator("#viewer-transcript-pos")).to_have_text("Hoja 1 · Reverso")
            expect(page.locator("#transcript-tab-back")).to_have_attribute("aria-pressed", "true")
            self.save_active_transcript(page, "PD secreta: constelación austral.")
            expect(page.locator("#viewer-transcript-body")).to_contain_text("constelación austral")
            expect(page.locator("#transcript-tab-back")).to_have_text("Reverso •")

            # Pasar a Hoja 2 y transcribir Hoja 2 Frente
            page.locator("#next-page").click()
            expect(page.locator("#viewer-transcript-pos")).to_have_text("Hoja 2 · Frente")
            self.save_active_transcript(page, "Segunda hoja: brisa marina en la costa.")
            expect(page.locator("#viewer-transcript-body")).to_contain_text("brisa marina")

            # Cerrar visor y comprobar chip "✎ 3 caras" y búsqueda desde Biblioteca general
            page.locator("#viewer-close").click()
            expect(page.locator(SEL_TILES).first).to_contain_text("✎ 3 caras")

            page.locator('[data-view="all"]').click()
            # Sin búsqueda, la carta está agrupada dentro del sobre (1 tile)
            expect(page.locator(SEL_TILES)).to_have_count(1)
            # Buscar por palabra del reverso de hoja 1 encuentra la carta aunque esté dentro del sobre
            page.locator(SEL_SEARCH).fill("constelación")
            expect(page.locator(SEL_TILES)).to_have_count(1)
            expect(page.locator(SEL_TILES).first).to_contain_text(LETTER_TITLE)
            # Buscar por palabra de hoja 2 también la encuentra
            page.locator(SEL_SEARCH).fill("brisa marina")
            expect(page.locator(SEL_TILES)).to_have_count(1)
            expect(page.locator(SEL_TILES).first).to_contain_text(LETTER_TITLE)
            page.locator(SEL_SEARCH).fill("")

            # Editar metadatos de la carta en el editor no borra las transcripciones
            page.locator('[data-view="letter"]').click()
            page.locator(SEL_TILES).first.click()
            page.locator("#edit-record").click()
            page.locator("#rec-note").fill("Nota actualizada")
            page.locator("#editor-save").click()
            expect(page.locator(SEL_EDITOR_WRAP)).to_have_class("dialogback hidden")

            # Recargar página y comprobar persistencia íntegra en IndexedDB
            page.reload(wait_until="networkidle")
            page.wait_for_function(DB_READY)
            page.locator('[data-view="letter"]').click()
            expect(page.locator(SEL_TILES).first).to_contain_text("✎ 3 caras")
            page.locator(SEL_TILES).first.click()
            expect(page.locator("#viewer-transcript-body")).to_contain_text("faro viejo")
            page.locator("#show-back").click()
            expect(page.locator("#viewer-transcript-body")).to_contain_text("constelación austral")

            # Borrar transcripción de reverso (guardando vacío) y verificar actualización a 2 caras
            self.save_active_transcript(page, "   ")
            expect(page.locator("#viewer-transcript-body")).to_contain_text("Sin transcripción")
            expect(page.locator("#transcript-tab-back")).to_have_text("Reverso")
            page.locator("#viewer-close").click()
            expect(page.locator(SEL_TILES).first).to_contain_text("✎ 2 caras")

            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_transcripts_ui_chromium(self):
        self.run_engine(self.engines["chromium"])

    def test_transcripts_ui_firefox(self):
        self.run_engine(self.engines["firefox"])


if __name__ == "__main__":
    unittest.main()
