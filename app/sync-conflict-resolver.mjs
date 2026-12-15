// CLOUD-03 / Fase 2 · PR 3: motor explícito y seguro de resolución de conflictos de sincronización.
// Nunca sobrescribe en silencio: permite (a) conservar ambos, (b) aceptar versión remota resguardando
// copia local en papelera o (c) conservar la versión local re-basada sobre la revisión remota actual.
import { decodeIncremental } from "./sync-incremental.mjs";

export const CONFLICT_STRATEGIES = Object.freeze(["keep_both", "accept_remote", "keep_local"]);
const LOCAL_COPY_SUFFIX = " (copia local)";
const MAX_TITLE_LENGTH = 120;

function generationOf(record) {
  return record?.syncGeneration ?? record?.updatedAt ?? null;
}

export function buildLocalCopyTitle(rawTitle, maxLength = MAX_TITLE_LENGTH) {
  const base = typeof rawTitle === "string" && rawTitle.trim() ? rawTitle.trim() : "Sin título";
  if (base.endsWith(LOCAL_COPY_SUFFIX)) {
    return base.slice(0, maxLength);
  }
  const available = Math.max(1, maxLength - LOCAL_COPY_SUFFIX.length);
  return `${base.slice(0, available).trimEnd()}${LOCAL_COPY_SUFFIX}`;
}

export function cloneRecordAsLocalCopy(
  localRecord,
  { nowIso = new Date().toISOString(), trashed = false, makeId = () => crypto.randomUUID() } = {},
) {
  if (!localRecord || typeof localRecord !== "object") {
    throw new Error("Registro local inválido para duplicar.");
  }
  const pages = Array.isArray(localRecord.pages)
    ? localRecord.pages.map(page => ({ ...page }))
    : [];
  const nextId = makeId();
  return {
    ...localRecord,
    id: nextId,
    title: buildLocalCopyTitle(localRecord.title),
    deletedAt: trashed ? nowIso : (localRecord.deletedAt ?? null),
    createdAt: localRecord.createdAt || nowIso,
    updatedAt: nowIso,
    pages,
    front: pages[0]?.front ?? localRecord.front ?? null,
    back: pages[0]?.back ?? localRecord.back ?? null,
    thumb: pages[0]?.thumb ?? localRecord.thumb ?? null,
  };
}

function countDigitalizedSides(pages) {
  if (!Array.isArray(pages)) {
    return 0;
  }
  let count = 0;
  for (const page of pages) {
    if (page?.frontDerived) {
      count += 1;
    }
    if (page?.backDerived) {
      count += 1;
    }
  }
  return count;
}

function countActiveComments(comments) {
  return Array.isArray(comments) ? comments.filter(c => c && !c.deletedAt).length : 0;
}

function formatDigitalizedLabel(count) {
  if (count <= 0) {
    return " · Sin digitalizar";
  }
  const unit = count === 1 ? "cara" : "caras";
  return ` · Digitalizada (${count} ${unit})`;
}

function formatCommentsLabel(count) {
  if (count <= 0) {
    return "";
  }
  const unit = count === 1 ? "comentario" : "comentarios";
  return ` · ${count} ${unit}`;
}

export function formatRecordComparisonSummary(record, { revision = null, label = "" } = {}) {
  if (!record) {
    return `${label || "Versión"}: sin datos locales disponibles.`;
  }
  const title = record.title || "Sin título";
  const date = record.date || "Sin fecha";
  const pageCount = Array.isArray(record.pages) ? record.pages.length : 0;
  const pageLabel = `${pageCount} ${pageCount === 1 ? "hoja" : "hojas"}`;
  const status = record.deletedAt ? "En papelera" : "Activo";
  const digLabel = formatDigitalizedLabel(countDigitalizedSides(record.pages));
  const commentsLabel = formatCommentsLabel(countActiveComments(record.comments));
  let notePreview = "";
  if (record.note) {
    const ellipsis = record.note.length > 70 ? "…" : "";
    notePreview = ` · Nota: «${record.note.slice(0, 70)}${ellipsis}»`;
  }
  const revPrefix = Number.isSafeInteger(revision) && revision > 0 ? ` (rev. ${revision})` : "";
  return `${title}${revPrefix} · ${date} · ${pageLabel}${digLabel}${commentsLabel} · ${status}${notePreview}`;
}

async function fetchRemoteManifestForConflict(remote, entry, signal) {
  const opId = entry.conflict?.actualOperationId || null;
  const manifest = await remote.manifest(entry.memoryId, opId, { signal });
  if (manifest) {
    return manifest;
  }
  if (opId !== null) {
    return remote.manifest(entry.memoryId, null, { signal });
  }
  return null;
}

export async function inspectConflict({
  store,
  remote,
  library,
  session,
  validateImage,
  makeThumb,
  localId,
  now = () => Date.now(),
  signal,
} = {}) {
  if (!store || !remote || !library || !session || typeof localId !== "string" || !localId) {
    throw new Error("Dependencias o identificador faltantes para inspeccionar conflicto.");
  }
  const entry = await store.getRecord(localId);
  if (entry?.state !== "conflict") {
    throw new Error("El recuerdo indicado no tiene un conflicto pendiente.");
  }
  const localRecord = await library.getRecord(localId);
  if (!localRecord) {
    throw new Error("No se encontró el recuerdo local asociado al conflicto.");
  }
  const remoteManifest = await fetchRemoteManifestForConflict(remote, entry, signal);
  if (!remoteManifest) {
    throw new Error("No se encontró la revisión remota del conflicto.");
  }
  const remoteRecord = await session.withUnlocked(async key =>
    decodeIncremental(key, remoteManifest.expected, remoteManifest.header, {
      readAsset: async ref => {
        const cached = await store.cached(
          entry.memoryId,
          ref,
          () => remote.readAsset(remoteManifest.expected, ref, { signal }),
          now(),
        );
        return cached.bytes;
      },
      validateImage,
      makeThumb,
    }),
  );
  return {
    localId,
    memoryId: entry.memoryId,
    entry,
    localRecord,
    remoteRecord,
    remoteManifest,
    remoteRevision: remoteManifest.header.revision,
    localSummary: formatRecordComparisonSummary(localRecord, { label: "Local" }),
    remoteSummary: formatRecordComparisonSummary(remoteRecord, {
      revision: remoteManifest.header.revision,
      label: "Remota",
    }),
  };
}

async function saveWithOptionalHashes(library, record, stampHashes) {
  const prepared = stampHashes ? await stampHashes(record) : record;
  return library.putRecord(prepared);
}

async function applyKeepBothOrAcceptRemote(ctx, details, trashedCopy) {
  const nowIso = new Date(ctx.now()).toISOString();
  const copy = cloneRecordAsLocalCopy(details.localRecord, {
    nowIso,
    trashed: trashedCopy,
    makeId: ctx.makeId,
  });
  // Fail-closed: persistir la copia local de resguardo ANTES de reemplazar el registro original.
  const savedCopy = await saveWithOptionalHashes(ctx.library, copy, ctx.stampHashes);
  const savedRemote = await saveWithOptionalHashes(
    ctx.library,
    { ...details.remoteRecord, id: details.localId },
    ctx.stampHashes,
  );
  await ctx.store.acceptRemoteHead(
    details.localId,
    details.memoryId,
    details.remoteManifest.wire,
    generationOf(savedRemote),
  );
  await ctx.orchestrator?.syncNow?.({ signal: ctx.signal, forceRetry: true });
  return {
    strategy: trashedCopy ? "accept_remote" : "keep_both",
    localId: details.localId,
    copyLocalId: savedCopy.id,
    copyTrashed: trashedCopy,
    revision: details.remoteRevision,
  };
}

async function applyKeepLocal(ctx, details) {
  await ctx.store.upsertRecord({
    ...details.entry,
    state: "pending",
    headWire: details.remoteManifest.wire,
    localGeneration: generationOf(details.localRecord),
    lastSyncedGeneration: null,
    pendingJob: null,
    conflict: null,
    lastError: null,
    updatedAt: new Date(ctx.now()).toISOString(),
  });
  await ctx.orchestrator?.syncNow?.({ signal: ctx.signal, forceRetry: true });
  return {
    strategy: "keep_local",
    localId: details.localId,
    copyLocalId: null,
    copyTrashed: false,
    rebasedOnRevision: details.remoteRevision,
  };
}

export async function resolveConflict({
  store,
  remote,
  library,
  session,
  validateImage,
  makeThumb,
  stampHashes = null,
  orchestrator = null,
  localId,
  strategy,
  makeId = () => crypto.randomUUID(),
  now = () => Date.now(),
  signal,
} = {}) {
  if (!CONFLICT_STRATEGIES.includes(strategy)) {
    throw new Error("Estrategia de resolución de conflicto no válida.");
  }
  const details = await inspectConflict({
    store,
    remote,
    library,
    session,
    validateImage,
    makeThumb,
    localId,
    now,
    signal,
  });
  const ctx = { store, library, stampHashes, orchestrator, makeId, now, signal };
  if (strategy === "keep_both") {
    return applyKeepBothOrAcceptRemote(ctx, details, false);
  }
  if (strategy === "accept_remote") {
    return applyKeepBothOrAcceptRemote(ctx, details, true);
  }
  return applyKeepLocal(ctx, details);
}

