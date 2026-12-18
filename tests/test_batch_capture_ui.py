"""Pruebas E2E en Chromium real para RF-26: captura por cámara y carga en lote móvil."""
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import unittest

from playwright.sync_api import expect, sync_playwright
from test_browser import png_bytes
from test_digitalizacion import tilted_letter_png

ROOT = Path(__file__).resolve().parents[1]


class NoLogHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class BatchCaptureUiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0),
                                       partial(NoLogHandler, directory=str(ROOT)))
        cls.thread = Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.http.server_port}/app"
        cls.engine = sync_playwright().start()
        cls.browser = cls.engine.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.engine.stop()
        cls.http.shutdown()
        cls.http.server_close()

    def test_biblioteca_carga_en_lote_frente_reverso_y_camara(self):
        img1 = png_bytes((220, 180, 140))
        img2 = png_bytes((180, 210, 160))
        img3 = png_bytes((150, 175, 220))
        img4 = png_bytes((210, 150, 190))

        context = self.browser.new_context()
        try:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.goto(f"{self.base}/index.html")
            page.locator("#add-record").click()
            expect(page.locator("#editor-wrap")).to_be_visible()

            self.assertEqual(page.locator("#camera-capture-input").get_attribute("capture"), "environment")
            self.assertIsNotNone(page.locator("#batch-upload-input").get_attribute("multiple"))

            page.locator("#rec-title").fill("Carta en lote móvil")
            page.locator("#rec-optimize").uncheck()
            page.locator("#batch-pair-mode").select_option("front-back")

            # Cargar 3 fotos desordenadas por nombre: debe ordenarlas naturalmente en 2 hojas (F/R + F).
            page.locator("#batch-upload-input").set_input_files([
                {"name": "hoja_2.png", "mimeType": "image/png", "buffer": img2},
                {"name": "hoja_1.png", "mimeType": "image/png", "buffer": img1},
                {"name": "hoja_3.png", "mimeType": "image/png", "buffer": img3},
            ])
            expect(page.locator("#batch-capture-status")).to_contain_text(
                "Lote cargado: 3 fotos en 2 hojas (frente y reverso)."
            )
            expect(page.locator("#page-entries .pageentry")).to_have_count(2)

            # Captura posterior con la cámara debe completar el reverso pendiente de la hoja 2.
            page.locator("#camera-capture-input").set_input_files({
                "name": "cam_reverso_2.png", "mimeType": "image/png", "buffer": img4
            })
            expect(page.locator("#batch-capture-status")).to_contain_text(
                "Foto capturada en hoja 2 (reverso)."
            )
            expect(page.locator("#page-entries .pageentry")).to_have_count(2)

            page.locator("#editor-save").click()
            expect(page.locator("#editor-wrap")).to_be_hidden(timeout=20000)

            saved = page.evaluate("""async () => {
                const db = await new Promise((res, rej) => {
                    const req = indexedDB.open('nuestro-archivo-cartas-v1', 1);
                    req.onsuccess = () => res(req.result);
                    req.onerror = () => rej(req.error);
                });
                try {
                    const all = await new Promise((res, rej) => {
                        const r = db.transaction('letters', 'readonly').objectStore('letters').getAll();
                        r.onsuccess = () => res(r.result);
                        r.onerror = () => rej(r.error);
                    });
                    const rec = all.find(x => x.title === 'Carta en lote móvil');
                    return {
                        pages: rec.pages.map(p => ({
                            frontSha256: p.frontSha256,
                            backSha256: p.backSha256,
                            hasFront: p.front instanceof Blob,
                            hasBack: p.back instanceof Blob,
                        }))
                    };
                } finally { db.close(); }
            }""")
            self.assertEqual(len(saved["pages"]), 2)
            self.assertEqual(saved["pages"][0]["frontSha256"], hashlib.sha256(img1).hexdigest())
            self.assertEqual(saved["pages"][0]["backSha256"], hashlib.sha256(img2).hexdigest())
            self.assertEqual(saved["pages"][1]["frontSha256"], hashlib.sha256(img3).hexdigest())
            self.assertEqual(saved["pages"][1]["backSha256"], hashlib.sha256(img4).hexdigest())
            self.assertEqual(errors, [])
        finally:
            context.close()

    def test_digitalizador_lote_multihoja_y_camara(self):
        tilted, _, _ = tilted_letter_png()
        plain1 = png_bytes((190, 165, 130))
        plain2 = png_bytes((140, 175, 200))

        context = self.browser.new_context()
        try:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.goto(f"{self.base}/digitalizar.html")

            self.assertEqual(page.locator("#camera-file").get_attribute("capture"), "environment")
            self.assertIsNotNone(page.locator("#file").get_attribute("multiple"))

            # Cargar 2 fotos en lote y sumar una tercera desde la cámara.
            page.locator("#file").set_input_files([
                {"name": "carta_2.png", "mimeType": "image/png", "buffer": plain1},
                {"name": "carta_1.png", "mimeType": "image/png", "buffer": tilted},
            ])
            expect(page.locator("#batch-bar")).to_be_visible(timeout=20000)
            expect(page.locator("#batch-summary")).to_contain_text("Hoja 1 de 2")
            expect(page.locator("#save-archive")).to_be_disabled()

            page.locator("#camera-file").set_input_files({
                "name": "cam_3.png", "mimeType": "image/png", "buffer": plain2
            })
            expect(page.locator("#batch-summary")).to_contain_text("Hoja 3 de 3", timeout=20000)

            page.locator("#batch-auto-all").click()
            expect(page.locator("#batch-summary")).to_contain_text("3/3 listas", timeout=30000)
            expect(page.locator("#save-archive")).to_be_enabled(timeout=20000)
            expect(page.locator("#save-archive")).to_have_text("Guardar carta (3 hojas)")

            page.locator("#rec-title").fill("Carta escaneada en lote")
            page.locator("#save-archive").click()
            expect(page.locator("#status")).to_contain_text("Lote guardado en la biblioteca local (3 hojas", timeout=20000)
            expect(page.locator("#save-archive")).to_have_text("Guardada ✓")

            saved = page.evaluate("""async () => {
                const db = await new Promise((res, rej) => {
                    const req = indexedDB.open('nuestro-archivo-cartas-v1', 1);
                    req.onsuccess = () => res(req.result);
                    req.onerror = () => rej(req.error);
                });
                try {
                    const all = await new Promise((res, rej) => {
                        const r = db.transaction('letters', 'readonly').objectStore('letters').getAll();
                        r.onsuccess = () => res(r.result);
                        r.onerror = () => rej(r.error);
                    });
                    const rec = all.find(x => x.title === 'Carta escaneada en lote');
                    return {
                        schemaVersion: rec.schemaVersion,
                        count: rec.pages.length,
                        shas: rec.pages.map(p => p.frontSha256),
                        allHaveDerived: rec.pages.every(p => p.frontDerived instanceof Blob && p.thumb instanceof Blob && Boolean(p.frontCrop)),
                    };
                } finally { db.close(); }
            }""")
            self.assertEqual(saved["schemaVersion"], 3)
            self.assertEqual(saved["count"], 3)
            self.assertTrue(saved["allHaveDerived"])
            self.assertEqual(saved["shas"], [
                hashlib.sha256(tilted).hexdigest(),
                hashlib.sha256(plain1).hexdigest(),
                hashlib.sha256(plain2).hexdigest(),
            ])
            self.assertEqual(errors, [])
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()
