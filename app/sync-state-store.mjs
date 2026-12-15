// CLOUD-03 / Fase 2 · PR 2: almacén durable de estado de sincronización (archivito-sync-state-v1).
// Separado del laboratorio archivito-incremental-cert-v1; sin límite fijo de 8 operaciones.
import { validateIncrementalWire } from "./sync-incremental-wire.mjs";
import { sha256Hex } from "./shared-crypto.mjs";

export const SYNC_STATE_DB = "archivito-sync-state-v1";
export const SYNC_STATES = Object.freeze(["local", "pending", "syncing", "synced", "conflict", "error"]);
export const SYNC_STATUS_LABELS = Object.freeze({
  local: "Sólo local",
  pending: "Pendiente",
  syncing: "Sincronizando",
  synced: "Sincronizado",
  conflict: "Conflicto",
  error: "Error",
});
export const DEFAULT_CACHE_LIMIT = 64 * 1024 * 1024;
export const DEFAULT_LEASE_MS = 120000;
export const MAX_BACKOFF_MS = 60000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX = /^[0-9a-f]{64}$/;
const VALID_STATES = new Set(SYNC_STATES);
const uuid = value => typeof value === "string" && UUID.test(value);
const hex = value => typeof value === "string" && HEX.test(value);
const fail = msg => { throw new Error(msg || "Estado de sincronización inválido."); };

export function computeBackoffMs(attempts) {
  if (!Number.isSafeInteger(attempts) || attempts <= 0) {
    return 0;
  }
  return Math.min(MAX_BACKOFF_MS, 2000 * (2 ** Math.min(attempts - 1, 5)));
}

export function assessRemoteQuota(usedBytes, limitBytes, incomingBytes = 0) {
  const used = Number.isFinite(usedBytes) && usedBytes >= 0 ? usedBytes : 0;
  const limit = Number.isFinite(limitBytes) && limitBytes > 0 ? limitBytes : 0;
  const incoming = Number.isFinite(incomingBytes) && incomingBytes >= 0 ? incomingBytes : 0;
  if (limit === 0) {
    return { ok: true, level: "unknown", usedBytes: used, limitBytes: 0, projectedBytes: used + incoming, ratio: 0 };
  }
  const projectedBytes = used + incoming;
  const ratio = projectedBytes / limit;
  let level = "ok";
  if (projectedBytes > limit) {
    level = "exceeded";
  } else if (ratio >= 0.95) {
    level = "critical";
  } else if (ratio >= 0.8) {
    level = "warning";
  }
  return { ok: projectedBytes <= limit, level, usedBytes: used, limitBytes: limit, projectedBytes, ratio };
}

export function formatSyncBytes(bytes) {
  const value = Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
  if (value < 1024) {
    return `${Math.round(value)} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1).replace(".", ",")} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

const idbReq = request =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDb(idb) {
  if (!idb || typeof idb.open !== "function") {
    fail("IndexedDB no disponible para la cola de sincronización.");
  }
  return new Promise((resolve, reject) => {
    const req = idb.open(SYNC_STATE_DB, 1);
    req.onupgradeneeded = () => {
      for (const name of ["records", "cache", "meta"]) {
        if (!req.result.objectStoreNames?.contains?.(name)) {
          req.result.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Base de sincronización bloqueada."));
  });
}

function validateScope(scope) {
  if (!uuid(scope?.userId) || !uuid(scope?.archiveId) || !hex(scope?.keyId)) {
    fail("Alcance de sincronización inválido.");
  }
  return { userId: scope.userId, archiveId: scope.archiveId, keyId: scope.keyId };
}

function validateWireForScope(wire, scope, expectedMemoryId) {
  const header = validateIncrementalWire(wire);
  if (header.archiveId !== scope.archiveId || header.keyId !== scope.keyId || header.memoryId !== expectedMemoryId) {
    fail("Wire incompatible con el alcance activo.");
  }
  return header;
}

async function readVerifiedUploadChunks(wire, readChunk) {
  const descriptors = wire.uploads.flatMap(upload => upload.chunks);
  const chunks = await Promise.all(
    descriptors.map(async chunk => {
      const raw = await readChunk(chunk.path);
      if (!(raw instanceof Uint8Array) || raw.length !== chunk.size) {
        fail("Chunk cifrado inválido al preparar trabajo durable.");
      }
      const bytes = raw.slice();
      if ((await sha256Hex(bytes)) !== chunk.sha256) {
        fail("Hash de chunk cifrado inválido.");
      }
      return { path: chunk.path, bytes };
    }),
  );
  const headerSize = new TextEncoder().encode(JSON.stringify(wire)).length;
  const size = headerSize + chunks.reduce((sum, item) => sum + item.bytes.length, 0);
  return { chunks, size };
}

function validateConflictOutcome(outcome, expectedOpId) {
  if (outcome.operationId !== expectedOpId || !Number.isSafeInteger(outcome.actualRevision) || outcome.actualRevision < 0) {
    fail("Respuesta de conflicto inválida.");
  }
  if (outcome.actualRevision === 0 && outcome.actualOperationId !== null) {
    fail("Conflicto en revisión 0 debe tener actualOperationId nulo.");
  }
  if (outcome.actualRevision > 0 && !uuid(outcome.actualOperationId)) {
    fail("Conflicto sin actualOperationId válido.");
  }
}

function buildCompletedRow(row, outcome, now) {
  const job = row.pendingJob;
  const opId = job.wire.header.operationId;
  const rev = job.wire.header.revision;
  const stamp = new Date(now).toISOString();
  if (outcome?.state === "synced") {
    if (outcome.operationId !== opId || outcome.revision !== rev || typeof outcome.replayed !== "boolean") {
      fail("Recibo de sincronización inconsistente.");
    }
    return {
      ...row,
      state: "synced",
      headWire: job.wire,
      lastSyncedGeneration: outcome.localGeneration ?? row.localGeneration,
      pendingJob: null,
      conflict: null,
      lastError: null,
      updatedAt: stamp,
    };
  }
  if (outcome?.state === "conflict") {
    validateConflictOutcome(outcome, opId);
    return {
      ...row,
      state: "conflict",
      pendingJob: { ...job, leaseToken: null, leaseUntil: 0 },
      conflict: {
        actualRevision: outcome.actualRevision,
        actualOperationId: outcome.actualOperationId,
        detectedAt: stamp,
      },
      lastError: "Conflicto de edición concurrente detectado.",
      updatedAt: stamp,
    };
  }
  const attempts = (job.attempts || 0) + 1;
  return {
    ...row,
    state: "error",
    pendingJob: {
      ...job,
      attempts,
      nextRetryAt: now + computeBackoffMs(attempts),
      leaseToken: null,
      leaseUntil: 0,
    },
    lastError: typeof outcome?.message === "string" && outcome.message
      ? outcome.message
      : "Error temporal de sincronización.",
    updatedAt: stamp,
  };
}

function selectCacheEvictions(existing, cacheId, incomingBytes, cacheLimit) {
  const others = existing
    .filter(item => item.id !== cacheId)
    .toSorted((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
  let total = others.reduce((sum, item) => sum + (item.size || 0), 0);
  const evict = [];
  for (const item of others) {
    if (total + incomingBytes <= cacheLimit) {
      break;
    }
    evict.push(item.id);
    total -= item.size || 0;
  }
  return evict;
}

async function writeBoundedCacheEntry(store, cacheId, bytes, cacheLimit, now) {
  if (bytes.length > cacheLimit) {
    return;
  }
  const existing = await idbReq(store.getAll());
  const evictIds = selectCacheEvictions(existing, cacheId, bytes.length, cacheLimit);
  await Promise.all(evictIds.map(id => idbReq(store.delete(id))));
  await idbReq(store.put({ id: cacheId, size: bytes.length, bytes, savedAt: now }));
}

function normalizeRecordEntry(id, entry) {
  if (typeof entry?.localId !== "string" || !entry.localId || !uuid(entry?.memoryId)) {
    fail("Entrada de sincronización sin identificadores válidos.");
  }
  if (!VALID_STATES.has(entry.state)) {
    fail("Estado de sincronización no reconocido.");
  }
  return {
    id,
    localId: entry.localId,
    memoryId: entry.memoryId,
    state: entry.state,
    localGeneration: entry.localGeneration ?? null,
    lastSyncedGeneration: entry.lastSyncedGeneration ?? null,
    headWire: entry.headWire ?? null,
    pendingJob: entry.pendingJob ?? null,
    conflict: entry.conflict ?? null,
    lastError: entry.lastError ?? null,
    purged: entry.purged === true,
    updatedAt: entry.updatedAt ?? new Date().toISOString(),
  };
}

function validateCacheRef(memoryId, ref) {
  if (
    !uuid(memoryId) ||
    !uuid(ref?.id) ||
    !hex(ref?.cipherSha256) ||
    !Number.isSafeInteger(ref?.size) ||
    ref.size < 17 ||
    ref.size > 35 * 1024 * 1024 + 16
  ) {
    fail("Referencia de activo cifrado inválida para caché.");
  }
}

async function runIdbTx(db, names, mode, run) {
  const transaction = db.transaction(names, mode);
  const completed = new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || new Error("Transacción abortada."));
  });
  completed.catch(() => {});
  try {
    const output = await run(...names.map(name => transaction.objectStore(name)));
    await completed;
    return output;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // Transacción ya finalizada.
    }
    await completed.catch(() => {});
    throw error;
  }
}

function makeRecordKey(prefix, localId) {
  if (typeof localId !== "string" || !localId || localId.length > 200) {
    fail("Identificador local inválido.");
  }
  return `${prefix}${localId}`;
}

async function storeSavePendingJob(ctx, localId, inputWire, readChunk) {
  const wire = structuredClone(inputWire);
  const key = makeRecordKey(ctx.prefix, localId);
  const existing = await ctx.tx(["records"], "readonly", s => idbReq(s.get(key)));
  if (!existing) {
    fail("Registro de sincronización inexistente.");
  }
  validateWireForScope(wire, ctx.scope, existing.memoryId);
  const { chunks, size } = await readVerifiedUploadChunks(wire, readChunk);
  return ctx.tx(["records"], "readwrite", async store => {
    const current = await idbReq(store.get(key));
    if (!current) {
      fail("Registro de sincronización inexistente.");
    }
    const next = {
      ...current,
      state: "pending",
      pendingJob: {
        wire,
        chunks,
        size,
        attempts: current.pendingJob?.attempts ?? 0,
        nextRetryAt: 0,
        leaseToken: null,
        leaseUntil: 0,
      },
      lastError: null,
      updatedAt: new Date().toISOString(),
    };
    await idbReq(store.put(next));
    return next;
  });
}

async function storeClaimPendingJob(ctx, localId, now) {
  const key = makeRecordKey(ctx.prefix, localId);
  return ctx.tx(["records"], "readwrite", async store => {
    const row = await idbReq(store.get(key));
    const job = row?.pendingJob;
    if (!row || !job || row.state === "conflict") {
      return null;
    }
    if (row.state === "syncing" && job.leaseUntil > now) {
      return null;
    }
    validateWireForScope(job.wire, ctx.scope, row.memoryId);
    const claimed = {
      ...row,
      state: "syncing",
      pendingJob: { ...job, leaseToken: crypto.randomUUID(), leaseUntil: now + ctx.leaseMs },
      updatedAt: new Date(now).toISOString(),
    };
    await idbReq(store.put(claimed));
    return claimed;
  });
}

async function storeCompleteJob(ctx, localId, token, outcome, now) {
  const key = makeRecordKey(ctx.prefix, localId);
  return ctx.tx(["records"], "readwrite", async store => {
    const row = await idbReq(store.get(key));
    const job = row?.pendingJob;
    if (row?.state !== "syncing" || job?.leaseToken !== token || job.leaseUntil <= now) {
      return false;
    }
    await idbReq(store.put(buildCompletedRow(row, outcome, now)));
    return true;
  });
}

async function storeCachedAsset(ctx, memoryId, ref, readRemote, now) {
  validateCacheRef(memoryId, ref);
  const cacheId = `${ctx.prefix}${memoryId}/${ref.id}/${ref.cipherSha256}`;
  const hit = await ctx.tx(["cache"], "readonly", store => idbReq(store.get(cacheId)));
  if (hit?.bytes instanceof Uint8Array && hit.bytes.length === ref.size && (await sha256Hex(hit.bytes)) === ref.cipherSha256) {
    return { bytes: hit.bytes.slice(), hit: true };
  }
  const remoteBytes = await readRemote();
  if (!(remoteBytes instanceof Uint8Array) || remoteBytes.length !== ref.size) {
    fail("Tamaño de activo remoto inválido.");
  }
  const bytes = remoteBytes.slice();
  if ((await sha256Hex(bytes)) !== ref.cipherSha256) {
    fail("SHA-256 de ciphertext remoto inválido.");
  }
  try {
    await ctx.tx(["cache"], "readwrite", store => writeBoundedCacheEntry(store, cacheId, bytes, ctx.cacheLimit, now));
  } catch {
    // Un fallo de caché no debe perder una descarga ya autenticada.
  }
  return { bytes, hit: false };
}

export async function openSyncStateStore(
  rawScope,
  { idb = globalThis.indexedDB, cacheLimit = DEFAULT_CACHE_LIMIT, leaseMs = DEFAULT_LEASE_MS } = {},
) {
  const scope = validateScope(rawScope);
  const db = await openDb(idb);
  const prefix = `${scope.userId}/${scope.archiveId}/${scope.keyId}/`;
  const metaKey = `${prefix}meta`;
  const ctx = {
    scope,
    prefix,
    cacheLimit,
    leaseMs,
    tx: (names, mode, run) => runIdbTx(db, names, mode, run),
  };

  return {
    scope: Object.freeze({ ...scope }),
    close: () => db.close(),
    async listRecords() {
      const all = await ctx.tx(["records"], "readonly", store => idbReq(store.getAll()));
      return all.filter(item => typeof item?.id === "string" && item.id.startsWith(prefix));
    },
    async getRecord(localId) {
      return (await ctx.tx(["records"], "readonly", store => idbReq(store.get(makeRecordKey(prefix, localId))))) || null;
    },
    async findByMemoryId(memoryId) {
      if (!uuid(memoryId)) {
        return null;
      }
      const all = await this.listRecords();
      return all.find(item => item.memoryId === memoryId) || null;
    },
    async upsertRecord(entry) {
      const normalized = normalizeRecordEntry(makeRecordKey(prefix, entry?.localId), entry);
      await ctx.tx(["records"], "readwrite", store => idbReq(store.put(normalized)));
      return normalized;
    },
    savePendingJob: (localId, wire, readChunk) => storeSavePendingJob(ctx, localId, wire, readChunk),
    claimPendingJob: (localId, now = Date.now()) => storeClaimPendingJob(ctx, localId, now),
    async renewLease(localId, token, now = Date.now()) {
      const key = makeRecordKey(prefix, localId);
      return ctx.tx(["records"], "readwrite", async store => {
        const row = await idbReq(store.get(key));
        const job = row?.pendingJob;
        if (row?.state !== "syncing" || job?.leaseToken !== token || job.leaseUntil <= now) {
          return false;
        }
        await idbReq(store.put({ ...row, pendingJob: { ...job, leaseUntil: now + leaseMs } }));
        return true;
      });
    },
    completeJob: (localId, token, outcome, now = Date.now()) => storeCompleteJob(ctx, localId, token, outcome, now),
    async acceptRemoteHead(localId, memoryId, inputWire, localGeneration) {
      const wire = structuredClone(inputWire);
      validateWireForScope(wire, scope, memoryId);
      return this.upsertRecord({
        localId,
        memoryId,
        state: "synced",
        localGeneration,
        lastSyncedGeneration: localGeneration,
        headWire: wire,
        pendingJob: null,
        conflict: null,
        lastError: null,
      });
    },
    async markConflict(localId, conflictInfo) {
      const key = makeRecordKey(prefix, localId);
      return ctx.tx(["records"], "readwrite", async store => {
        const row = await idbReq(store.get(key));
        if (!row) {
          return null;
        }
        const next = {
          ...row,
          state: "conflict",
          conflict: {
            actualRevision: conflictInfo.actualRevision,
            actualOperationId: conflictInfo.actualOperationId,
            detectedAt: new Date().toISOString(),
          },
          lastError: "Conflicto detectado con una versión remota más reciente.",
          updatedAt: new Date().toISOString(),
        };
        await idbReq(store.put(next));
        return next;
      });
    },
    cached: (memoryId, ref, readRemote, now = Date.now()) => storeCachedAsset(ctx, memoryId, ref, readRemote, now),
    async getMeta() {
      const row = await ctx.tx(["meta"], "readonly", store => idbReq(store.get(metaKey)));
      return {
        quotaUsedBytes: row?.quotaUsedBytes ?? 0,
        quotaLimitBytes: row?.quotaLimitBytes ?? 0,
        lastSyncAt: row?.lastSyncAt ?? null,
        lastError: row?.lastError ?? null,
      };
    },
    async updateMeta(patch) {
      return ctx.tx(["meta"], "readwrite", async store => {
        const prev = (await idbReq(store.get(metaKey))) || {};
        const next = {
          id: metaKey,
          quotaUsedBytes: patch.quotaUsedBytes ?? prev.quotaUsedBytes ?? 0,
          quotaLimitBytes: patch.quotaLimitBytes ?? prev.quotaLimitBytes ?? 0,
          lastSyncAt: patch.lastSyncAt === undefined ? prev.lastSyncAt ?? null : patch.lastSyncAt,
          lastError: patch.lastError === undefined ? prev.lastError ?? null : patch.lastError,
        };
        await idbReq(store.put(next));
        return next;
      });
    },
  };
}
