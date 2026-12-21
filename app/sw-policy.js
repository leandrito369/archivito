// CLOUD-04 / Fase 3 · PR 1: política estricta del Service Worker (solo shell público estático).
// Nunca cachea Supabase, endpoints de autenticación, Storage, Edge Functions ni datos privados.
(function initSwPolicy(root) {
  "use strict";

  const CACHE_PREFIX = "archivito-shell-";
  const CACHE_NAME = "archivito-shell-v16";

  const PUBLIC_SHELL_ASSETS = Object.freeze([
    "./index.html",
    "./digitalizar.html",
    "./visor-3d.html",
    "./acceso.html",
    "./respaldo-v4.html",
    "./manifest.webmanifest",
    "./icon.svg",
    "./icon-192.png",
    "./icon-512.png",
    "./icon-maskable-512.png",
    "./apple-touch-icon.png",
    "./archive-v3.js",
    "./organization.js",
    "./envelope-reveal.js",
    "./edge-detect.js",
    "./batch-capture.js",
    "./local-generation.js",
    "./backup-plan.js",
    "./image-mobile.js",
    "./preservation.js",
    "./capture-existing.js",
    "./paper-math.js",
    "./perspective.js",
    "./visor-3d-data.js",
    "./visor-three.js",
    "./crypto-v4.js",
    "./backup-v4.js",
    "./migration-guide.js",
    "./auth-return.js",
    "./auth-entry.js",
    "./cloud-entry.js",
    "./pwa-register.js",
  ]);

  const SHELL_FILENAMES = new Set(PUBLIC_SHELL_ASSETS.map(path => path.slice(2)));
  const HTML_FILENAMES = new Set(PUBLIC_SHELL_ASSETS.filter(path => path.endsWith(".html")).map(path => path.slice(2)));
  const FORBIDDEN_HOST_SUFFIXES = Object.freeze([".supabase.co", ".supabase.in", ".supabase.net"]);
  const FORBIDDEN_PATH_SEGMENTS = Object.freeze([
    "/auth/",
    "/rest/",
    "/storage/",
    "/functions/",
    "/realtime/",
    "/api/",
    "/graphql/",
  ]);
  const SENSITIVE_QUERY_KEYS = Object.freeze(["code", "error", "error_description", "access_token", "refresh_token", "token"]);

  function normalizeScopePath(scopePath) {
    if (typeof scopePath !== "string" || !scopePath.startsWith("/")) {
      return "/";
    }
    return scopePath.endsWith("/") ? scopePath : `${scopePath}/`;
  }

  function hasForbiddenHost(hostname) {
    const lower = String(hostname || "").toLowerCase();
    return FORBIDDEN_HOST_SUFFIXES.some(suffix => lower === suffix.slice(1) || lower.endsWith(suffix));
  }

  function hasForbiddenPath(pathname) {
    const lower = String(pathname || "").toLowerCase();
    return FORBIDDEN_PATH_SEGMENTS.some(segment => lower.includes(segment));
  }

  function hasSensitiveQueryOrHeader(url, request) {
    if (SENSITIVE_QUERY_KEYS.some(key => url.searchParams.has(key))) {
      return true;
    }
    try {
      return Boolean(request?.headers?.get?.("authorization"));
    } catch {
      return true;
    }
  }

  function resolveShellAssetName(pathname, normalizedScope) {
    if (!pathname.startsWith(normalizedScope)) {
      return null;
    }
    const relative = pathname.slice(normalizedScope.length);
    if (relative === "") {
      return "index.html";
    }
    if (relative.includes("/") || !SHELL_FILENAMES.has(relative)) {
      return null;
    }
    return relative;
  }

  function classifyFetchRequest(request, scopeOrigin, scopePath = "/app/") {
    if (!request || typeof request.url !== "string") {
      return { cacheable: false, reason: "invalid-request", isHtml: false, cacheKeyPath: null };
    }
    if ((request.method || "GET").toUpperCase() !== "GET") {
      return { cacheable: false, reason: "non-get", isHtml: false, cacheKeyPath: null };
    }
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return { cacheable: false, reason: "invalid-url", isHtml: false, cacheKeyPath: null };
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return { cacheable: false, reason: "unsupported-scheme", isHtml: false, cacheKeyPath: null };
    }
    if (hasForbiddenHost(url.hostname)) {
      return { cacheable: false, reason: "forbidden-host", isHtml: false, cacheKeyPath: null };
    }
    if (url.origin !== scopeOrigin) {
      return { cacheable: false, reason: "cross-origin", isHtml: false, cacheKeyPath: null };
    }
    if (hasForbiddenPath(url.pathname)) {
      return { cacheable: false, reason: "forbidden-path", isHtml: false, cacheKeyPath: null };
    }
    if (hasSensitiveQueryOrHeader(url, request)) {
      return { cacheable: false, reason: "auth-sensitive", isHtml: false, cacheKeyPath: null };
    }
    const normalizedScope = normalizeScopePath(scopePath);
    const assetName = resolveShellAssetName(url.pathname, normalizedScope);
    if (!assetName) {
      return { cacheable: false, reason: "not-in-shell-allowlist", isHtml: false, cacheKeyPath: null };
    }
    return {
      cacheable: true,
      reason: "public-shell",
      isHtml: HTML_FILENAMES.has(assetName),
      cacheKeyPath: `${normalizedScope}${assetName}`,
    };
  }

  function isCacheableResponse(response) {
    if (!response?.ok || response.status !== 200) {
      return false;
    }
    if (response.type && response.type !== "basic") {
      return false;
    }
    const cacheControl = String(response.headers?.get?.("cache-control") || "").toLowerCase();
    if (cacheControl.includes("no-store") || cacheControl.includes("private")) {
      return false;
    }
    return true;
  }

  function cachesToPurge(cacheKeys, activeName = CACHE_NAME) {
    if (!Array.isArray(cacheKeys)) {
      return [];
    }
    return cacheKeys.filter(name => typeof name === "string" && name.startsWith(CACHE_PREFIX) && name !== activeName);
  }

  const api = Object.freeze({
    CACHE_PREFIX,
    CACHE_NAME,
    PUBLIC_SHELL_ASSETS,
    classifyFetchRequest,
    isCacheableResponse,
    cachesToPurge,
    normalizeScopePath,
  });

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.ArchivitoSwPolicy = api;
})(globalThis);
