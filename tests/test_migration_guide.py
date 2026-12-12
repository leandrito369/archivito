"""Playwright E2E tests for CLOUD-04 localhost -> HTTPS guided migration flow via encrypted v4 backup."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile
from threading import Thread
import unittest

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PNG_1X1 = bytes([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
    0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
    0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
])


class QuietStaticHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

    def log_message(self, *_args):
        return


class MigrationGuideBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0),
            partial(QuietStaticHandler, directory=str(ROOT)),
        )
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def test_localhost_migration_guide_exports_v4_and_restores_in_isolated_origin_context(self):
        passphrase = "frase-migracion-local-https-2026"
        with tempfile.TemporaryDirectory() as tmp_dir:
            sample_png = Path(tmp_dir) / "carta-sintetica.png"
            sample_png.write_bytes(PNG_1X1)
            exported_file = Path(tmp_dir) / "migracion.archivito"

            # Perfil 1 (origen local): guardar un recuerdo, validar guía local y exportar v4.
            ctx_local = self.browser.new_context(accept_downloads=True)
            try:
                page = ctx_local.new_page()
                page.goto(f"{self.base_url}/app/index.html", wait_until="networkidle")
                page.wait_for_function("typeof db !== 'undefined' && db !== null")
                page.click("#add-record")
                page.fill("#rec-title", "Carta de migración sintética")
                page.fill("#rec-note", "Nota sintética para validar migración v4.")
                page.locator('#page-entries input[type="file"]').first.set_input_files(str(sample_png))
                page.click("#editor-save")
                page.wait_for_selector("#collection .tile")

                page.goto(f"{self.base_url}/app/respaldo-v4.html", wait_until="networkidle")
                self.assertEqual(
                    page.get_attribute("#migration-guide", "data-migration-mode"),
                    "export-from-local",
                )
                self.assertIn("Origen local", page.text_content("#migration-origin-badge"))
                self.assertFalse(page.is_hidden("#migration-target-wrap"))

                # Rechaza URL insegura (http://) y acepta HTTPS limpio sin parámetros sensibles.
                page.fill("#migration-target-url", "http://inseguro.example.com")
                page.click("#migration-target-check")
                self.assertTrue(page.is_hidden("#migration-target-link"))
                self.assertIn("HTTPS", page.text_content("#migration-target-feedback"))

                page.fill("#migration-target-url", "https://archivito-prueba.pages.dev/app/?code=secret")
                page.click("#migration-target-check")
                self.assertFalse(page.is_hidden("#migration-target-link"))
                self.assertEqual(
                    page.get_attribute("#migration-target-link", "href"),
                    "https://archivito-prueba.pages.dev/app/respaldo-v4.html",
                )

                page.wait_for_function(
                    "() => /1\\s+recuerdo/i.test(document.querySelector('#migration-steps')?.textContent || '')"
                )
                # Botón de acción enfoca el campo de exportación y genera copia cifrada v4.
                page.click("#migration-primary-action")
                self.assertEqual(page.evaluate("document.activeElement?.id"), "export-password")
                page.fill("#export-password", passphrase)
                page.fill("#export-confirm", passphrase)
                with page.expect_download(timeout=60000) as download_info:
                    page.click("#export-button")
                download_info.value.save_as(str(exported_file))
                self.assertGreater(exported_file.stat().st_size, 200)
                page.wait_for_function(
                    "() => /\\[Listo\\]/.test(document.querySelector('#migration-steps li[data-step-id=\"export-local\"]')?.textContent || '')"
                )
            finally:
                ctx_local.close()

            # Perfil 2 (contexto limpio aislado — equivalente a un nuevo origen HTTPS):
            # verificar que IndexedDB empieza vacío, previsualizar sin escribir y restaurar.
            ctx_dest = self.browser.new_context()
            try:
                page = ctx_dest.new_page()
                page.goto(f"{self.base_url}/app/respaldo-v4.html", wait_until="networkidle")
                page.wait_for_function(
                    "() => /0\\s+recuerdo/i.test(document.querySelector('#diag-collection')?.textContent || '')"
                )

                # Comprobar renderizado exacto del modo destino HTTPS sobre el DOM real.
                https_mode = page.evaluate("""() => {
                  const plan = window.ArchivitoMigrationGuide.mountMigrationGuide(document, {
                    location: "https://archivito-prueba.pages.dev/app/respaldo-v4.html",
                    getRecordCount: () => 0,
                  }).refresh();
                  return {
                    mode: document.querySelector('#migration-guide').dataset.migrationMode,
                    targetHidden: document.querySelector('#migration-target-wrap').hidden,
                    buttonText: document.querySelector('#migration-primary-action').textContent,
                    stepsCount: plan.steps.length,
                  };
                }""")
                self.assertEqual(https_mode["mode"], "import-to-https")
                self.assertTrue(https_mode["targetHidden"])
                self.assertIn("restaurar", https_mode["buttonText"].lower())
                self.assertEqual(https_mode["stepsCount"], 3)

                page.set_input_files("#backup-file", str(exported_file))
                page.fill("#import-password", passphrase)
                page.click("#preview-button")
                page.wait_for_selector("#import-preview:not([hidden])", timeout=60000)
                self.assertIn("1", page.text_content("#preview-summary"))
                self.assertEqual(page.input_value("#import-password"), "")

                page.fill("#import-password", passphrase)
                page.click("#import-button")
                page.wait_for_function(
                    "() => /Restauraci[oó]n v4 exitosa/i.test(document.querySelector('#status')?.textContent || '')",
                    timeout=60000,
                )

                page.goto(f"{self.base_url}/app/index.html", wait_until="networkidle")
                page.wait_for_selector("#collection .tile")
                self.assertIn("Carta de migración sintética", page.text_content("#collection"))
            finally:
                ctx_dest.close()


if __name__ == "__main__":
    unittest.main()
