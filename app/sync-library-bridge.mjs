// CLOUD-03 / Fase 2 · PR 2: orquestador bidireccional entre la biblioteca local IndexedDB
// (nuestro-archivo-cartas-v1) y el motor incremental cifrado E.5.6.
// Sin DOM directo; 100 % verificable en pruebas unitarias Node y ejecutable en navegador.
import { prepareIncremental, decodeIncremental, readIncrementalManifestSummary } from "./sync-incremental.mjs";
import { tryAutoMergeCommentsOnly } from "./sync-comments-merge.mjs";
import { makeIncrementalWire, validateIncrementalWire } from "./sync-incremental-wire.mjs";
import { sha256Hex } from "./shared-crypto.mjs";
import {
  SYNC_STATES,
  SYNC_STATUS_LABELS,
  assessRemoteQuota,
  formatSyncBytes,
} from "./sync-state-store.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SIDES = ["front", "back", "frontDerived", "backDerived"];
const uuid = value => typeof value === "string" && UUID.test(value);

function runSequentially(items, worker) {
  return items.reduce(
    (chain, item, index) => chain.then(async keepGoing => (keepGoing === false ? false : worker(item, index))),
    Promise.resolve(true),
  );
}

function generationOf(record) {
  return record?.syncGeneration ?? record?.updatedAt ?? null;
}

function resolveMemoryId(record, existingEntry) {
  if (existingEntry?.memoryId) {
    return existingEntry.memoryId;
  }
  return uuid(record.id) ? record.id : crypto.randomUUID();
}

const ORG_CONDITIONS = new Set(["excellent", "good", "worn", "fragile"]);
const ORG_NON_EXACT_PRECISIONS = new Set(["month", "year", "approx"]);

function sanitizeSyncCollections(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (out.length >= 10) {
      break;
    }
    if (typeof item !== "string") {
      continue;
    }
    const clean = item.trim().slice(0, 60).trim();
    const key = clean.toLocaleLowerCase("es");
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function extractOptionalOrganizationFields(record, kind) {
  const out = {};
  const collections = sanitizeSyncCollections(record.collections);
  if (collections.length > 0) {
    out.collections = collections;
  }
  const place = typeof record.place === "string" ? record.place.trim().slice(0, 120).trim() : "";
  if (place) {
    out.place = place;
  }
  if (ORG_CONDITIONS.has(record.condition)) {
    out.condition = record.condition;
  }
  if (ORG_NON_EXACT_PRECISIONS.has(record.datePrecision)) {
    out.datePrecision = record.datePrecision;
  }
  const dateApprox = typeof record.dateApprox === "string" ? record.dateApprox.trim().slice(0, 60).trim() : "";
  if (dateApprox) {
    out.dateApprox = dateApprox;
  }
  const rawEnvelopeId = kind !== "envelope" && typeof record.envelopeId === "string"
    ? record.envelopeId.trim().slice(0, 200)
    : "";
  if (rawEnvelopeId && rawEnvelopeId !== record.id) {
    out.envelopeId = rawEnvelopeId;
    if (Number.isSafeInteger(record.envelopeOrder) && record.envelopeOrder >= 1 && record.envelopeOrder <= 99) {
      out.envelopeOrder = record.envelopeOrder;
    }
  }
  return out;
}

function normalizeRecordForIncremental(record) {
  const pages = Array.isArray(record.pages) && record.pages.length
    ? record.pages
    : [{
      id: "page-0",
      caption: "",
      front: record.front || null,
      back: record.back || null,
      frontDerived: null,
      backDerived: null,
      frontCrop: null,
      backCrop: null,
    }];
  const kind = record.kind || "letter";
  return {
    id: record.id,
    schemaVersion: 3,
    kind,
    title: record.title || "Sin título",
    date: record.date || "",
    from: record.from || "",
    to: record.to || "",
    note: record.note || "",
    tags: Array.isArray(record.tags) ? record.tags : [],
    favorite: Boolean(record.favorite),
    deletedAt: record.deletedAt ?? null,
    ...(record.purgedAt ? { purgedAt: record.purgedAt } : {}),
    ...(record.authorRole === "owner" || record.authorRole === "editor" ? { authorRole: record.authorRole } : {}),
    ...(uuid(record.authorUserId) ? { authorUserId: record.authorUserId } : {}),
    ...(Array.isArray(record.comments) && record.comments.length > 0 ? { comments: record.comments } : {}),
    ...extractOptionalOrganizationFields(record, kind),
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: record.updatedAt || new Date().toISOString(),
    pages: pages.map((page, index) => ({
      id: page.id || `page-${index}`,
      caption: page.caption || "",
      front: page.front || null,
      back: page.back || null,
      frontDerived: page.frontDerived || null,
      backDerived: page.backDerived || null,
      frontCrop: page.frontCrop ?? null,
      backCrop: page.backCrop ?? null,
      ...(typeof page.frontTranscript === "string" && page.frontTranscript.trim() ? { frontTranscript: page.frontTranscript } : {}),
      ...(typeof page.backTranscript === "string" && page.backTranscript.trim() ? { backTranscript: page.backTranscript } : {}),
    })),
  };
}

export function estimatePendingUploadBytes(record, headWire) {
  if (headWire) {
    // En ediciones sobre una revisión previa, los activos sin cambio se reutilizan (solo metadatos).
    return 4096;
  }
  const normalized = normalizeRecordForIncremental(record);
  let total = 4096;
  for (const page of normalized.pages) {
    for (const side of SIDES) {
      const blob = page[side];
      if (blob && typeof blob.size === "number") {
        total += blob.size + 16;
      }
    }
  }
  return total;
}

function buildPriorFromHead(headWire) {
  if (!headWire) {
    return null;
  }
  const header = validateIncrementalWire(headWire);
  return {
    header,
    expected: {
      archiveId: header.archiveId,
      memoryId: header.memoryId,
      operationId: header.operationId,
      revision: header.revision,
      keyId: header.keyId,
    },
    base: { revision: header.revision, operationId: header.operationId },
  };
}

async function verifyPersistedJobChunks(job, assertLease) {
  const header = validateIncrementalWire(job.wire);
  const expected = job.wire.uploads.flatMap(upload => upload.chunks);
  if (!Array.isArray(job.chunks) || job.chunks.length !== expected.length) {
    throw new Error("Chunks durables incompletos.");
  }
  const byPath = new Map();
  for (const chunk of job.chunks) {
    byPath.set(chunk.path, chunk.bytes.slice());
  }
  await Promise.all(
    expected.map(async spec => {
      const bytes = byPath.get(spec.path);
      if (!bytes || bytes.length !== spec.size || (await sha256Hex(bytes)) !== spec.sha256) {
        throw new Error("Integridad de chunk durable comprometida.");
      }
    }),
  );
  await assertLease();
  return { byPath, header };
}

function buildSnapshotCounts(entries) {
  const counts = Object.fromEntries(SYNC_STATES.map(state => [state, 0]));
  const byRecordId = new Map();
  for (const entry of entries) {
    const state = SYNC_STATES.includes(entry.state) ? entry.state : "local";
    if (!entry.purged) {
      counts[state] += 1;
    }
    byRecordId.set(entry.localId, {
      state,
      label: SYNC_STATUS_LABELS[state],
      memoryId: entry.memoryId,
      operationId: entry.headWire?.header?.operationId ?? null,
      revision: entry.headWire?.header?.revision ?? 0,
      conflict: entry.conflict ?? null,
      lastError: entry.lastError ?? null,
      purged: entry.purged === true,
    });
  }
  return { counts, byRecordId };
}

const LEASE_HEARTBEAT_MS = 10000;

function isSyncingLeaseExpired(entry, nowMs) {
  return entry?.state === "syncing" && (entry.pendingJob?.leaseUntil ?? 0) <= nowMs;
}

function createJobLeaseGuard(store, localId, token, signal, now) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) {
    cancel();
  }
  let lost = false;
  let stopped = false;
  const heartbeat = typeof globalThis.setInterval === "function"
    ? globalThis.setInterval(() => {
      if (stopped || lost || controller.signal.aborted) {
        return;
      }
      void store.renewLease(localId, token, now()).catch(() => {});
    }, LEASE_HEARTBEAT_MS)
    : null;
  heartbeat?.unref?.();
  return {
    signal: controller.signal,
    isLost: () => lost,
    async assertLease() {
      if (controller.signal.aborted || lost) {
        throw new Error("Lease de sincronización cancelado.");
      }
      const alive = await store.renewLease(localId, token, now());
      if (!alive) {
        lost = true;
        cancel();
        throw new Error("Lease de sincronización expirado.");
      }
    },
    stop() {
      stopped = true;
      if (heartbeat !== null) {
        globalThis.clearInterval?.(heartbeat);
      }
      signal?.removeEventListener("abort", cancel);
    },
  };
}

function recordHasUnsyncedLocalChanges(entry, localRecord) {
  if (!entry || !localRecord) {
    return false;
  }
  if (entry.state === "pending" || entry.state === "error" || entry.state === "conflict" || entry.pendingJob) {
    return true;
  }
  const currentGen = generationOf(localRecord);
  return entry.lastSyncedGeneration !== null && currentGen !== entry.lastSyncedGeneration;
}

async function prepareDurableJob(ctx, entry, localRecord) {
  const prior = buildPriorFromHead(entry.headWire);
  const revision = prior ? prior.header.revision + 1 : 1;
  const prepared = await ctx.session.withUnlocked(async (key, scope) => {
    const delta = await prepareIncremental(
      key,
      {
        archiveId: scope.archiveId,
        memoryId: entry.memoryId,
        operationId: crypto.randomUUID(),
        revision,
      },
      normalizeRecordForIncremental(localRecord),
      prior ? { expected: prior.expected, header: prior.header } : null,
    );
    return makeIncrementalWire(delta, prior ? prior.header : null, prior ? prior.base : null);
  });
  return ctx.store.savePendingJob(entry.localId, prepared.wire, prepared.chunk);
}

async function checkQuotaOrMarkError(ctx, entry, meta, bytesNeeded) {
  const quotaCheck = assessRemoteQuota(meta.quotaUsedBytes, meta.quotaLimitBytes, bytesNeeded);
  if (quotaCheck.ok) {
    return true;
  }
  await ctx.store.upsertRecord({
    ...entry,
    state: "error",
    lastError: `Cuota remota insuficiente (${formatSyncBytes(quotaCheck.projectedBytes)} / ${formatSyncBytes(quotaCheck.limitBytes)}).`,
  });
  return false;
}

async function prepareAndClaimJob(ctx, entry, localRecord, meta) {
  let readyEntry = entry;
  if (!readyEntry.pendingJob) {
    readyEntry = await prepareDurableJob(ctx, readyEntry, localRecord);
    if (!(await checkQuotaOrMarkError(ctx, readyEntry, meta, readyEntry.pendingJob.size))) {
      return null;
    }
  }
  return ctx.store.claimPendingJob(readyEntry.localId, ctx.now());
}

async function pushSingleRecord(ctx, entry, localRecord, signal) {
  if (signal?.aborted) {
    return false;
  }
  const meta = await ctx.store.getMeta();
  const estimated = entry.pendingJob ? entry.pendingJob.size : estimatePendingUploadBytes(localRecord, entry.headWire);
  if (!(await checkQuotaOrMarkError(ctx, entry, meta, estimated))) {
    return true;
  }

  let claimed;
  try {
    claimed = await prepareAndClaimJob(ctx, entry, localRecord, meta);
  } catch (error) {
    await ctx.store.upsertRecord({
      ...entry,
      state: "error",
      pendingJob: null,
      lastError: error?.message || "No se pudo preparar el recuerdo para sincronizar.",
    });
    return true;
  }
  if (!claimed) {
    return true;
  }
  await ctx.refreshSnapshot();

  const lease = createJobLeaseGuard(ctx.store, claimed.localId, claimed.pendingJob.leaseToken, signal, ctx.now);
  let outcome;
  try {
    const { byPath } = await verifyPersistedJobChunks(claimed.pendingJob, lease.assertLease);
    const receipt = await ctx.remote.publish(
      claimed.pendingJob.wire,
      async path => {
        await lease.assertLease();
        return byPath.get(path)?.slice();
      },
      { signal: lease.signal, assertLease: lease.assertLease },
    );
    outcome = receipt.state === "synced"
      ? { ...receipt, localGeneration: generationOf(localRecord) }
      : receipt;
  } catch (error) {
    outcome = { state: "error", message: error?.message || "Error al subir recuerdo cifrado." };
  } finally {
    lease.stop();
  }

  if (!lease.isLost()) {
    await ctx.store.completeJob(claimed.localId, claimed.pendingJob.leaseToken, outcome, ctx.now());
    if (outcome.state === "synced") {
      await ctx.store.updateMeta({
        quotaUsedBytes: meta.quotaUsedBytes + claimed.pendingJob.size,
        lastError: null,
      });
      if (localRecord.purgedAt) {
        await finalizePurgedRecord(ctx, claimed.localId);
      }
    }
  }
  return true;
}

// CLOUD-05: una vez publicada (o recibida) la lápida, se elimina la copia local física
// y la entrada queda marcada como purgada para no volver a descargar ese recuerdo.
async function finalizePurgedRecord(ctx, localId) {
  await ctx.library.deleteRecord?.(localId);
  const entry = await ctx.store.getRecord(localId);
  if (entry && !entry.purged) {
    await ctx.store.upsertRecord({ ...entry, purged: true });
  }
}

async function applyRemoteTombstone(ctx, head, manifest, existing, record) {
  const targetLocalId = existing?.localId || record.id || head.memoryId;
  await ctx.store.acceptRemoteHead(targetLocalId, head.memoryId, manifest.wire, null);
  await finalizePurgedRecord(ctx, targetLocalId);
  return true;
}

async function resolveUnsyncedPull(ctx, existing, localRecord, head, signal) {
  const conflictDetails = { actualRevision: head.revision, actualOperationId: head.operationId };
  const manifest = await ctx.remote.manifest(head.memoryId, head.operationId, { signal });
  if (!manifest) {
    await ctx.store.markConflict(existing.localId, conflictDetails);
    return;
  }
  const summary = await ctx.session.withUnlocked(async key =>
    readIncrementalManifestSummary(key, manifest.expected, manifest.header),
  );
  const autoMerge = await tryAutoMergeCommentsOnly({
    localRecord,
    remoteRecord: summary.record,
    remoteManifestPages: summary.pages,
    now: ctx.now(),
  });
  if (!autoMerge.merged) {
    await ctx.store.markConflict(existing.localId, conflictDetails);
    return;
  }
  const mergedRecord = {
    ...localRecord,
    comments: autoMerge.comments,
    updatedAt: autoMerge.updatedAt,
  };
  const saved = await ctx.library.putRecord(mergedRecord);
  const finalGen = generationOf(saved || mergedRecord);
  if (autoMerge.matchesRemote) {
    await ctx.store.acceptRemoteHead(existing.localId, head.memoryId, manifest.wire, finalGen);
  } else {
    await ctx.store.upsertRecord({
      ...existing,
      state: "pending",
      headWire: manifest.wire,
      localGeneration: finalGen,
      pendingJob: null,
      conflict: null,
      lastError: null,
    });
  }
}

async function pullSingleHead(ctx, head, localById, signal) {
  if (signal?.aborted) {
    return false;
  }
  const existing = await ctx.store.findByMemoryId(head.memoryId);
  const currentRev = existing?.headWire?.header?.revision ?? 0;
  const currentOp = existing?.headWire?.header?.operationId ?? null;
  if (currentRev === head.revision && currentOp === head.operationId) {
    return true;
  }

  const localRecord = existing ? localById.get(existing.localId) : localById.get(head.memoryId);
  if (existing && recordHasUnsyncedLocalChanges(existing, localRecord)) {
    await resolveUnsyncedPull(ctx, existing, localRecord, head, signal);
    return true;
  }

  const manifest = await ctx.remote.manifest(head.memoryId, head.operationId, { signal });
  if (!manifest) {
    return true;
  }
  const { record: remoteRecord } = await ctx.session.withUnlocked(async key =>
    readIncrementalManifestSummary(key, manifest.expected, manifest.header),
  );
  if (remoteRecord.purgedAt) {
    return applyRemoteTombstone(ctx, head, manifest, existing, remoteRecord);
  }
  const decoded = await ctx.session.withUnlocked(async key =>
    decodeIncremental(key, manifest.expected, manifest.header, {
      readAsset: async ref => {
        const entry = await ctx.store.cached(
          head.memoryId,
          ref,
          () => ctx.remote.readAsset(manifest.expected, ref, { signal }),
          ctx.now(),
        );
        return entry.bytes;
      },
      validateImage: ctx.validateImage,
      makeThumb: ctx.makeThumb,
    }),
  );

  const targetLocalId = existing?.localId || decoded.id || head.memoryId;
  const recordToSave = ctx.stampHashes
    ? await ctx.stampHashes({ ...decoded, id: targetLocalId })
    : { ...decoded, id: targetLocalId };
  const saved = await ctx.library.putRecord(recordToSave);
  const finalGen = generationOf(saved || recordToSave);
  await ctx.store.acceptRemoteHead(targetLocalId, head.memoryId, manifest.wire, finalGen);
  return true;
}

function isEligibleToPush(entry, nowMs, forceRetry) {
  if (entry.state === "pending" || isSyncingLeaseExpired(entry, nowMs)) {
    return true;
  }
  if (entry.state !== "error") {
    return false;
  }
  if (forceRetry) {
    return true;
  }
  return (entry.pendingJob?.nextRetryAt ?? 0) <= nowMs;
}

async function reconcileOneLocalRecord(ctx, record, existing) {
  const { store } = ctx;
  const currentGen = generationOf(record);
  const nowMs = ctx.now();
  const syncingActive = existing?.state === "syncing" && !isSyncingLeaseExpired(existing, nowMs);
  if (record.purgedAt && !existing?.headWire && !syncingActive) {
    // Nunca llegó a la nube: no hace falta lápida remota, se borra solo localmente.
    await ctx.library.deleteRecord?.(record.id);
    if (existing) {
      await store.upsertRecord({ ...existing, state: "local", pendingJob: null, lastError: null, purged: true });
    }
    return;
  }
  if (!existing) {
    await store.upsertRecord({
      localId: record.id,
      memoryId: resolveMemoryId(record, null),
      state: "pending",
      localGeneration: currentGen,
      lastSyncedGeneration: null,
      headWire: null,
      pendingJob: null,
      conflict: null,
      lastError: null,
    });
    return;
  }
  if (existing.state === "conflict" || syncingActive) {
    return;
  }
  const expiredWithoutJob = existing.state === "syncing" && !existing.pendingJob;
  const localChanged = existing.localGeneration !== currentGen && existing.lastSyncedGeneration !== currentGen;
  if (expiredWithoutJob || localChanged) {
    await store.upsertRecord({
      ...existing,
      state: "pending",
      localGeneration: currentGen,
      pendingJob: null,
      lastError: null,
    });
  }
}

async function reconcileLibraryRecords(ctx) {
  const localRecords = (await ctx.library.listRecords()).filter(record => record && !record.demo);
  const existingList = await ctx.store.listRecords();
  const byLocalId = new Map(existingList.map(entry => [entry.localId, entry]));
  await runSequentially(localRecords, record => reconcileOneLocalRecord(ctx, record, byLocalId.get(record.id) || null));
  return localRecords;
}

async function safePullSingleHead(ctx, head, localById, signal, pullErrors) {
  try {
    return await pullSingleHead(ctx, head, localById, signal);
  } catch (error) {
    if (signal?.aborted) {
      return false;
    }
    pullErrors.push(error?.message || "No se pudo descargar un recuerdo remoto.");
    return true;
  }
}

async function pullRemoteHeads(ctx, signal) {
  const listed = await ctx.remote.heads({ signal });
  await ctx.store.updateMeta({
    quotaUsedBytes: listed.quotaUsedBytes,
    quotaLimitBytes: listed.quotaLimitBytes,
  });
  const localRecords = (await ctx.library.listRecords()).filter(record => record && !record.demo);
  const localById = new Map(localRecords.map(record => [record.id, record]));
  const pullErrors = [];
  await runSequentially(listed.heads, head => safePullSingleHead(ctx, head, localById, signal, pullErrors));
  return { ...listed, pullErrors };
}

async function pushPendingRecords(ctx, signal, forceRetry) {
  const [entries, localRecords] = await Promise.all([ctx.store.listRecords(), ctx.library.listRecords()]);
  const localById = new Map(localRecords.filter(r => r && !r.demo).map(r => [r.id, r]));
  const nowMs = ctx.now();
  const eligible = entries.filter(entry => isEligibleToPush(entry, nowMs, forceRetry) && localById.has(entry.localId));
  await runSequentially(eligible, entry => pushSingleRecord(ctx, entry, localById.get(entry.localId), signal));
}

export function createLibrarySyncOrchestrator({
  store,
  remote,
  library,
  session,
  realtime = null,
  validateImage,
  makeThumb,
  stampHashes = null,
  onStateChange = null,
  now = () => Date.now(),
} = {}) {
  if (!store || !remote || !library || !session || typeof validateImage !== "function" || typeof makeThumb !== "function") {
    throw new Error("Dependencias requeridas faltantes para el orquestador de sincronización.");
  }

  let running = false;
  let activePromise = null;
  let rerunRequested = false;
  let snapshot = {
    running: false,
    realtimeStatus: realtime ? realtime.status() : "disabled",
    counts: Object.fromEntries(SYNC_STATES.map(state => [state, 0])),
    quota: assessRemoteQuota(0, 0, 0),
    byRecordId: new Map(),
    lastSyncAt: null,
    lastError: null,
  };

  function emitSnapshot(next) {
    snapshot = next;
    try {
      onStateChange?.(snapshot);
    } catch {
      // Un fallo en el observador de UI nunca debe detener el motor de sincronización.
    }
    return snapshot;
  }

  async function refreshSnapshot() {
    const [entries, meta] = await Promise.all([store.listRecords(), store.getMeta()]);
    const { counts, byRecordId } = buildSnapshotCounts(entries);
    return emitSnapshot({
      running,
      realtimeStatus: realtime ? realtime.status() : "disabled",
      counts,
      quota: assessRemoteQuota(meta.quotaUsedBytes, meta.quotaLimitBytes, 0),
      byRecordId,
      lastSyncAt: meta.lastSyncAt,
      lastError: meta.lastError,
    });
  }

  const ctx = { store, remote, library, session, validateImage, makeThumb, stampHashes, now, refreshSnapshot };
  const reconcileLocal = () => reconcileLibraryRecords(ctx);
  const pullRemote = ({ signal } = {}) => pullRemoteHeads(ctx, signal);
  const pushPending = ({ signal, forceRetry = false } = {}) => pushPendingRecords(ctx, signal, forceRetry);

  async function executeSyncCycle({ signal, forceRetry = false } = {}) {
    running = true;
    await refreshSnapshot();
    try {
      await reconcileLocal();
      const pulled = await pullRemote({ signal });
      await pushPending({ signal, forceRetry });
      const pullError = pulled?.pullErrors?.[0] || null;
      await store.updateMeta({ lastSyncAt: new Date(now()).toISOString(), lastError: pullError });
    } catch (error) {
      await store.updateMeta({ lastError: error?.message || "No se pudo completar la sincronización." });
    } finally {
      running = false;
      await refreshSnapshot();
    }
  }

  async function runCyclesWithFollowUp(opts) {
    await executeSyncCycle(opts);
    if (rerunRequested && !opts.signal?.aborted) {
      rerunRequested = false;
      return runCyclesWithFollowUp({ signal: opts.signal, forceRetry: false });
    }
    return snapshot;
  }

  function syncNow({ signal, forceRetry = false } = {}) {
    if (activePromise) {
      rerunRequested = true;
      return activePromise;
    }
    activePromise = runCyclesWithFollowUp({ signal, forceRetry }).finally(() => {
      activePromise = null;
    });
    return activePromise;
  }

  return {
    reconcileLocal,
    pullRemote,
    pushPending,
    syncNow,
    refreshSnapshot,
    getSnapshot: () => snapshot,
    badgeFor: localId => snapshot.byRecordId.get(localId) || null,
    start() {
      realtime?.start();
      void refreshSnapshot();
    },
    async stop() {
      rerunRequested = false;
      await realtime?.stop();
      await refreshSnapshot();
    },
  };
}
