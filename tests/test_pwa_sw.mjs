import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const policy = require("../app/sw-policy.js");
const sw = require("../app/sw.js");
const pwaRegister = require("../app/pwa-register.js");

function makeResponse(body, { status = 200, ok = true, type = "basic", cacheControl = "" } = {}) {
  const headers = {
    get: name => (String(name).toLowerCase() === "cache-control" ? cacheControl : null),
  };
  return {
    body,
    status,
    ok,
    type,
    headers,
    clone() {
      return makeResponse(body, { status, ok, type, cacheControl });
    },
  };
}

function makeFakeCaches(initial = {}) {
  const buckets = new Map();
  for (const [name, entries] of Object.entries(initial)) {
    buckets.set(name, new Map(Object.entries(entries)));
  }
  return {
    buckets,
    async open(name) {
      if (!buckets.has(name)) {
        buckets.set(name, new Map());
      }
      const map = buckets.get(name);
      return {
        async put(key, res) {
          map.set(key, res);
        },
        async match(key) {
          return map.get(key);
        },
      };
    },
    async keys() {
      return [...buckets.keys()];
    },
    async delete(name) {
      return buckets.delete(name);
    },
  };
}

test("CLOUD-04 (Fase 3 · PR 1): sw-policy solo autoriza el shell estático público y rechaza Supabase, Auth, Storage, Functions y OAuth", () => {
  const origin = "https://archivito.pages.dev";
  const scope = "/app/";

  assert.equal(policy.normalizeScopePath("/app"), "/app/");
  assert.equal(policy.normalizeScopePath("/app/"), "/app/");
  assert.equal(policy.normalizeScopePath("bad"), "/");

  // Shell estático permitido.
  const indexDecision = policy.classifyFetchRequest({ method: "GET", url: `${origin}/app/index.html` }, origin, scope);
  assert.deepEqual(indexDecision, {
    cacheable: true,
    reason: "public-shell",
    isHtml: true,
    cacheKeyPath: "/app/index.html",
  });
  const rootDecision = policy.classifyFetchRequest({ method: "GET", url: `${origin}/app/` }, origin, scope);
  assert.equal(rootDecision.cacheable, true);
  assert.equal(rootDecision.cacheKeyPath, "/app/index.html");

  const jsDecision = policy.classifyFetchRequest({ method: "GET", url: `${origin}/app/cloud-entry.js` }, origin, scope);
  assert.equal(jsDecision.cacheable, true);
  assert.equal(jsDecision.isHtml, false);

  const iconDecision = policy.classifyFetchRequest({ method: "GET", url: `${origin}/app/icon-192.png` }, origin, scope);
  assert.equal(iconDecision.cacheable, true);

  // Todo lo sensible o ajeno al shell se rechaza fail-closed.
  const blockedCases = [
    [null, "invalid-request"],
    [{ method: "POST", url: `${origin}/app/index.html` }, "non-get"],
    [{ method: "GET", url: "not a url" }, "invalid-url"],
    [{ method: "GET", url: "blob:https://archivito.pages.dev/abc" }, "unsupported-scheme"],
    [{ method: "GET", url: "https://demo.supabase.co/rest/v1/archives" }, "forbidden-host"],
    [{ method: "GET", url: "https://demo.supabase.co/storage/v1/object/a/b" }, "forbidden-host"],
    [{ method: "GET", url: "https://demo.supabase.co/functions/v1/archivito-sync-incremental" }, "forbidden-host"],
    [{ method: "GET", url: "https://cdn.example.com/app/index.html" }, "cross-origin"],
    [{ method: "GET", url: `${origin}/app/auth/v1/token` }, "forbidden-path"],
    [{ method: "GET", url: `${origin}/app/rest/v1/archives` }, "forbidden-path"],
    [{ method: "GET", url: `${origin}/app/storage/v1/object/x` }, "forbidden-path"],
    [{ method: "GET", url: `${origin}/app/functions/v1/sync` }, "forbidden-path"],
    [{ method: "GET", url: `${origin}/app/api/sync-hub` }, "forbidden-path"],
    [{ method: "GET", url: `${origin}/app/index.html?code=pkce-secret` }, "auth-sensitive"],
    [{ method: "GET", url: `${origin}/app/acceso.html?access_token=abc` }, "auth-sensitive"],
    [{ method: "GET", url: `${origin}/app/index.html`, headers: { get: () => "Bearer secret" } }, "auth-sensitive"],
    [{ method: "GET", url: `${origin}/app/index.html`, headers: { get: () => { throw new Error("restricted"); } } }, "auth-sensitive"],
    [{ method: "GET", url: `${origin}/other/index.html` }, "not-in-shell-allowlist"],
    [{ method: "GET", url: `${origin}/app/nested/index.html` }, "not-in-shell-allowlist"],
    [{ method: "GET", url: `${origin}/app/sw.js` }, "not-in-shell-allowlist"],
    [{ method: "GET", url: `${origin}/app/private-photo.png` }, "not-in-shell-allowlist"],
  ];
  for (const [req, expectedReason] of blockedCases) {
    const decision = policy.classifyFetchRequest(req, origin, scope);
    assert.equal(decision.cacheable, false, `Debió bloquear ${req?.url}`);
    assert.equal(decision.reason, expectedReason, `Motivo inesperado para ${req?.url}`);
  }

  // Validación de respuestas cacheables.
  assert.equal(policy.isCacheableResponse(makeResponse("ok")), true);
  assert.equal(policy.isCacheableResponse(null), false);
  assert.equal(policy.isCacheableResponse(makeResponse("err", { status: 404, ok: false })), false);
  assert.equal(policy.isCacheableResponse(makeResponse("opaque", { type: "opaque" })), false);
  assert.equal(policy.isCacheableResponse(makeResponse("secret", { cacheControl: "no-store" })), false);
  assert.equal(policy.isCacheableResponse(makeResponse("secret", { cacheControl: "private, max-age=60" })), false);

  // Purga exclusiva de versiones anteriores de archivito-shell-*.
  assert.deepEqual(
    policy.cachesToPurge(["archivito-shell-v0", policy.CACHE_NAME, "other-app-cache", 123]),
    ["archivito-shell-v0"],
  );
  assert.deepEqual(policy.cachesToPurge(null), []);
});

test("CLOUD-04 (Fase 3 · PR 1): sw.js pre-cachea shell, purga versiones previas, sirve offline y omite peticiones privadas", async () => {
  const origin = "https://archivito.pages.dev";
  const listeners = new Map();
  let skipped = false;
  let claimed = false;
  const fakeScope = {
    location: { href: `${origin}/app/sw.js` },
    registration: { scope: `${origin}/app/` },
    skipWaiting: async () => { skipped = true; },
    clients: { claim: async () => { claimed = true; } },
    addEventListener(name, fn) {
      listeners.set(name, fn);
    },
  };
  const fakeCaches = makeFakeCaches({
    "archivito-shell-v0": { old: makeResponse("old") },
    "external-cache": { keep: makeResponse("keep") },
  });

  let offline = false;
  const fetchFn = async url => {
    const href = typeof url === "string" ? url : url.url;
    if (offline) {
      throw new Error("offline");
    }
    if (href.endsWith("/cloud-entry.js")) {
      return makeResponse("missing", { status: 404, ok: false });
    }
    return makeResponse(`body:${href}`);
  };

  sw.attachServiceWorkerListeners(fakeScope, fakeCaches, fetchFn);

  // 1) install pre-cachea activos disponibles y tolera opcionales 404 en dev.
  let installWait = null;
  listeners.get("install")({ waitUntil: p => { installWait = p; } });
  await installWait;
  assert.equal(skipped, true);
  const shellCache = fakeCaches.buckets.get(policy.CACHE_NAME);
  assert.ok(shellCache.has(`${origin}/app/index.html`));
  assert.equal(shellCache.has(`${origin}/app/cloud-entry.js`), false);

  // 2) activate purga versiones previas sin tocar cachés ajenas.
  let activateWait = null;
  listeners.get("activate")({ waitUntil: p => { activateWait = p; } });
  await activateWait;
  assert.equal(claimed, true);
  assert.equal(fakeCaches.buckets.has("archivito-shell-v0"), false);
  assert.equal(fakeCaches.buckets.has("external-cache"), true);

  // 3) fetch a Supabase o /auth/ o ?code= NO llama respondWith (bypass network-only total).
  for (const bypassedUrl of [
    "https://demo.supabase.co/rest/v1/archives",
    `${origin}/app/index.html?code=pkce123`,
    `${origin}/app/functions/v1/archivito-sync-incremental`,
  ]) {
    let responded = false;
    listeners.get("fetch")({
      request: { method: "GET", url: bypassedUrl },
      respondWith: () => { responded = true; },
    });
    assert.equal(responded, false, `SW no debe interceptar ${bypassedUrl}`);
  }

  // 4) fetch HTML online actualiza caché y offline devuelve fallback cacheado.
  let htmlPromise = null;
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/index.html` },
    respondWith: p => { htmlPromise = p; },
  });
  const onlineHtml = await htmlPromise;
  assert.equal(onlineHtml.body, `body:${origin}/app/index.html`);

  offline = true;
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/index.html` },
    respondWith: p => { htmlPromise = p; },
  });
  const offlineHtml = await htmlPromise;
  assert.equal(offlineHtml.body, `body:${origin}/app/index.html`);

  // HTML sin copia en caché propaga el error de red offline.
  shellCache.delete(`${origin}/app/acceso.html`);
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/acceso.html` },
    respondWith: p => { htmlPromise = p; },
  });
  await assert.rejects(() => htmlPromise);

  // 5) asset estático devuelve cache-hit offline y cuando falta hace fetch + guarda online.
  let assetPromise = null;
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/icon.svg` },
    respondWith: p => { assetPromise = p; },
  });
  assert.equal((await assetPromise).body, `body:${origin}/app/icon.svg`);

  offline = false;
  shellCache.delete(`${origin}/app/icon.svg`);
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/icon.svg` },
    respondWith: p => { assetPromise = p; },
  });
  assert.equal((await assetPromise).body, `body:${origin}/app/icon.svg`);
  assert.ok(shellCache.has(`${origin}/app/icon.svg`));

  // 6) scripts .js usan network-first online y fallback de caché offline.
  let jsPromise = null;
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/archive-v3.js` },
    respondWith: p => { jsPromise = p; },
  });
  assert.equal((await jsPromise).body, `body:${origin}/app/archive-v3.js`);
  offline = true;
  listeners.get("fetch")({
    request: { method: "GET", url: `${origin}/app/archive-v3.js` },
    respondWith: p => { jsPromise = p; },
  });
  assert.equal((await jsPromise).body, `body:${origin}/app/archive-v3.js`);
});

test("CLOUD-04 (Fase 3 · PR 1): pwa-register valida orígenes seguros y registra ./sw.js sin romper modo local", async () => {
  assert.equal(pwaRegister.isSecureOriginForSw({ protocol: "https:", hostname: "archivito.pages.dev" }), true);
  assert.equal(pwaRegister.isSecureOriginForSw({ protocol: "http:", hostname: "localhost" }), true);
  assert.equal(pwaRegister.isSecureOriginForSw({ protocol: "http:", hostname: "127.0.0.1" }), true);
  assert.equal(pwaRegister.isSecureOriginForSw({ protocol: "http:", hostname: "example.com" }), false);
  assert.equal(pwaRegister.isSecureOriginForSw({ protocol: "file:", hostname: "" }), false);
  assert.equal(pwaRegister.isSecureOriginForSw(null), false);

  assert.equal(await pwaRegister.registerServiceWorker({}, { protocol: "https:", hostname: "a.dev" }), null);
  assert.equal(
    await pwaRegister.registerServiceWorker(
      { serviceWorker: { register: async () => "ok" } },
      { protocol: "http:", hostname: "insecure.example" },
    ),
    null,
  );

  let registeredArgs = null;
  const reg = await pwaRegister.registerServiceWorker(
    {
      serviceWorker: {
        async register(path, opts) {
          registeredArgs = { path, opts };
          return { scope: "/app/" };
        },
      },
    },
    { protocol: "https:", hostname: "archivito.pages.dev" },
  );
  assert.deepEqual(reg, { scope: "/app/" });
  assert.deepEqual(registeredArgs, { path: "./sw.js", opts: { scope: "./", updateViaCache: "none" } });

  // Fallo en register devuelve null silenciosamente.
  assert.equal(
    await pwaRegister.registerServiceWorker(
      { serviceWorker: { register: async () => { throw new Error("blocked"); } } },
      { protocol: "https:", hostname: "archivito.pages.dev" },
    ),
    null,
  );
});

