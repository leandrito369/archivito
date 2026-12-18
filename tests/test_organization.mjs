import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { unlockRecoveryCode, generateRecoveryCode } from "../app/shared-crypto.mjs";
import {
  pickRecordMetadata,
  validateRecordMetadata,
  encodeV3Record,
  decodeV3Record,
  isValidCollectionsList,
  isValidCondition,
  isValidDatePrecision,
  isValidEnvelopeId,
  isValidEnvelopeOrder,
} from "../app/sync-v3-contract.mjs";
import {
  prepareIncremental,
  decodeIncremental,
  readIncrementalManifestSummary,
} from "../app/sync-incremental.mjs";
import { haveSameNonCommentMetadata } from "../app/sync-comments-merge.mjs";

const require = createRequire(import.meta.url);
const Org = require("../app/organization.js");
const ArchiveV3 = require("../app/archive-v3.js");

const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);
const TINY_PNG_DATA_URL = `data:image/png;base64,${Buffer.from(TINY_PNG).toString("base64")}`;

function makePngBlob() {
  return new Blob([TINY_PNG], { type: "image/png" });
}

function makeBaseRecord(overrides = {}) {
  const front = makePngBlob();
  return {
    id: crypto.randomUUID(),
    schemaVersion: 3,
    kind: "letter",
    title: "Carta de prueba",
    date: "2025-03-14",
    from: "Ana",
    to: "Bruno",
    note: "Nota sintética.",
    tags: ["viaje"],
    favorite: false,
    deletedAt: null,
    createdAt: "2025-03-14T10:00:00.000Z",
    updatedAt: "2025-03-14T10:00:00.000Z",
    pages: [{
      id: "p-0",
      caption: "",
      front,
      back: null,
      thumb: front,
      frontDerived: null,
      backDerived: null,
      frontCrop: null,
      backCrop: null,
    }],
    front,
    back: null,
    thumb: front,
    ...overrides,
  };
}

test("organization.js: sanitización de colecciones, procedencia y vínculo de sobre", () => {
  assert.deepEqual(
    Org.sanitizeCollections(" Viajes , viajes,  Aniversarios , , Cartas largas "),
    ["Viajes", "Aniversarios", "Cartas largas"],
  );
  assert.deepEqual(Org.sanitizeCollections(["A", 42, "  ", "a", "B"]), ["A", "B"]);
  assert.deepEqual(Org.sanitizeCollections(null), []);
  const eleven = Array.from({ length: 12 }, (_, i) => `Colección ${i + 1}`);
  assert.equal(Org.sanitizeCollections(eleven).length, 10);
  assert.equal(Org.sanitizeCollections(["x".repeat(90)])[0].length, 60);

  assert.equal(Org.sanitizePlace("  Córdoba, Argentina  "), "Córdoba, Argentina");
  assert.equal(Org.sanitizePlace(123), "");
  assert.equal(Org.sanitizePlace("a".repeat(200)).length, 120);

  assert.equal(Org.sanitizeCondition("worn"), "worn");
  assert.equal(Org.sanitizeCondition("unknown"), null);
  assert.equal(Org.sanitizeDatePrecision("month"), "month");
  assert.equal(Org.sanitizeDatePrecision("invalid"), "exact");
  assert.equal(Org.sanitizeDateApprox("  Verano 2024  "), "Verano 2024");
  assert.equal(Org.sanitizeDateApprox(null), "");

  assert.equal(Org.sanitizeEnvelopeId("env-1", "letter-1", "letter"), "env-1");
  assert.equal(Org.sanitizeEnvelopeId("env-1", "env-1", "letter"), null);
  assert.equal(Org.sanitizeEnvelopeId("env-1", "env-2", "envelope"), null);
  assert.equal(Org.sanitizeEnvelopeId(" ", "letter-1", "letter"), null);
  assert.equal(Org.sanitizeEnvelopeId("x".repeat(201), "letter-1", "letter"), null);

  assert.equal(Org.sanitizeEnvelopeOrder(3, "env-1"), 3);
  assert.equal(Org.sanitizeEnvelopeOrder("5", "env-1"), 5);
  assert.equal(Org.sanitizeEnvelopeOrder(0, "env-1"), null);
  assert.equal(Org.sanitizeEnvelopeOrder(100, "env-1"), null);
  assert.equal(Org.sanitizeEnvelopeOrder(2, null), null);

  const sanitized = Org.sanitizeOrganizationFields({
    id: "rec-1",
    kind: "letter",
    collections: ["Viajes", "VIAJES"],
    place: "Mendoza",
    condition: "good",
    datePrecision: "approx",
    dateApprox: "Otoño 2023",
    envelopeId: "env-1",
    envelopeOrder: 2,
  });
  assert.deepEqual(sanitized, {
    collections: ["Viajes"],
    place: "Mendoza",
    condition: "good",
    datePrecision: "approx",
    dateApprox: "Otoño 2023",
    envelopeId: "env-1",
    envelopeOrder: 2,
  });
});

test("organization.js: sobre -> cartas ordenadas, detección de ciclos y visibilidad en biblioteca", () => {
  const envActive = makeBaseRecord({ id: "env-1", kind: "envelope", title: "Sobre de viaje" });
  const envTrashed = makeBaseRecord({
    id: "env-trashed",
    kind: "envelope",
    title: "Sobre borrado",
    deletedAt: "2026-01-01T00:00:00.000Z",
  });
  const c2 = makeBaseRecord({
    id: "c-2",
    kind: "photo",
    title: "Foto adjunta",
    envelopeId: "env-1",
    envelopeOrder: 2,
    date: "2025-01-01",
  });
  const c1 = makeBaseRecord({
    id: "c-1",
    kind: "letter",
    title: "Carta principal",
    envelopeId: "env-1",
    envelopeOrder: 1,
    date: "2025-05-01",
  });
  const cUnorderedLate = makeBaseRecord({
    id: "c-3",
    kind: "postcard",
    title: "Postal B",
    envelopeId: "env-1",
    date: "2025-06-01",
    createdAt: "2025-06-01T12:00:00.000Z",
  });
  const cUnorderedEarly = makeBaseRecord({
    id: "c-4",
    kind: "postcard",
    title: "Postal A",
    envelopeId: "env-1",
    date: "2025-06-01",
    createdAt: "2025-06-01T10:00:00.000Z",
  });
  const cUnorderedSameCreated = makeBaseRecord({
    id: "c-5",
    kind: "postcard",
    title: "Postal 0",
    envelopeId: "env-1",
    date: "2025-06-01",
    createdAt: "2025-06-01T10:00:00.000Z",
  });
  const cInTrashedEnv = makeBaseRecord({
    id: "c-orphan",
    kind: "letter",
    title: "Carta de sobre borrado",
    envelopeId: "env-trashed",
  });
  const records = [envActive, envTrashed, c2, c1, cUnorderedLate, cUnorderedEarly, cUnorderedSameCreated, cInTrashedEnv];

  const contents = Org.getEnvelopeContents(records, "env-1");
  assert.deepEqual(contents.map(r => r.id), ["c-1", "c-2", "c-5", "c-4", "c-3"]);
  assert.deepEqual(Org.getEnvelopeContents(null, "env-1"), []);
  assert.deepEqual(Org.getEnvelopeContents(records, ""), []);

  const map = Org.buildEnvelopeContentsMap(records);
  assert.equal(map.size, 1);
  assert.deepEqual(map.get("env-1").map(r => r.id), ["c-1", "c-2", "c-5", "c-4", "c-3"]);
  assert.equal(Org.buildEnvelopeContentsMap(null).size, 0);

  assert.equal(Org.getParentEnvelope(records, c1)?.id, "env-1");
  assert.equal(Org.getParentEnvelope(records, cInTrashedEnv), null);
  assert.equal(Org.getParentEnvelope(records, envActive), null);
  assert.equal(Org.getParentEnvelope(records, { id: "x", kind: "letter", envelopeId: "x" }), null);

  assert.equal(Org.wouldCreateEnvelopeCycle(records, "c-1", "env-1"), false);
  assert.equal(Org.wouldCreateEnvelopeCycle(records, "env-1", "env-1"), true);
  assert.equal(Org.wouldCreateEnvelopeCycle(records, "env-1", "c-1"), true);
  assert.equal(Org.wouldCreateEnvelopeCycle(records, "c-1", "env-trashed"), true);
  assert.equal(Org.wouldCreateEnvelopeCycle(records, "c-1", ""), true);
  assert.equal(Org.wouldCreateEnvelopeCycle(null, "c-1", "env-1"), true);
  // Ciclo corrupto defensivo en cadena de sobres
  const corrupted = [
    { id: "e1", kind: "envelope", envelopeId: "e2" },
    { id: "e2", kind: "envelope", envelopeId: "e1" },
  ];
  assert.equal(Org.wouldCreateEnvelopeCycle(corrupted, "letter-new", "e1"), true);

  const activeIds = Org.getActiveEnvelopeIds(records);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "all" }), true);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "timeline" }), true);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "all", query: "principal" }), false);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "all", collectionFilter: "Viajes" }), false);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "all", authorFilter: "owner" }), false);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "letter" }), false);
  assert.equal(Org.isHiddenInGeneralLibrary(c1, activeIds, { view: "favorites" }), false);
  assert.equal(Org.isHiddenInGeneralLibrary(envActive, activeIds, { view: "all" }), false);
  assert.equal(Org.isHiddenInGeneralLibrary(cInTrashedEnv, activeIds, { view: "all" }), false);
});

test("organization.js: colecciones, formato de procedencia y buscador", () => {
  const r1 = makeBaseRecord({
    id: "r-1",
    title: "Carta de Córdoba",
    date: "2024-03-10",
    datePrecision: "month",
    place: "Córdoba",
    condition: "excellent",
    collections: ["Viajes", "Aniversarios"],
  });
  const r2 = makeBaseRecord({
    id: "r-2",
    title: "Postal vieja",
    date: "2025-08-01",
    datePrecision: "year",
    condition: "fragile",
    collections: ["viajes"],
  });
  const r3 = makeBaseRecord({
    id: "r-3",
    title: "Nota verano",
    date: "",
    datePrecision: "approx",
    dateApprox: "Verano 2022",
    collections: ["Borrada"],
    deletedAt: "2026-01-01T00:00:00.000Z",
  });
  const r4 = makeBaseRecord({
    id: "r-4",
    title: "Carta estimada",
    date: "2021-01-01",
    datePrecision: "approx",
    dateApprox: "",
    collections: ["Cartas"],
  });
  const list = Org.listCollections([r1, r2, r3, r4]);
  assert.deepEqual(list.map(c => [c.name, c.count, c.coverRecord.id]), [
    ["Viajes", 2, "r-2"],
    ["Aniversarios", 1, "r-1"],
    ["Cartas", 1, "r-4"],
  ]);
  assert.deepEqual(Org.listCollections(null), []);
  assert.equal(Org.recordBelongsToCollection(r1, "VIAJES"), true);
  assert.equal(Org.recordBelongsToCollection(r1, "otra"), false);
  assert.equal(Org.recordBelongsToCollection(r1, ""), false);

  assert.equal(Org.conditionLabel("fragile"), "Frágil");
  assert.equal(Org.conditionLabel("none"), "");
  assert.equal(Org.formatDateDisplay(r1), "Marzo 2024");
  assert.equal(Org.formatDateDisplay(r2), "2025");
  assert.equal(Org.formatDateDisplay(r3), "Verano 2022");
  assert.equal(Org.formatDateDisplay(r4), "c. 2021-01-01");
  assert.equal(Org.formatDateDisplay({ date: "2025-03-14" }, d => `EXACT:${d}`), "EXACT:2025-03-14");
  assert.equal(Org.formatDateDisplay({ date: "", dateApprox: "Invierno" }), "Invierno");
  assert.equal(Org.formatDateDisplay({ date: "2025-13-01", datePrecision: "month" }), "2025");

  const parts = Org.formatProvenanceParts(r1);
  assert.deepEqual(parts, ["Marzo 2024", "Córdoba", "De: Ana", "Para: Bruno", "Estado: Impecable"]);

  const hay = Org.buildSearchHaystack(r1, { envelopeTitle: "Sobre azul", authorLabel: "Pareja" });
  assert.match(hay, /córdoba/);
  assert.match(hay, /viajes/);
  assert.match(hay, /impecable/);
  assert.match(hay, /sobre azul/);
  assert.equal(Org.buildSearchHaystack(null), "");
});

test("archive-v3.js: conserva 0.5A en encode/decode v3 y mantiene compatibilidad v1/v2", async () => {
  const rec = makeBaseRecord({
    collections: ["Viajes", "VIAJES", "2025"],
    place: "Rosario",
    condition: "worn",
    datePrecision: "approx",
    dateApprox: "Primavera 2025",
    envelopeId: "env-99",
    envelopeOrder: 3,
  });
  const encoded = await ArchiveV3.encode(rec, async () => TINY_PNG_DATA_URL);
  assert.deepEqual(encoded.collections, ["Viajes", "2025"]);
  assert.equal(encoded.place, "Rosario");
  assert.equal(encoded.condition, "worn");
  assert.equal(encoded.datePrecision, "approx");
  assert.equal(encoded.dateApprox, "Primavera 2025");
  assert.equal(encoded.envelopeId, "env-99");
  assert.equal(encoded.envelopeOrder, 3);

  const decoded = await ArchiveV3.decode(
    encoded,
    ArchiveV3.FORMAT,
    () => makePngBlob(),
    () => {},
    async () => makePngBlob(),
  );
  assert.deepEqual(decoded.collections, ["Viajes", "2025"]);
  assert.equal(decoded.place, "Rosario");
  assert.equal(decoded.condition, "worn");
  assert.equal(decoded.datePrecision, "approx");
  assert.equal(decoded.dateApprox, "Primavera 2025");
  assert.equal(decoded.envelopeId, "env-99");
  assert.equal(decoded.envelopeOrder, 3);

  // Recuerdo clásico sin 0.5A no agrega claves nuevas innecesarias al JSON
  const plain = makeBaseRecord();
  const encodedPlain = await ArchiveV3.encode(plain, async () => TINY_PNG_DATA_URL);
  for (const key of ["collections", "place", "condition", "datePrecision", "dateApprox", "envelopeId", "envelopeOrder"]) {
    assert.equal(Object.hasOwn(encodedPlain, key), false);
  }

  // Compatibilidad v1: decodifica con valores por defecto limpios
  const legacyV1 = await ArchiveV3.decode(
    { id: "old-1", title: "Carta vieja", front: TINY_PNG_DATA_URL },
    "nuestro-archivo-v1",
    () => makePngBlob(),
    () => {},
    async () => makePngBlob(),
  );
  assert.deepEqual(legacyV1.collections, []);
  assert.equal(legacyV1.place, "");
  assert.equal(legacyV1.condition, null);
  assert.equal(legacyV1.datePrecision, "exact");
  assert.equal(legacyV1.dateApprox, "");
  assert.equal(legacyV1.envelopeId, null);
  assert.equal(legacyV1.envelopeOrder, null);
});

test("sync-v3-contract.mjs y sync-incremental.mjs: cifrado E2E y validación estricta de 0.5A", async () => {
  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const ctx = {
    archiveId: crypto.randomUUID(),
    memoryId: crypto.randomUUID(),
    operationId: crypto.randomUUID(),
    revision: 1,
  };
  const rec = makeBaseRecord({
    id: ctx.memoryId,
    collections: ["Viajes", "Cartas"],
    place: "Buenos Aires",
    condition: "good",
    datePrecision: "month",
    dateApprox: "Mediados de marzo",
    envelopeId: "env-abc",
    envelopeOrder: 2,
  });

  // Round-trip sync-v3-contract
  const pkg = await encodeV3Record(key, ctx, rec);
  const decodedV3 = await decodeV3Record(key, ctx, pkg, {
    makeThumb: async () => makePngBlob(),
    validateImage: async () => {},
  });
  assert.deepEqual(decodedV3.collections, ["Viajes", "Cartas"]);
  assert.equal(decodedV3.place, "Buenos Aires");
  assert.equal(decodedV3.condition, "good");
  assert.equal(decodedV3.datePrecision, "month");
  assert.equal(decodedV3.dateApprox, "Mediados de marzo");
  assert.equal(decodedV3.envelopeId, "env-abc");
  assert.equal(decodedV3.envelopeOrder, 2);

  // Round-trip incremental + manifest summary
  const delta = await prepareIncremental(key, ctx, rec, null);
  const expectedInc = { ...ctx, keyId: key.keyId };
  const byId = new Map(delta.newAssets.map(a => [a.id, a.ciphertext]));
  const summary = await readIncrementalManifestSummary(key, expectedInc, delta.header);
  assert.deepEqual(summary.record.collections, ["Viajes", "Cartas"]);
  assert.equal(summary.record.envelopeId, "env-abc");
  assert.equal(summary.record.envelopeOrder, 2);

  const decodedInc = await decodeIncremental(key, expectedInc, delta.header, {
    readAsset: async ref => byId.get(ref.id) ?? null,
    validateImage: async () => {},
    makeThumb: async () => makePngBlob(),
  });
  assert.equal(decodedInc.place, "Buenos Aires");
  assert.equal(decodedInc.condition, "good");
  assert.equal(decodedInc.datePrecision, "month");
  assert.equal(decodedInc.envelopeId, "env-abc");
  assert.equal(decodedInc.envelopeOrder, 2);

  // Recuerdo sin campos 0.5A conserva manifiesto mínimo idéntico
  const plainMeta = pickRecordMetadata(makeBaseRecord({ datePrecision: "exact", collections: [], place: "" }));
  assert.equal(Object.hasOwn(plainMeta, "collections"), false);
  assert.equal(Object.hasOwn(plainMeta, "datePrecision"), false);
  assert.equal(Object.hasOwn(plainMeta, "envelopeId"), false);

  // Validaciones negativas fail-closed
  assert.equal(isValidCollectionsList([]), false);
  assert.equal(isValidCollectionsList(["Viajes", "viajes"]), false);
  assert.equal(isValidCollectionsList([" "]), false);
  assert.equal(isValidCondition("broken"), false);
  assert.equal(isValidDatePrecision("century"), false);
  assert.equal(isValidEnvelopeId("env-1", { id: "env-1", kind: "letter" }), false);
  assert.equal(isValidEnvelopeId("env-1", { id: "e-2", kind: "envelope" }), false);
  assert.equal(isValidEnvelopeOrder(1, false), false);
  assert.equal(isValidEnvelopeOrder(0, true), false);
  assert.equal(isValidEnvelopeOrder(100, true), false);

  assert.throws(() => validateRecordMetadata({ ...plainMeta, collections: ["A", "a"] }));
  assert.throws(() => validateRecordMetadata({ ...plainMeta, place: "   " }));
  assert.throws(() => validateRecordMetadata({ ...plainMeta, condition: "invalid" }));
  assert.throws(() => validateRecordMetadata({ ...plainMeta, datePrecision: "decade" }));
  assert.throws(() => validateRecordMetadata({ ...plainMeta, dateApprox: "   " }));
  assert.throws(() => validateRecordMetadata({ ...plainMeta, kind: "envelope", envelopeId: "env-other" }));
  assert.throws(() => validateRecordMetadata({ ...plainMeta, envelopeOrder: 1 }));
});

test("sync-comments-merge.mjs: cambios en 0.5A bloquean auto-merge silencioso solo-comentarios", () => {
  const base = makeBaseRecord({
    collections: ["Viajes"],
    place: "Salta",
    condition: "good",
    datePrecision: "year",
    dateApprox: "",
    envelopeId: "env-1",
    envelopeOrder: 1,
  });
  assert.equal(haveSameNonCommentMetadata(base, { ...base }), true);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, collections: ["Otra"] }), false);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, place: "Jujuy" }), false);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, condition: "fragile" }), false);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, datePrecision: "exact" }), false);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, dateApprox: "c. 2024" }), false);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, envelopeId: "env-2" }), false);
  assert.equal(haveSameNonCommentMetadata(base, { ...base, envelopeOrder: 2 }), false);
});

