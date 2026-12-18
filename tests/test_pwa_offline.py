"""Playwright PWA tests: manifest, icons, safe public-shell SW, offline shell load, and zero API caching."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
import unittest

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CONTENT_JSON = "application/json"
PNG_1X1 = bytes([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
    0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
    0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
])


class PwaTestHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

    def log_message(self, *_args):
        return

    def do_GET(self):
        # Simulate sensitive API endpoints on the same origin to prove the SW NEVER caches them.
        if any(
            segment in self.path
            for segment in ("/auth/", "/rest/", "/storage/", "/functions/", "/api/")
        ):
            payload = json.dumps({"sensitive": True, "path": self.path}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", CONTENT_JSON)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()


class PwaOfflineShellTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0),
            partial(PwaTestHandler, directory=str(ROOT)),
        )
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.app_url = f"{cls.base_url}/app/index.html"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def test_pwa_manifest_safe_sw_and_offline_library_operation(self):
        ctx = self.browser.new_context()
        try:
            page = ctx.new_page()
            page.goto(self.app_url, wait_until="networkidle")

            # Wait until Service Worker activates and controls the page.
            sw_info = page.evaluate("""async () => {
              const reg = await navigator.serviceWorker.ready;
              if (!navigator.serviceWorker.controller) {
                await new Promise(resolve => {
                  navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
                  setTimeout(resolve, 2500);
                });
              }
              return {
                scope: reg.scope,
                active: Boolean(reg.active),
                controlled: Boolean(navigator.serviceWorker.controller),
              };
            }""")
            self.assertTrue(sw_info["active"])
            self.assertTrue(sw_info["controlled"])

            # Verify manifest, icons, and iOS meta tags load properly.
            pwa_meta = page.evaluate("""async () => {
              const manifestHref = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
              const appleCapable = document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content');
              const manifestRes = await fetch(manifestHref);
              const manifest = await manifestRes.json();
              const iconStatuses = await Promise.all(
                manifest.icons.map(async icon => (await fetch(icon.src)).status)
              );
              return { manifestStatus: manifestRes.status, appleCapable, display: manifest.display, iconStatuses };
            }""")
            self.assertEqual(pwa_meta["manifestStatus"], 200)
            self.assertEqual(pwa_meta["appleCapable"], "yes")
            self.assertEqual(pwa_meta["display"], "standalone")
            self.assertTrue(all(code == 200 for code in pwa_meta["iconStatuses"]))

            # Trigger sensitive/API/OAuth requests and confirm ZERO of them enter CacheStorage.
            cached_urls = page.evaluate("""async () => {
              const sensitivePaths = [
                '/app/auth/v1/token',
                '/app/rest/v1/archives',
                '/app/storage/v1/object/private',
                '/app/functions/v1/archivito-sync-incremental',
                '/app/api/sync-hub',
                '/app/index.html?code=pkce-demo-secret',
              ];
              for (const path of sensitivePaths) {
                await fetch(path);
              }
              const names = await caches.keys();
              const urls = [];
              for (const name of names) {
                const cache = await caches.open(name);
                const reqs = await cache.keys();
                urls.push(...reqs.map(r => r.url));
              }
              return { names, urls };
            }""")
            self.assertIn("archivito-shell-v13", cached_urls["names"])
            joined = "\n".join(cached_urls["urls"])
            for forbidden in ("/auth/", "/rest/", "/storage/", "/functions/", "/api/", "code=pkce"):
                self.assertNotIn(forbidden, joined)
            self.assertTrue(any(u.endswith("/app/index.html") for u in cached_urls["urls"]))
            self.assertTrue(any(u.endswith("/app/migration-guide.js") for u in cached_urls["urls"]))

            # True offline mode: reload /app/index.html without network and save a memory locally.
            ctx.set_offline(True)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#add-record")
            page.click("#add-record")
            page.fill("#rec-title", "Carta creada sin conexión")
            page.fill("#rec-date", "2026-12-10")
            page.set_input_files(
                '#page-entries input[data-side="front"]',
                {"name": "offline.png", "mimeType": "image/png", "buffer": PNG_1X1},
            )
            page.click("#editor-save")
            page.wait_for_selector("#editor-wrap.hidden", state="attached")
            page.wait_for_selector(".tile h3")
            self.assertEqual(page.locator(".tile h3").first.inner_text(), "Carta creada sin conexión")
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()

