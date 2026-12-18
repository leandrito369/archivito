import { test } from "node:test";
import assert from "node:assert/strict";
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";
import { validateIncrementalWire, makeIncrementalWire } from "../app/sync-incremental-wire.mjs";
import { prepareIncremental } from "../app/sync-incremental.mjs";
import {
  SYNC_STATE_DB,
  computeBackoffMs,
  assessRemoteQuota,
  formatSyncBytes,
  openSyncStateStore,
} from "../app/sync-state-store.mjs";
import {
  estimatePendingUploadBytes,
  createLibrarySyncOrchestrator,
} from "../app/sync-library-bridge.mjs";
import {
  formatSyncStatus,
  formatSyncCounts,
  formatQuotaSummary,
  formatHeaderSyncBadge,
  hasRemoteSignalDelta,
  signalFingerprint,
  syncUiFingerprint,
  createSyncStatusPresenter,
  createCloudSyncRuntime,
} from "../app/cloud-sync-runtime.mjs";

const PNG_1X1 = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
  0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 207, 192, 0, 0, 3, 1, 1,
  0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function makePngBlob(extraByte = 0) {
  const bytes = new Uint8Array(PNG_1X1.length + (extraByte ? 1 : 0));
  bytes.set(PNG_1X1);
  if (extraByte) {
    bytes[PNG_1X1.length] = extraByte;
  }
  return new Blob([bytes], { type: "image/png" });
}

function makeFakeIdb() {
  const dbs = new Map();
  return {
    open(name) {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        const fresh = !dbs.has(name);
        const tables = fresh ? new Map() : dbs.get(name);
        if (fresh) {
          dbs.set(name, tables);
        }
        const db = {
          objectStoreNames: { contains: storeName => tables.has(storeName) },
          createObjectStore(storeName) {
            if (!tables.has(storeName)) {
              tables.set(storeName, new Map());
            }
            return {};
          },
          transaction(storeNames, mode) {
            const backups = new Map(
              storeNames.map(s => [s, new Map([...tables.get(s).entries()].map(([k, v]) => [k, structuredClone(v)]))]),
            );
            let aborted = false;
            let finished = false;
            let inFlight = 0;
            const tx = {
              error: null,
              oncomplete: null,
              onabort: null,
              abort() {
                if (finished) return;
                aborted = true;
                finished = true;
                if (mode === "readwrite") {
                  for (const [s, snap] of backups) tables.set(s, snap);
                }
                queueMicrotask(() => tx.onabort?.());
              },
              objectStore(storeName) {
                const exec = fn => {
                  inFlight += 1;
                  const op = { result: undefined, error: null, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    inFlight -= 1;
                    if (aborted) {
                      op.error = new Error("Aborted");
                      op.onerror?.();
                      return;
                    }
                    try {
                      op.result = fn(tables.get(storeName));
                      op.onsuccess?.();
                    } catch (err) {
                      op.error = err;
                      tx.error = err;
                      op.onerror?.();
                      tx.abort();
                    }
                  });
                  return op;
                };
                return {
                  get: k => exec(m => structuredClone(m.get(k))),
                  getAll: () => exec(m => [...m.values()].map(v => structuredClone(v))),
                  put: v => exec(m => { m.set(v.id, structuredClone(v)); return v.id; }),
                  delete: k => exec(m => { m.delete(k); }),
                };
              },
            };
            const finish = () => {
              if (finished) return;
              if (inFlight > 0) {
                setImmediate(finish);
                return;
              }
              finished = true;
              tx.oncomplete?.();
            };
            setImmediate(finish);
            return tx;
          },
          close() {},
        };
        req.result = db;
        if (fresh) {
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function makeFakeLibrary(initialRecords = []) {
  const rows = new Map();
  let genSeq = 1;
  const listeners = new Set();
  let rerenders = 0;
  for (const r of initialRecords) {
    rows.set(r.id, { ...r, syncGeneration: r.syncGeneration || `gen-${genSeq++}` });
  }
  return {
    rows,
    getRerenders: () => rerenders,
    async listRecords() {
      return [...rows.values()];
    },
    async getRecord(id) {
      return rows.get(id) || null;
    },
    async putRecord(rec) {
      const saved = { ...rec, syncGeneration: `gen-${genSeq++}` };
      rows.set(saved.id, saved);
      return saved;
    },
    async saveLocalUserEdit(rec) {
      const saved = { ...rec, syncGeneration: `gen-${genSeq++}` };
      rows.set(saved.id, saved);
      for (const fn of listeners) fn();
      return saved;
    },
    validateImage() {},
    async makeThumb(blob) {
      return blob;
    },
    async stampRecordHashes(rec) {
      return { ...rec, hashesStamped: true };
    },
    async deleteRecord(id) {
      rows.delete(id);
    },
    rerender() {
      rerenders += 1;
    },
    onMutation(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

function makeFakeRemoteHub(scope, { quotaLimitBytes = 50 * 1024 * 1024 } = {}) {
  const heads = new Map();
  const manifests = new Map();
  const assets = new Map();
  let quotaUsedBytes = 0;
  let nextPublishError = null;
  let forceConflict = false;
  let publishCalls = 0;
  let readAssetCalls = 0;
  const seenOpIds = [];

  return {
    getPublishCalls: () => publishCalls,
    getReadAssetCalls: () => readAssetCalls,
    getSeenOpIds: () => [...seenOpIds],
    setQuota(used, limit) {
      quotaUsedBytes = used;
      quotaLimitBytes = limit;
    },
    failNextPublish(msg) {
      nextPublishError = msg;
    },
    setForceConflict(val) {
      forceConflict = val;
    },
    async heads() {
      return {
        archiveId: scope.archiveId,
        keyId: scope.keyId,
        quotaUsedBytes,
        quotaLimitBytes,
        heads: [...heads.values()].map(w => ({
          memoryId: w.header.memoryId,
          operationId: w.header.operationId,
          revision: w.header.revision,
          updatedAt: "2026-12-10T20:00:00.000Z",
        })),
      };
    },
    async publish(wire, readChunk, { assertLease } = {}) {
      publishCalls += 1;
      const h = validateIncrementalWire(wire);
      seenOpIds.push(h.operationId);
      if (assertLease) await assertLease();
      if (nextPublishError) {
        const msg = nextPublishError;
        nextPublishError = null;
        throw new Error(msg);
      }
      const existing = heads.get(h.memoryId);
      if (existing && existing.header.operationId === h.operationId) {
        return { state: "synced", operationId: h.operationId, revision: h.revision, replayed: true };
      }
      const expectedPrevRev = wire.base ? wire.base.revision : 0;
      const actualRev = existing ? existing.header.revision : 0;
      const actualOp = existing ? existing.header.operationId : null;
      if (forceConflict || actualRev !== expectedPrevRev) {
        return {
          state: "conflict",
          operationId: h.operationId,
          actualRevision: actualRev,
          actualOperationId: actualOp,
        };
      }
      for (const upload of wire.uploads) {
        const chunks = [];
        for (const spec of upload.chunks) {
          chunks.push(await readChunk(spec.path));
        }
        const total = chunks.reduce((n, b) => n + b.length, 0);
        const joined = new Uint8Array(total);
        let off = 0;
        for (const chunk of chunks) {
          joined.set(chunk, off);
          off += chunk.length;
        }
        assets.set(`${h.memoryId}/${upload.id}`, joined);
        quotaUsedBytes += total;
      }
      const cloned = structuredClone(wire);
      heads.set(h.memoryId, cloned);
      manifests.set(`${h.memoryId}/${h.operationId}`, cloned);
      return { state: "synced", operationId: h.operationId, revision: h.revision, replayed: false };
    },
    async manifest(memoryId, operationId) {
      const wire = operationId ? manifests.get(`${memoryId}/${operationId}`) : heads.get(memoryId);
      if (!wire) return null;
      const h = validateIncrementalWire(wire);
      return {
        header: h,
        wire: structuredClone(wire),
        expected: {
          archiveId: h.archiveId,
          memoryId: h.memoryId,
          operationId: h.operationId,
          revision: h.revision,
          keyId: h.keyId,
        },
      };
    },
    async readAsset(expected, ref) {
      readAssetCalls += 1;
      const bytes = assets.get(`${expected.memoryId}/${ref.id}`);
      if (!bytes) throw new Error("Activo remoto no encontrado.");
      return bytes.slice();
    },
  };
}

function makeFakeSession(unlockedKey, scope) {
  let unlocked = true;
  return {
    getState: () => ({ ...scope, unlocked, state: "authorized", role: "owner" }),
    setUnlocked(val) {
      unlocked = val;
    },
    async withUnlocked(work) {
      if (!unlocked) throw new Error("Clave bloqueada.");
      const guard = () => ({ ...scope, role: "owner", unlocked: true });
      return work(unlockedKey, guard(), async () => guard(), guard);
    },
  };
}

function makeRecord(i, overrides = {}) {
  return {
    id: overrides.id || crypto.randomUUID(),
    schemaVersion: 3,
    kind: "letter",
    title: `Carta sintética ${i}`,
    date: "2026-12-01",
    from: "Ana",
    to: "Luis",
    note: `Nota de prueba ${i}`,
    tags: ["prueba"],
    favorite: i % 2 === 0,
    deletedAt: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    pages: [
      {
        id: `p-${i}`,
        caption: "",
        front: makePngBlob((i % 250) + 1),
        back: null,
        frontDerived: null,
        backDerived: null,
        frontCrop: null,
        backCrop: null,
      },
    ],
    ...overrides,
  };
}

test("CLOUD-03 (Fase 2 · PR 2): utilidades de backoff, cuota y formato de bytes", () => {
  assert.equal(SYNC_STATE_DB, "archivito-sync-state-v1");
  assert.equal(computeBackoffMs(0), 0);
  assert.equal(computeBackoffMs(-1), 0);
  assert.equal(computeBackoffMs(1), 2000);
  assert.equal(computeBackoffMs(2), 4000);
  assert.equal(computeBackoffMs(3), 8000);
  assert.equal(computeBackoffMs(10), 60000);

  assert.equal(assessRemoteQuota(100, 0, 50).level, "unknown");
  assert.equal(assessRemoteQuota(100, 1000, 50).level, "ok");
  assert.equal(assessRemoteQuota(750, 1000, 100).level, "warning");
  assert.equal(assessRemoteQuota(900, 1000, 60).level, "critical");
  const exceeded = assessRemoteQuota(900, 1000, 200);
  assert.equal(exceeded.level, "exceeded");
  assert.equal(exceeded.ok, false);

  assert.equal(formatSyncBytes(512), "512 B");
  assert.equal(formatSyncBytes(2048), "2,0 KB");
  assert.equal(formatSyncBytes(3 * 1024 * 1024), "3,0 MB");
  assert.equal(formatSyncBytes(-5), "0 B");
});

test("CLOUD-03 (Fase 2 · PR 2): almacén durable archivito-sync-state-v1 valida scope, leases, caché acotada y errores", async () => {
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = {
    userId: crypto.randomUUID(),
    archiveId: crypto.randomUUID(),
    keyId: key.keyId,
  };
  await assert.rejects(() => openSyncStateStore({ userId: "bad", archiveId: scope.archiveId, keyId: scope.keyId }, { idb: makeFakeIdb() }));
  await assert.rejects(() => openSyncStateStore(scope, { idb: null }));

  const idb = makeFakeIdb();
  const store = await openSyncStateStore(scope, { idb, cacheLimit: 400, leaseMs: 1000 });
  assert.equal(await store.getRecord("missing"), null);
  assert.equal(await store.findByMemoryId("not-a-uuid"), null);
  assert.equal(await store.markConflict("missing", { actualRevision: 1, actualOperationId: crypto.randomUUID() }), null);
  await assert.rejects(() => store.upsertRecord({ localId: "", memoryId: crypto.randomUUID(), state: "pending" }));
  await assert.rejects(() => store.upsertRecord({ localId: "r1", memoryId: crypto.randomUUID(), state: "bogus" }));

  const memoryId = crypto.randomUUID();
  await store.upsertRecord({ localId: "r1", memoryId, state: "pending", localGeneration: "g1" });
  const delta = await prepareIncremental(
    key,
    { archiveId: scope.archiveId, memoryId, operationId: crypto.randomUUID(), revision: 1 },
    makeRecord(1, { id: "r1" }),
    null,
  );
  const prepared = await makeIncrementalWire(delta, null, null);

  await assert.rejects(() => store.savePendingJob("unknown", prepared.wire, prepared.chunk));
  await assert.rejects(() => store.savePendingJob("r1", prepared.wire, () => new Uint8Array([1, 2, 3])));
  await assert.rejects(() =>
    store.savePendingJob("r1", prepared.wire, name => {
      const tampered = prepared.chunk(name);
      tampered[0] ^= 0xff;
      return tampered;
    }),
  );

  const saved = await store.savePendingJob("r1", prepared.wire, prepared.chunk);
  assert.equal(saved.state, "pending");
  assert.ok(saved.pendingJob.size > 0);

  const claimed = await store.claimPendingJob("r1", 1000);
  assert.equal(claimed.state, "syncing");
  // Lease activo bloquea segundo claim simultáneo.
  assert.equal(await store.claimPendingJob("r1", 1500), null);
  assert.equal(await store.renewLease("r1", claimed.pendingJob.leaseToken, 1500), true);
  assert.equal(await store.renewLease("r1", "wrong-token", 1500), false);
  // Transición con token vencido devuelve false.
  assert.equal(await store.completeJob("r1", claimed.pendingJob.leaseToken, { state: "error" }, 9999), false);

  // Recibos inconsistentes rechazados.
  await assert.rejects(() =>
    store.completeJob("r1", claimed.pendingJob.leaseToken, { state: "synced", operationId: "wrong", revision: 1, replayed: false }, 1600),
  );
  await assert.rejects(() =>
    store.completeJob("r1", claimed.pendingJob.leaseToken, { state: "conflict", operationId: delta.header.operationId, actualRevision: 0, actualOperationId: crypto.randomUUID() }, 1600),
  );
  await assert.rejects(() =>
    store.completeJob("r1", claimed.pendingJob.leaseToken, { state: "conflict", operationId: delta.header.operationId, actualRevision: 2, actualOperationId: null }, 1600),
  );

  // Caché acotada con verificación SHA-256 y expulsión LRU.
  const ref = delta.header.refs[0];
  const cipher = delta.newAssets[0].ciphertext;
  await assert.rejects(() => store.cached(memoryId, { id: "bad" }, async () => cipher, 100));
  await assert.rejects(() => store.cached(memoryId, ref, async () => new Uint8Array([1, 2]), 100));
  await assert.rejects(() => store.cached(memoryId, ref, async () => {
    const bad = cipher.slice();
    bad[0] ^= 1;
    return bad;
  }, 100));

  let fetches = 0;
  const first = await store.cached(memoryId, ref, async () => {
    fetches += 1;
    return cipher;
  }, 100);
  assert.equal(first.hit, false);
  const second = await store.cached(memoryId, ref, async () => {
    fetches += 1;
    return cipher;
  }, 200);
  assert.equal(second.hit, true);
  assert.equal(fetches, 1);

  // Llenar caché por encima del límite (400 B) para forzar expulsión del más antiguo.
  for (let i = 2; i <= 5; i++) {
    const d2 = await prepareIncremental(
      key,
      { archiveId: scope.archiveId, memoryId: crypto.randomUUID(), operationId: crypto.randomUUID(), revision: 1 },
      makeRecord(i),
      null,
    );
    await store.cached(d2.header.memoryId, d2.header.refs[0], async () => d2.newAssets[0].ciphertext, 200 + i * 10);
  }
  const afterEvict = await store.cached(memoryId, ref, async () => {
    fetches += 1;
    return cipher;
  }, 500);
  assert.equal(afterEvict.hit, false);
  assert.equal(fetches, 2);

  // Activo más grande que cacheLimit se devuelve sin fallar.
  const tinyStore = await openSyncStateStore(scope, { idb: makeFakeIdb(), cacheLimit: 10 });
  const big = await tinyStore.cached(memoryId, ref, async () => cipher, 100);
  assert.equal(big.hit, false);
  tinyStore.close();

  const meta = await store.updateMeta({ quotaUsedBytes: 1234, quotaLimitBytes: 5000, lastSyncAt: "2026-12-10T12:00:00.000Z" });
  assert.equal(meta.quotaUsedBytes, 1234);
  assert.deepEqual((await store.getMeta()).quotaLimitBytes, 5000);
  store.close();
});

test("CLOUD-03 (Fase 2 · PR 2): orquestador drena > 8 recuerdos (12), sincroniza bidireccionalmente con deletedAt, reutiliza imágenes, reintenta idempotente y protege cuota y conflictos", async () => {
  assert.throws(() => createLibrarySyncOrchestrator({}));

  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = {
    userId: crypto.randomUUID(),
    archiveId: crypto.randomUUID(),
    keyId: key.keyId,
  };
  const remote = makeFakeRemoteHub(scope);
  const sessionA = makeFakeSession(key, scope);
  const sessionB = makeFakeSession(key, scope);

  // Dispositivo A crea 12 recuerdos (> 8, probando eliminación del límite del laboratorio),
  // incluyendo uno en papelera (deletedAt cifrado).
  const initialRecords = Array.from({ length: 12 }, (_, idx) =>
    makeRecord(idx + 1, idx === 11 ? { deletedAt: "2026-12-09T18:00:00.000Z" } : {}),
  );
  assert.ok(estimatePendingUploadBytes(initialRecords[0], null) > 4096);
  assert.equal(estimatePendingUploadBytes(initialRecords[0], { existing: true }), 4096);

  const libA = makeFakeLibrary(initialRecords);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore(scope, { idb: makeFakeIdb() });

  let clock = 10000;
  const realtimeStub = {
    started: false,
    stopped: false,
    status: () => (realtimeStub.started && !realtimeStub.stopped ? "subscribed" : "idle"),
    start() { realtimeStub.started = true; },
    async stop() { realtimeStub.stopped = true; },
  };
  const orchA = createLibrarySyncOrchestrator({
    store: storeA,
    remote,
    library: libA,
    session: sessionA,
    realtime: realtimeStub,
    validateImage: libA.validateImage,
    makeThumb: libA.makeThumb,
    stampHashes: libA.stampRecordHashes,
    now: () => clock,
  });
  const orchB = createLibrarySyncOrchestrator({
    store: storeB,
    remote,
    library: libB,
    session: sessionB,
    validateImage: libB.validateImage,
    makeThumb: libB.makeThumb,
    stampHashes: libB.stampRecordHashes,
    now: () => clock,
  });

  orchA.start();
  const snapA = await orchA.syncNow();
  assert.equal(snapA.counts.synced, 12);
  assert.equal(snapA.counts.pending, 0);
  assert.equal(orchA.badgeFor(initialRecords[0].id).label, "Sincronizado");

  // Dispositivo B descarga los 12 recuerdos cifrados y descifra incluso el que tiene deletedAt.
  const snapB = await orchB.syncNow();
  assert.equal(snapB.counts.synced, 12);
  assert.equal(libB.rows.size, 12);
  assert.equal(libB.rows.get(initialRecords[11].id).deletedAt, "2026-12-09T18:00:00.000Z");
  assert.equal(libB.rows.get(initialRecords[0].id).hashesStamped, true);

  // Edición de metadatos en A -> revisión 2 reutiliza imagen (0 nuevos assets subidos) y sincroniza a B.
  const target = libA.rows.get(initialRecords[0].id);
  await libA.saveLocalUserEdit({ ...target, title: "Carta editada en A", updatedAt: "2026-12-10T10:00:00.000Z" });
  const readsBefore = remote.getReadAssetCalls();
  await orchA.syncNow();
  const entryRev2 = await storeA.getRecord(target.id);
  assert.equal(entryRev2.headWire.header.revision, 2);
  assert.equal(entryRev2.headWire.uploads.length, 0);

  await orchB.syncNow();
  assert.equal(libB.rows.get(target.id).title, "Carta editada en A");
  // El activo ya estaba en la caché verificada de B -> 0 descargas de imagen adicionales.
  assert.equal(remote.getReadAssetCalls(), readsBefore);

  // Reintento idempotente: falla red -> conserva el MISMO operationId -> backoff salta -> forceRetry reusa operationId.
  const rec2 = libA.rows.get(initialRecords[1].id);
  await libA.saveLocalUserEdit({ ...rec2, note: "Intento con corte de red", updatedAt: "2026-12-10T11:00:00.000Z" });
  remote.failNextPublish("Red caída");
  await orchA.syncNow();
  const failedEntry = await storeA.getRecord(rec2.id);
  assert.equal(failedEntry.state, "error");
  const preservedOpId = failedEntry.pendingJob.wire.header.operationId;
  assert.equal(failedEntry.pendingJob.attempts, 1);

  const callsBeforeSkip = remote.getPublishCalls();
  await orchA.syncNow(); // backoff aún vigente (clock no avanzó)
  assert.equal(remote.getPublishCalls(), callsBeforeSkip);

  await orchA.syncNow({ forceRetry: true });
  const recoveredEntry = await storeA.getRecord(rec2.id);
  assert.equal(recoveredEntry.state, "synced");
  assert.equal(recoveredEntry.headWire.header.operationId, preservedOpId);
  assert.equal(remote.getSeenOpIds().filter(id => id === preservedOpId).length, 2);

  // Guardia de cuota: bloquea subida si supera quotaLimitBytes sin invocar publish.
  const recQuota = makeRecord(99);
  await libA.saveLocalUserEdit(recQuota);
  remote.setQuota(9900, 10000);
  const callsBeforeQuota = remote.getPublishCalls();
  await orchA.syncNow();
  assert.equal(remote.getPublishCalls(), callsBeforeQuota);
  const quotaEntry = await storeA.getRecord(recQuota.id);
  assert.equal(quotaEntry.state, "error");
  assert.match(quotaEntry.lastError, /Cuota remota insuficiente/);
  remote.setQuota(0, 50 * 1024 * 1024);

  // Conflicto en PULL: B tiene edición local sin subir mientras A publica nueva revisión -> B marca conflicto sin pisar su edición.
  const rec3 = libA.rows.get(initialRecords[2].id);
  await libA.saveLocalUserEdit({ ...rec3, title: "Versión remota A" });
  await orchA.syncNow();
  await libB.saveLocalUserEdit({ ...libB.rows.get(rec3.id), title: "Versión local B sin subir" });
  await orchB.syncNow();
  assert.equal(libB.rows.get(rec3.id).title, "Versión local B sin subir");
  assert.equal(orchB.badgeFor(rec3.id).state, "conflict");

  // Conflicto en PUSH (CAS 409): servidor devuelve conflict -> marca conflicto conservando trabajo.
  const rec4 = libA.rows.get(initialRecords[3].id);
  await libA.saveLocalUserEdit({ ...rec4, title: "Choque CAS" });
  remote.setForceConflict(true);
  await orchA.syncNow();
  remote.setForceConflict(false);
  assert.equal(orchA.badgeFor(rec4.id).state, "conflict");

  // Single-flight: segunda llamada mientras corre encola seguimiento y comparte promesa.
  const p1 = orchA.syncNow();
  const p2 = orchA.syncNow();
  assert.equal(p1, p2);
  await p1;

  await orchA.stop();
  assert.equal(realtimeStub.stopped, true);
  storeA.close();
  storeB.close();
});

test("CLOUD-03 / CLOUD-05: cloud-sync-runtime formatea estados, actualiza pill de cabecera y gestiona sincronización automática completa", async () => {
  assert.match(formatSyncStatus(null), /lista/);
  assert.match(formatSyncStatus({ running: true }), /Sincronizando/);
  assert.match(formatSyncStatus({ running: false, lastError: "fallo" }), /Atención: fallo/);
  assert.match(formatSyncStatus({ running: false, counts: { conflict: 2 } }), /2 conflicto/);
  assert.match(formatSyncStatus({ running: false, counts: { error: 1 } }), /1 recuerdo\(s\) esperando reconexión/);
  assert.match(formatSyncStatus({ running: false, counts: { pending: 3 } }), /3 recuerdo\(s\) pendiente/);
  assert.match(formatSyncStatus({ running: false, counts: {}, lastSyncAt: "2026-12-10T14:30:00.000Z" }), /14:30 UTC/);
  assert.match(formatSyncStatus({ running: false, counts: {} }), /automática activa/);

  assert.deepEqual(formatHeaderSyncBadge(null), { label: "Sincronizado", dotClass: "unlocked" });
  assert.deepEqual(formatHeaderSyncBadge({ running: true }), { label: "Sincronizando…", dotClass: "online" });
  assert.deepEqual(formatHeaderSyncBadge({ counts: { conflict: 2 } }), { label: "Conflicto (2)", dotClass: "conflict" });
  assert.deepEqual(formatHeaderSyncBadge({ counts: { error: 1 } }), { label: "Reintentando…", dotClass: "online" });
  assert.deepEqual(formatHeaderSyncBadge({ lastError: "net" }), { label: "Reintentando…", dotClass: "online" });
  assert.deepEqual(formatHeaderSyncBadge({ counts: { pending: 4 } }), { label: "Pendiente (4)", dotClass: "online" });
  assert.deepEqual(formatHeaderSyncBadge({ counts: { synced: 3 } }), { label: "Sincronizado", dotClass: "unlocked" });

  assert.equal(formatSyncCounts({ synced: 4, pending: 1, conflict: 0, error: 0 }), "Sincronizados: 4 · Pendientes: 1 · Conflictos: 0 · Errores: 0");
  assert.match(formatQuotaSummary(null), /consultando/);
  assert.match(formatQuotaSummary({ level: "ok", usedBytes: 1024, limitBytes: 10240, ratio: 0.1 }), /10 %/);
  assert.match(formatQuotaSummary({ level: "warning", usedBytes: 8192, limitBytes: 10240, ratio: 0.8 }), /Revisar espacio/);
  assert.match(formatQuotaSummary({ level: "critical", usedBytes: 9728, limitBytes: 10240, ratio: 0.95 }), /Casi lleno/);
  assert.match(formatQuotaSummary({ level: "exceeded", usedBytes: 11264, limitBytes: 10240, ratio: 1.1 }), /Límite alcanzado/);

  assert.throws(() => createCloudSyncRuntime({}));

  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const lib = makeFakeLibrary([makeRecord(1)]);
  const remoteHub = makeFakeRemoteHub(scope);

  const listeners = new Set();
  let sessionState = { configured: true, state: "authorized", role: "owner", archiveId: scope.archiveId, unlocked: false };
  const fakeClient = {
    channel() {
      const ch = {
        on() { return ch; },
        subscribe(cb) { cb?.("SUBSCRIBED"); return ch; },
      };
      return ch;
    },
    async removeChannel() {},
  };
  const session = {
    getState: () => ({ ...sessionState }),
    getClient: () => fakeClient,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async withUnlocked(work) {
      const guard = () => ({ ...scope, role: "owner", unlocked: true });
      return work(key, guard(), async () => guard(), guard);
    },
    emit(patch) {
      sessionState = { ...sessionState, ...patch };
      for (const fn of listeners) fn({ ...sessionState });
    },
  };

  const dotClasses = new Set();
  const elements = {
    triggerLabel: { textContent: "" },
    dot: {
      classList: {
        toggle(name, force) {
          if (force) { dotClasses.add(name); } else { dotClasses.delete(name); }
        },
      },
    },
    panel: { hidden: true },
    status: { textContent: "" },
    quota: { textContent: "" },
    counts: { textContent: "" },
    syncNow: { disabled: true, onclick: null },
  };
  const winEvents = new Map();
  const docEvents = new Map();
  let visibilityState = "visible";
  let onLine = true;
  let nowMs = 10000;
  let intervalCb = null;
  let intervalCleared = false;
  let storeClosed = false;

  const runtime = createCloudSyncRuntime({
    session,
    getLibrary: () => lib,
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key_123",
    elements,
    openStore: async s => {
      const st = await openSyncStateStore(s, { idb: makeFakeIdb() });
      const origClose = st.close.bind(st);
      st.close = () => {
        storeClosed = true;
        origClose();
      };
      return st;
    },
    createRemote: () => remoteHub,
    addEventListener: (ev, fn) => winEvents.set(ev, fn),
    removeEventListener: ev => winEvents.delete(ev),
    doc: {
      get visibilityState() { return visibilityState; },
      addEventListener: (ev, fn) => docEvents.set(ev, fn),
      removeEventListener: ev => docEvents.delete(ev),
    },
    navigatorObj: {
      get onLine() { return onLine; },
    },
    setIntervalFn: fn => {
      intervalCb = fn;
      return { unref() {} };
    },
    clearIntervalFn: () => {
      intervalCleared = true;
      intervalCb = null;
    },
    autoSyncIntervalMs: 45000,
    now: () => nowMs,
  });

  assert.equal(runtime.badgeFor("any"), null);
  assert.equal(runtime.getSnapshot(), null);
  assert.equal(await runtime.syncNow(), null);

  // Desbloquear clave -> monta orquestador, sincroniza, muestra panel y pill en cabecera.
  session.emit({ unlocked: true });
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(elements.panel.hidden, false);
  assert.equal(elements.syncNow.disabled, false);
  assert.equal(elements.triggerLabel.textContent, "Sincronizado");
  assert.equal(dotClasses.has("unlocked"), true);
  assert.equal(runtime.getSnapshot().counts.synced, 1);
  assert.equal(runtime.badgeFor([...lib.rows.keys()][0]).state, "synced");
  assert.ok(lib.getRerenders() >= 1);

  // Mutación local + evento online + visibilitychange + pageshow + intervalo periódico disparan sync.
  const rec2 = makeRecord(2);
  await lib.saveLocalUserEdit(rec2);
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(runtime.getSnapshot().counts.synced, 2);

  winEvents.get("online")?.();
  docEvents.get("visibilitychange")?.();
  // Segunda llamada dentro de los 5 s se omite por throttle; luego de 6 s se ejecuta.
  nowMs += 1000;
  winEvents.get("pageshow")?.();
  nowMs += 6000;
  winEvents.get("pageshow")?.();
  visibilityState = "hidden";
  docEvents.get("visibilitychange")?.();
  intervalCb?.(); // oculto: omitido
  visibilityState = "visible";
  onLine = false;
  intervalCb?.(); // sin conexión: omitido
  onLine = true;
  intervalCb?.(); // visible + online: ejecuta sync automático
  elements.syncNow.onclick?.();
  await runtime.syncNow({ forceRetry: true });
  assert.match(elements.counts.textContent, /Sincronizados: 2/);

  // Bloquear clave -> desmonta orquestador, limpia listeners/timer, cierra store y oculta panel.
  session.emit({ unlocked: false });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(elements.panel.hidden, true);
  assert.equal(storeClosed, true);
  assert.equal(intervalCleared, true);
  assert.equal(winEvents.size, 0);
  assert.equal(docEvents.size, 0);
  assert.equal(runtime.badgeFor(rec2.id), null);

  // Error de activación se muestra limpio en #cloud-sync-status sin romper la página.
  const failingRuntime = createCloudSyncRuntime({
    session: {
      getState: () => ({ unlocked: true }),
      getClient: () => ({}),
      subscribe: () => () => {},
      withUnlocked: async () => { throw new Error("fallo prueba"); },
    },
    getLibrary: () => lib,
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key_123",
    elements: { panel: { hidden: true }, status: { textContent: "" } },
  });
  await new Promise(resolve => setTimeout(resolve, 40));
  await failingRuntime.dispose();

  await runtime.dispose();
});

test("CLOUD-05: hasRemoteSignalDelta, polling de archive_sync_signals, BroadcastChannel, JWT Realtime y reintento automático de errores", async () => {
  const m1 = crypto.randomUUID(), m2 = crypto.randomUUID();
  const op1 = crypto.randomUUID(), op2 = crypto.randomUUID();
  const snap = {
    byRecordId: new Map([
      ["loc-1", { memoryId: m1, revision: 2, operationId: op1 }],
    ]),
  };
  assert.equal(hasRemoteSignalDelta(null, snap), false);
  assert.equal(hasRemoteSignalDelta([], snap), false);
  assert.equal(hasRemoteSignalDelta([{ memory_id: m1, operation_id: op1, revision: 2 }], snap), false);
  assert.equal(hasRemoteSignalDelta([{ memory_id: m1, operation_id: op1, revision: 0 }], snap), false);
  assert.equal(hasRemoteSignalDelta([{ memory_id: m2, operation_id: op2, revision: 1 }], snap), true);
  assert.equal(hasRemoteSignalDelta([{ memory_id: m1, operation_id: op1, revision: 3 }], snap), true);
  assert.equal(hasRemoteSignalDelta([{ memory_id: m1, operation_id: op2, revision: 2 }], snap), true);

  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const libA = makeFakeLibrary([]);
  const libB = makeFakeLibrary([]);
  const remoteHub = makeFakeRemoteHub(scope);

  // Cliente B recibe señales livianas de archive_sync_signals y expone auth/realtime.setAuth.
  const realtimeTokens = [];
  let signalRows = [];
  let signalQueryThrows = false;
  const fakeClient = {
    auth: { async getSession() { return { data: { session: { access_token: "jwt-abc" } }, error: null }; } },
    realtime: { async setAuth(t) { realtimeTokens.push(t); } },
    channel() {
      const ch = { on() { return ch; }, subscribe(cb) { cb?.("SUBSCRIBED"); return ch; } };
      return ch;
    },
    async removeChannel() {},
    from(table) {
      assert.equal(table, "archive_sync_signals");
      return {
        select() {
          return {
            async eq() {
              if (signalQueryThrows) {
                throw new Error("net");
              }
              return { data: signalRows, error: null };
            },
          };
        },
      };
    },
  };

  // Fake BroadcastChannel para verificar sincronización entre pestañas.
  const channels = [];
  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      this.closed = false;
      channels.push(this);
    }
    postMessage(data) {
      for (const peer of channels) {
        if (peer !== this && !peer.closed) {
          peer.onmessage?.({ data });
        }
      }
    }
    close() {
      this.closed = true;
    }
  }

  const listeners = new Set();
  let sessionState = { configured: true, state: "authorized", role: "owner", archiveId: scope.archiveId, unlocked: false };
  const session = {
    getState: () => ({ ...sessionState }),
    getClient: () => fakeClient,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async withUnlocked(work) {
      const guard = () => ({ ...scope, role: "owner", unlocked: true });
      return work(key, guard(), async () => guard(), guard);
    },
    emit(patch) {
      sessionState = { ...sessionState, ...patch };
      for (const fn of listeners) fn({ ...sessionState });
    },
  };

  const intervals = [];
  const timeouts = [];
  const runtimeB = createCloudSyncRuntime({
    session,
    getLibrary: () => libB,
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key_123",
    openStore: s => openSyncStateStore(s, { idb: makeFakeIdb() }),
    createRemote: () => remoteHub,
    BroadcastChannelCtor: FakeBroadcastChannel,
    doc: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    navigatorObj: { onLine: true },
    setIntervalFn: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      intervals.push(entry);
      return { entry, unref() {} };
    },
    clearIntervalFn: t => { if (t?.entry) t.entry.cleared = true; },
    setTimeoutFn: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      timeouts.push(entry);
      return { entry, unref() {} };
    },
    clearTimeoutFn: t => { if (t?.entry) t.entry.cleared = true; },
    autoSyncIntervalMs: 30000,
    signalPollIntervalMs: 4000,
    errorRetryDelayMs: 5000,
  });

  // Mutación antes de desbloquear queda registrada (pendingMutation) y se empuja al desbloquear.
  const recBefore = makeRecord(10);
  await libB.saveLocalUserEdit(recBefore);
  session.emit({ unlocked: true });
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.ok(realtimeTokens.length >= 1);
  assert.ok(realtimeTokens.every(t => t === "jwt-abc"));
  assert.equal(runtimeB.getSnapshot().counts.synced, 1);

  // Sesión A sube un nuevo recuerdo al hub remoto -> aparece fila en archive_sync_signals -> poller 4s de B lo baja solo!
  const storeA = await openSyncStateStore({ ...scope, userId: crypto.randomUUID() }, { idb: makeFakeIdb() });
  const orchA = createLibrarySyncOrchestrator({
    store: storeA,
    remote: remoteHub,
    library: libA,
    session,
    validateImage: libA.validateImage,
    makeThumb: libA.makeThumb,
  });
  const recFromA = makeRecord(11);
  await libA.saveLocalUserEdit(recFromA);
  await orchA.syncNow();
  const headsAfterA = await remoteHub.heads();
  signalRows = headsAfterA.heads.map(h => ({
    memory_id: h.memoryId,
    operation_id: h.operationId,
    revision: h.revision,
  }));

  const signalPoller = intervals.find(i => i.ms === 4000);
  assert.ok(signalPoller);
  await signalPoller.fn();
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.equal(runtimeB.getSnapshot().counts.synced, 2);
  assert.equal(libB.rows.size, 2);

  // Error de red en el poller de señales se tolera sin romper el runtime.
  signalQueryThrows = true;
  await signalPoller.fn();
  signalQueryThrows = false;

  // BroadcastChannel desde otra pestaña dispara sincronización.
  const peer = new FakeBroadcastChannel("archivito-sync-v1");
  peer.postMessage({ type: "sync", archiveId: scope.archiveId });
  await new Promise(resolve => setTimeout(resolve, 40));
  peer.close();

  // Error transitorio en subida programa reintento automático (5s) y se recupera al ejecutarse.
  remoteHub.failNextPublish("Red caída");
  await libB.saveLocalUserEdit(makeRecord(12));
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(runtimeB.getSnapshot().counts.error, 1);
  assert.ok(timeouts.length >= 1);
  timeouts.at(-1).fn();
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.equal(runtimeB.getSnapshot().counts.error, 0);
  assert.equal(runtimeB.getSnapshot().counts.synced, 3);

  storeA.close();
  await runtimeB.dispose();
  assert.equal(signalPoller.cleared, true);
});


test("CLOUD-05: borrado definitivo publica lápida cifrada y elimina el recuerdo en los demás dispositivos sin descargar imágenes", async () => {
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const remote = makeFakeRemoteHub(scope);
  const records = [makeRecord(1), makeRecord(2), makeRecord(3)];
  const libA = makeFakeLibrary(records);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const make = (store, library) => createLibrarySyncOrchestrator({
    store,
    remote,
    library,
    session: makeFakeSession(key, scope),
    validateImage: library.validateImage,
    makeThumb: library.makeThumb,
    stampHashes: library.stampRecordHashes,
  });
  const orchA = make(storeA, libA);
  const orchB = make(storeB, libB);
  await orchA.syncNow();
  await orchB.syncNow();
  assert.equal(libB.rows.size, 3);

  // A borra definitivamente 2 recuerdos ya sincronizados y uno nuevo que nunca subió.
  const neverSynced = makeRecord(4);
  const purgedAt = "2026-12-12T20:00:00.000Z";
  for (const id of [records[0].id, records[1].id]) {
    await libA.saveLocalUserEdit({ ...libA.rows.get(id), deletedAt: purgedAt, purgedAt, updatedAt: purgedAt });
  }
  await libA.saveLocalUserEdit({ ...neverSynced, deletedAt: purgedAt, purgedAt, updatedAt: purgedAt });
  const publishBefore = remote.getPublishCalls();
  const snapA = await orchA.syncNow();
  assert.equal(remote.getPublishCalls() - publishBefore, 2);
  assert.deepEqual([...libA.rows.keys()], [records[2].id]);
  assert.equal(snapA.counts.synced, 1);
  assert.equal(snapA.counts.pending, 0);
  assert.equal((await storeA.getRecord(records[0].id)).purged, true);
  // El que nunca subió se borra solo localmente, sin lápida ni entrada de sincronización.
  assert.equal(await storeA.getRecord(neverSynced.id), null);
  assert.equal(snapA.byRecordId.get(records[0].id).purged, true);

  // B recibe las lápidas: elimina las copias locales sin descargar activos cifrados.
  const readsBefore = remote.getReadAssetCalls();
  const snapB = await orchB.syncNow();
  assert.equal(remote.getReadAssetCalls(), readsBefore);
  assert.deepEqual([...libB.rows.keys()], [records[2].id]);
  assert.equal(snapB.counts.synced, 1);
  assert.equal((await storeB.getRecord(records[1].id)).purged, true);
  // Ciclos posteriores no vuelven a publicar ni descargar nada.
  await orchB.syncNow();
  await orchA.syncNow();
  assert.equal(remote.getReadAssetCalls(), readsBefore);
  assert.equal(libB.rows.size, 1);

  // Recuerdo con subida fallida (sin revisión remota) que luego se purga: solo se borra localmente.
  const failed = makeRecord(5);
  await libA.saveLocalUserEdit(failed);
  remote.failNextPublish("Red caída");
  await orchA.syncNow();
  assert.equal((await storeA.getRecord(failed.id)).state, "error");
  await libA.saveLocalUserEdit({ ...libA.rows.get(failed.id), deletedAt: purgedAt, purgedAt, updatedAt: purgedAt });
  const publishBeforeFailed = remote.getPublishCalls();
  const snapFailed = await orchA.syncNow();
  assert.equal(remote.getPublishCalls(), publishBeforeFailed);
  assert.equal(libA.rows.has(failed.id), false);
  const failedEntry = await storeA.getRecord(failed.id);
  assert.equal(failedEntry.purged, true);
  assert.equal(failedEntry.state, "local");
  assert.equal(snapFailed.counts.error, 0);

  // Un dispositivo nuevo nunca descarga los recuerdos purgados.
  const libC = makeFakeLibrary([]);
  const storeC = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const snapC = await make(storeC, libC).syncNow();
  assert.deepEqual([...libC.rows.keys()], [records[2].id]);
  assert.equal(snapC.counts.synced, 1);
  assert.equal(remote.getReadAssetCalls(), readsBefore + 1);
  storeA.close();
  storeB.close();
  storeC.close();
});

test("CLOUD-05: presentador de estado evita parpadeo de «Sincronizando…» y la huella de señales ignora repeticiones", () => {
  const make = () => ({ textContent: "" });
  const elements = { status: make(), quota: make(), counts: make() };
  const timers = [];
  const cleared = [];
  const presenter = createSyncStatusPresenter(elements, {
    setTimeoutFn: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeoutFn: id => cleared.push(id),
    delayMs: 1500,
  });
  const idle = { running: false, counts: { synced: 2 }, lastSyncAt: "2026-12-12T20:00:00.000Z" };
  // Sin estado estable previo se muestra de inmediato.
  presenter.present({ running: true, counts: {} });
  assert.equal(elements.status.textContent, "Sincronizando…");
  presenter.present(idle);
  assert.match(elements.status.textContent, /^Al día/);
  // Ciclo corto en segundo plano: no cambia el texto estable.
  presenter.present({ ...idle, running: true });
  presenter.present({ ...idle, running: true });
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 1500);
  assert.match(elements.status.textContent, /^Al día/);
  presenter.present(idle);
  assert.deepEqual(cleared, [1]);
  // Ciclo largo: al vencer el umbral se muestra el indicador.
  presenter.present({ ...idle, running: true });
  timers[1].fn();
  assert.equal(elements.status.textContent, "Sincronizando…");
  presenter.cancel();
  // Sin temporizador disponible, se renderiza directo.
  const direct = createSyncStatusPresenter(elements, { delayMs: 0 });
  direct.present(idle);
  direct.present({ ...idle, running: true });
  assert.equal(elements.status.textContent, "Sincronizando…");

  const rows = [
    { memory_id: "b", operation_id: "o2", revision: 2 },
    { memory_id: "a", operation_id: "o1", revision: 1 },
  ];
  assert.equal(signalFingerprint(rows), signalFingerprint([...rows].reverse()));
  assert.equal(signalFingerprint(null), "");
  assert.notEqual(signalFingerprint(rows), signalFingerprint([{ ...rows[0], revision: 3 }, rows[1]]));
});

test("CLOUD-06: subida interrumpida en estado syncing con lease vencido se retoma con el mismo operationId y nunca muestra Sincronizado", async () => {
  // 1. Formato de estado y pill reflejan registros varados en syncing como pendientes (nunca Sincronizado).
  const strandedSnap = {
    running: false,
    counts: { synced: 3, pending: 0, syncing: 1, conflict: 0, error: 0 },
    lastSyncAt: "2026-12-12T20:00:00.000Z",
    lastError: null,
  };
  assert.equal(formatHeaderSyncBadge(strandedSnap).label, "Pendiente (1)");
  assert.equal(formatSyncStatus(strandedSnap), "1 recuerdo(s) pendiente(s) de subir.");
  assert.match(formatSyncCounts(strandedSnap.counts), /Pendientes: 1/);

  // 2. Simular subida móvil interrumpida (cierre de pestaña tras claim): queda en syncing con lease vencido.
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const remote = makeFakeRemoteHub(scope);
  const rec = makeRecord(1);
  const libEditor = makeFakeLibrary([rec]);
  const libOwner = makeFakeLibrary([]);
  const idbEditor = makeFakeIdb();
  const storeEditor = await openSyncStateStore(scope, { idb: idbEditor, leaseMs: 1000 });
  const storeOwner = await openSyncStateStore(scope, { idb: makeFakeIdb(), leaseMs: 1000 });

  // Prepara y reclama el trabajo como si la pestaña móvil se hubiese cerrado antes de commit.
  const delta = await prepareIncremental(
    key,
    { archiveId: scope.archiveId, memoryId: rec.id, operationId: crypto.randomUUID(), revision: 1 },
    rec,
    null,
  );
  const prepared = await makeIncrementalWire(delta, null, null);
  await storeEditor.upsertRecord({
    localId: rec.id,
    memoryId: rec.id,
    state: "pending",
    localGeneration: libEditor.rows.get(rec.id).syncGeneration,
    lastSyncedGeneration: null,
  });
  await storeEditor.savePendingJob(rec.id, prepared.wire, prepared.chunk);
  const claimed = await storeEditor.claimPendingJob(rec.id, 1000);
  assert.equal(claimed.state, "syncing");
  const originalOpId = claimed.pendingJob.wire.header.operationId;

  // Mientras el lease sigue vigente (clock = 1500 < 2000), no debe duplicar ni pisar la subida.
  let clock = 1500;
  const orchEditor = createLibrarySyncOrchestrator({
    store: storeEditor,
    remote,
    library: libEditor,
    session: makeFakeSession(key, scope),
    validateImage: libEditor.validateImage,
    makeThumb: libEditor.makeThumb,
    stampHashes: libEditor.stampRecordHashes,
    now: () => clock,
  });
  const snapActiveLease = await orchEditor.syncNow();
  assert.equal(snapActiveLease.counts.syncing, 1);
  assert.equal(remote.getPublishCalls(), 0);

  // Al vencer el lease (clock = 3000 > 2000), retoma automáticamente con el MISMO operationId y completa la subida.
  clock = 3000;
  const snapRecovered = await orchEditor.syncNow();
  assert.equal(snapRecovered.counts.synced, 1);
  assert.equal(snapRecovered.counts.syncing, 0);
  assert.deepEqual(remote.getSeenOpIds(), [originalOpId]);

  // El otro dispositivo (owner) descarga el recuerdo recién completado.
  const orchOwner = createLibrarySyncOrchestrator({
    store: storeOwner,
    remote,
    library: libOwner,
    session: makeFakeSession(key, scope),
    validateImage: libOwner.validateImage,
    makeThumb: libOwner.makeThumb,
    stampHashes: libOwner.stampRecordHashes,
  });
  await orchOwner.syncNow();
  assert.equal(libOwner.rows.has(rec.id), true);

  // Caso extra: entrada syncing expirada sin pendingJob se regenera como pending sin quedar trabada.
  const rec2 = makeRecord(2);
  await libEditor.putRecord(rec2);
  await storeEditor.upsertRecord({
    localId: rec2.id,
    memoryId: rec2.id,
    state: "syncing",
    localGeneration: libEditor.rows.get(rec2.id).syncGeneration,
    pendingJob: null,
  });
  const snapOrphan = await orchEditor.syncNow();
  assert.equal(snapOrphan.counts.synced, 2);

  storeEditor.close();
  storeOwner.close();
});

test("CLOUD-07 (PR 2): sincronización bidireccional de autoría cifrada y asignación manual en recuerdos previos sin re-subir fotos", async () => {
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const ownerUid = crypto.randomUUID();
  const editorUid = crypto.randomUUID();
  const scope = { userId: ownerUid, archiveId: crypto.randomUUID(), keyId: key.keyId };
  const remote = makeFakeRemoteHub(scope);

  // Recuerdo heredado (sin autoría) + recuerdo nuevo subido por editor.
  const legacyRec = makeRecord(1);
  const editorRec = makeRecord(2, { authorRole: "editor", authorUserId: editorUid });
  const libA = makeFakeLibrary([legacyRec, editorRec]);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore({ ...scope, userId: editorUid }, { idb: makeFakeIdb() });
  const session = makeFakeSession(key, scope);
  const orchA = createLibrarySyncOrchestrator({ store: storeA, remote, library: libA, session, validateImage: libA.validateImage, makeThumb: libA.makeThumb });
  const orchB = createLibrarySyncOrchestrator({ store: storeB, remote, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb });

  await orchA.syncNow();
  await orchB.syncNow();
  assert.equal(libB.rows.get(legacyRec.id).authorRole, null);
  assert.equal(libB.rows.get(editorRec.id).authorRole, "editor");
  assert.equal(libB.rows.get(editorRec.id).authorUserId, editorUid);

  // Asignar autoría al recuerdo heredado -> rev 2 sin subir imágenes y se propaga a B.
  await libA.saveLocalUserEdit({ ...libA.rows.get(legacyRec.id), authorRole: "owner", authorUserId: ownerUid });
  await orchA.syncNow();
  const rev2Entry = await storeA.getRecord(legacyRec.id);
  assert.equal(rev2Entry.headWire.header.revision, 2);
  assert.equal(rev2Entry.headWire.uploads.length, 0);

  await orchB.syncNow();
  assert.equal(libB.rows.get(legacyRec.id).authorRole, "owner");
  assert.equal(libB.rows.get(legacyRec.id).authorUserId, ownerUid);

  storeA.close();
  storeB.close();
});

test("CLOUD-07 (PR 3): comentarios cifrados sin re-subir fotos, auto-merge sin conflicto en comentarios concurrentes y conflicto preservado si cambia el recuerdo", async () => {
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const ownerUid = crypto.randomUUID();
  const editorUid = crypto.randomUUID();
  const scope = { userId: ownerUid, archiveId: crypto.randomUUID(), keyId: key.keyId };
  const remote = makeFakeRemoteHub(scope);

  const rec = makeRecord(1, { authorRole: "owner", authorUserId: ownerUid });
  const libA = makeFakeLibrary([rec]);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore({ ...scope, userId: editorUid }, { idb: makeFakeIdb() });
  const session = makeFakeSession(key, scope);
  const orchA = createLibrarySyncOrchestrator({ store: storeA, remote, library: libA, session, validateImage: libA.validateImage, makeThumb: libA.makeThumb });
  const orchB = createLibrarySyncOrchestrator({ store: storeB, remote, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb });

  await orchA.syncNow();
  await orchB.syncNow();

  // Comentarios simultáneos offline: A agrega cA y publica rev 2; B agrega cB sobre rev 1 antes de sincronizar.
  const cA = { id: crypto.randomUUID(), authorRole: "owner", authorUserId: ownerUid, text: "Comentario A", createdAt: "2026-12-14T11:00:00.000Z" };
  const cB = { id: crypto.randomUUID(), authorRole: "editor", authorUserId: editorUid, text: "Comentario B", createdAt: "2026-12-14T11:01:00.000Z" };
  await libA.saveLocalUserEdit({ ...libA.rows.get(rec.id), comments: [cA] });
  await orchA.syncNow();
  assert.equal((await storeA.getRecord(rec.id)).headWire.uploads.length, 0);

  await libB.saveLocalUserEdit({ ...libB.rows.get(rec.id), comments: [cB] });
  const snapB = await orchB.syncNow();
  assert.equal(snapB.counts.conflict, 0);
  assert.equal(snapB.counts.synced, 1);
  const rev3B = await storeB.getRecord(rec.id);
  assert.equal(rev3B.headWire.header.revision, 3);
  assert.equal(rev3B.headWire.uploads.length, 0);
  assert.deepEqual(libB.rows.get(rec.id).comments.map(c => c.text), ["Comentario A", "Comentario B"]);

  // A sincroniza y recibe ambos comentarios fusionados.
  await orchA.syncNow();
  assert.deepEqual(libA.rows.get(rec.id).comments.map(c => c.text), ["Comentario A", "Comentario B"]);

  // Si ambos hacen el mismo cambio exacto en comentarios (matchesRemote=true), acepta head sin conflicto ni push redundante.
  const cEditA = { ...cA, text: "Comentario A editado", updatedAt: "2026-12-14T11:05:00.000Z" };
  await libA.saveLocalUserEdit({ ...libA.rows.get(rec.id), comments: [cEditA, cB] });
  await orchA.syncNow();
  await libB.saveLocalUserEdit({ ...libB.rows.get(rec.id), comments: [cEditA, cB] });
  const snapSame = await orchB.syncNow();
  assert.equal(snapSame.counts.conflict, 0);
  assert.equal((await storeB.getRecord(rec.id)).headWire.header.revision, 4);

  // Si además cambia el título en B, sigue marcando conflicto seguro sin sobrescribir.
  const cExtra = { id: crypto.randomUUID(), authorRole: "owner", text: "Otro en A", createdAt: "2026-12-14T11:10:00.000Z" };
  await libA.saveLocalUserEdit({ ...libA.rows.get(rec.id), comments: [cEditA, cB, cExtra] });
  await orchA.syncNow();
  await libB.saveLocalUserEdit({ ...libB.rows.get(rec.id), title: "Título distinto en B" });
  const snapConflict = await orchB.syncNow();
  assert.equal(snapConflict.counts.conflict, 1);

  storeA.close();
  storeB.close();
});

test("CLOUD-07 fix: error al preparar o descargar un recuerdo queda aislado sin bloquear el resto de la cola ni forzar re-render ocioso", async () => {
  const code = await generateRecoveryCode();
  const key = await unlockRecoveryCode(code);
  const scope = { userId: crypto.randomUUID(), archiveId: crypto.randomUUID(), keyId: key.keyId };
  const remote = makeFakeRemoteHub(scope);
  const session = makeFakeSession(key, scope);

  // Recuerdo 1 roto (sin foto de frente) delante de recuerdo 2 válido -> 1 queda en error y 2 sincroniza igual!
  const brokenRec = makeRecord(1, { pages: [{ id: "p-bad", caption: "", front: null, back: null }] });
  const goodRec = makeRecord(2);
  const libA = makeFakeLibrary([brokenRec, goodRec]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const orchA = createLibrarySyncOrchestrator({
    store: storeA,
    remote,
    library: libA,
    session,
    validateImage: libA.validateImage,
    makeThumb: libA.makeThumb,
  });

  const snapA = await orchA.syncNow();
  assert.equal(snapA.counts.error, 1);
  assert.equal(snapA.counts.synced, 1);
  assert.equal(snapA.byRecordId.get(brokenRec.id).state, "error");
  assert.match(formatSyncStatus(snapA), /1 recuerdo\(s\) con error:/);
  assert.equal(syncUiFingerprint(null), "");
  assert.equal(syncUiFingerprint(snapA), syncUiFingerprint(snapA));

  // Un fallo puntual en pullRemoteHeads de una cabeza no impide bajar otras ni subir cambios locales.
  const recRemoteBad = makeRecord(3);
  const libSeed = makeFakeLibrary([recRemoteBad]);
  const storeSeed = await openSyncStateStore({ ...scope, userId: crypto.randomUUID() }, { idb: makeFakeIdb() });
  const orchSeed = createLibrarySyncOrchestrator({
    store: storeSeed,
    remote,
    library: libSeed,
    session,
    validateImage: libSeed.validateImage,
    makeThumb: libSeed.makeThumb,
  });
  await orchSeed.syncNow();

  const flakyRemote = {
    ...remote,
    async manifest(memoryId, opId, opts) {
      if (memoryId === recRemoteBad.id) {
        throw new Error("Fallo remoto puntual en manifest");
      }
      return remote.manifest(memoryId, opId, opts);
    },
  };
  const localRecB = makeRecord(4);
  const libB = makeFakeLibrary([localRecB]);
  const storeB = await openSyncStateStore({ ...scope, userId: crypto.randomUUID() }, { idb: makeFakeIdb() });
  const orchB = createLibrarySyncOrchestrator({
    store: storeB,
    remote: flakyRemote,
    library: libB,
    session,
    validateImage: libB.validateImage,
    makeThumb: libB.makeThumb,
  });
  const snapB = await orchB.syncNow();
  assert.equal(libB.rows.has(goodRec.id), true);
  assert.equal(snapB.byRecordId.get(localRecB.id).state, "synced");
  assert.match(snapB.lastError, /Fallo remoto puntual/);

  // Ciclo ocioso en cloud-sync-runtime no dispara library.rerender() innecesario.
  const idleLib = makeFakeLibrary([]);
  const idleStore = await openSyncStateStore({ ...scope, userId: crypto.randomUUID() }, { idb: makeFakeIdb() });
  const rtSession = {
    listeners: new Set(),
    getState: () => ({ unlocked: true, role: "owner", archiveId: scope.archiveId }),
    getClient: () => ({}),
    subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    withUnlocked: session.withUnlocked,
  };
  const rt = createCloudSyncRuntime({
    session: rtSession,
    getLibrary: () => idleLib,
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key",
    openStore: async () => idleStore,
    createRemote: () => remote,
    autoSyncIntervalMs: 0,
    signalPollIntervalMs: 0,
    errorRetryDelayMs: 0,
  });
  await new Promise(resolve => setTimeout(resolve, 100));
  const rendersAfterInitial = idleLib.getRerenders();
  await rt.syncNow();
  await rt.syncNow();
  assert.equal(idleLib.getRerenders(), rendersAfterInitial);
  await rt.dispose();

  storeA.close();
  storeSeed.close();
  storeB.close();
});

test("0.5A: sincronización bidireccional preserva colecciones, procedencia y vínculo sobre->carta", async () => {
  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const scope = { origin: "https://archivito.example", archiveId: crypto.randomUUID(), userId: crypto.randomUUID(), keyId: key.keyId };
  const session = makeFakeSession(key, scope);
  const remote = makeFakeRemoteHub(scope);
  const envelope = makeRecord(90, { kind: "envelope", title: "Sobre aniversario" });
  const letter = makeRecord(91, {
    kind: "letter",
    title: "Carta dentro del sobre",
    collections: ["Aniversarios", "Viajes", "VIAJES", " ", 123],
    place: "  Bariloche  ",
    condition: "excellent",
    datePrecision: "month",
    dateApprox: "  Mediados de marzo  ",
    envelopeId: envelope.id,
    envelopeOrder: 1,
  });

  const libA = makeFakeLibrary([envelope, letter]);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore({ ...scope, userId: crypto.randomUUID() }, { idb: makeFakeIdb() });
  const orchA = createLibrarySyncOrchestrator({
    store: storeA, remote, library: libA, session, validateImage: libA.validateImage, makeThumb: libA.makeThumb,
  });
  const orchB = createLibrarySyncOrchestrator({
    store: storeB, remote, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb,
  });

  const snapA = await orchA.syncNow();
  assert.equal(snapA.counts.synced, 2);
  const snapB = await orchB.syncNow();
  assert.equal(snapB.counts.synced, 2);

  const received = libB.rows.get(letter.id);
  assert.deepEqual(received.collections, ["Aniversarios", "Viajes"]);
  assert.equal(received.place, "Bariloche");
  assert.equal(received.condition, "excellent");
  assert.equal(received.datePrecision, "month");
  assert.equal(received.dateApprox, "Mediados de marzo");
  assert.equal(received.envelopeId, envelope.id);
  assert.equal(received.envelopeOrder, 1);

  storeA.close();
  storeB.close();
});

test("0.5B (RF-27): transcripciones por cara sincronizan E2E con 0 imágenes re-subidas", async () => {
  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const scope = { origin: "https://archivito.example", archiveId: crypto.randomUUID(), userId: crypto.randomUUID(), keyId: key.keyId };
  const session = makeFakeSession(key, scope);
  const remote = makeFakeRemoteHub(scope);
  const letter = makeRecord(92, { kind: "letter", title: "Carta a transcribir" });

  const libA = makeFakeLibrary([letter]);
  const libB = makeFakeLibrary([]);
  const storeA = await openSyncStateStore(scope, { idb: makeFakeIdb() });
  const storeB = await openSyncStateStore({ ...scope, userId: crypto.randomUUID() }, { idb: makeFakeIdb() });
  const orchA = createLibrarySyncOrchestrator({
    store: storeA, remote, library: libA, session, validateImage: libA.validateImage, makeThumb: libA.makeThumb,
  });
  const orchB = createLibrarySyncOrchestrator({
    store: storeB, remote, library: libB, session, validateImage: libB.validateImage, makeThumb: libB.makeThumb,
  });

  await orchA.syncNow();
  await orchB.syncNow();
  assert.equal(libB.rows.get(letter.id).pages[0].frontTranscript, "");

  // Dispositivo A agrega transcripciones de frente y reverso -> rev 2 sube 0 imágenes nuevas.
  const currentA = libA.rows.get(letter.id);
  const nextPages = currentA.pages.map((p, idx) => idx === 0
    ? { ...p, frontTranscript: "Querida,\nTe escribo desde el sur.", backTranscript: "PD: no olvides la foto." }
    : p);
  await libA.saveLocalUserEdit({ ...currentA, pages: nextPages, updatedAt: "2026-12-18T14:00:00.000Z" });
  const readsBefore = remote.getReadAssetCalls();
  await orchA.syncNow();
  const entryRev2 = await storeA.getRecord(letter.id);
  assert.equal(entryRev2.headWire.header.revision, 2);
  assert.equal(entryRev2.headWire.uploads.length, 0);

  await orchB.syncNow();
  const syncedB = libB.rows.get(letter.id);
  assert.equal(syncedB.pages[0].frontTranscript, "Querida,\nTe escribo desde el sur.");
  assert.equal(syncedB.pages[0].backTranscript, "PD: no olvides la foto.");
  assert.equal(remote.getReadAssetCalls(), readsBefore);

  storeA.close();
  storeB.close();
});




