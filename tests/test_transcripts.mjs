import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";
import { encodeV3Record, decodeV3Record, isValidTranscript } from "../app/sync-v3-contract.mjs";
import { prepareIncremental, decodeIncremental } from "../app/sync-incremental.mjs";
import { haveSamePagesContent } from "../app/sync-comments-merge.mjs";

const require = createRequire(import.meta.url);
const ArchiveV3 = require("../app/archive-v3.js");
const Org = require("../app/organization.js");

const PNG_1X1 = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 144, 119, 83,
  222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0,
  0, 3, 1, 1, 0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78,
  68, 174, 66, 96, 130,
]);

function makePngBlob(extra = 0) {
  const bytes = new Uint8Array(PNG_1X1.length + extra);
  bytes.set(PNG_1X1);
  return new Blob([bytes], { type: "image/png" });
}

function makeBaseRecord(overrides = {}) {
  const front = makePngBlob(1);
  const back = makePngBlob(2);
  return {
    id: crypto.randomUUID(),
    schemaVersion: 3,
    kind: "letter",
    title: "Carta con transcripción",
    date: "2026-04-12",
    from: "Remitente",
    to: "Destinatario",
    note: "Nota general",
    tags: ["manuscrita"],
    favorite: false,
    createdAt: "2026-04-12T10:00:00.000Z",
    updatedAt: "2026-04-12T10:00:00.000Z",
    pages: [
      {
        id: "p-1",
        caption: "Hoja 1",
        front,
        back,
        thumb: front,
        frontDerived: null,
        backDerived: null,
        frontCrop: null,
        backCrop: null,
        frontTranscript: "Querida,\nHoy nevó sobre el lago.",
        backTranscript: "PD: guardá esta postal.",
      },
    ],
    front,
    back,
    thumb: front,
    ...overrides,
  };
}

test("organization.js: sanitización, conteo y búsqueda sobre transcripciones por cara", () => {
  assert.equal(Org.sanitizeTranscript("  Hola\nMundo  "), "  Hola\nMundo  ");
  assert.equal(Org.sanitizeTranscript("   \n\t  "), "");
  assert.equal(Org.sanitizeTranscript(null), "");
  assert.equal(Org.sanitizeTranscript("a".repeat(13000)).length, Org.MAX_TRANSCRIPT_LENGTH);

  const rec = {
    title: "Carta de otoño",
    note: "Escrita en tren",
    pages: [
      { id: "p1", frontTranscript: "Mirando los álamos dorados", backTranscript: "   " },
      { id: "p2", frontTranscript: "", backTranscript: "Firma al dorso: L." },
    ],
  };
  assert.deepEqual(Org.collectRecordTranscripts(rec), [
    "Mirando los álamos dorados",
    "Firma al dorso: L.",
  ]);
  assert.equal(Org.countRecordTranscripts(rec), 2);
  assert.equal(Org.countRecordTranscripts({}), 0);

  const hay = Org.buildSearchHaystack(rec);
  assert.match(hay, /álamos dorados/);
  assert.match(hay, /firma al dorso/);
});

test("archive-v3.js: conserva frontTranscript y backTranscript en v3 y omite vacíos", async () => {
  const rec = makeBaseRecord();
  const dataUrl = "data:image/png;base64," + Buffer.from(PNG_1X1).toString("base64");
  const blobToDataURL = async () => dataUrl;
  const dataToBlob = () => makePngBlob();
  const validateImage = () => {};
  const makeThumb = async (b) => b;

  const encoded = await ArchiveV3.encode(rec, blobToDataURL);
  assert.equal(encoded.pages[0].frontTranscript, "Querida,\nHoy nevó sobre el lago.");
  assert.equal(encoded.pages[0].backTranscript, "PD: guardá esta postal.");

  const decoded = await ArchiveV3.decode(encoded, "nuestro-archivo-v3", dataToBlob, validateImage, makeThumb);
  assert.equal(decoded.pages[0].frontTranscript, "Querida,\nHoy nevó sobre el lago.");
  assert.equal(decoded.pages[0].backTranscript, "PD: guardá esta postal.");

  // Páginas sin transcripción no emiten claves vacías en el JSON v3
  const plain = makeBaseRecord({
    pages: [{ ...makeBaseRecord().pages[0], frontTranscript: "   ", backTranscript: "" }],
  });
  const encodedPlain = await ArchiveV3.encode(plain, blobToDataURL);
  assert.equal(Object.hasOwn(encodedPlain.pages[0], "frontTranscript"), false);
  assert.equal(Object.hasOwn(encodedPlain.pages[0], "backTranscript"), false);

  // Importación heredada v2 normaliza transcripciones a ""
  const decodedV2 = await ArchiveV3.decode(encoded, "nuestro-archivo-v2", dataToBlob, validateImage, makeThumb);
  assert.equal(decodedV2.pages[0].frontTranscript, "");
  assert.equal(decodedV2.pages[0].backTranscript, "");
});

test("sync-v3-contract.mjs y sync-incremental.mjs: cifrado E2E y reutilización de activos al transcribir", async () => {
  assert.equal(isValidTranscript("Texto válido\nLínea 2"), true);
  assert.equal(isValidTranscript("   "), false);
  assert.equal(isValidTranscript("x".repeat(12001)), false);
  assert.equal(isValidTranscript(42), false);

  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const archiveId = crypto.randomUUID();
  const memoryId = crypto.randomUUID();
  const rec = makeBaseRecord({ id: memoryId });
  const ctx1 = { archiveId, memoryId, operationId: crypto.randomUUID(), revision: 1 };
  const makeThumb = async (b) => b;
  const validateImage = async () => {};

  // 1) Contrato v3 full-package
  const pkg = await encodeV3Record(key, ctx1, rec);
  const decodedPkg = await decodeV3Record(key, ctx1, pkg, { makeThumb, validateImage });
  assert.equal(decodedPkg.pages[0].frontTranscript, "Querida,\nHoy nevó sobre el lago.");
  assert.equal(decodedPkg.pages[0].backTranscript, "PD: guardá esta postal.");

  // Rechaza transcripción con solo espacios o excedida
  const badRec = makeBaseRecord({
    id: memoryId,
    pages: [{ ...rec.pages[0], frontTranscript: "   " }],
  });
  await assert.rejects(() => encodeV3Record(key, ctx1, badRec));

  const hugeRec = makeBaseRecord({
    id: memoryId,
    pages: [{ ...rec.pages[0], backTranscript: "z".repeat(12001) }],
  });
  await assert.rejects(() => encodeV3Record(key, ctx1, hugeRec));

  // 2) Contrato incremental: rev 1 sube imágenes, rev 2 edita transcripción con 0 imágenes re-subidas
  const recRev1 = makeBaseRecord({
    id: memoryId,
    pages: [{ ...rec.pages[0], frontTranscript: "", backTranscript: "" }],
  });
  const delta1 = await prepareIncremental(key, ctx1, recRev1, null);
  assert.equal(delta1.newAssets.length, 2);

  const ctx2 = { archiveId, memoryId, operationId: crypto.randomUUID(), revision: 2 };
  const recRev2 = {
    ...recRev1,
    updatedAt: "2026-04-12T12:00:00.000Z",
    pages: [{
      ...recRev1.pages[0],
      frontTranscript: "Transcripción agregada en rev 2",
      backTranscript: "Reverso transcripto en rev 2",
    }],
  };
  const delta2 = await prepareIncremental(key, ctx2, recRev2, {
    expected: { ...ctx1, keyId: key.keyId },
    header: delta1.header,
  });
  assert.equal(delta2.newAssets.length, 0);

  const assetStore = new Map(delta1.newAssets.map((a) => [a.id, a.ciphertext]));
  const decodedInc = await decodeIncremental(
    key,
    { ...ctx2, keyId: key.keyId },
    delta2.header,
    { readAsset: async (ref) => assetStore.get(ref.id), makeThumb, validateImage },
  );
  assert.equal(decodedInc.pages[0].frontTranscript, "Transcripción agregada en rev 2");
  assert.equal(decodedInc.pages[0].backTranscript, "Reverso transcripto en rev 2");

  // Incremental rechaza transcripción inválida
  await assert.rejects(() => prepareIncremental(key, ctx1, badRec, null));
});

test("sync-comments-merge.mjs: cambios en transcripción bloquean auto-merge silencioso solo-comentarios", async () => {
  const base = makeBaseRecord();
  const frontBytes = new Uint8Array(await base.pages[0].front.arrayBuffer());
  const backBytes = new Uint8Array(await base.pages[0].back.arrayBuffer());
  const { sha256Hex } = await import("../app/shared-crypto.mjs");
  const frontSha = await sha256Hex(frontBytes);
  const backSha = await sha256Hex(backBytes);

  const remotePages = [{
    id: "p-1",
    caption: "Hoja 1",
    frontCrop: null,
    backCrop: null,
    frontTranscript: "Querida,\nHoy nevó sobre el lago.",
    backTranscript: "PD: guardá esta postal.",
    front: { mime: "image/png", sha256: frontSha },
    back: { mime: "image/png", sha256: backSha },
    frontDerived: null,
    backDerived: null,
  }];

  assert.equal(await haveSamePagesContent(base, remotePages), true);

  const editedFront = {
    ...base,
    pages: [{ ...base.pages[0], frontTranscript: "Texto editado localmente" }],
  };
  assert.equal(await haveSamePagesContent(editedFront, remotePages), false);

  const editedBack = {
    ...base,
    pages: [{ ...base.pages[0], backTranscript: "Otro reverso" }],
  };
  assert.equal(await haveSamePagesContent(editedBack, remotePages), false);
});
