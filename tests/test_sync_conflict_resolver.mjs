import { test } from "node:test";
import assert from "node:assert/strict";
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";
import { validateIncrementalWire } from "../app/sync-incremental-wire.mjs";
import { openSyncStateStore } from "../app/sync-state-store.mjs";
import { createLibrarySyncOrchestrator } from "../app/sync-library-bridge.mjs";
import {
  CONFLICT_STRATEGIES,
  buildLocalCopyTitle,
  cloneRecordAsLocalCopy,
  formatRecordComparisonSummary,
  inspectConflict,
  resolveConflict,
} from "../app/sync-conflict-resolver.mjs";
import {
  createCloudSyncRuntime,
  createConflictDialogController,
} from "../app/cloud-sync-runtime.mjs";

const PNG_1X1 = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
  0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
  0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function makePngBlob(tag = 1) {
  const out = new Uint8Array(PNG_1X1.length + 1);
  out.set(PNG_1X1);
  out[PNG_1X1.length] = tag;
  return new Blob([out], { type: "image/png" });
}

function makeFakeIdb() {
  const dbs = new Map();
  return {
    open(name) {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        const fresh = !dbs.has(name);
        const tables = fresh ? new Map() : dbs.get(name);
        if (fresh) dbs.set(name, tables);
        const db = {
          objectStoreNames: { contains: s => tables.has(s) },
          createObjectStore(s) { if (!tables.has(s)) tables.set(s, new Map()); return {}; },
          transaction(names, mode) {
            const snap = new Map(names.map(s => [s, new Map([...tables.get(s).entries()].map(([k, v]) => [k, structuredClone(v)]))]));
            let aborted = false;
            let done = false;
            let pending = 0;
            const tx = {
              error: null,
              oncomplete: null,
              onabort: null,
              abort() {
                if (done) return;
                aborted = true;
                done = true;
                if (mode === "readwrite") for (const [s, m] of snap) tables.set(s, m);
                queueMicrotask(() => tx.onabort?.());
              },
              objectStore(s) {
                const run = fn => {
                  pending += 1;
                  const op = { result: undefined, error: null, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    pending -= 1;
                    if (aborted) { op.error = new Error("Aborted"); op.onerror?.(); return; }
                    try { op.result = fn(tables.get(s)); op.onsuccess?.(); } catch (err) {
                      op.error = err; tx.error = err; op.onerror?.(); tx.abort();
                    }
                  });
                  return op;
                };
                return {
                  get: k => run(m => structuredClone(m.get(k))),
                  getAll: () => run(m => [...m.values()].map(v => structuredClone(v))),
                  put: v => run(m => { m.set(v.id, structuredClone(v)); return v.id; }),
                  delete: k => run(m => { m.delete(k); }),
                };
              },
            };
            const finish = () => { if (done) return; if (pending > 0) { setImmediate(finish); return; } done = true; tx.oncomplete?.(); };
            setImmediate(finish);
            return tx;
          },
          close() {},
        };
        req.result = db;
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function makeFakeLibrary(initial = []) {
  const rows = new Map();
  let seq = 1;
  for (const r of initial) rows.set(r.id, { ...r, syncGeneration: `gen-${seq++}` });
  return {
    rows,
    listRecords: async () => [...rows.values()],
    getRecord: async id => rows.get(id) || null,
    putRecord: async rec => {
      const saved = { ...rec, syncGeneration: `gen-${seq++}` };
      rows.set(saved.id, saved);
      return saved;
    },
    validateImage() {},
    makeThumb: async blob => blob,
    stampRecordHashes: async rec => ({ ...rec, stamped: true }),
    rerender() {},
    onMutation: () => () => {},
  };
}

function makeFakeHub(scope) {
  const heads = new Map();
  const manifests = new Map();
  const assets = new Map();
  let dropOpLookupOnce = false;
  return {
    dropOpLookupOnce() { dropOpLookupOnce = true; },
    async heads() {
      return {
        archiveId: scope.archiveId,
        keyId: scope.keyId,
        quotaUsedBytes: 0,
        quotaLimitBytes: 50 * 1024 * 1024,
        heads: [...heads.values()].map(w => ({
          memoryId: w.header.memoryId,
          operationId: w.header.operationId,
          revision: w.header.revision,
          updatedAt: "2026-12-10T21:00:00.000Z",
        })),
      };
    },
    async publish(wire, readChunk) {
      const h = validateIncrementalWire(wire);
      const existing = heads.get(h.memoryId);
      const expectedPrev = wire.base ? wire.base.revision : 0;
      const actualRev = existing ? existing.header.revision : 0;
      if (actualRev !== expectedPrev) {
        return {
          state: "conflict",
          operationId: h.operationId,
          actualRevision: actualRev,
          actualOperationId: existing ? existing.header.operationId : null,
        };
      }
      for (const upload of wire.uploads) {
        const parts = [];
        for (const spec of upload.chunks) parts.push(await readChunk(spec.path));
        const total = parts.reduce((n, b) => n + b.length, 0);
        const joined = new Uint8Array(total);
        let off = 0;
        for (const p of parts) { joined.set(p, off); off += p.length; }
        assets.set(`${h.memoryId}/${upload.id}`, joined);
      }
      const copy = structuredClone(wire);
      heads.set(h.memoryId, copy);
      manifests.set(`${h.memoryId}/${h.operationId}`, copy);
      return { state: "synced", operationId: h.operationId, revision: h.revision, replayed: false };
    },
    async manifest(memoryId, operationId) {
      if (dropOpLookupOnce && operationId !== null) {
        dropOpLookupOnce = false;
        return null;
      }
      const w = operationId ? manifests.get(`${memoryId}/${operationId}`) : heads.get(memoryId);
      if (!w) return null;
      const h = validateIncrementalWire(w);
      return {
        header: h,
        wire: structuredClone(w),
        expected: { archiveId: h.archiveId, memoryId: h.memoryId, operationId: h.operationId, revision: h.revision, keyId: h.keyId },
      };
    },
    async readAsset(expected, ref) {
      const b = assets.get(`${expected.memoryId}/${ref.id}`);
      if (!b) throw new Error("Asset faltante");
      return b.slice();
    },
  };
}

function makeRecord(title, tag = 1, overrides = {}) {
  return {
    id: crypto.randomUUID(),
    schemaVersion: 3,
    kind: "letter",
    title,
    date: "2026-12-05",
    from: "Ana",
    to: "Luis",
    note: `Nota de ${title}`,
    tags: ["prueba"],
    favorite: false,
    deletedAt: null,
    createdAt: "2026-12-05T10:00:00.000Z",
    updatedAt: "2026-12-05T10:00:00.000Z",
    pages: [{ id: "p-1", caption: "", front: makePngBlob(tag), back: null, frontDerived: null, backDerived: null, frontCrop: null, backCrop: null }],
    ...overrides,
  };
}

test("CLOUD-03 (Fase 2 · PR 3): utilidades de título, clonado seguro y resumen de comparación", () => {
  assert.deepEqual(CONFLICT_STRATEGIES, ["keep_both", "accept_remote", "keep_local"]);
  assert.equal(buildLocalCopyTitle("Mi carta"), "Mi carta (copia local)");
  assert.equal(buildLocalCopyTitle("Mi carta (copia local)"), "Mi carta (copia local)");
  assert.equal(buildLocalCopyTitle(""), "Sin título (copia local)");
  const longTitle = buildLocalCopyTitle("A".repeat(140));
  assert.ok(longTitle.length <= 120);
  assert.ok(longTitle.endsWith(" (copia local)"));

  assert.throws(() => cloneRecordAsLocalCopy(null));
  const src = makeRecord("Original");
  const activeCopy = cloneRecordAsLocalCopy(src, { nowIso: "2026-12-10T20:00:00.000Z", trashed: false });
  assert.notEqual(activeCopy.id, src.id);
  assert.equal(activeCopy.deletedAt, null);
  assert.equal(activeCopy.pages[0].front, src.pages[0].front);
  const trashedCopy = cloneRecordAsLocalCopy(src, { nowIso: "2026-12-10T20:00:00.000Z", trashed: true });
  assert.equal(trashedCopy.deletedAt, "2026-12-10T20:00:00.000Z");

  assert.match(formatRecordComparisonSummary(null, { label: "Local" }), /sin datos locales/);
  assert.match(formatRecordComparisonSummary({ ...src, note: "N".repeat(90), deletedAt: "2026-12-10" }, { revision: 4 }), /rev\. 4.*Sin digitalizar.*En papelera.*…/);
  assert.match(
    formatRecordComparisonSummary({
      ...src,
      pages: [{ ...src.pages[0], frontDerived: makePngBlob(9), backDerived: makePngBlob(10) }],
      comments: [{ id: crypto.randomUUID(), authorRole: "owner", text: "Hola", createdAt: "2026-12-10T10:00:00.000Z" }],
    }),
    /Digitalizada \(2 caras\).*1 comentario/,
  );
  assert.match(
    formatRecordComparisonSummary({
      ...src,
      pages: [{ ...src.pages[0], frontDerived: makePngBlob(11) }],
      comments: [
        { id: crypto.randomUUID(), authorRole: "owner", text: "Uno", createdAt: "2026-12-10T10:00:00.000Z" },
        { id: crypto.randomUUID(), authorRole: "editor", text: "Dos", createdAt: "2026-12-10T10:01:00.000Z" },
      ],
    }),
    /Digitalizada \(1 cara\).*2 comentarios/,
  );
});

test("CLOUD-03 (Fase 2 · PR 3): resolveConflict ejecuta las 3 estrategias seguras sin pérdida silenciosa y valida precondiciones", async () => {
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const hub = makeFakeHub(scope);
  const session = {
    getState: () => ({ ...scope, role: "owner", unlocked: true }),
    withUnlocked: async work => {
      const g = () => ({ ...scope, role: "owner", unlocked: true });
      return work(key, g(), async () => g(), g);
    },
  };

  const m1 = makeRecord("Carta 1", 1);
  const m2 = makeRecord("Carta 2", 2);
  const m3 = makeRecord("Carta 3", 3);
  const libA = makeFakeLibrary([m1, m2, m3]);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const orchA = createLibrarySyncOrchestrator({ store: storeA, remote: hub, library: libA, session, validateImage: libA.validateImage, makeThumb: libA.makeThumb, stampHashes: libA.stampRecordHashes });
  const orchB = createLibrarySyncOrchestrator({ store: storeB, remote: hub, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb, stampHashes: libB.stampRecordHashes });

  await orchA.syncNow();
  await orchB.syncNow();
  assert.equal(libB.rows.size, 3);

  // Validaciones negativas de inspectConflict y resolveConflict.
  await assert.rejects(() => inspectConflict({}));
  await assert.rejects(() => inspectConflict({ store: storeB, remote: hub, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb, localId: m1.id }));
  await assert.rejects(() => resolveConflict({ strategy: "invalid" }));

  // Provocar 3 conflictos reales: A edita y publica rev 2; B edita localmente antes de sincronizar.
  await libA.putRecord({ ...libA.rows.get(m1.id), title: "Carta 1 remota", note: "Versión A1" });
  await libA.putRecord({ ...libA.rows.get(m2.id), title: "Carta 2 remota", note: "Versión A2" });
  await libA.putRecord({ ...libA.rows.get(m3.id), title: "Carta 3 remota", note: "Versión A3" });
  await orchA.syncNow();

  await libB.putRecord({ ...libB.rows.get(m1.id), title: "Carta 1 local B", note: "Versión B1" });
  await libB.putRecord({ ...libB.rows.get(m2.id), title: "Carta 2 local B", note: "Versión B2" });
  await libB.putRecord({ ...libB.rows.get(m3.id), title: "Carta 3 local B", note: "Versión B3" });
  await orchB.syncNow();

  assert.equal(orchB.getSnapshot().counts.conflict, 3);
  // Verificar fallback de manifest cuando actualOperationId ya no coincide (cae a latest head).
  hub.dropOpLookupOnce();
  const inspected = await inspectConflict({ store: storeB, remote: hub, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb, localId: m1.id });
  assert.equal(inspected.remoteRevision, 2);
  assert.match(inspected.localSummary, /Carta 1 local B/);
  assert.match(inspected.remoteSummary, /Carta 1 remota/);

  // 1) Estrategia keep_both: conserva ambos como recuerdos activos y sincroniza la copia local nueva.
  const res1 = await resolveConflict({
    store: storeB, remote: hub, library: libB, session,
    validateImage: libB.validateImage, makeThumb: libB.makeThumb, stampHashes: libB.stampRecordHashes,
    orchestrator: orchB, localId: m1.id, strategy: "keep_both",
  });
  assert.equal(res1.strategy, "keep_both");
  assert.equal(res1.copyTrashed, false);
  assert.equal(libB.rows.get(m1.id).title, "Carta 1 remota");
  const copy1 = libB.rows.get(res1.copyLocalId);
  assert.equal(copy1.title, "Carta 1 local B (copia local)");
  assert.equal(copy1.deletedAt, null);
  assert.equal(orchB.badgeFor(m1.id).state, "synced");

  // 2) Estrategia accept_remote: resguarda copia local en papelera (deletedAt != null) antes de aplicar remota.
  const res2 = await resolveConflict({
    store: storeB, remote: hub, library: libB, session,
    validateImage: libB.validateImage, makeThumb: libB.makeThumb, stampHashes: libB.stampRecordHashes,
    orchestrator: orchB, localId: m2.id, strategy: "accept_remote",
  });
  assert.equal(res2.strategy, "accept_remote");
  assert.equal(res2.copyTrashed, true);
  assert.equal(libB.rows.get(m2.id).title, "Carta 2 remota");
  const backup2 = libB.rows.get(res2.copyLocalId);
  assert.equal(backup2.title, "Carta 2 local B (copia local)");
  assert.ok(backup2.deletedAt);

  // 3) Estrategia keep_local: re-basa sobre rev 2 y publica la versión local de B como rev 3.
  const res3 = await resolveConflict({
    store: storeB, remote: hub, library: libB, session,
    validateImage: libB.validateImage, makeThumb: libB.makeThumb, stampHashes: libB.stampRecordHashes,
    orchestrator: orchB, localId: m3.id, strategy: "keep_local",
  });
  assert.equal(res3.strategy, "keep_local");
  assert.equal(res3.rebasedOnRevision, 2);
  assert.equal(libB.rows.get(m3.id).title, "Carta 3 local B");
  assert.equal(orchB.badgeFor(m3.id).state, "synced");
  assert.equal(orchB.badgeFor(m3.id).revision, 3);

  // A sincroniza y recibe la versión ganadora rev 3 de m3 + copia nueva de m1!
  await orchA.syncNow();
  assert.equal(libA.rows.get(m3.id).title, "Carta 3 local B");
  assert.equal(orchB.getSnapshot().counts.conflict, 0);

  storeA.close();
  storeB.close();
});

test("CLOUD-03 (Fase 2 · PR 3): createConflictDialogController y runtime gestionan apertura, encadenado, errores y cierre", async () => {
  const makeClassList = () => {
    const s = new Set(["hidden"]);
    return { s, toggle: (n, f) => (f ? s.add(n) : s.delete(n)) };
  };
  const dialog = {
    wrap: { classList: makeClassList(), attrs: new Map(), setAttribute(k, v) { this.attrs.set(k, v); }, removeAttribute(k) { this.attrs.delete(k); } },
    status: { textContent: "" },
    localSummary: { textContent: "" },
    remoteSummary: { textContent: "" },
    keepBoth: { disabled: true, onclick: null },
    acceptRemote: { disabled: true, onclick: null },
    keepLocal: { disabled: true, onclick: null },
    close: { onclick: null },
    cancel: { onclick: null },
  };
  const conflicts = [{ localId: "c1" }, { localId: "c2" }];
  let failInspect = false;
  let failResolve = false;
  const fakeRuntime = {
    listConflicts: () => [...conflicts],
    async inspectConflict(id) {
      if (failInspect) throw new Error("red caída");
      return { localSummary: `Local ${id}`, remoteSummary: `Remota ${id}`, remoteRevision: 2 };
    },
    async resolveConflict(id, strategy) {
      if (failResolve) throw new Error("fallo aplicar");
      const idx = conflicts.findIndex(c => c.localId === id);
      if (idx >= 0) conflicts.splice(idx, 1);
      return { id, strategy };
    },
  };

  const ctrl = createConflictDialogController({ dialog, runtime: fakeRuntime });
  const loaded = await ctrl.open();
  assert.equal(loaded.remoteRevision, 2);
  assert.equal(dialog.wrap.classList.s.has("hidden"), false);
  assert.equal(dialog.keepBoth.disabled, false);

  // Error en resolve mantiene diálogo abierto y rehabilita botones.
  failResolve = true;
  assert.equal(await ctrl.choose("keep_both"), null);
  assert.match(dialog.status.textContent, /No se pudo resolver/);
  assert.equal(dialog.keepBoth.disabled, false);
  failResolve = false;

  // Resolver c1 avanza automáticamente a c2; resolver c2 cierra el diálogo.
  await ctrl.choose("keep_both");
  assert.equal(ctrl.getActiveLocalId(), "c2");
  await ctrl.choose("keep_local");
  assert.equal(ctrl.getActiveLocalId(), null);
  assert.equal(dialog.wrap.classList.s.has("hidden"), true);

  // Abrir sin conflictos cierra sin error; error en inspect muestra mensaje.
  assert.equal(await ctrl.open(), null);
  conflicts.push({ localId: "c3" });
  failInspect = true;
  assert.equal(await ctrl.open("c3"), null);
  assert.match(dialog.status.textContent, /No se pudo cargar/);
  dialog.cancel.onclick();
  assert.equal(ctrl.getActiveLocalId(), null);

  // Runtime bloqueado rechaza inspectConflict/resolveConflict con error claro.
  const lockedRuntime = createCloudSyncRuntime({
    session: { getState: () => ({ unlocked: false }), subscribe: () => () => {} },
    conflictDialogElements: dialog,
  });
  assert.deepEqual(lockedRuntime.listConflicts(), []);
  await assert.rejects(() => lockedRuntime.inspectConflict("c1"));
  await assert.rejects(() => lockedRuntime.resolveConflict("c1", "keep_both"));
  assert.equal(await lockedRuntime.openConflict(), null);
  lockedRuntime.closeConflict();
  await lockedRuntime.dispose();

  // Runtime desbloqueado con conflicto real: reviewConflicts, listConflicts, inspectConflict y resolveConflict.
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const hub = makeFakeHub(scope);
  const rec = makeRecord("Carta runtime", 7);
  const libA = makeFakeLibrary([rec]);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const unlockedSession = {
    getState: () => ({ ...scope, role: "owner", unlocked: true }),
    getClient: () => ({}),
    subscribe: () => () => {},
    withUnlocked: async work => {
      const g = () => ({ ...scope, role: "owner", unlocked: true });
      return work(key, g(), async () => g(), g);
    },
  };
  const orchA = createLibrarySyncOrchestrator({
    store: storeA, remote: hub, library: libA, session: unlockedSession,
    validateImage: libA.validateImage, makeThumb: libA.makeThumb, stampHashes: libA.stampRecordHashes,
  });
  await orchA.syncNow();

  const panelElements = {
    panel: { hidden: true },
    status: { textContent: "" },
    quota: { textContent: "" },
    counts: { textContent: "" },
    syncNow: { disabled: true, onclick: null },
    reviewConflicts: { hidden: true, disabled: true, textContent: "", onclick: null },
  };
  const activeRuntime = createCloudSyncRuntime({
    session: unlockedSession,
    getLibrary: () => libB,
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key_123",
    elements: panelElements,
    conflictDialogElements: dialog,
    openStore: s => openSyncStateStore(s, { idb: makeFakeIdb() }),
    createRemote: () => hub,
  });
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.equal(libB.rows.size, 1);

  // Provocar conflicto en B y resolverlo mediante runtime + botón reviewConflicts.
  await libA.putRecord({ ...libA.rows.get(rec.id), title: "Carta runtime remota" });
  await orchA.syncNow();
  await libB.putRecord({ ...libB.rows.get(rec.id), title: "Carta runtime local" });
  await activeRuntime.syncNow();
  assert.equal(activeRuntime.listConflicts().length, 1);
  assert.equal(panelElements.reviewConflicts.hidden, false);
  assert.match(panelElements.reviewConflicts.textContent, /\(1\)/);

  panelElements.reviewConflicts.onclick();
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(dialog.wrap.classList.s.has("hidden"), false);
  const inspected = await activeRuntime.inspectConflict(rec.id);
  assert.equal(inspected.remoteRevision, 2);
  const resolved = await activeRuntime.resolveConflict(rec.id, "keep_local");
  assert.equal(resolved.strategy, "keep_local");
  assert.equal(activeRuntime.listConflicts().length, 0);

  await activeRuntime.dispose();
  storeA.close();
});
