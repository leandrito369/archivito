import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const resolved = require.resolve("../app/auth-return.js");

test("QA-01.5A (auth-return): resolveAuthReturn filtra parámetros OAuth y redirige en el mismo origen", () => {
  const api = require(resolved);
  assert.equal(api.resolveAuthReturn(""), null);
  assert.equal(api.resolveAuthReturn("?recuerdo=123&hoja=0"), null);
  assert.equal(api.resolveAuthReturn("?code=abc123&extra=ignorado"), "./acceso.html?code=abc123");
  assert.equal(
    api.resolveAuthReturn("?error=access_denied&error_description=Cancelado&error_code=403"),
    "./acceso.html?error=access_denied&error_description=Cancelado&error_code=403",
  );

  // Simular carga en navegador con retorno PKCE (?code=...) para cubrir redirección segura.
  const prevLoc = globalThis.location;
  const prevDoc = globalThis.document;
  let redirectedTo = null;
  const fakeDoc = { documentElement: { style: { visibility: "" } } };
  globalThis.location = {
    search: "?code=pkce-xyz",
    replace(url) {
      redirectedTo = url;
    },
  };
  globalThis.document = fakeDoc;
  try {
    delete require.cache[resolved];
    require(resolved);
    assert.equal(redirectedTo, "./acceso.html?code=pkce-xyz");
    assert.equal(fakeDoc.documentElement.style.visibility, "hidden");
  } finally {
    globalThis.location = prevLoc;
    globalThis.document = prevDoc;
  }
});

