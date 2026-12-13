"""Multi-profile Playwright E2E tests for CLOUD-03 sync, offline retry, and safe conflict resolution."""

import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Lock, Thread
import unittest
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen
import uuid

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CONTENT_JSON = "application/json"
HEADER_AUTH = "Authorization"
HEADER_CT = "Content-Type"
TOKEN_OWNER = "token-owner-a"
TOKEN_EDITOR = "token-editor-b"
TOKEN_OUTSIDER = "token-outsider-c"
ALLOWED_TOKENS = {TOKEN_OWNER, TOKEN_EDITOR}

PNG_1X1 = bytes([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
    0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
    0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
])

MOUNT_RUNTIME_JS = """async ({ token, archiveId, userId, recoveryCode, hubUrl }) => {
  const { unlockRecoveryCode } = await import('./shared-crypto.mjs');
  const { validateIncrementalWire } = await import('./sync-incremental-wire.mjs');
  const { createCloudSyncRuntime } = await import('./cloud-sync-runtime.mjs');
  const byId = id => document.getElementById(id);
  const unlocked = await unlockRecoveryCode(recoveryCode);
  const scope = { userId, archiveId, keyId: unlocked.keyId };
  const toB64 = bytes => {
    let bin = '';
    for (const byte of bytes) bin += String.fromCodePoint(byte);
    return btoa(bin);
  };
  const fromB64 = b64 => {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.codePointAt(i);
    return out;
  };
  const postHub = async (action, body) => {
    const res = await fetch(`${hubUrl}?action=${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.json();
  };
  const remote = {
    heads: () => postHub('heads', { archiveId, keyId: unlocked.keyId }),
    async publish(wire, readChunk) {
      const assets = {};
      for (const upload of wire.uploads) {
        const parts = [];
        for (const spec of upload.chunks) parts.push(await readChunk(spec.path));
        const total = parts.reduce((n, b) => n + b.length, 0);
        const joined = new Uint8Array(total);
        let off = 0;
        for (const p of parts) { joined.set(p, off); off += p.length; }
        assets[upload.id] = toB64(joined);
      }
      return postHub('publish', { wire, assets });
    },
    async manifest(memoryId, operationId = null) {
      const res = await postHub('manifest', { memoryId, operationId });
      if (!res?.wire) return null;
      const header = validateIncrementalWire(res.wire);
      return {
        header,
        wire: res.wire,
        expected: {
          archiveId: header.archiveId,
          memoryId: header.memoryId,
          operationId: header.operationId,
          revision: header.revision,
          keyId: header.keyId,
        },
      };
    },
    async readAsset(expected, ref) {
      const res = await postHub('readAsset', { memoryId: expected.memoryId, assetId: ref.id });
      return fromB64(res.data);
    },
  };
  const listeners = new Set();
  const state = { configured: true, state: 'authorized', role: 'owner', archiveId, unlocked: true };
  const session = {
    getState: () => ({ ...state }),
    getClient: () => ({}),
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    async withUnlocked(work) {
      const guard = () => ({ ...scope, role: 'owner', unlocked: true });
      return work(unlocked, guard(), async () => guard(), guard);
    },
  };
  const runtime = createCloudSyncRuntime({
    session,
    url: 'https://demo.supabase.co',
    key: 'sb_publishable_e2e_key',
    elements: {
      triggerLabel: byId('cloud-trigger-label'),
      dot: byId('cloud-dot'),
      panel: byId('cloud-sync-panel'),
      status: byId('cloud-sync-status'),
      quota: byId('cloud-quota-summary'),
      counts: byId('cloud-sync-counts'),
      syncNow: byId('cloud-sync-now'),
      reviewConflicts: byId('cloud-review-conflicts'),
    },
    conflictDialogElements: {
      wrap: byId('conflict-wrap'),
      status: byId('conflict-status'),
      localSummary: byId('conflict-local-summary'),
      remoteSummary: byId('conflict-remote-summary'),
      keepBoth: byId('conflict-keep-both'),
      acceptRemote: byId('conflict-accept-remote'),
      keepLocal: byId('conflict-keep-local'),
      close: byId('conflict-close'),
      cancel: byId('conflict-cancel'),
    },
    createRemote: () => remote,
  });
  globalThis.ArchivitoSyncUi = Object.freeze({
    badgeFor: runtime.badgeFor,
    getSnapshot: runtime.getSnapshot,
    listConflicts: runtime.listConflicts,
    syncNow: runtime.syncNow,
    inspectConflict: runtime.inspectConflict,
    resolveConflict: runtime.resolveConflict,
    openConflict: runtime.openConflict,
    closeConflict: runtime.closeConflict,
  });
  await new Promise(resolve => setTimeout(resolve, 150));
  await runtime.syncNow();
  if (!runtime.getSnapshot()) {
    throw new Error(`Sync runtime no activado: ${byId('cloud-sync-status')?.textContent || 'sin estado'}`);
  }
  return unlocked.keyId;
}"""


class SyncHubState:
    """In-memory ciphertext-only sync backend for multi-profile Playwright tests."""

    def __init__(self, archive_id: str):
        self.archive_id = archive_id
        self.lock = Lock()
        self.offline = False
        self.fail_next_publish = False
        self.heads: dict[str, dict] = {}
        self.manifests: dict[str, dict] = {}
        self.assets: dict[str, str] = {}
        self.seen_ops: list[str] = []
        self.upload_counts: list[int] = []
        self.quota_used = 0
        self.quota_limit = 50 * 1024 * 1024

    def reset(self, archive_id: str) -> None:
        with self.lock:
            self.archive_id = archive_id
            self.offline = False
            self.fail_next_publish = False
            self.heads.clear()
            self.manifests.clear()
            self.assets.clear()
            self.seen_ops.clear()
            self.upload_counts.clear()
            self.quota_used = 0

    def handle_action(self, action: str, payload: dict) -> tuple[int, dict]:
        with self.lock:
            if self.offline:
                return 503, {"error": "offline"}
            if action == "heads":
                return 200, self._list_heads(payload)
            if action == "publish":
                return self._publish(payload)
            if action == "manifest":
                return 200, self._get_manifest(payload)
            if action == "readAsset":
                return self._read_asset(payload)
            return 400, {"error": "unknown action"}

    def _list_heads(self, payload: dict) -> dict:
        items = [
            {
                "memoryId": w["header"]["memoryId"],
                "operationId": w["header"]["operationId"],
                "revision": w["header"]["revision"],
                "updatedAt": "2026-12-10T21:00:00.000Z",
            }
            for w in self.heads.values()
        ]
        return {
            "archiveId": self.archive_id,
            "keyId": payload.get("keyId", ""),
            "quotaUsedBytes": self.quota_used,
            "quotaLimitBytes": self.quota_limit,
            "heads": items,
        }

    def _publish(self, payload: dict) -> tuple[int, dict]:
        wire = payload["wire"]
        header = wire["header"]
        mem_id = header["memoryId"]
        op_id = header["operationId"]
        rev = header["revision"]
        self.seen_ops.append(op_id)
        if self.fail_next_publish:
            self.fail_next_publish = False
            return 503, {"error": "transient network drop"}
        existing = self.heads.get(mem_id)
        if existing and existing["header"]["operationId"] == op_id:
            return 200, {"state": "synced", "operationId": op_id, "revision": rev, "replayed": True}
        expected_prev = wire["base"]["revision"] if wire.get("base") else 0
        actual_rev = existing["header"]["revision"] if existing else 0
        if actual_rev != expected_prev:
            return 200, {
                "state": "conflict",
                "operationId": op_id,
                "actualRevision": actual_rev,
                "actualOperationId": existing["header"]["operationId"] if existing else None,
            }
        assets = payload.get("assets", {})
        self.upload_counts.append(len(assets))
        for asset_id, b64 in assets.items():
            self.assets[f"{mem_id}/{asset_id}"] = b64
            self.quota_used += len(base64.b64decode(b64))
        self.heads[mem_id] = wire
        self.manifests[f"{mem_id}/{op_id}"] = wire
        return 200, {"state": "synced", "operationId": op_id, "revision": rev, "replayed": False}

    def _get_manifest(self, payload: dict) -> dict:
        mem_id = payload["memoryId"]
        op_id = payload.get("operationId")
        wire = self.manifests.get(f"{mem_id}/{op_id}") if op_id else self.heads.get(mem_id)
        return {"wire": wire}

    def _read_asset(self, payload: dict) -> tuple[int, dict]:
        key = f"{payload['memoryId']}/{payload['assetId']}"
        data = self.assets.get(key)
        if data is None:
            return 404, {"error": "not found"}
        return 200, {"data": data}


def make_handler(hub: SyncHubState):
    class HubHandler(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}

        def log_message(self, *_args):
            # Silence HTTP access logs during automated tests.
            return

        def _send_json(self, status: int, body: dict) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header(HEADER_CT, CONTENT_JSON)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_POST(self):
            parsed = urlparse(self.path)
            if parsed.path != "/api/sync-hub":
                self._send_json(404, {"error": "not found"})
                return
            auth = self.headers.get(HEADER_AUTH, "")
            if not auth.startswith("Bearer "):
                self._send_json(401, {"error": "unauthorized"})
                return
            token = auth.removeprefix("Bearer ").strip()
            if token not in ALLOWED_TOKENS:
                self._send_json(403, {"error": "forbidden"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
            action = parse_qs(parsed.query).get("action", [""])[0]
            status, response = hub.handle_action(action, payload)
            self._send_json(status, response)

    return partial(HubHandler, directory=str(ROOT))


class MultiProfileCloudSyncE2ETests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hub = SyncHubState(str(uuid.uuid4()))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(cls.hub))
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.index_url = f"{cls.base_url}/app/index.html"
        cls.hub_url = f"{cls.base_url}/api/sync-hub"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def _new_profile_page(self):
        ctx = self.browser.new_context()
        page = ctx.new_page()
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(self.index_url, wait_until="domcontentloaded")
        page.wait_for_function("() => Boolean(globalThis.ArchivitoLocalLibrary)")
        return ctx, page

    def _generate_code(self, page) -> str:
        return page.evaluate(
            "async () => (await import('./shared-crypto.mjs')).generateRecoveryCode()"
        )

    def _mount_profile(self, page, token: str, archive_id: str, recovery_code: str) -> str:
        return page.evaluate(
            MOUNT_RUNTIME_JS,
            {
                "token": token,
                "archiveId": archive_id,
                "userId": str(uuid.uuid4()),
                "recoveryCode": recovery_code,
                "hubUrl": self.hub_url,
            },
        )

    def _create_memory_via_ui(self, page, title: str, note: str) -> None:
        page.click("#add-record")
        page.fill("#rec-title", title)
        page.fill("#rec-date", "2026-12-08")
        page.fill("#rec-note", note)
        page.set_input_files(
            '#page-entries input[data-side="front"]',
            {"name": "front.png", "mimeType": "image/png", "buffer": PNG_1X1},
        )
        page.click("#editor-save")
        page.wait_for_selector("#editor-wrap.hidden", state="attached")

    def test_multiprofile_sync_trash_and_offline_retry(self):
        archive_id = str(uuid.uuid4())
        self.hub.reset(archive_id)
        ctx_a, page_a = self._new_profile_page()
        ctx_b, page_b = self._new_profile_page()
        try:
            code = self._generate_code(page_a)
            self._mount_profile(page_a, TOKEN_OWNER, archive_id, code)
            self._mount_profile(page_b, TOKEN_EDITOR, archive_id, code)

            # Perfil A crea recuerdo desde la UI real y sincroniza cifrado.
            self._create_memory_via_ui(page_a, "Carta desde perfil A", "Nota confidencial sintética A")
            page_a.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 1"
            )
            self.assertEqual(page_a.locator("#cloud-trigger-label").inner_text(), "Sincronizado")
            self.assertEqual(page_a.locator(".tile .sync-chip").count(), 0)
            self.assertTrue(page_a.locator("#demo").is_hidden())

            # El servidor solo almacena ciphertext: jamás texto claro.
            dumped = json.dumps({"heads": self.hub.heads, "assets": self.hub.assets})
            self.assertNotIn("Carta desde perfil A", dumped)
            self.assertNotIn("Nota confidencial sintética A", dumped)

            # Perfil B sincroniza y descifra el recuerdo en su propio IndexedDB.
            page_b.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_b.wait_for_selector(".tile h3")
            self.assertEqual(page_b.locator(".tile h3").first.inner_text(), "Carta desde perfil A")
            self.assertEqual(page_b.locator("#cloud-trigger-label").inner_text(), "Sincronizado")
            self.assertEqual(page_b.locator(".tile .sync-chip").count(), 0)

            # Perfil A envía a papelera -> rev 2 con 0 nuevas imágenes subidas -> Perfil B refleja papelera.
            page_a.locator(".tile").first.click()
            page_a.click("#delete-record")
            page_a.wait_for_function(
                "() => { const s = globalThis.ArchivitoSyncUi.getSnapshot();"
                " const first = s?.byRecordId ? [...s.byRecordId.values()][0] : null;"
                " return s?.counts?.synced === 1 && first?.revision === 2 && "
                "document.getElementById('trash-badge').textContent === '1'; }"
            )
            self.assertEqual(self.hub.upload_counts[-1], 0)

            page_b.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_b.wait_for_function("() => document.getElementById('trash-badge').textContent === '1'")

            # Corte de red simulado durante la subida: A restaura -> Error visible en tarjeta y pill -> online reintenta idempotente.
            self.hub.fail_next_publish = True
            page_a.click('button[data-view="trash"]')
            page_a.click(".trash-restore")
            page_a.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.error === 1"
            )
            page_a.click('button[data-view="all"]')
            self.assertEqual(page_a.locator(".tile .sync-chip").count(), 1)
            self.assertEqual(page_a.locator("#cloud-trigger-label").inner_text(), "Reintentando…")
            page_a.evaluate("() => window.dispatchEvent(new Event('online'))")
            page_a.wait_for_function(
                "() => { const s = globalThis.ArchivitoSyncUi.getSnapshot();"
                " const first = s?.byRecordId ? [...s.byRecordId.values()][0] : null;"
                " return s?.counts?.synced === 1 && s?.counts?.error === 0 && first?.revision === 3; }"
            )
            self.assertEqual(page_a.locator(".tile .sync-chip").count(), 0)
            self.assertEqual(page_a.locator("#cloud-trigger-label").inner_text(), "Sincronizado")
            self.assertGreaterEqual(len(self.hub.seen_ops), 4)
            self.assertEqual(self.hub.seen_ops[-1], self.hub.seen_ops[-2])
        finally:
            ctx_a.close()
            ctx_b.close()

    def test_concurrent_edit_conflict_dialog_all_three_safe_options(self):
        archive_id = str(uuid.uuid4())
        self.hub.reset(archive_id)
        ctx_a, page_a = self._new_profile_page()
        ctx_b, page_b = self._new_profile_page()
        try:
            code = self._generate_code(page_a)
            self._mount_profile(page_a, TOKEN_OWNER, archive_id, code)
            self._mount_profile(page_b, TOKEN_EDITOR, archive_id, code)

            for title in ("M1 base", "M2 base", "M3 base"):
                self._create_memory_via_ui(page_a, title, f"Nota {title}")
            page_a.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )
            page_b.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_b.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )

            # A edita los 3 recuerdos y sincroniza primero (rev 2).
            page_a.evaluate("""async () => {
              const list = await globalThis.ArchivitoLocalLibrary.listRecords();
              for (const rec of list) {
                const tag = rec.title.slice(0, 2);
                await globalThis.ArchivitoLocalLibrary.putRecord({ ...rec, title: `${tag} remota A` });
              }
              await globalThis.ArchivitoSyncUi.syncNow();
            }""")
            page_a.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )

            # B edita localmente los 3 recuerdos antes de sincronizar -> 3 conflictos explícitos sin sobrescritura.
            page_b.evaluate("""async () => {
              const list = await globalThis.ArchivitoLocalLibrary.listRecords();
              for (const rec of list) {
                const tag = rec.title.slice(0, 2);
                await globalThis.ArchivitoLocalLibrary.putRecord({ ...rec, title: `${tag} local B` });
              }
              await globalThis.ArchivitoSyncUi.syncNow();
            }""")
            page_b.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.conflict === 3"
            )

            # Abrir panel compartido y lanzar el diálogo de conflictos desde el botón real.
            page_b.click("#cloud-trigger")
            review_btn = page_b.locator("#cloud-review-conflicts")
            self.assertFalse(review_btn.is_hidden())
            self.assertIn("3", review_btn.inner_text())
            review_btn.click()

            # Resolver los 3 conflictos probando las 3 acciones seguras en la UI real.
            strategy_by_tag = {
                "M1": "#conflict-keep-both",
                "M2": "#conflict-accept-remote",
                "M3": "#conflict-keep-local",
            }
            seen_tags: set[str] = set()
            for _ in range(3):
                page_b.wait_for_function(
                    "(done) => !document.getElementById('conflict-keep-both').disabled && "
                    "document.getElementById('conflict-local-summary').textContent.length >= 2 && "
                    "!done.includes(document.getElementById('conflict-local-summary').textContent.slice(0, 2))",
                    arg=list(seen_tags),
                )
                local_summary = page_b.locator("#conflict-local-summary").inner_text()
                tag = local_summary[:2]
                seen_tags.add(tag)
                page_b.click(strategy_by_tag[tag])

            page_b.wait_for_selector("#conflict-wrap.hidden", state="attached")
            page_b.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.conflict === 0"
            )

            # Verificar resultados exactos en IndexedDB de B: cero pérdida silenciosa.
            b_records = page_b.evaluate(
                "async () => (await globalThis.ArchivitoLocalLibrary.listRecords())"
                ".map(r => ({ title: r.title, trashed: Boolean(r.deletedAt) }))"
            )
            by_title = {r["title"]: r["trashed"] for r in b_records}
            self.assertEqual(
                by_title,
                {
                    "M1 remota A": False,
                    "M1 local B (copia local)": False,
                    "M2 remota A": False,
                    "M2 local B (copia local)": True,
                    "M3 local B": False,
                },
            )

            # A sincroniza y recibe la versión ganadora M3 local B (rev 3).
            page_a.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_a.wait_for_function(
                "async () => (await globalThis.ArchivitoLocalLibrary.listRecords())"
                ".some(r => r.title === 'M3 local B')"
            )
        finally:
            ctx_a.close()
            ctx_b.close()

    def test_unauthorized_third_party_and_wrong_key_isolation(self):
        archive_id = str(uuid.uuid4())
        self.hub.reset(archive_id)
        ctx_a, page_a = self._new_profile_page()
        ctx_b, page_b = self._new_profile_page()
        try:
            code_a = self._generate_code(page_a)
            wrong_code = self._generate_code(page_b)
            self._mount_profile(page_a, TOKEN_OWNER, archive_id, code_a)
            self._create_memory_via_ui(page_a, "Privado A", "Secreto sintético")
            page_a.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 1"
            )

            # Tercero autenticado (403) y anónimo (401) rechazados en el servidor.
            for token, expected_code in ((TOKEN_OUTSIDER, 403), (None, 401)):
                headers = {HEADER_CT: CONTENT_JSON}
                if token:
                    headers[HEADER_AUTH] = f"Bearer {token}"
                req = Request(
                    f"{self.hub_url}?action=heads",
                    data=json.dumps({"archiveId": archive_id}).encode("utf-8"),
                    headers=headers,
                    method="POST",
                )
                with self.assertRaises(HTTPError) as ctx_err:
                    urlopen(req, timeout=5)
                self.assertEqual(ctx_err.exception.code, expected_code)

            # Miembro B con clave distinta de 256 bits no puede descifrar nada y su biblioteca queda en 0.
            self._mount_profile(page_b, TOKEN_EDITOR, archive_id, wrong_code)
            page_b.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            b_count = page_b.evaluate(
                "async () => (await globalThis.ArchivitoLocalLibrary.listRecords()).length"
            )
            self.assertEqual(b_count, 0)
        finally:
            ctx_a.close()
            ctx_b.close()


if __name__ == "__main__":
    unittest.main()
