"""Prueba funcional de digitalización en Chromium real con una imagen PNG ficticia."""
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import struct
from threading import Thread
import unittest
import zlib

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def _encode_rgb_png(w, h, pixels):
    def chunk(kind, data):
        return len(data).to_bytes(4, "big") + kind + data + zlib.crc32(kind + data).to_bytes(4, "big")

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(pixels))
            + chunk(b"IEND", b""))


def sample_png():
    w, h, rgb = 240, 320, (108, 143, 172)
    pixels = b"".join(b"\0" + bytes(rgb) * w for _ in range(h))
    return _encode_rgb_png(w, h, pixels)


def tilted_letter_png():
    """Genera una foto sintética: carta crema inclinada sobre escritorio oscuro."""
    w, h = 260, 340
    quad = [(56, 52), (216, 68), (204, 294), (40, 276)]
    desk = bytes((44, 34, 28))
    paper = bytes((238, 229, 212))
    ink = bytes((72, 62, 54))
    edges = [(quad[i], quad[(i + 1) % 4]) for i in range(4)]

    def inside(x, y):
        return all((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0 for a, b in edges)

    rows = []
    for y in range(h):
        row = bytearray([0])
        is_ink_row = y in (120, 121, 165, 166, 210, 211)
        for x in range(w):
            if inside(x, y):
                row.extend(ink if (is_ink_row and 85 <= x <= 175) else paper)
            else:
                row.extend(desk)
        rows.append(bytes(row))
    return _encode_rgb_png(w, h, b"".join(rows)), quad, (w, h)



class NoLogHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class DigitizerSmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0),
                                       partial(NoLogHandler, directory=str(ROOT)))
        cls.thread = Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f"http://127.0.0.1:{cls.http.server_port}/app/digitalizar.html"
        cls.engine = sync_playwright().start()
        cls.browser = cls.engine.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.engine.stop()
        cls.http.shutdown()
        cls.http.server_close()

    def test_digitaliza_sin_reemplazar_original_ni_crear_base(self):
        image = sample_png()
        context = self.browser.new_context(accept_downloads=True)
        try:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(self.url)
            page.locator("#file").set_input_files({
                "name": "foto-ficticia.png", "mimeType": "image/png", "buffer": image
            })
            expect(page.locator("#process")).to_be_enabled()
            page.locator(".point").first.focus()
            page.keyboard.press("ArrowRight")
            expect(page.locator("#export")).to_be_disabled()
            page.locator("#process").click()
            expect(page.locator("#export")).to_be_enabled(timeout=20000)

            values = page.evaluate("""() => {
                const canvas = document.querySelector('#result');
                const center = canvas.getContext('2d').getImageData(
                    Math.floor(canvas.width/2), Math.floor(canvas.height/2),1,1).data;
                return {width:canvas.width,height:canvas.height,center:[...center]};
            }""")
            self.assertGreater(values["width"], 50)
            self.assertGreater(values["height"], 50)
            self.assertEqual(values["center"], [108, 143, 172, 255])

            # El File original del input no se mutó durante el recorte.
            digest = page.evaluate("""async () => {
                const f = document.querySelector('#file').files[0];
                const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
                return [...sha].map(x=>x.toString(16).padStart(2,'0')).join('');
            }""")
            self.assertEqual(digest, hashlib.sha256(image).hexdigest())
            # Esta etapa experimental sólo genera un PNG en memoria.
            dbs = page.evaluate("async()=>await indexedDB.databases()")
            self.assertFalse(dbs, "La digitalización aislada no debería crear bases de datos")

            with page.expect_download() as info:
                page.locator("#export").click()
            filename = info.value.suggested_filename
            data = Path(info.value.path()).read_bytes()
            self.assertEqual(filename, "foto-ficticia-digitalizada.png")
            self.assertTrue(data.startswith(b"\x89PNG\r\n\x1a\n"))
            self.assertFalse(errors, "Errores JS: " + repr(errors))
        finally:
            context.close()

    def test_guardado_sin_random_uuid_y_fail_closed_sin_crypto(self):
        image = sample_png()
        uuid_v4 = r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"

        # 1. Sin crypto.randomUUID: debe usar crypto.getRandomValues (RFC 4122 v4) y preservar original.
        fallback_ctx = self.browser.new_context()
        try:
            page = fallback_ctx.new_page()
            page.goto(self.url)
            page.evaluate("""() => {
                Object.defineProperty(window.crypto, 'randomUUID', {
                    value: undefined, configurable: true
                });
            }""")
            page.locator("#file").set_input_files({
                "name": "fallback-v4.png", "mimeType": "image/png", "buffer": image
            })
            expect(page.locator("#process")).to_be_enabled()
            page.locator("#process").click()
            expect(page.locator("#save-archive")).to_be_enabled(timeout=20000)
            page.locator("#save-archive").click()
            expect(page.locator("#status")).to_contain_text("Carta guardada", timeout=20000)

            saved = page.evaluate("""async () => {
                const db = await new Promise((res, rej) => {
                    const q = indexedDB.open('nuestro-archivo-cartas-v1', 1);
                    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
                });
                try {
                    const rows = await new Promise((res, rej) => {
                        const r = db.transaction('letters', 'readonly').objectStore('letters').getAll();
                        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
                    });
                    const rec = rows[0];
                    const digest = new Uint8Array(
                        await crypto.subtle.digest('SHA-256', await rec.pages[0].front.arrayBuffer())
                    );
                    return {
                        count: rows.length,
                        id: rec.id,
                        pageId: rec.pages[0].id,
                        syncGeneration: rec.syncGeneration,
                        frontSha: [...digest].map(x => x.toString(16).padStart(2, '0')).join('')
                    };
                } finally { db.close(); }
            }""")
            self.assertEqual(saved["count"], 1)
            self.assertRegex(saved["id"], uuid_v4)
            self.assertEqual(saved["pageId"], "p-" + saved["id"])
            self.assertRegex(saved["syncGeneration"], uuid_v4)
            self.assertEqual(saved["frontSha"], hashlib.sha256(image).hexdigest())
        finally:
            fallback_ctx.close()

        # 2. Sin randomUUID ni getRandomValues: debe fallar en cerrado sin usar Math.random ni escribir en IndexedDB.
        no_crypto_ctx = self.browser.new_context()
        try:
            page = no_crypto_ctx.new_page()
            page.goto(self.url)
            page.locator("#file").set_input_files({
                "name": "sin-crypto.png", "mimeType": "image/png", "buffer": image
            })
            expect(page.locator("#process")).to_be_enabled()
            page.locator("#process").click()
            expect(page.locator("#save-archive")).to_be_enabled(timeout=20000)
            page.evaluate("""() => {
                Object.defineProperty(window.crypto, 'randomUUID', {
                    value: undefined, configurable: true
                });
                Object.defineProperty(window.crypto, 'getRandomValues', {
                    value: undefined, configurable: true
                });
            }""")
            page.locator("#save-archive").click()
            expect(page.locator("#status")).to_contain_text("Web Crypto", timeout=20000)
            expect(page.locator("#save-archive")).to_be_enabled()
            dbs = page.evaluate("async () => await indexedDB.databases()")
            self.assertFalse(dbs, "Un fallo sin Web Crypto no debe crear ni escribir en IndexedDB")
        finally:
            no_crypto_ctx.close()

    def test_deteccion_asistida_de_bordes_y_ajuste_manual(self):
        image, quad, (w, h) = tilted_letter_png()
        expected = [(x / w, y / h) for x, y in quad]
        context = self.browser.new_context()
        try:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(self.url)
            page.locator("#file").set_input_files({
                "name": "carta-sobre-mesa.png", "mimeType": "image/png", "buffer": image
            })
            expect(page.locator("#detect-edges")).to_be_enabled(timeout=20000)
            expect(page.locator("#process")).to_be_enabled(timeout=20000)
            expect(page.locator("#status")).to_contain_text("Bordes detectados automáticamente", timeout=20000)

            def read_handle_positions():
                return page.evaluate("""() => [...document.querySelectorAll('.point')].map(el => ({
                    x: parseFloat(el.style.left) / 100,
                    y: parseFloat(el.style.top) / 100,
                }))""")

            auto_pts = read_handle_positions()
            self.assertEqual(len(auto_pts), 4)
            for got, (ex, ey) in zip(auto_pts, expected):
                self.assertAlmostEqual(got["x"], ex, delta=0.06)
                self.assertAlmostEqual(got["y"], ey, delta=0.06)

            # Reiniciar a las esquinas por defecto (7 % / 93 %) y volver a detectar manualmente con el botón.
            page.locator("#reset").click()
            reset_pts = read_handle_positions()
            self.assertAlmostEqual(reset_pts[0]["x"], 0.07, delta=0.005)
            self.assertAlmostEqual(reset_pts[0]["y"], 0.07, delta=0.005)

            page.locator("#detect-edges").click()
            expect(page.locator("#status")).to_contain_text("Bordes detectados automáticamente", timeout=20000)
            redetected = read_handle_positions()
            for got, (ex, ey) in zip(redetected, expected):
                self.assertAlmostEqual(got["x"], ex, delta=0.06)
                self.assertAlmostEqual(got["y"], ey, delta=0.06)

            # Ajuste fino manual corregible por teclado sobre una esquina detectada.
            before_nudge = redetected[0]["x"]
            page.locator(".point").first.focus()
            page.keyboard.press("ArrowRight")
            after_nudge = read_handle_positions()[0]["x"]
            self.assertGreater(after_nudge, before_nudge)

            # Enderezar y comprobar que el resultado contiene el papel crema y preserva el original intacto.
            page.locator("#process").click()
            expect(page.locator("#export")).to_be_enabled(timeout=20000)
            sample = page.evaluate("""() => {
                const canvas = document.querySelector('#result');
                const ctx = canvas.getContext('2d');
                const p = ctx.getImageData(Math.floor(canvas.width * 0.5), Math.floor(canvas.height * 0.25), 1, 1).data;
                return { width: canvas.width, height: canvas.height, rgb: [p[0], p[1], p[2]] };
            }""")
            self.assertGreater(sample["width"], 80)
            self.assertGreater(sample["height"], 100)
            self.assertGreater(sample["rgb"][0], 200, f"Centro esperado color papel crema, obtenido {sample['rgb']}")
            self.assertGreater(sample["rgb"][1], 195)
            self.assertGreater(sample["rgb"][2], 180)

            digest = page.evaluate("""async () => {
                const f = document.querySelector('#file').files[0];
                const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
                return [...sha].map(x => x.toString(16).padStart(2, '0')).join('');
            }""")
            self.assertEqual(digest, hashlib.sha256(image).hexdigest())
            self.assertEqual(errors, [])
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()
