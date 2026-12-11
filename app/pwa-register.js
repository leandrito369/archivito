// CLOUD-04 / Fase 3 · PR 1: registro seguro del Service Worker del shell estático.
(function initPwaRegister(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.ArchivitoPwa = api;
  if (typeof root.navigator === "object" && typeof root.location === "object") {
    void api.registerServiceWorker(root.navigator, root.location);
  }
})(globalThis, function buildPwaRegister() {
  "use strict";

  function isSecureOriginForSw(loc) {
    if (!loc || typeof loc.protocol !== "string") {
      return false;
    }
    if (loc.protocol === "https:") {
      return true;
    }
    return loc.protocol === "http:" && (loc.hostname === "localhost" || loc.hostname === "127.0.0.1");
  }

  async function registerServiceWorker(nav, loc, scriptPath = "./sw.js") {
    if (!nav?.serviceWorker || typeof nav.serviceWorker.register !== "function") {
      return null;
    }
    if (!isSecureOriginForSw(loc)) {
      return null;
    }
    try {
      return await nav.serviceWorker.register(scriptPath, { scope: "./", updateViaCache: "none" });
    } catch {
      // Un fallo de registro nunca debe impedir el funcionamiento local-first.
      return null;
    }
  }

  return Object.freeze({ isSecureOriginForSw, registerServiceWorker });
});
