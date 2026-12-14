"""Multi-profile Playwright E2E tests for CLOUD-07: cross-named profiles, authorship, and comments."""

import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Lock, Thread
import unittest
from urllib.parse import parse_qs, urlparse
import uuid

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CONTENT_JSON = "application/json"
HEADER_AUTH = "Authorization"
HEADER_CT = "Content-Type"
TOKEN_OWNER = "token-social-owner"
TOKEN_EDITOR = "token-social-editor"
ROLE_BY_TOKEN = {TOKEN_OWNER: "owner", TOKEN_EDITOR: "editor"}

PNG_1X1 = bytes([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
    0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
    0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
])

MOUNT_COUPLE_RUNTIME_JS = """async ({ token, role, archiveId, userId, recoveryCode, hubUrl }) => {
  const { unlockRecoveryCode } = await import('./shared-crypto.mjs');
  const { validateIncrementalWire } = await import('./sync-incremental-wire.mjs');
  const { createCloudSyncRuntime } = await import('./cloud-sync-runtime.mjs');
  const { createMemberProfilesController } = await import('./member-profiles.mjs');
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
  const profilesClient = {
    from(table) {
      if (table !== 'archive_member_profiles') throw new Error(`Unexpected table ${table}`);
      return {
        select() {
          return {
            async eq(_col, val) {
              try {
                const res = await postHub('profilesSelect', { archiveId: val });
                return { data: res.rows, error: null };
              } catch (err) {
                return { data: null, error: { message: err.message } };
              }
            },
          };
        },
        async upsert(row) {
          try {
            await postHub('profilesUpsert', { row });
            return { error: null };
          } catch (err) {
            return { error: { message: err.message } };
          }
        },
      };
    },
  };
  const listeners = new Set();
  const state = { configured: true, state: 'authorized', role, userId, archiveId, unlocked: true };
  const session = {
    getState: () => ({ ...state }),
    getClient: () => profilesClient,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    async withUnlocked(work) {
      const guard = () => ({ ...scope, role, unlocked: true });
      return work(unlocked, guard(), async () => guard(), guard);
    },
  };
  globalThis.ArchivitoCloudSession = Object.freeze({
    getState: session.getState,
    subscribe: session.subscribe,
    withUnlocked: session.withUnlocked,
    getClient: session.getClient,
  });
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
  const profiles = createMemberProfilesController({
    session,
    elements: {
      trigger: byId('profiles-trigger'),
      cloudButton: byId('cloud-open-profiles'),
      banner: byId('partner-name-banner'),
      bannerCta: byId('partner-name-cta'),
      bannerDismiss: byId('partner-name-dismiss'),
      wrap: byId('profiles-wrap'),
      status: byId('profiles-status'),
      form: byId('profiles-form'),
      partnerInput: byId('profiles-partner-input'),
      partnerCurrent: byId('profiles-partner-current'),
      selfName: byId('profiles-self-name'),
      saveBtn: byId('profiles-save'),
      closeBtn: byId('profiles-close'),
      cancelBtn: byId('profiles-cancel'),
    },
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
  globalThis.ArchivitoProfiles = Object.freeze({
    getState: profiles.getState,
    subscribe: profiles.subscribe,
    nameForRole: profiles.nameForRole,
    refresh: profiles.refresh,
    savePartnerName: profiles.savePartnerName,
    open: profiles.open,
    close: profiles.close,
  });
  for (const fn of listeners) fn({ ...state });
  await new Promise(resolve => setTimeout(resolve, 120));
  await profiles.refresh();
  await runtime.syncNow();
  globalThis.ArchivitoLocalLibrary.rerender();
  return unlocked.keyId;
}"""


class CoupleSocialHub:
    """In-memory ciphertext-only sync + cross-named profiles hub enforcing cross-role RLS."""

    def __init__(self, archive_id: str):
        self.archive_id = archive_id
        self.lock = Lock()
        self.heads: dict[str, dict] = {}
        self.manifests: dict[str, dict] = {}
        self.assets: dict[str, str] = {}
        self.profiles: dict[str, dict] = {}
        self.upload_counts: list[int] = []
        self.quota_used = 0
        self.quota_limit = 50 * 1024 * 1024

    def reset(self, archive_id: str) -> None:
        with self.lock:
            self.archive_id = archive_id
            self.heads.clear()
            self.manifests.clear()
            self.assets.clear()
            self.profiles.clear()
            self.upload_counts.clear()
            self.quota_used = 0

    def handle_action(self, role: str, action: str, payload: dict) -> tuple[int, dict]:
        with self.lock:
            handlers = {
                "heads": self._heads,
                "publish": self._publish,
                "manifest": self._manifest,
                "readAsset": self._read_asset,
                "profilesSelect": self._profiles_select,
                "profilesUpsert": self._profiles_upsert,
            }
            fn = handlers.get(action)
            if not fn:
                return 400, {"error": "unknown action"}
            return fn(role, payload)

    def _heads(self, _role: str, payload: dict) -> tuple[int, dict]:
        items = [
            {
                "memoryId": w["header"]["memoryId"],
                "operationId": w["header"]["operationId"],
                "revision": w["header"]["revision"],
                "updatedAt": "2026-12-14T21:00:00.000Z",
            }
            for w in self.heads.values()
        ]
        return 200, {
            "archiveId": self.archive_id,
            "keyId": payload.get("keyId", ""),
            "quotaUsedBytes": self.quota_used,
            "quotaLimitBytes": self.quota_limit,
            "heads": items,
        }

    def _publish(self, _role: str, payload: dict) -> tuple[int, dict]:
        wire = payload["wire"]
        header = wire["header"]
        mem_id, op_id, rev = header["memoryId"], header["operationId"], header["revision"]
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

    def _manifest(self, _role: str, payload: dict) -> tuple[int, dict]:
        mem_id = payload["memoryId"]
        op_id = payload.get("operationId")
        wire = self.manifests.get(f"{mem_id}/{op_id}") if op_id else self.heads.get(mem_id)
        return 200, {"wire": wire}

    def _read_asset(self, _role: str, payload: dict) -> tuple[int, dict]:
        data = self.assets.get(f"{payload['memoryId']}/{payload['assetId']}")
        if data is None:
            return 404, {"error": "not found"}
        return 200, {"data": data}

    def _profiles_select(self, _role: str, payload: dict) -> tuple[int, dict]:
        archive_id = payload.get("archiveId")
        rows = [row for row in self.profiles.values() if row.get("archive_id") == archive_id]
        return 200, {"rows": rows}

    def _profiles_upsert(self, role: str, payload: dict) -> tuple[int, dict]:
        row = payload.get("row") or {}
        target = row.get("target_role")
        updated_by = row.get("updated_by_role")
        # RLS cruzado idéntico al de PostgreSQL: owner solo escribe editor, editor solo escribe owner.
        if updated_by != role or target not in ("owner", "editor") or target == role:
            return 403, {"error": "cross-naming RLS violation"}
        self.profiles[f"{row.get('archive_id')}:{target}"] = row
        return 200, {"ok": True}


def make_social_handler(hub: CoupleSocialHub):
    class SocialHandler(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}

        def log_message(self, *_args):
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
            if parsed.path != "/api/social-hub":
                self._send_json(404, {"error": "not found"})
                return
            auth = self.headers.get(HEADER_AUTH, "")
            token = auth.removeprefix("Bearer ").strip() if auth.startswith("Bearer ") else ""
            role = ROLE_BY_TOKEN.get(token)
            if not role:
                self._send_json(403 if token else 401, {"error": "unauthorized"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
            action = parse_qs(parsed.query).get("action", [""])[0]
            status, response = hub.handle_action(role, action, payload)
            self._send_json(status, response)

    return partial(SocialHandler, directory=str(ROOT))


class CoupleSocialUiE2ETests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hub = CoupleSocialHub(str(uuid.uuid4()))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), make_social_handler(cls.hub))
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.index_url = f"{cls.base_url}/app/index.html"
        cls.hub_url = f"{cls.base_url}/api/social-hub"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def _new_page(self):
        ctx = self.browser.new_context()
        page = ctx.new_page()
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(self.index_url, wait_until="domcontentloaded")
        page.wait_for_function("() => Boolean(globalThis.ArchivitoLocalLibrary)")
        return ctx, page

    def _mount(self, page, token: str, role: str, archive_id: str, code: str) -> None:
        page.evaluate(
            MOUNT_COUPLE_RUNTIME_JS,
            {
                "token": token,
                "role": role,
                "archiveId": archive_id,
                "userId": str(uuid.uuid4()),
                "recoveryCode": code,
                "hubUrl": self.hub_url,
            },
        )

    def _create_memory(self, page, title: str, author_value: str | None = None) -> None:
        page.click("#add-record")
        page.fill("#rec-title", title)
        page.fill("#rec-date", "2026-12-14")
        if author_value is not None:
            page.select_option("#rec-author", author_value)
        page.set_input_files(
            '#page-entries input[data-side="front"]',
            {"name": "foto.png", "mimeType": "image/png", "buffer": PNG_1X1},
        )
        page.click("#editor-save")
        page.wait_for_selector("#editor-wrap.hidden", state="attached")

    def _set_partner_name_via_ui(self, page, name: str) -> None:
        page.click("#profiles-trigger")
        page.wait_for_selector("#profiles-wrap:not(.hidden)")
        page.fill("#profiles-partner-input", name)
        page.click("#profiles-save")
        page.wait_for_function(
            "(expected) => document.getElementById('profiles-partner-current').textContent.includes(expected)",
            arg=name,
        )
        page.click("#profiles-close")
        page.wait_for_selector("#profiles-wrap.hidden", state="attached")

    def test_cross_naming_authorship_filters_and_bidirectional_comments_automerge(self):
        archive_id = str(uuid.uuid4())
        self.hub.reset(archive_id)
        ctx_owner, page_owner = self._new_page()
        ctx_editor, page_editor = self._new_page()
        try:
            code = page_owner.evaluate(
                "async () => (await import('./shared-crypto.mjs')).generateRecoveryCode()"
            )
            self._mount(page_owner, TOKEN_OWNER, "owner", archive_id, code)
            self._mount(page_editor, TOKEN_EDITOR, "editor", archive_id, code)

            # 1) Nombrado cruzado: owner nombra a editor "Sofi", editor nombra a owner "Lean".
            self._set_partner_name_via_ui(page_owner, "Sofi")
            page_editor.evaluate("() => globalThis.ArchivitoProfiles.refresh()")
            page_editor.wait_for_function(
                "() => globalThis.ArchivitoProfiles.nameForRole('editor') === 'Sofi'"
            )
            self._set_partner_name_via_ui(page_editor, "Lean")
            page_owner.evaluate("() => globalThis.ArchivitoProfiles.refresh()")
            page_owner.wait_for_function(
                "() => globalThis.ArchivitoProfiles.nameForRole('owner') === 'Lean'"
            )

            # Verificar que cada perfil muestra su propio nombre en solo lectura (elegido por la pareja).
            page_owner.click("#profiles-trigger")
            self.assertIn("Lean", page_owner.locator("#profiles-self-name").inner_text())
            page_owner.click("#profiles-close")

            # 2) Autoría diferenciada + recuerdo heredado + filtro por autor.
            self._create_memory(page_owner, "Recuerdo de Lean")
            self._create_memory(page_owner, "Recuerdo heredado", author_value="")
            page_owner.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 2"
            )
            self._create_memory(page_editor, "Recuerdo de Sofi")
            page_editor.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )
            page_owner.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_owner.wait_for_function(
                "() => document.querySelectorAll('#collection .tile').length === 3"
            )

            # Chips visibles con los nombres cruzados en la biblioteca de owner.
            chips_text = " | ".join(page_owner.locator("#collection .author-chip").all_inner_texts())
            self.assertIn("Subido por Lean", chips_text)
            self.assertIn("Subido por Sofi", chips_text)
            self.assertIn("Sin autoría", chips_text)

            # Filtro por autor: editor (Sofi), owner (Lean), none (Sin autoría) y all.
            page_owner.select_option("#author-filter", "editor")
            self.assertEqual(page_owner.locator("#collection .tile h3").all_inner_texts(), ["Recuerdo de Sofi"])
            page_owner.select_option("#author-filter", "none")
            self.assertEqual(page_owner.locator("#collection .tile h3").all_inner_texts(), ["Recuerdo heredado"])
            page_owner.select_option("#author-filter", "all")

            # Asignar autoría al recuerdo heredado desde el visor -> 0 imágenes re-subidas.
            page_owner.locator("#collection .tile", has_text="Recuerdo heredado").click()
            page_owner.select_option("#viewer-author-select", "editor")
            page_owner.wait_for_function(
                "() => document.getElementById('viewer-author').textContent.includes('Subido por: Sofi')"
            )
            page_owner.click("#viewer-close")
            page_owner.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )
            self.assertEqual(self.hub.upload_counts[-1], 0)

            # 3) Comentarios bidireccionales + edición/borrado solo propios + 0 imágenes re-subidas.
            page_editor.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_editor.wait_for_function(
                "() => document.querySelectorAll('#collection .tile').length === 3"
            )
            page_editor.locator("#collection .tile", has_text="Recuerdo de Lean").click()
            page_editor.fill("#comment-input", "Primer comentario de Sofi")
            page_editor.click("#comment-submit")
            page_editor.wait_for_selector("#viewer-comments-list .comment-item")
            page_editor.click("#viewer-close")
            page_editor.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )
            self.assertEqual(self.hub.upload_counts[-1], 0)

            # Owner sincroniza, ve 💬 1 en tarjeta, ve comentario de Sofi SIN botones de editar/borrar, y comenta/edita el suyo.
            page_owner.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_owner.wait_for_selector("#collection .comment-chip")
            self.assertIn("1", page_owner.locator("#collection .comment-chip").first.inner_text())
            page_owner.locator("#collection .tile", has_text="Recuerdo de Lean").click()
            sofi_item = page_owner.locator("#viewer-comments-list .comment-item").first
            self.assertIn("Sofi", sofi_item.inner_text())
            self.assertIn("Primer comentario de Sofi", sofi_item.inner_text())
            self.assertEqual(sofi_item.locator(".comment-edit").count(), 0)
            self.assertEqual(sofi_item.locator(".comment-delete").count(), 0)

            # Owner agrega su comentario y lo edita en línea.
            page_owner.fill("#comment-input", "Respuesta de Lean")
            page_owner.click("#comment-submit")
            page_owner.wait_for_function(
                "() => document.querySelectorAll('#viewer-comments-list .comment-item').length === 2"
            )
            own_item = page_owner.locator("#viewer-comments-list .comment-item").nth(1)
            self.assertEqual(own_item.locator(".comment-edit").count(), 1)
            self.assertEqual(own_item.locator(".comment-delete").count(), 1)
            own_item.locator(".comment-edit").click()
            own_item.locator(".comment-edit-input").fill("Respuesta editada de Lean")
            own_item.locator(".comment-save").click()
            page_owner.wait_for_function(
                "() => document.querySelectorAll('#viewer-comments-list .comment-text')[1]?.textContent === 'Respuesta editada de Lean'"
            )
            page_owner.click("#viewer-close")
            page_owner.wait_for_function(
                "() => globalThis.ArchivitoSyncUi.getSnapshot()?.counts?.synced === 3"
            )

            # 4) Comentarios simultáneos offline -> auto-merge determinista SIN conflicto y 0 bytes de imagen.
            page_editor.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_editor.wait_for_function(
                "() => document.querySelector('#collection .comment-chip')?.textContent?.includes('2')"
            )
            # Owner agrega un comentario offline (sin esperar sincronizar en editor todavía) y publica primero.
            page_owner.evaluate("""async () => {
              const list = await globalThis.ArchivitoLocalLibrary.listRecords();
              const rec = list.find(r => r.title === 'Recuerdo de Lean');
              const ts = new Date(Date.now() + 60000).toISOString();
              const extra = { id: crypto.randomUUID(), authorRole: 'owner', text: 'Simultáneo desde Lean', createdAt: ts };
              await globalThis.ArchivitoLocalLibrary.putRecord({ ...rec, comments: [...(rec.comments || []), extra], updatedAt: ts });
              await globalThis.ArchivitoSyncUi.syncNow();
            }""")
            # Editor agrega un comentario diferente sobre su revisión local anterior y luego sincroniza -> auto-merge!
            page_editor.evaluate("""async () => {
              const list = await globalThis.ArchivitoLocalLibrary.listRecords();
              const rec = list.find(r => r.title === 'Recuerdo de Lean');
              const ts = new Date(Date.now() + 120000).toISOString();
              const extra = { id: crypto.randomUUID(), authorRole: 'editor', text: 'Simultáneo desde Sofi', createdAt: ts };
              await globalThis.ArchivitoLocalLibrary.putRecord({ ...rec, comments: [...(rec.comments || []), extra], updatedAt: ts });
              await globalThis.ArchivitoSyncUi.syncNow();
            }""")
            page_editor.wait_for_function(
                "() => { const s = globalThis.ArchivitoSyncUi.getSnapshot(); return s?.counts?.conflict === 0 && s?.counts?.synced === 3; }"
            )
            self.assertEqual(self.hub.upload_counts[-1], 0)

            page_owner.evaluate("() => globalThis.ArchivitoSyncUi.syncNow()")
            page_owner.wait_for_function(
                "() => document.querySelector('#collection .comment-chip')?.textContent?.includes('4')"
            )
            page_owner.locator("#collection .tile", has_text="Recuerdo de Lean").click()
            texts = page_owner.locator("#viewer-comments-list .comment-text").all_inner_texts()
            self.assertEqual(
                texts,
                [
                    "Primer comentario de Sofi",
                    "Respuesta editada de Lean",
                    "Simultáneo desde Lean",
                    "Simultáneo desde Sofi",
                ],
            )
            page_owner.click("#viewer-close")

            # 5) Cero texto claro en todo el servidor (recuerdos, perfiles y comentarios).
            dumped = json.dumps({
                "heads": self.hub.heads,
                "assets": self.hub.assets,
                "profiles": self.hub.profiles,
            })
            for secret in (
                "Sofi",
                "Lean",
                "Recuerdo de Lean",
                "Recuerdo de Sofi",
                "Primer comentario de Sofi",
                "Respuesta editada de Lean",
                "Simultáneo desde Sofi",
            ):
                self.assertNotIn(secret, dumped)
        finally:
            ctx_owner.close()
            ctx_editor.close()


if __name__ == "__main__":
    unittest.main()

