import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Preservation = require("../app/preservation.js");
const ArchiveV3 = require("../app/archive-v3.js");

const sha = bytes => createHash("sha256").update(bytes).digest("hex");

function fakeBlob(bytes, type = "image/png") {
  return new Blob([bytes], { type });
}

test("stampPageHashes y stampRecordHashes persisten SHA-256 exactos sin mutar entrada", async () => {
  const frontBytes = new Uint8Array([1, 2, 3, 4, 5]);
  const backBytes = new Uint8Array([9, 8, 7, 6]);
  const derivedBytes = new Uint8Array([11, 22, 33]);
  const front = fakeBlob(frontBytes);
  const back = fakeBlob(backBytes);
  const frontDerived = fakeBlob(derivedBytes);

  const raw = {
    id: "rec-1",
    title: "Carta sintética",
    pages: [{ id: "p-1", front, back, frontDerived, backDerived: null }]
  };
  const stamped = await Preservation.stampRecordHashes(raw);

  assert.equal(raw.pages[0].frontSha256, undefined);
  assert.equal(stamped.pages[0].frontSha256, sha(frontBytes));
  assert.equal(stamped.pages[0].backSha256, sha(backBytes));
  assert.equal(stamped.pages[0].frontDerivedSha256, sha(derivedBytes));
  assert.equal(stamped.pages[0].backDerivedSha256, null);
  assert.equal(Preservation.recordNeedsHashBackfill(stamped), false);

  // Reemplazar back debe recalcular backSha256 manteniendo frontSha256.
  const newBackBytes = new Uint8Array([42, 43, 44]);
  const edited = await Preservation.stampRecordHashes(
    { ...stamped, pages: [{ ...stamped.pages[0], back: fakeBlob(newBackBytes) }] },
    stamped
  );
  assert.equal(edited.pages[0].frontSha256, sha(frontBytes));
  assert.equal(edited.pages[0].backSha256, sha(newBackBytes));
});

test("verifyLibraryIntegrity valida blobs íntegros, marca pendientes y detecta corrupción", async () => {
  const bytesA = new Uint8Array([10, 20, 30, 40]);
  const bytesB = new Uint8Array([50, 60, 70, 80]);
  const good = await Preservation.stampRecordHashes({
    id: "good-1",
    title: "Íntegra",
    pages: [{ id: "p1", front: fakeBlob(bytesA), back: null }]
  });
  const legacy = {
    id: "legacy-1",
    title: "Heredada sin hash",
    pages: [{ id: "p2", front: fakeBlob(bytesB), back: null }]
  };

  assert.equal(Preservation.recordNeedsHashBackfill(legacy), true);
  const okRes = await Preservation.verifyLibraryIntegrity([good, legacy]);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.verifiedCount, 1);
  assert.equal(okRes.missingCount, 1);
  assert.equal(okRes.mismatches.length, 0);

  // Alterar los bytes sin actualizar el hash debe producir mismatch.
  const tampered = {
    ...good,
    pages: [{ ...good.pages[0], front: fakeBlob(bytesB) }]
  };
  const badRes = await Preservation.verifyLibraryIntegrity([tampered]);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.mismatches.length, 1);
  assert.equal(badRes.mismatches[0].expected, sha(bytesA));
  assert.equal(badRes.mismatches[0].actual, sha(bytesB));

  // Hash huérfano con blob ausente también falla verificación.
  const orphan = {
    ...good,
    pages: [{ ...good.pages[0], front: null }]
  };
  const orphanRes = await Preservation.verifyLibraryIntegrity([orphan]);
  assert.equal(orphanRes.ok, false);
  assert.equal(orphanRes.mismatches[0].actual, null);
});

test("applyVerifiedManifestHashes adjunta hashes del manifiesto v4 y rechaza incompatibles", () => {
  const h1 = sha(new Uint8Array([1, 1, 1]));
  const h2 = sha(new Uint8Array([2, 2, 2]));
  const rec = {
    id: "v4-1",
    title: "Restaurada",
    pages: [{ id: "p-a", front: fakeBlob(new Uint8Array([1, 1, 1])), back: null, frontDerived: fakeBlob(new Uint8Array([2, 2, 2])) }]
  };
  const withHashes = Preservation.applyVerifiedManifestHashes(rec, {
    id: "v4-1",
    pages: [{ id: "p-a", front: h1, back: null, frontDerived: h2, backDerived: null }]
  });
  assert.equal(withHashes.pages[0].frontSha256, h1);
  assert.equal(withHashes.pages[0].frontDerivedSha256, h2);
  assert.equal(withHashes.pages[0].backSha256, null);

  assert.throws(
    () => Preservation.applyVerifiedManifestHashes(rec, { id: "otro", pages: [] }),
    /Manifiesto incompatible/
  );
  assert.throws(
    () => Preservation.applyVerifiedManifestHashes(rec, {
      id: "v4-1",
      pages: [{ id: "p-a", front: "no-es-sha256", back: null, frontDerived: null, backDerived: null }]
    }),
    /Hash SHA-256 inválido/
  );
});

test("findDuplicateOriginals y findMatchesForHash agrupan originales repetidos respetando papelera", async () => {
  const dupBytes = new Uint8Array([7, 7, 7, 7]);
  const uniqBytes = new Uint8Array([8, 8, 8, 8]);
  const dupSha = sha(dupBytes);

  const r1 = await Preservation.stampRecordHashes({
    id: "r1", title: "Carta Uno", date: "2026-01-10",
    pages: [{ id: "p1", front: fakeBlob(dupBytes), back: fakeBlob(uniqBytes) }]
  });
  const r2 = await Preservation.stampRecordHashes({
    id: "r2", title: "Carta Dos", date: "2026-02-15",
    pages: [{ id: "p2", front: fakeBlob(dupBytes), back: null }]
  });
  const r3Trashed = Preservation.moveToTrash(await Preservation.stampRecordHashes({
    id: "r3", title: "Carta En Papelera", date: "2026-03-01",
    pages: [{ id: "p3", front: fakeBlob(dupBytes), back: null }]
  }), "2026-11-29T12:00:00.000Z");

  const activeOnly = Preservation.findDuplicateOriginals([r1, r2, r3Trashed]);
  assert.equal(activeOnly.totalGroups, 1);
  assert.equal(activeOnly.groups[0].sha256, dupSha);
  assert.equal(activeOnly.groups[0].count, 2);
  assert.equal(activeOnly.groups[0].sameRecordOnly, false);

  const withTrash = Preservation.findDuplicateOriginals([r1, r2, r3Trashed], { includeTrashed: true });
  assert.equal(withTrash.groups[0].count, 3);

  // Excluir la propia cara editada devuelve sólo las otras ocurrencias (incluyendo papelera marcada).
  const matches = Preservation.findMatchesForHash([r1, r2, r3Trashed], dupSha, {
    excludeRecordId: "r1", excludePageId: "p1", excludeSide: "front"
  });
  assert.equal(matches.length, 2);
  assert.equal(matches.find(m => m.recordId === "r2")?.inTrash, false);
  assert.equal(matches.find(m => m.recordId === "r3")?.inTrash, true);
});

test("papelera (moveToTrash, restoreFromTrash, partitionByTrash) y compatibilidad ArchiveV3", async () => {
  const bytes = new Uint8Array([3, 1, 4, 1, 5]);
  const base = await Preservation.stampRecordHashes({
    id: "trash-1", title: "Recuerdo", kind: "letter", date: "2026-05-01",
    pages: [{ id: "p1", front: fakeBlob(bytes), back: null }]
  });
  assert.equal(Preservation.isTrashed(base), false);

  const trashed = Preservation.moveToTrash(base, "2026-11-29T15:00:00.000Z");
  assert.equal(Preservation.isTrashed(trashed), true);
  assert.equal(trashed.deletedAt, "2026-11-29T15:00:00.000Z");
  assert.equal(trashed.pages[0].frontSha256, sha(bytes));

  const olderTrash = Preservation.moveToTrash({ ...base, id: "trash-0" }, "2026-11-28T10:00:00.000Z");
  const split = Preservation.partitionByTrash([base, olderTrash, trashed]);
  assert.equal(split.active.length, 1);
  assert.deepEqual(split.trashed.map(r => r.id), ["trash-1", "trash-0"]);

  const restored = Preservation.restoreFromTrash(trashed, "2026-11-29T16:00:00.000Z");
  assert.equal(Preservation.isTrashed(restored), false);
  assert.equal(restored.deletedAt, null);
  assert.equal(restored.pages[0].frontSha256, sha(bytes));

  // ArchiveV3 conserva hashes al normalizar y sólo exporta deletedAt cuando está en papelera.
  const norm = ArchiveV3.normalize(trashed);
  assert.equal(norm.deletedAt, "2026-11-29T15:00:00.000Z");
  assert.equal(norm.pages[0].frontSha256, sha(bytes));

  const dataUrl = async () => "data:image/png;base64,iVBORw0KGgo=";
  const encodedActive = await ArchiveV3.encode(base, dataUrl);
  const encodedTrashed = await ArchiveV3.encode(trashed, dataUrl);
  assert.equal("deletedAt" in encodedActive, false);
  assert.equal(encodedTrashed.deletedAt, "2026-11-29T15:00:00.000Z");
});

test("QA-01.4B (S9382): stampPageHashes calcula 4 caras en orden determinista y rechaza hoja inválida", async () => {
  await assert.rejects(() => Preservation.stampPageHashes(null), /Hoja inválida/);
  const f = new Uint8Array([1, 2, 3]);
  const b = new Uint8Array([4, 5, 6]);
  const fd = new Uint8Array([7, 8, 9]);
  const bd = new Uint8Array([10, 11, 12]);
  const page = {
    id: "p-4b",
    front: fakeBlob(f),
    back: fakeBlob(b),
    frontDerived: fakeBlob(fd),
    backDerived: fakeBlob(bd)
  };
  const stamped = await Preservation.stampPageHashes(page);
  assert.equal(stamped.frontSha256, sha(f));
  assert.equal(stamped.backSha256, sha(b));
  assert.equal(stamped.frontDerivedSha256, sha(fd));
  assert.equal(stamped.backDerivedSha256, sha(bd));
  const reused = await Preservation.stampPageHashes(stamped, stamped);
  assert.deepEqual(reused, stamped);
});
