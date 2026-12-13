"""Pruebas E2E reales (Chromium y Firefox) de 0.4B complemento:
- Persistencia de SHA-256 en IndexedDB y verificación física de integridad (RF-14)
- Detector de duplicados por hash en editor e panel de Integridad (RF-29)
- Papelera recuperable, deshacer, restauración, vaciado y preservación en respaldo v4 (RF-24)

Sólo usa imágenes PNG sintéticas generadas en memoria.
"""
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import unittest

from playwright.sync_api import expect, sync_playwright
from test_browser import png_bytes

ROOT = Path(__file__).resolve().parents[1]
IMG_A = png_bytes((190, 95, 72))
IMG_B = png_bytes((74, 148, 178))
IMG_C = png_bytes((118, 166, 88))
PASSPHRASE = "clave-sintetica-papelera-integridad-2026"
DB_READY = "typeof db !== 'undefined' && db !== null"
ORIG_TITLE = "Carta Original A"
DUP_TITLE = "Carta Duplicada A2"
LEGACY_TITLE = "Carta Heredada Sin Hash"
SEL_COUNT = "#stat-count"
SEL_TRASH_BADGE = "#trash-badge"
SEL_DUP_BADGE = "#dup-badge"
SEL_TRASH_VIEW = '[data-view="trash"]'
SEL_TILES = "#collection .tile"


class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class PreservationAndTrashTests(unittest.TestCase):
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

    def create_record(self, page, title, front_bytes, back_bytes=None):
        page.locator("#add-record").click()
        page.locator("#rec-title").fill(title)
        page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
            "name": "frente.png", "mimeType": "image/png", "buffer": front_bytes,
        })
        if back_bytes is not None:
            page.locator('#page-entries input[type="file"]').nth(1).set_input_files({
                "name": "reverso.png", "mimeType": "image/png", "buffer": back_bytes,
            })
        page.locator("#editor-save").click()
        expect(page.locator("#editor-wrap")).to_have_class("dialogback hidden")

    def run_engine(self, browser):
        ctx = browser.new_context(accept_downloads=True)
        ctx_restore = browser.new_context(accept_downloads=True)
        try:
            page = ctx.new_page()
            page.on("dialog", lambda d: d.accept())
            page.goto(self.base)
            page.wait_for_function(DB_READY)

            # 1. Crear recuerdo y verificar SHA-256 persistido de frente y reverso en IndexedDB.
            self.create_record(page, ORIG_TITLE, IMG_A, IMG_B)
            expect(page.locator(SEL_COUNT)).to_have_text("1")

            sha_a = hashlib.sha256(IMG_A).hexdigest()
            sha_b = hashlib.sha256(IMG_B).hexdigest()
            saved = page.evaluate("""async () => {
              const r = (await all())[0];
              return {
                id: r.id,
                deletedAt: r.deletedAt ?? null,
                frontSha256: r.pages[0].frontSha256,
                backSha256: r.pages[0].backSha256
              };
            }""")
            self.assertIsNone(saved["deletedAt"])
            self.assertEqual(saved["frontSha256"], sha_a)
            self.assertEqual(saved["backSha256"], sha_b)

            # Visor muestra huella SHA-256 persistida dentro del desplegable técnico.
            page.locator(SEL_TILES).click()
            page.locator("#viewer-tech > summary").click()
            expect(page.locator("#viewer-hash")).to_contain_text(sha_a[:8])
            expect(page.locator("#viewer-hash")).to_contain_text(sha_b[:8])
            page.locator("#viewer-close").click()

            # 2. Subir la misma foto IMG_A en un segundo recuerdo: aviso inline no bloqueante + badge duplicados.
            page.locator("#add-record").click()
            page.locator("#rec-title").fill(DUP_TITLE)
            page.locator('#page-entries input[type="file"]').nth(0).set_input_files({
                "name": "copia.png", "mimeType": "image/png", "buffer": IMG_A,
            })
            expect(page.locator("#page-entries .dup-warning").nth(0)).to_be_visible(timeout=10000)
            expect(page.locator("#page-entries .dup-warning").nth(0)).to_contain_text(ORIG_TITLE)
            page.locator("#editor-save").click()
            expect(page.locator(SEL_COUNT)).to_have_text("2")
            expect(page.locator(SEL_DUP_BADGE)).to_have_text("1")

            # 3. Panel de Integridad (desde el cajón de herramientas): verificación SHA-256 física.
            page.locator("#tools-drawer > summary").click()
            page.locator('[data-view="integrity"]').click()
            expect(page.locator("#int-dups")).to_have_text("1")
            expect(page.locator("#duplicates-list .dup-card")).to_have_count(1)
            page.locator("#run-integrity-check").click()
            expect(page.locator("#int-verified")).to_contain_text("OK (3)", timeout=10000)

            # Inyectar un recuerdo heredado sin SHA-256 y completar hashes faltantes sin alterar bytes.
            sha_c = hashlib.sha256(IMG_C).hexdigest()
            page.evaluate("""async (bytesArr) => {
              const blob = new Blob([new Uint8Array(bytesArr)], { type: 'image/png' });
              const legacy = {
                id: 'legacy-sin-sha', schemaVersion: 3, kind: 'letter',
                title: 'Carta Heredada Sin Hash', date: '2025-05-05',
                from: '', to: '', note: '', tags: [], favorite: false,
                createdAt: '2025-05-05T10:00:00.000Z', updatedAt: '2025-05-05T10:00:00.000Z',
                pages: [{ id: 'p-leg', caption: '', front: blob, back: null, thumb: null }],
                front: blob, back: null, thumb: null
              };
              await tx('readwrite', s => s.put(legacy));
              await refresh();
            }""", list(IMG_C))
            expect(page.locator("#backfill-hashes")).to_be_enabled()
            expect(page.locator("#backfill-hashes")).to_contain_text("(1)")
            page.locator("#backfill-hashes").click()
            expect(page.locator("#message")).to_contain_text("1 recuerdo(s)", timeout=10000)
            legacy_sha = page.evaluate("""async () => {
              const r = (await all()).find(x => x.id === 'legacy-sin-sha');
              return r.pages[0].frontSha256;
            }""")
            self.assertEqual(legacy_sha, sha_c)

            # Mover el duplicado a la papelera desde la tarjeta de duplicados.
            dup_row = page.locator("#duplicates-list .dup-occ", has_text=DUP_TITLE)
            dup_row.locator(".dup-trash").click()
            expect(page.locator(SEL_COUNT)).to_have_text("2")
            expect(page.locator(SEL_TRASH_BADGE)).to_have_text("1")
            expect(page.locator(SEL_DUP_BADGE)).to_be_hidden()
            expect(page.locator("#undo-trash")).to_be_visible()

            # 4. Probar Deshacer inmediato desde el banner.
            page.locator("#undo-trash").click()
            expect(page.locator(SEL_COUNT)).to_have_text("3")
            expect(page.locator(SEL_TRASH_BADGE)).to_be_hidden()
            expect(page.locator(SEL_DUP_BADGE)).to_have_text("1")

            # 5. Mover duplicado a papelera desde el visor y comprobar persistencia tras recarga.
            page.locator('[data-view="all"]').click()
            page.locator(SEL_TILES, has_text=DUP_TITLE).click()
            page.locator("#delete-record").click()
            expect(page.locator("#viewer-wrap")).to_have_class("viewer-back hidden")
            expect(page.locator(SEL_COUNT)).to_have_text("2")
            expect(page.locator(SEL_TRASH_BADGE)).to_have_text("1")

            page.reload()
            page.wait_for_function(DB_READY)
            expect(page.locator(SEL_COUNT)).to_have_text("2")
            expect(page.locator(SEL_TRASH_BADGE)).to_have_text("1")

            # Abrir en vista Papelera y verificar modo lectura/restauración en visor + bloqueo en digitalizar.
            page.locator(SEL_TRASH_VIEW).click()
            expect(page.locator("#trash-list .trash-card")).to_have_count(1)
            trashed_id = page.locator("#trash-list .trash-card").first.get_attribute("data-id")
            page.locator("#trash-list .trash-open").first.click()
            expect(page.locator("#viewer-trash-banner")).to_be_visible()
            expect(page.locator("#viewer-actions")).to_be_hidden()
            expect(page.locator("#viewer-trash-actions")).to_be_visible()
            page.locator("#viewer-close").click()

            # Intentar digitalizar un recuerdo en papelera debe rechazarse sin mutarlo.
            page_id = page.evaluate("""async (id) => {
              const r = (await all()).find(x => x.id === id);
              return r.pages[0].id;
            }""", trashed_id)
            page.goto(f"{self.base}digitalizar.html?recuerdo={trashed_id}&hoja={page_id}&cara=front")
            expect(page.locator("#status")).to_contain_text("en la papelera", timeout=10000)
            expect(page.locator("#save-archive")).to_be_disabled()

            # 6. Respaldo v4 preserva tanto activos como papelera y persiste hashes SHA-256 al restaurar.
            page.goto(self.base + "respaldo-v4.html")
            expect(page.locator("#diag-collection")).to_contain_text("1 en papelera", timeout=10000)
            page.locator("#export-password").fill(PASSPHRASE)
            page.locator("#export-confirm").fill(PASSPHRASE)
            with page.expect_download(timeout=60000) as dl:
                page.locator("#export-button").click()
            backup_bytes = Path(dl.value.path()).read_bytes()

            restored_page = ctx_restore.new_page()
            restored_page.goto(self.base + "respaldo-v4.html")
            restored_page.locator("#backup-file").set_input_files({
                "name": "con-papelera.archivito", "mimeType": "application/json", "buffer": backup_bytes,
            })
            restored_page.locator("#import-password").fill(PASSPHRASE)
            restored_page.locator("#import-button").click()
            expect(restored_page.locator("#status")).to_contain_text("Restauración v4 exitosa: 3 recuerdos", timeout=60000)

            restored_page.goto(self.base)
            restored_page.wait_for_function(DB_READY)
            expect(restored_page.locator(SEL_COUNT)).to_have_text("2")
            expect(restored_page.locator(SEL_TRASH_BADGE)).to_have_text("1")
            restored_hashes = restored_page.evaluate("""async () => {
              const rows = await all();
              return rows.map(r => ({
                title: r.title,
                trashed: ArchivitoPreservation.isTrashed(r),
                frontSha256: r.pages[0].frontSha256
              }));
            }""")
            by_title = {r["title"]: r for r in restored_hashes}
            self.assertEqual(by_title[ORIG_TITLE]["frontSha256"], sha_a)
            self.assertFalse(by_title[ORIG_TITLE]["trashed"])
            self.assertEqual(by_title[DUP_TITLE]["frontSha256"], sha_a)
            self.assertTrue(by_title[DUP_TITLE]["trashed"])
            self.assertEqual(by_title[LEGACY_TITLE]["frontSha256"], sha_c)

            # 7. Restaurar desde papelera y luego probar borrado definitivo y vaciado atómico.
            page.goto(self.base)
            page.wait_for_function(DB_READY)
            page.locator(SEL_TRASH_VIEW).click()
            page.locator("#trash-list .trash-restore").first.click()
            expect(page.locator(SEL_COUNT)).to_have_text("3")
            expect(page.locator(SEL_TRASH_BADGE)).to_be_hidden()

            # Mover dos recuerdos a papelera y vaciar papelera atómicamente.
            page.locator('[data-view="all"]').click()
            page.locator(SEL_TILES, has_text=DUP_TITLE).click()
            page.locator("#delete-record").click()
            page.locator(SEL_TILES, has_text=LEGACY_TITLE).click()
            page.locator("#delete-record").click()
            expect(page.locator(SEL_COUNT)).to_have_text("1")
            expect(page.locator(SEL_TRASH_BADGE)).to_have_text("2")

            page.locator(SEL_TRASH_VIEW).click()
            page.locator("#empty-trash").click()
            expect(page.locator(SEL_TRASH_BADGE)).to_be_hidden()
            expect(page.locator(SEL_COUNT)).to_have_text("1")
            remaining = page.evaluate("async () => (await all()).map(r => r.title)")
            self.assertEqual(remaining, [ORIG_TITLE])
        finally:
            ctx.close()
            ctx_restore.close()

    def test_chromium_integridad_duplicados_y_papelera(self):
        self.run_engine(self.engines["chromium"])

    def test_firefox_integridad_duplicados_y_papelera(self):
        self.run_engine(self.engines["firefox"])


if __name__ == "__main__":
    unittest.main()
