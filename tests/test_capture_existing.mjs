import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ArchiveV3 = require("../app/archive-v3.js");
const LocalGeneration = require("../app/local-generation.js");
const Perspective = require("../app/perspective.js");
const Preservation = require("../app/preservation.js");
const ImageMobile = require("../app/image-mobile.js");
const CaptureExisting = require("../app/capture-existing.js");

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const VALID_POINTS = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 }
];
const pngBlob = (extra = 0) => new Blob([new Uint8Array([...PNG_BYTES, extra])], { type: "image/png" });

function createFakeIndexedDB(initialRecords = []) {
  const rows = new Map(initialRecords.map(r => [r.id, r]));
  const makeReq = () => ({ onsuccess: null, onerror: null, onupgradeneeded: null, result: null, error: null });
  const indexedDB = {
    open() {
      const req = makeReq();
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => false },
          createObjectStore() {},
          close() {},
          transaction(_storeName, _mode) {
            let aborted = false;
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
              abort() {
                if (aborted) return;
                aborted = true;
                queueMicrotask(() => tx.onabort?.());
              },
              objectStore() {
                return {
                  get(id) {
                    const r = makeReq();
                    queueMicrotask(() => {
                      r.result = rows.has(id) ? rows.get(id) : undefined;
                      r.onsuccess?.();
                      if (!aborted && _mode === "readonly") queueMicrotask(() => tx.oncomplete?.());
                    });
                    return r;
                  },
                  put(val) {
                    const r = makeReq();
                    queueMicrotask(() => {
                      if (!aborted) {
                        rows.set(val.id, val);
                        r.onsuccess?.();
                        queueMicrotask(() => { if (!aborted) tx.oncomplete?.(); });
                      }
                    });
                    return r;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    }
  };
  return { indexedDB, rows };
}

function withGlobals(overrides, fn) {
  const saved = {};
  for (const k of Object.keys(overrides)) {
    saved[k] = globalThis[k];
    globalThis[k] = overrides[k];
  }
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(overrides)) {
      if (saved[k] === undefined) delete globalThis[k];
      else globalThis[k] = saved[k];
    }
  });
}

test("QA-01.5B (capture-existing): parseQuery y cropMeta validan parámetros y esquinas", () => {
  assert.equal(CaptureExisting.parseQuery(""), null);
  assert.deepEqual(
    CaptureExisting.parseQuery("?recuerdo=r1&hoja=p1&cara=front"),
    { id: "r1", pageId: "p1", side: "front" }
  );
  assert.deepEqual(
    CaptureExisting.parseQuery("?recuerdo=r1&hoja=p1&cara=back"),
    { id: "r1", pageId: "p1", side: "back" }
  );
  assert.throws(() => CaptureExisting.parseQuery("?recuerdo=r1&hoja=p1&cara=otro"), /inválido/);
  assert.throws(() => CaptureExisting.parseQuery(`?recuerdo=${"a".repeat(201)}&hoja=p1&cara=front`), /inválido/);

  return withGlobals({ ArchivitoPerspective: Perspective }, () => {
    const meta = CaptureExisting.cropMeta(VALID_POINTS, { width: 100, height: 100 }, { width: 80, height: 80 });
    assert.equal(meta.algorithm, "homography-js-v1");
    assert.deepEqual(meta.input, { width: 100, height: 100 });
    assert.deepEqual(meta.output, { width: 80, height: 80 });
    assert.throws(() => CaptureExisting.cropMeta([], { width: 10, height: 10 }, { width: 10, height: 10 }), /no son válidas/);
  });
});

test("QA-01.5B (capture-existing): load y save protegen originales, papelera, bloqueo optimista y espejos legacy", async () => {
  const frontOrig = pngBlob(1);
  const baseRecord = LocalGeneration.stamp({
    id: "rec-1",
    schemaVersion: 3,
    title: "Carta existente",
    updatedAt: "2026-12-09T10:00:00.000Z",
    pages: [{ id: "p-1", caption: "Hoja 1", front: frontOrig, back: null }]
  });
  const trashedRecord = { ...baseRecord, id: "rec-trash", deletedAt: "2026-12-09T11:00:00.000Z" };
  const noFrontRecord = {
    ...baseRecord,
    id: "rec-nofront",
    pages: [{ id: "p-1", caption: "Vacía", front: null, back: null }]
  };
  const { indexedDB, rows } = createFakeIndexedDB([baseRecord, trashedRecord, noFrontRecord]);

  await withGlobals({
    indexedDB,
    ArchivitoArchiveV3: ArchiveV3,
    ArchivitoLocalGeneration: LocalGeneration,
    ArchivitoPerspective: Perspective,
    ArchivitoPreservation: Preservation,
    ArchivitoImageMobile: ImageMobile
  }, async () => {
    // Load: errores fail-closed.
    await assert.rejects(() => CaptureExisting.load({ id: "missing", pageId: "p-1", side: "front" }), /No se encontró/);
    await assert.rejects(() => CaptureExisting.load({ id: "rec-trash", pageId: "p-1", side: "front" }), /papelera/);
    await assert.rejects(() => CaptureExisting.load({ id: "rec-1", pageId: "p-missing", side: "front" }), /ya no existe/);
    await assert.rejects(() => CaptureExisting.load({ id: "rec-nofront", pageId: "p-1", side: "front" }), /no tiene fotografía/);

    // Load exitoso de frente.
    const loaded = await CaptureExisting.load({ id: "rec-1", pageId: "p-1", side: "front" });
    assert.equal(loaded.title, "Carta existente");
    assert.equal(loaded.pageIndex, 0);
    assert.equal(loaded.original, frontOrig);

    const crop = CaptureExisting.cropMeta(VALID_POINTS, { width: 100, height: 100 }, { width: 80, height: 80 });
    const derived = pngBlob(2);
    const thumb = pngBlob(3);

    // Validaciones de save fail-closed.
    await assert.rejects(() => CaptureExisting.save({ target: null, derived, crop, thumb }), /Destino de captura inválido/);
    await assert.rejects(() => CaptureExisting.save({ target: loaded.target, derived: new Blob([], { type: "image/png" }), crop, thumb }), /derivado PNG/);
    await assert.rejects(() => CaptureExisting.save({ target: loaded.target, derived, crop: { algorithm: "bad", points: [] }, thumb }), /recorte inválido/);
    await assert.rejects(() => CaptureExisting.save({ target: loaded.target, derived, crop, thumb: null }), /miniatura/);

    // Bloqueo optimista si cambió updatedAt/generation.
    await assert.rejects(() => CaptureExisting.save({
      target: loaded.target,
      expectedUpdatedAt: "1999-01-01T00:00:00.000Z",
      expectedGeneration: loaded.expectedGeneration,
      derived,
      crop,
      thumb
    }), /cambió en otra pestaña/);

    // Rechazo en papelera y carta/hoja inexistente.
    await assert.rejects(() => CaptureExisting.save({
      target: { id: "rec-trash", pageId: "p-1", side: "front" },
      expectedUpdatedAt: trashedRecord.updatedAt,
      expectedGeneration: LocalGeneration.generation(trashedRecord),
      derived,
      crop,
      thumb
    }), /papelera/);
    await assert.rejects(() => CaptureExisting.save({
      target: { id: "nope", pageId: "p-1", side: "front" },
      expectedUpdatedAt: null,
      expectedGeneration: null,
      derived,
      crop,
      thumb
    }), /ya no existe/);
    await assert.rejects(() => CaptureExisting.save({
      target: { id: "rec-1", pageId: "p-x", side: "front" },
      expectedUpdatedAt: loaded.expectedUpdatedAt,
      expectedGeneration: loaded.expectedGeneration,
      derived,
      crop,
      thumb
    }), /hoja ya no existe/);

    // Save exitoso en frente con derivado WebP comprimido (10x más liviano que PNG sin pérdida).
    const origSha = await Preservation.sha256Blob(frontOrig);
    const webpDerived = new Blob([new Uint8Array([82, 73, 70, 70, 12, 0, 0, 0, 87, 69, 66, 80])], { type: "image/webp" });
    await CaptureExisting.save({
      target: loaded.target,
      expectedUpdatedAt: loaded.expectedUpdatedAt,
      expectedGeneration: loaded.expectedGeneration,
      derived: webpDerived,
      crop,
      thumb,
      originalSha256: origSha
    });
    const afterFront = rows.get("rec-1");
    assert.equal(afterFront.pages[0].front, frontOrig);
    assert.equal(afterFront.pages[0].frontDerived, webpDerived);
    assert.equal(afterFront.pages[0].frontSha256, origSha);
    assert.match(afterFront.pages[0].frontDerivedSha256, /^[0-9a-f]{64}$/);
    assert.equal(afterFront.thumb, thumb);

    // Save en reverso vacío sin newBackOriginal falla en cerrado; con newBackOriginal guarda una sola vez.
    const backLoaded = await CaptureExisting.load({ id: "rec-1", pageId: "p-1", side: "back" });
    await assert.rejects(() => CaptureExisting.save({
      target: backLoaded.target,
      expectedUpdatedAt: backLoaded.expectedUpdatedAt,
      expectedGeneration: backLoaded.expectedGeneration,
      derived: pngBlob(4),
      crop,
      thumb: null
    }), /Falta una fotografía original del reverso/);

    const backOrig = pngBlob(5);
    await CaptureExisting.save({
      target: backLoaded.target,
      expectedUpdatedAt: backLoaded.expectedUpdatedAt,
      expectedGeneration: backLoaded.expectedGeneration,
      derived: pngBlob(6),
      crop,
      thumb: null,
      newBackOriginal: backOrig
    });
    const afterBack = rows.get("rec-1");
    assert.equal(afterBack.pages[0].back, backOrig);
    assert.equal(afterBack.back, backOrig);
    assert.match(afterBack.pages[0].backSha256, /^[0-9a-f]{64}$/);

    // Reemplazar un reverso que ya tiene original debe rechazarse.
    const backAgain = await CaptureExisting.load({ id: "rec-1", pageId: "p-1", side: "back" });
    await assert.rejects(() => CaptureExisting.save({
      target: backAgain.target,
      expectedUpdatedAt: backAgain.expectedUpdatedAt,
      expectedGeneration: backAgain.expectedGeneration,
      derived: pngBlob(7),
      crop,
      thumb: null,
      newBackOriginal: pngBlob(8)
    }), /reverso ya contiene una foto original/);
  });

  // Fallback sin ArchivitoPreservation ni ArchivitoImageMobile (cubre rutas alternativas internas).
  const fallbackRec = LocalGeneration.stamp({
    id: "rec-fb",
    schemaVersion: 3,
    title: "Fallback",
    updatedAt: "2026-12-09T12:00:00.000Z",
    pages: [{ id: "p-1", caption: "", front: frontOrig, back: null }]
  });
  const fbStore = createFakeIndexedDB([fallbackRec]);
  await withGlobals({
    indexedDB: fbStore.indexedDB,
    ArchivitoArchiveV3: ArchiveV3,
    ArchivitoLocalGeneration: LocalGeneration,
    ArchivitoPerspective: Perspective,
    ArchivitoPreservation: undefined,
    ArchivitoImageMobile: undefined
  }, async () => {
    const loaded = await CaptureExisting.load({ id: "rec-fb", pageId: "p-1", side: "front" });
    const crop = CaptureExisting.cropMeta(VALID_POINTS, { width: 100, height: 100 }, { width: 80, height: 80 });
    await CaptureExisting.save({
      target: loaded.target,
      expectedUpdatedAt: loaded.expectedUpdatedAt,
      expectedGeneration: loaded.expectedGeneration,
      derived: pngBlob(9),
      crop,
      thumb: pngBlob(10)
    });
    assert.match(fbStore.rows.get("rec-fb").pages[0].frontDerivedSha256, /^[0-9a-f]{64}$/);
  });
});
