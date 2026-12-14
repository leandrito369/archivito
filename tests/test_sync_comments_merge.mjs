import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto, randomUUID } from "node:crypto";
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}
import { sha256Hex } from "../app/shared-crypto.mjs";
import {
  pickWinningComment,
  mergeCommentThreads,
  areCommentListsEqual,
  haveSameNonCommentMetadata,
  haveSamePagesContent,
  tryAutoMergeCommentsOnly,
} from "../app/sync-comments-merge.mjs";

function makeBlob(bytes, type = "image/png") {
  return new Blob([new Uint8Array(bytes)], { type });
}

async function makeRemotePage(id, frontBytes, opts = {}) {
  const mime = opts.mime || "image/png";
  const sha = await sha256Hex(new Uint8Array(frontBytes));
  return {
    id,
    caption: opts.caption || "",
    frontCrop: opts.frontCrop ?? null,
    backCrop: opts.backCrop ?? null,
    front: { ref: { id: randomUUID(), born: 1, size: frontBytes.length + 16, nonce: "n", cipherSha256: "0".repeat(64) }, mime, sha256: sha },
    back: opts.back ?? null,
    frontDerived: opts.frontDerived ?? null,
    backDerived: opts.backDerived ?? null,
  };
}

function makeBaseRecord(frontBytes, overrides = {}) {
  return {
    id: "rec-1",
    kind: "letter",
    title: "Carta compartida",
    date: "2026-12-10",
    from: "A",
    to: "B",
    note: "Nota inicial",
    tags: ["viaje", "2026"],
    favorite: false,
    deletedAt: null,
    purgedAt: null,
    authorRole: "owner",
    authorUserId: "11111111-1111-4111-8111-111111111111",
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
    comments: [],
    pages: [{ id: "p-0", caption: "", front: makeBlob(frontBytes), back: null, frontDerived: null, backDerived: null, frontCrop: null, backCrop: null }],
    ...overrides,
  };
}

test("CLOUD-07 (PR 3): mergeCommentThreads fusiona hilos concurrentes en orden cronológico y resuelve LWW y empates", () => {
  const idA = randomUUID();
  const idB = randomUUID();
  const idShared = randomUUID();
  const uidA = randomUUID();

  const cA = { id: idA, authorRole: "owner", authorUserId: uidA, text: "Primero", createdAt: "2026-12-10T10:00:00.000Z" };
  const cB = { id: idB, authorRole: "editor", text: "Segundo", createdAt: "2026-12-10T10:05:00.000Z" };
  const cSharedOld = { id: idShared, authorRole: "owner", text: "Borrador", createdAt: "2026-12-10T10:02:00.000Z" };
  const cSharedEdited = { id: idShared, authorRole: "owner", text: "Editado", createdAt: "2026-12-10T10:02:00.000Z", updatedAt: "2026-12-10T10:06:00.000Z" };
  const cSharedDeleted = { id: idShared, authorRole: "owner", text: "", createdAt: "2026-12-10T10:02:00.000Z", updatedAt: "2026-12-10T10:07:00.000Z", deletedAt: "2026-12-10T10:07:00.000Z" };

  // Fusión de dos comentarios distintos + edición ganadora + entrada inválida ignorada.
  const merged = mergeCommentThreads([cB, cSharedOld, { bad: true }], [cA, cSharedEdited]);
  assert.deepEqual(merged.map(c => c.id), [idA, idShared, idB]);
  assert.equal(merged[1].text, "Editado");
  assert.equal(merged[0].authorUserId, uidA);

  // Borrado más reciente gana sobre edición previa.
  const mergedDeleted = mergeCommentThreads([cSharedEdited], [cSharedDeleted]);
  assert.equal(mergedDeleted.length, 1);
  assert.equal(mergedDeleted[0].deletedAt, "2026-12-10T10:07:00.000Z");

  // Desempate con igual timestamp: borrado gana a activo; editado gana a sin editar; texto léxico determinista.
  const sameTs = "2026-12-10T12:00:00.000Z";
  assert.equal(
    pickWinningComment(
      { id: idShared, authorRole: "owner", text: "Vivo", createdAt: sameTs },
      { id: idShared, authorRole: "owner", text: "", createdAt: sameTs, deletedAt: sameTs },
    ).deletedAt,
    sameTs,
  );
  assert.equal(
    pickWinningComment(
      { id: idShared, authorRole: "owner", text: "Sin editar", createdAt: sameTs },
      { id: idShared, authorRole: "owner", text: "Editado igual ms", createdAt: sameTs, updatedAt: sameTs },
    ).text,
    "Editado igual ms",
  );
  assert.equal(
    pickWinningComment(
      { id: idShared, authorRole: "owner", text: "Alpha", createdAt: sameTs },
      { id: idShared, authorRole: "owner", text: "Beta", createdAt: sameTs },
    ).text,
    "Beta",
  );

  // Desempate cronológico por id cuando createdAt es idéntico y límite máximo de 100 comentarios.
  const manyLocal = Array.from({ length: 60 }, (_, idx) => ({
    id: `00000000-0000-4000-8000-${String(idx).padStart(12, "0")}`,
    authorRole: "owner",
    text: `L-${idx}`,
    createdAt: "2026-12-10T10:00:00.000Z",
  }));
  const manyRemote = Array.from({ length: 60 }, (_, idx) => ({
    id: `10000000-0000-4000-8000-${String(idx).padStart(12, "0")}`,
    authorRole: "editor",
    text: `R-${idx}`,
    createdAt: "2026-12-10T10:00:00.000Z",
  }));
  const capped = mergeCommentThreads(manyLocal, manyRemote);
  assert.equal(capped.length, 100);
  assert.equal(areCommentListsEqual(capped, capped), true);
  assert.equal(areCommentListsEqual([cA], [cB]), false);
  assert.equal(areCommentListsEqual(null, []), true);
});

test("CLOUD-07 (PR 3): haveSameNonCommentMetadata y haveSamePagesContent detectan cambios reales y habilitan auto-merge solo de comentarios", async () => {
  const bytes = [1, 2, 3, 4];
  const local = makeBaseRecord(bytes);
  const remote = makeBaseRecord(bytes);
  const remotePages = [await makeRemotePage("p-0", bytes)];

  assert.equal(haveSameNonCommentMetadata(null, remote), false);
  assert.equal(haveSameNonCommentMetadata(local, remote), true);
  assert.equal(haveSameNonCommentMetadata({ ...local, purgedAt: "2026-12-10T11:00:00.000Z" }, remote), false);
  assert.equal(haveSameNonCommentMetadata({ ...local, title: "Otro" }, remote), false);
  assert.equal(haveSameNonCommentMetadata({ ...local, favorite: true }, remote), false);
  assert.equal(haveSameNonCommentMetadata({ ...local, deletedAt: "2026-12-10T11:00:00.000Z" }, remote), false);
  assert.equal(haveSameNonCommentMetadata({ ...local, authorRole: "editor" }, remote), false);
  assert.equal(haveSameNonCommentMetadata({ ...local, tags: ["viaje"] }, remote), false);

  assert.equal(await haveSamePagesContent(local, []), false);
  assert.equal(await haveSamePagesContent(local, remotePages), true);
  // Fallback legacy record sin arreglo pages.
  assert.equal(
    await haveSamePagesContent({ front: makeBlob(bytes), back: null }, [await makeRemotePage("page-0", bytes)]),
    true,
  );
  // Diferencia en cantidad de páginas, id, caption, crop, mime o bytes rechaza auto-merge.
  assert.equal(await haveSamePagesContent(local, [...remotePages, await makeRemotePage("p-1", bytes)]), false);
  assert.equal(await haveSamePagesContent(local, [await makeRemotePage("p-other", bytes)]), false);
  assert.equal(await haveSamePagesContent(local, [await makeRemotePage("p-0", bytes, { caption: "distinto" })]), false);
  assert.equal(await haveSamePagesContent(local, [await makeRemotePage("p-0", bytes, { frontCrop: { a: 1 } })]), false);
  assert.equal(await haveSamePagesContent(local, [await makeRemotePage("p-0", bytes, { mime: "image/jpeg" })]), false);
  assert.equal(await haveSamePagesContent(local, [await makeRemotePage("p-0", [9, 9, 9, 9])]), false);
  assert.equal(await haveSamePagesContent({ ...local, pages: [{ id: "p-0", caption: "", front: null }] }, remotePages), false);

  // tryAutoMergeCommentsOnly: comentarios divergentes -> fusiona y marca matchesRemote=false.
  const cLocal = { id: randomUUID(), authorRole: "editor", text: "Desde B", createdAt: "2026-12-10T10:02:00.000Z" };
  const cRemote = { id: randomUUID(), authorRole: "owner", text: "Desde A", createdAt: "2026-12-10T10:01:00.000Z" };
  const merged = await tryAutoMergeCommentsOnly({
    localRecord: { ...local, comments: [cLocal] },
    remoteRecord: { ...remote, comments: [cRemote] },
    remoteManifestPages: remotePages,
    now: Date.parse("2026-12-10T10:05:00.000Z"),
  });
  assert.equal(merged.merged, true);
  assert.equal(merged.matchesRemote, false);
  assert.deepEqual(merged.comments.map(c => c.text), ["Desde A", "Desde B"]);

  // Si ambos ya tienen el mismo hilo, matchesRemote=true.
  const sameThread = await tryAutoMergeCommentsOnly({
    localRecord: { ...local, comments: [cRemote] },
    remoteRecord: { ...remote, comments: [cRemote] },
    remoteManifestPages: remotePages,
  });
  assert.equal(sameThread.merged, true);
  assert.equal(sameThread.matchesRemote, true);

  // Si cambió título o foto, devuelve merged=false para que siga el diálogo seguro de conflictos.
  assert.deepEqual(
    await tryAutoMergeCommentsOnly({
      localRecord: { ...local, title: "Cambio real", comments: [cLocal] },
      remoteRecord: { ...remote, comments: [cRemote] },
      remoteManifestPages: remotePages,
    }),
    { merged: false },
  );
  assert.deepEqual(
    await tryAutoMergeCommentsOnly({
      localRecord: makeBaseRecord([7, 7, 7, 7]),
      remoteRecord: remote,
      remoteManifestPages: remotePages,
    }),
    { merged: false },
  );
});
