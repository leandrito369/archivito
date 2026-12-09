import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const require = createRequire(import.meta.url);
const cryptoV4 = require("../app/crypto-v4.js");

test("QA-01.5A (crypto-v4): encrypt/decrypt roundtrip, AAD tamper detection y rechazo de contraseña", async () => {
  const payload = {
    format: "archivito-v4-payload",
    version: 4,
    bytes: Array.from({ length: 256 }, (_, i) => i),
    note: "Carta sintética con acentos ñáéíóú",
  };
  const pass = "clave-sintetica-larga-123";
  const env = await cryptoV4.encrypt(payload, pass);
  assert.equal(env.format, cryptoV4.FORMAT);
  assert.equal(env.iterations, 600000);
  cryptoV4.assertEnvelope(env);

  const decrypted = await cryptoV4.decrypt(env, pass);
  assert.deepEqual(decrypted, payload);

  // Contraseña incorrecta o manipulación del ciphertext/AAD fallan en cerrado.
  await assert.rejects(cryptoV4.decrypt(env, "clave-incorrecta-123456"), /Contraseña incorrecta/);
  const tamperedCipher = { ...env, ciphertext: "A".repeat(env.ciphertext.length) };
  await assert.rejects(cryptoV4.decrypt(tamperedCipher, pass), /Contraseña incorrecta/);
  const tamperedIv = { ...env, iv: Buffer.alloc(12, 7).toString("base64") };
  await assert.rejects(cryptoV4.decrypt(tamperedIv, pass), /Contraseña incorrecta/);
});

test("QA-01.5A (crypto-v4): validaciones fail-closed de contraseña, sobre, base64 y Web Crypto ausente", async () => {
  await assert.rejects(cryptoV4.encrypt({ a: 1 }, "corta"), /al menos 12 caracteres/);
  await assert.rejects(cryptoV4.decrypt(null, "clave-sintetica-larga-123"), /no compatible/);
  await assert.rejects(
    cryptoV4.decrypt({ format: cryptoV4.FORMAT, version: 4, cipher: "AES-256-GCM", kdf: "PBKDF2-HMAC-SHA256", iterations: 600000, salt: "!!!", iv: "AAAA", ciphertext: "AAAA" }, "clave-sintetica-larga-123"),
    /Campo binario/,
  );
  await assert.rejects(
    cryptoV4.decrypt({ format: cryptoV4.FORMAT, version: 4, cipher: "AES-256-GCM", kdf: "PBKDF2-HMAC-SHA256", iterations: 600000, salt: "AAAA", iv: "AAAA", ciphertext: "AAAA" }, "clave-sintetica-larga-123"),
    /Parámetros criptográficos/,
  );
  const validShape = {
    format: cryptoV4.FORMAT,
    version: 4,
    cipher: "AES-256-GCM",
    kdf: "PBKDF2-HMAC-SHA256",
    iterations: 600000,
    salt: Buffer.alloc(32, 1).toString("base64"),
    iv: Buffer.alloc(12, 2).toString("base64"),
    ciphertext: Buffer.alloc(32, 3).toString("base64"),
  };
  await assert.rejects(cryptoV4.decrypt(validShape, ""), /Ingresá la contraseña/);

  // Simular ausencia de Web Crypto para cubrir ensureSecure() fail-closed.
  const desc = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    await assert.rejects(cryptoV4.sha256(new Blob(["x"])), /Web Crypto requiere/);
  } finally {
    Object.defineProperty(globalThis, "crypto", desc);
  }
});

test("QA-01.5A (crypto-v4): sha256, manifestFor y verifyManifest detectan corrupción e incompatibilidades", async () => {
  await assert.rejects(cryptoV4.sha256("no-blob"), /Blob/);
  const front = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/png" });
  const back = new Blob([new Uint8Array([5, 6, 7, 8])], { type: "image/png" });
  const derived = new Blob([new Uint8Array([9, 10, 11])], { type: "image/png" });
  const record = {
    id: "rec-v4-1",
    pages: [{ id: "p-1", front, back, frontDerived: derived, backDerived: null }],
  };
  const manifest = await cryptoV4.manifestFor(record);
  assert.equal(manifest.id, "rec-v4-1");
  assert.equal(manifest.pages[0].backDerived, null);
  await cryptoV4.verifyManifest(record, manifest);

  await assert.rejects(cryptoV4.verifyManifest(record, null), /incompatible/);
  await assert.rejects(cryptoV4.verifyManifest(record, { id: "otro", pages: manifest.pages }), /incompatible/);
  const tampered = structuredClone(manifest);
  tampered.pages[0].front = "0".repeat(64);
  await assert.rejects(cryptoV4.verifyManifest(record, tampered), /No coinciden los hashes/);
});

