import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const localGen = require("../app/local-generation.js");
const archiveV3 = require("../app/archive-v3.js");

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("QA-01.2B: secureUuid usa crypto.randomUUID cuando está disponible", () => {
  const fixed = "11111111-2222-4333-8444-555555555555";
  const id = localGen.secureUuid({ randomUUID: () => fixed });
  assert.equal(id, fixed);
  assert.match(localGen.secureUuid(), UUID_V4);
});

test("QA-01.2B: secureUuid cae a crypto.getRandomValues (RFC 4122 v4) si falta randomUUID", () => {
  const fallbackCrypto = {
    getRandomValues(arr) {
      return crypto.webcrypto.getRandomValues(arr);
    }
  };
  const generated = new Set();
  for (let i = 0; i < 64; i++) {
    const id = localGen.secureUuid(fallbackCrypto);
    assert.match(id, UUID_V4);
    generated.add(id);
  }
  assert.equal(generated.size, 64);

  // Verificación determinística de bits de versión (4) y variante (RFC 4122: 8/9/a/b).
  const fixedBytesCrypto = {
    getRandomValues(arr) {
      arr.fill(0xff);
      return arr;
    }
  };
  assert.equal(
    localGen.secureUuid(fixedBytesCrypto),
    "ffffffff-ffff-4fff-bfff-ffffffffffff"
  );
});

test("QA-01.2B: secureUuid falla en cerrado (sin Math.random) cuando falta Web Crypto", () => {
  assert.throws(
    () => localGen.secureUuid(null),
    /generación criptográfica aleatoria segura \(Web Crypto\)/
  );
  assert.throws(
    () => localGen.secureUuid({}),
    /generación criptográfica aleatoria segura \(Web Crypto\)/
  );
});

test("QA-01.5A: caracterización de generation, stamp y compatibilidad con esquema v3", () => {
  // Registros heredados sin syncGeneration devuelven null sin migrar.
  assert.equal(localGen.generation({ id: "legacy-1" }), null);
  assert.equal(localGen.generation({ id: "legacy-2", syncGeneration: null }), null);
  assert.throws(() => localGen.generation({ id: "bad", syncGeneration: "no-es-uuid" }), /inválida/);

  // stamp exige objeto válido con id no vacío y no muta el registro de entrada.
  assert.throws(() => localGen.stamp(null), /Recuerdo inválido/);
  assert.throws(() => localGen.stamp({ id: "" }), /Recuerdo inválido/);

  const id = localGen.secureUuid({
    getRandomValues: arr => crypto.webcrypto.getRandomValues(arr)
  });
  const source = {
    id,
    schemaVersion: 3,
    title: "Carta digitalizada de prueba",
    kind: "letter",
    pages: [{ id: `p-${id}`, front: { size: 10 }, back: null }]
  };
  const stamped = localGen.stamp(source);
  assert.equal(source.syncGeneration, undefined);
  assert.match(localGen.generation(stamped), UUID_V4);

  // Compatibilidad con ArchivitoArchiveV3.normalize (preserva id y página p-<id>).
  const normalized = archiveV3.normalize(stamped);
  assert.equal(normalized.id, id);
  assert.equal(normalized.pages[0].id, `p-${id}`);
});
