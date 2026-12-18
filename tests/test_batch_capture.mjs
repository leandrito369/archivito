import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Batch = require("../app/batch-capture.js");

function fakeFile(name) {
  return { name, size: 1024, type: "image/jpeg" };
}

test("batch-capture.js: sortBatchFiles ordena naturalmente sin mutar la entrada", () => {
  const input = [fakeFile("carta_10.jpg"), fakeFile("carta_2.jpg"), fakeFile("carta_1.jpg")];
  const sorted = Batch.sortBatchFiles(input);
  assert.deepEqual(sorted.map((f) => f.name), ["carta_1.jpg", "carta_2.jpg", "carta_10.jpg"]);
  assert.equal(input[0].name, "carta_10.jpg");
  assert.deepEqual(Batch.sortBatchFiles(null), []);
  // Empate de nombres conserva orden original
  const a = fakeFile("same.jpg");
  const b = fakeFile("same.jpg");
  assert.deepEqual(Batch.sortBatchFiles([a, b]), [a, b]);
});

test("batch-capture.js: planBatchPages modo single rellena hoja vacía y crea nuevas", () => {
  let seq = 0;
  const makeId = () => `id-${++seq}`;
  const initial = [{ id: "p0", front: null, back: null, thumb: null, caption: "" }];
  const files = [fakeFile("hoja_2.jpg"), fakeFile("hoja_1.jpg"), fakeFile("hoja_3.jpg")];

  const plan = Batch.planBatchPages(initial, files, { mode: "single", makeId });
  assert.equal(plan.mode, "single");
  assert.equal(plan.addedCount, 3);
  assert.equal(plan.skippedOverflow, 0);
  assert.equal(plan.pages.length, 3);
  assert.equal(plan.pages[0].id, "p0");
  assert.equal(plan.pages[0].front.name, "hoja_1.jpg");
  assert.equal(plan.pages[0].back, null);
  assert.equal(plan.pages[1].front.name, "hoja_2.jpg");
  assert.equal(plan.pages[2].front.name, "hoja_3.jpg");
  assert.match(Batch.formatBatchStatus(plan), /3 fotos en 3 hojas \(sólo frente\)/);
  // No muta el borrador de entrada
  assert.equal(initial[0].front, null);
});

test("batch-capture.js: planBatchPages modo front-back empareja frente+reverso y continúa desde reverso pendiente", () => {
  let seq = 0;
  const makeId = () => `id-${++seq}`;
  const firstBatch = Batch.planBatchPages(
    [{ id: "p0", front: null, back: null, thumb: null, caption: "" }],
    [fakeFile("01.jpg"), fakeFile("02.jpg"), fakeFile("03.jpg")],
    { mode: "front-back", makeId },
  );
  assert.equal(firstBatch.pages.length, 2);
  assert.equal(firstBatch.pages[0].front.name, "01.jpg");
  assert.equal(firstBatch.pages[0].back.name, "02.jpg");
  assert.equal(firstBatch.pages[1].front.name, "03.jpg");
  assert.equal(firstBatch.pages[1].back, null);
  assert.match(Batch.formatBatchStatus(firstBatch), /3 fotos en 2 hojas \(frente y reverso\)/);

  // Siguiente foto tomada con la cámara debe completar el reverso de la hoja 2.
  const shot = Batch.planBatchPages(firstBatch.pages, [fakeFile("cam-reverso.jpg")], {
    mode: "front-back",
    makeId,
    sort: false,
  });
  assert.equal(shot.addedCount, 1);
  assert.equal(shot.assignments[0].pageIndex, 1);
  assert.equal(shot.assignments[0].side, "back");
  assert.equal(shot.pages[1].back.name, "cam-reverso.jpg");
  assert.equal(Batch.formatBatchStatus(shot, { camera: true }), "Foto capturada en hoja 2 (reverso).");

  // Siguiente foto crea hoja 3 frente.
  const shot2 = Batch.planBatchPages(shot.pages, [fakeFile("cam-hoja3.jpg")], {
    mode: "front-back",
    makeId,
    sort: false,
  });
  assert.equal(shot2.pages.length, 3);
  assert.equal(shot2.assignments[0].pageIndex, 2);
  assert.equal(shot2.assignments[0].side, "front");
  assert.equal(Batch.formatBatchStatus(shot2, { camera: true }), "Foto capturada en hoja 3 (frente).");
});

test("batch-capture.js: respeta límite máximo de hojas y reporta desborde", () => {
  const existing = [
    { id: "p1", front: fakeFile("a.jpg"), back: null, thumb: null, caption: "" },
    { id: "p2", front: fakeFile("b.jpg"), back: null, thumb: null, caption: "" },
  ];
  const plan = Batch.planBatchPages(existing, [fakeFile("c.jpg"), fakeFile("d.jpg")], {
    mode: "single",
    maxPages: 2,
  });
  assert.equal(plan.addedCount, 0);
  assert.equal(plan.skippedOverflow, 2);
  assert.match(Batch.formatBatchStatus(plan), /límite máximo/);

  const empty = Batch.planBatchPages([], [], {});
  assert.equal(empty.pages.length, 1);
  assert.equal(Batch.formatBatchStatus(empty), "No se agregaron fotografías.");

  const partial = Batch.planBatchPages(existing, [fakeFile("c.jpg"), fakeFile("d.jpg")], {
    mode: "single",
    maxPages: 3,
  });
  assert.equal(partial.addedCount, 1);
  assert.equal(partial.skippedOverflow, 1);
  assert.match(Batch.formatBatchStatus(partial), /Se omitieron 1/);
});

test("batch-capture.js: cola del digitalizador multi-hoja y construcción de registro v3", () => {
  const q1 = Batch.appendDigitizerQueue([], [fakeFile("pag2.jpg"), fakeFile("pag1.jpg")], { maxPages: 3 });
  assert.equal(q1.addedCount, 2);
  assert.equal(q1.items[0].name, "pag1.jpg");
  assert.equal(q1.items[1].name, "pag2.jpg");

  const q2 = Batch.appendDigitizerQueue(q1.items, [fakeFile("pag3.jpg"), fakeFile("pag4.jpg")], {
    maxPages: 3,
    sort: false,
  });
  assert.equal(q2.addedCount, 1);
  assert.equal(q2.skippedOverflow, 1);

  assert.deepEqual(Batch.summarizeDigitizerQueue(q2.items), {
    total: 3,
    ready: 0,
    pending: 3,
    allReady: false,
    canSave: false,
  });
  assert.throws(() => Batch.buildMultiPageRecord({ id: "rec-1", title: "Carta", items: q2.items }), /Faltan hojas/);

  const readyItems = q2.items.map((it, idx) => ({
    ...it,
    original: new Blob([`orig-${idx}`], { type: "image/jpeg" }),
    derived: new Blob([`der-${idx}`], { type: "image/webp" }),
    thumb: new Blob([`th-${idx}`], { type: "image/jpeg" }),
    frontSha256: "a".repeat(64),
    frontDerivedSha256: "b".repeat(64),
    crop: { algorithm: "homography-js-v1", points: [] },
    status: "ready",
  }));

  const summary = Batch.summarizeDigitizerQueue(readyItems);
  assert.equal(summary.allReady, true);
  assert.equal(summary.canSave, true);

  const rec = Batch.buildMultiPageRecord({
    id: "uuid-123",
    title: "",
    items: readyItems,
    now: "2026-12-18T14:00:00.000Z",
  });
  assert.equal(rec.schemaVersion, 3);
  assert.equal(rec.title, "pag1");
  assert.equal(rec.pages.length, 3);
  assert.equal(rec.pages[0].id, "p-uuid-123");
  assert.equal(rec.pages[1].id, "p-uuid-123-2");
  assert.equal(rec.pages[2].id, "p-uuid-123-3");
  assert.equal(rec.front, readyItems[0].original);
  assert.equal(rec.thumb, readyItems[0].thumb);

  // Validaciones de errores
  assert.throws(() => Batch.buildMultiPageRecord({ id: "", title: "X", items: readyItems }), /identificador/);
  const broken = [...readyItems];
  broken[1] = { ...broken[1], frontSha256: null };
  assert.throws(() => Batch.buildMultiPageRecord({ id: "uuid-123", title: "X", items: broken }), /hoja 2/);
});
