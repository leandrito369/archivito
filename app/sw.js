// CLOUD-04 / Fase 3 · PR 1: Service Worker acotado exclusivamente al shell estático público.
// Cualquier petición a Supabase, /auth/, /rest/, /storage/, /functions/ o datos dinámicos se omite (network-only).
/* global importScripts, caches, clients */
"use strict";

const SW_SHELL_VERSION = "archivito-shell-v13";

if (typeof importScripts === "function" && !globalThis.ArchivitoSwPolicy) {
  importScripts("./sw-policy.js");
}

function getSwPolicy() {
  return globalThis.ArchivitoSwPolicy;
}

function resolveScopePath(scope) {
  try {
    const base = scope?.registration?.scope || scope?.location?.href || "https://localhost/app/";
    return getSwPolicy().normalizeScopePath(new URL(base).pathname);
  } catch {
    return "/app/";
  }
}

async function precacheOneShellAsset(cache, assetUrl, fetchFn, policy) {
  try {
    const response = await fetchFn(assetUrl, { cache: "no-cache" });
    if (policy.isCacheableResponse(response)) {
      await cache.put(assetUrl, response.clone());
    }
  } catch {
    // Un asset opcional no compilado en modo desarrollo local no bloquea la instalación.
  }
}

async function precachePublicShell(scope, cachesApi, fetchFn) {
  const policy = getSwPolicy();
  const cache = await cachesApi.open(policy.CACHE_NAME || SW_SHELL_VERSION);
  const scopeOrigin = new URL(scope.location.href).origin;
  const scopePath = resolveScopePath(scope);
  await Promise.all(
    policy.PUBLIC_SHELL_ASSETS.map(rel => {
      const fullUrl = `${scopeOrigin}${scopePath}${rel.slice(2)}`;
      return precacheOneShellAsset(cache, fullUrl, fetchFn, policy);
    }),
  );
}

async function purgeStaleShellCaches(cachesApi) {
  const policy = getSwPolicy();
  const existing = await cachesApi.keys();
  const stale = policy.cachesToPurge(existing, policy.CACHE_NAME || SW_SHELL_VERSION);
  await Promise.all(stale.map(name => cachesApi.delete(name)));
}

async function handleNetworkFirstRequest(cache, cacheKey, request, fetchFn, policy) {
  try {
    const fresh = await fetchFn(request);
    if (policy.isCacheableResponse(fresh)) {
      await cache.put(cacheKey, fresh.clone());
    }
    return fresh;
  } catch (error) {
    const fallback = await cache.match(cacheKey);
    if (fallback) {
      return fallback;
    }
    throw error;
  }
}

async function handleStaticAssetRequest(cache, cacheKey, request, fetchFn, policy) {
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }
  const fresh = await fetchFn(request);
  if (policy.isCacheableResponse(fresh)) {
    await cache.put(cacheKey, fresh.clone());
  }
  return fresh;
}

async function respondToPublicShellRequest(decision, scopeOrigin, request, cachesApi, fetchFn) {
  const policy = getSwPolicy();
  const cache = await cachesApi.open(policy.CACHE_NAME || SW_SHELL_VERSION);
  const cacheKey = `${scopeOrigin}${decision.cacheKeyPath}`;
  if (decision.isHtml || decision.cacheKeyPath.endsWith(".js")) {
    return handleNetworkFirstRequest(cache, cacheKey, request, fetchFn, policy);
  }
  return handleStaticAssetRequest(cache, cacheKey, request, fetchFn, policy);
}

function attachServiceWorkerListeners(scope, cachesApi, fetchFn) {
  scope.addEventListener("install", event => {
    event.waitUntil(
      precachePublicShell(scope, cachesApi, fetchFn).then(() => scope.skipWaiting?.()),
    );
  });

  scope.addEventListener("activate", event => {
    event.waitUntil(
      purgeStaleShellCaches(cachesApi).then(() => scope.clients?.claim?.()),
    );
  });

  scope.addEventListener("fetch", event => {
    const policy = getSwPolicy();
    const scopeOrigin = new URL(scope.location.href).origin;
    const scopePath = resolveScopePath(scope);
    const decision = policy.classifyFetchRequest(event.request, scopeOrigin, scopePath);
    if (!decision.cacheable) {
      // Bypass estricto network-only: nunca intercepta ni cachea Supabase, Auth ni APIs.
      return;
    }
    event.respondWith(
      respondToPublicShellRequest(decision, scopeOrigin, event.request, cachesApi, fetchFn),
    );
  });
}

if (typeof module === "object" && module.exports) {
  module.exports = {
    attachServiceWorkerListeners,
    precachePublicShell,
    purgeStaleShellCaches,
    respondToPublicShellRequest,
  };
} else if (typeof globalThis.addEventListener === "function" && typeof caches === "object") {
  attachServiceWorkerListeners(globalThis, caches, globalThis.fetch.bind(globalThis));
}

