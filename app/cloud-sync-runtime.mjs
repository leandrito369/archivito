// CLOUD-03 / CLOUD-05: runtime de sincronización automática para app/index.html.
// Sincroniza al abrir, al guardar/editar, al volver a la pestaña/PWA, al reconectar, por Realtime y respaldo periódico.
import { openSyncStateStore, formatSyncBytes } from "./sync-state-store.mjs";
import { createIncrementalRemote } from "./sync-incremental-remote.mjs";
import { createRealtimeSignalSubscriber } from "./sync-realtime-signal.mjs";
import { createLibrarySyncOrchestrator } from "./sync-library-bridge.mjs";
import { inspectConflict, resolveConflict } from "./sync-conflict-resolver.mjs";

const DEFAULT_AUTO_SYNC_INTERVAL_MS = 180000;
const DEFAULT_SIGNAL_POLL_INTERVAL_MS = 15000;
const DEFAULT_ERROR_RETRY_DELAY_MS = 15000;
const VISIBILITY_THROTTLE_MS = 5000;
const DEFAULT_RUNNING_INDICATOR_DELAY_MS = 1500;
const MAX_ERROR_RETRY_DELAY_MS = 300000;
const BROADCAST_CHANNEL_NAME = "archivito-sync-v1";

function setText(el, text) {
  if (el) {
    el.textContent = text;
  }
}

function firstRecordErrorDetail(snapshot) {
  if (!snapshot?.byRecordId) {
    return null;
  }
  for (const badge of snapshot.byRecordId.values()) {
    if (badge?.state === "error" && typeof badge.lastError === "string" && badge.lastError) {
      return badge.lastError;
    }
  }
  return null;
}

export function syncUiFingerprint(snapshot) {
  if (!snapshot) {
    return "";
  }
  const c = snapshot.counts || {};
  const entries = snapshot.byRecordId
    ? [...snapshot.byRecordId.entries()]
      .map(([id, badge]) => `${id}:${badge?.state || ""}:${badge?.revision || 0}:${badge?.purged ? 1 : 0}`)
      .toSorted((a, b) => a.localeCompare(b))
      .join(",")
    : "";
  return `${c.synced || 0}|${c.pending || 0}|${c.syncing || 0}|${c.conflict || 0}|${c.error || 0}|${entries}`;
}

export function formatSyncStatus(snapshot) {
  if (!snapshot) {
    return "Sincronización automática lista.";
  }
  if (snapshot.running) {
    return "Sincronizando…";
  }
  if (snapshot.lastError) {
    return `Atención: ${snapshot.lastError}`;
  }
  if (snapshot.counts?.conflict > 0) {
    return `${snapshot.counts.conflict} conflicto(s) pendiente(s) de revisión.`;
  }
  if (snapshot.counts?.error > 0) {
    const detail = firstRecordErrorDetail(snapshot);
    return detail
      ? `${snapshot.counts.error} recuerdo(s) con error: ${detail}`
      : `${snapshot.counts.error} recuerdo(s) esperando reconexión automática.`;
  }
  const pendingTotal = Number(snapshot.counts?.pending || 0) + Number(snapshot.counts?.syncing || 0);
  if (pendingTotal > 0) {
    return `${pendingTotal} recuerdo(s) pendiente(s) de subir.`;
  }
  if (snapshot.lastSyncAt) {
    return `Al día · última sincronización ${snapshot.lastSyncAt.slice(11, 16)} UTC`;
  }
  return "Sincronización automática activa.";
}

export function formatSyncCounts(counts) {
  const c = counts || {};
  const pendingTotal = (c.pending || 0) + (c.syncing || 0);
  return `Sincronizados: ${c.synced || 0} · Pendientes: ${pendingTotal} · Conflictos: ${c.conflict || 0} · Errores: ${c.error || 0}`;
}

export function formatQuotaSummary(quota) {
  if (!quota || quota.level === "unknown" || !quota.limitBytes) {
    return "Espacio en la nube: consultando…";
  }
  const pct = Math.round(quota.ratio * 100);
  const base = `Espacio en la nube: ${formatSyncBytes(quota.usedBytes)} / ${formatSyncBytes(quota.limitBytes)} (${pct} %)`;
  if (quota.level === "exceeded") {
    return `${base} · Límite alcanzado`;
  }
  if (quota.level === "critical") {
    return `${base} · Casi lleno`;
  }
  if (quota.level === "warning") {
    return `${base} · Revisar espacio`;
  }
  return base;
}

export function formatHeaderSyncBadge(snapshot) {
  if (!snapshot) {
    return { label: "Sincronizado", dotClass: "unlocked" };
  }
  if (snapshot.running) {
    return { label: "Sincronizando…", dotClass: "online" };
  }
  if (snapshot.counts?.conflict > 0) {
    return { label: `Conflicto (${snapshot.counts.conflict})`, dotClass: "conflict" };
  }
  if (snapshot.counts?.error > 0 || snapshot.lastError) {
    return { label: "Reintentando…", dotClass: "online" };
  }
  const pendingTotal = Number(snapshot.counts?.pending || 0) + Number(snapshot.counts?.syncing || 0);
  if (pendingTotal > 0) {
    return { label: `Pendiente (${pendingTotal})`, dotClass: "online" };
  }
  return { label: "Sincronizado", dotClass: "unlocked" };
}

function updateHeaderSyncBadge(elements, snapshot) {
  if (!elements?.triggerLabel && !elements?.dot) {
    return;
  }
  const badge = formatHeaderSyncBadge(snapshot);
  setText(elements.triggerLabel, badge.label);
  elements.dot?.classList?.toggle("unlocked", badge.dotClass === "unlocked");
  elements.dot?.classList?.toggle("online", badge.dotClass === "online");
  elements.dot?.classList?.toggle("conflict", badge.dotClass === "conflict");
}

function renderSyncElements(elements, snapshot) {
  if (!elements) {
    return;
  }
  setText(elements.status, formatSyncStatus(snapshot));
  setText(elements.quota, formatQuotaSummary(snapshot?.quota));
  setText(elements.counts, formatSyncCounts(snapshot?.counts));
  updateHeaderSyncBadge(elements, snapshot);
  if (elements.syncNow) {
    elements.syncNow.disabled = Boolean(snapshot?.running);
  }
  if (elements.reviewConflicts) {
    const conflicts = snapshot?.counts?.conflict || 0;
    elements.reviewConflicts.hidden = conflicts === 0;
    elements.reviewConflicts.disabled = Boolean(snapshot?.running) || conflicts === 0;
    elements.reviewConflicts.textContent = conflicts > 0
      ? `Resolver conflictos (${conflicts})`
      : "Resolver conflictos";
  }
}

// CLOUD-05: los ciclos automáticos en segundo plano suelen durar milisegundos; mostrar
// «Sincronizando…» en cada uno hacía parpadear el estado. Solo se muestra si el ciclo
// supera el umbral y, mientras tanto, se conserva el último estado estable.
export function createSyncStatusPresenter(elements, { setTimeoutFn, clearTimeoutFn, delayMs = DEFAULT_RUNNING_INDICATOR_DELAY_MS } = {}) {
  let timer = null;
  let stable = null;
  const cancel = () => {
    if (timer !== null) {
      clearTimeoutFn?.(timer);
      timer = null;
    }
  };
  const present = snapshot => {
    if (!snapshot?.running) {
      cancel();
      stable = snapshot;
      renderSyncElements(elements, snapshot);
      return;
    }
    const effectiveDelay = Number(delayMs || 0);
    if (stable === null || effectiveDelay <= 0 || typeof setTimeoutFn !== "function") {
      renderSyncElements(elements, snapshot);
      return;
    }
    if (timer === null) {
      timer = setTimeoutFn(() => {
        timer = null;
        renderSyncElements(elements, snapshot);
      }, effectiveDelay);
      timer?.unref?.();
    }
  };
  return { present, cancel };
}

function setConflictActionButtonsDisabled(dialog, disabled) {
  for (const key of ["keepBoth", "acceptRemote", "keepLocal"]) {
    if (dialog?.[key]) {
      dialog[key].disabled = disabled;
    }
  }
}

function toggleDialogVisibility(wrap, visible) {
  if (!wrap) {
    return;
  }
  wrap.classList?.toggle("hidden", !visible);
  if (visible) {
    wrap.setAttribute?.("open", "");
  } else {
    wrap.removeAttribute?.("open");
  }
}

function listConflictsFromSnapshot(snapshot) {
  if (!snapshot?.byRecordId) {
    return [];
  }
  const items = [];
  for (const [localId, badge] of snapshot.byRecordId.entries()) {
    if (badge.state === "conflict") {
      items.push({ localId, ...badge });
    }
  }
  return items;
}

async function loadConflictIntoDialog(ctx, requestedLocalId) {
  const targetId = requestedLocalId || ctx.runtime.listConflicts()[0]?.localId || null;
  if (!targetId) {
    ctx.close();
    return null;
  }
  ctx.state.activeLocalId = targetId;
  toggleDialogVisibility(ctx.dialog.wrap, true);
  setConflictActionButtonsDisabled(ctx.dialog, true);
  setText(ctx.dialog.status, "Descargando versión remota para comparar…");
  setText(ctx.dialog.localSummary, "");
  setText(ctx.dialog.remoteSummary, "");
  try {
    const details = await ctx.runtime.inspectConflict(targetId);
    if (ctx.state.activeLocalId !== targetId) {
      return null;
    }
    setText(ctx.dialog.localSummary, details.localSummary);
    setText(ctx.dialog.remoteSummary, details.remoteSummary);
    setText(
      ctx.dialog.status,
      `Conflicto detectado con revisión remota ${details.remoteRevision}. Elegí una de las 3 opciones seguras (ninguna borra tu copia en silencio).`,
    );
    setConflictActionButtonsDisabled(ctx.dialog, false);
    return details;
  } catch (error) {
    setText(ctx.dialog.status, `No se pudo cargar el conflicto: ${error?.message || "error inesperado"}`);
    return null;
  }
}

async function applyConflictChoice(ctx, strategy) {
  if (!ctx.state.activeLocalId || ctx.state.busy) {
    return null;
  }
  ctx.state.busy = true;
  const currentId = ctx.state.activeLocalId;
  setConflictActionButtonsDisabled(ctx.dialog, true);
  setText(ctx.dialog.status, "Aplicando resolución segura y sincronizando…");
  try {
    const outcome = await ctx.runtime.resolveConflict(currentId, strategy);
    const remaining = ctx.runtime.listConflicts();
    ctx.state.busy = false;
    if (remaining.length > 0) {
      await loadConflictIntoDialog(ctx, remaining[0].localId);
    } else {
      ctx.close();
    }
    return outcome;
  } catch (error) {
    ctx.state.busy = false;
    setConflictActionButtonsDisabled(ctx.dialog, false);
    setText(ctx.dialog.status, `No se pudo resolver el conflicto: ${error?.message || "error inesperado"}`);
    return null;
  }
}

function wireConflictDialogButtons(dialog, choose, close) {
  const bindings = [
    ["keepBoth", () => void choose("keep_both")],
    ["acceptRemote", () => void choose("accept_remote")],
    ["keepLocal", () => void choose("keep_local")],
    ["close", close],
    ["cancel", close],
  ];
  for (const [key, handler] of bindings) {
    if (dialog?.[key]) {
      dialog[key].onclick = handler;
    }
  }
}

export function createConflictDialogController({ dialog = {}, runtime } = {}) {
  const state = { activeLocalId: null, busy: false };
  const close = () => {
    state.activeLocalId = null;
    state.busy = false;
    toggleDialogVisibility(dialog.wrap, false);
    setConflictActionButtonsDisabled(dialog, true);
  };
  const ctx = { dialog, runtime, state, close };
  const open = (requestedLocalId = null) => loadConflictIntoDialog(ctx, requestedLocalId);
  const choose = strategy => applyConflictChoice(ctx, strategy);
  wireConflictDialogButtons(dialog, choose, close);
  return { open, close, choose, getActiveLocalId: () => state.activeLocalId };
}

function tryCreateRealtime({ createRealtime, client, archiveId, onSignal, isAuthorized }) {
  if (!client || typeof client.channel !== "function" || typeof client.removeChannel !== "function") {
    return null;
  }
  try {
    return createRealtime({ client, archiveId, onSignal, isAuthorized });
  } catch {
    return null;
  }
}

function isOnlineVisible(ctx) {
  return ctx.doc?.visibilityState !== "hidden" && ctx.navigator?.onLine !== false;
}

function indexKnownMemories(snapshot) {
  const known = new Map();
  if (!snapshot?.byRecordId) {
    return known;
  }
  for (const badge of snapshot.byRecordId.values()) {
    if (badge?.memoryId) {
      known.set(badge.memoryId, badge);
    }
  }
  return known;
}

function isSignalRowAhead(row, knownByMemory) {
  const rev = Number(row?.revision);
  if (!row?.memory_id || !row?.operation_id || !Number.isSafeInteger(rev) || rev < 1) {
    return false;
  }
  const local = knownByMemory.get(row.memory_id);
  if (!local || rev > local.revision) {
    return true;
  }
  return Boolean(local.operationId && row.operation_id !== local.operationId);
}

export function hasRemoteSignalDelta(signals, snapshot) {
  if (!Array.isArray(signals) || signals.length === 0) {
    return false;
  }
  const knownByMemory = indexKnownMemories(snapshot);
  return signals.some(row => isSignalRowAhead(row, knownByMemory));
}

async function syncClientRealtimeJwt(client) {
  if (typeof client?.auth?.getSession !== "function" || typeof client?.realtime?.setAuth !== "function") {
    return;
  }
  try {
    const res = await client.auth.getSession();
    const token = res?.data?.session?.access_token;
    if (typeof token === "string" && token) {
      await client.realtime.setAuth(token);
    }
  } catch {
    // Si falla el ajuste inicial, el suscriptor de sesión reintentará al refrescar.
  }
}

function bindCrossTabChannel(BroadcastChannelCtor, archiveId, onRemoteTabChange) {
  if (typeof BroadcastChannelCtor !== "function") {
    return { notify() {}, close() {} };
  }
  try {
    const channel = new BroadcastChannelCtor(BROADCAST_CHANNEL_NAME);
    channel.onmessage = event => {
      if (event?.data?.type === "sync" && event.data.archiveId === archiveId) {
        onRemoteTabChange();
      }
    };
    return {
      notify() {
        try {
          channel.postMessage({ type: "sync", archiveId });
        } catch {
          // Canal cerrado o restringido.
        }
      },
      close() {
        try {
          channel.close();
        } catch {
          // Canal ya cerrado.
        }
      },
    };
  } catch {
    return { notify() {}, close() {} };
  }
}

export function signalFingerprint(signals) {
  if (!Array.isArray(signals)) {
    return "";
  }
  return signals
    .map(row => `${row?.memory_id}:${row?.operation_id}:${row?.revision}`)
    .toSorted((a, b) => a.localeCompare(b))
    .join("|");
}

async function checkRemoteSignalsOnce(client, archiveId, getOrchestrator, triggerSync, memo) {
  const orch = getOrchestrator();
  if (!orch || orch.getSnapshot()?.running) {
    return;
  }
  try {
    const { data, error } = await client
      .from("archive_sync_signals")
      .select("memory_id,operation_id,revision")
      .eq("archive_id", archiveId);
    if (error) {
      return;
    }
    // Solo se dispara ante señales nuevas: un recuerdo en conflicto o con error no debe
    // provocar un ciclo cada 4 s (el reintento con espera exponencial ya lo cubre).
    const fingerprint = signalFingerprint(data);
    if (fingerprint !== memo.lastFingerprint && hasRemoteSignalDelta(data, orch.getSnapshot())) {
      memo.lastFingerprint = fingerprint;
      triggerSync();
    }
  } catch {
    // Consulta liviana tolerante a cortes de red; el respaldo periódico reintenta.
  }
}

function bindSignalPoller(ctx, client, archiveId, getOrchestrator, triggerSync) {
  const canPoll =
    ctx.signalPollIntervalMs > 0 &&
    typeof ctx.setIntervalFn === "function" &&
    typeof client?.from === "function";
  if (!canPoll) {
    return null;
  }
  let inFlight = false;
  const memo = { lastFingerprint: null };
  const pollOnce = async () => {
    if (inFlight || !isOnlineVisible(ctx)) {
      return;
    }
    inFlight = true;
    try {
      await checkRemoteSignalsOnce(client, archiveId, getOrchestrator, triggerSync, memo);
    } finally {
      inFlight = false;
    }
  };
  const timer = ctx.setIntervalFn(() => void pollOnce(), ctx.signalPollIntervalMs);
  timer?.unref?.();
  return () => ctx.clearIntervalFn?.(timer);
}

function createErrorRetryScheduler(ctx, triggerSync) {
  let retryTimer = null;
  let attempts = 0;
  const clear = () => {
    if (retryTimer !== null) {
      ctx.clearTimeoutFn?.(retryTimer);
      retryTimer = null;
    }
  };
  const observe = snap => {
    if (!snap || snap.running) {
      return;
    }
    const needsRetry = Number(snap.counts?.error || 0) > 0 || Number(snap.counts?.syncing || 0) > 0;
    if (!needsRetry) {
      attempts = 0;
      clear();
      return;
    }
    const baseDelay = Number(ctx.errorRetryDelayMs || 0);
    if (retryTimer !== null || baseDelay <= 0 || typeof ctx.setTimeoutFn !== "function") {
      return;
    }
    // Espera exponencial (5 s, 10 s, 20 s… hasta 5 min) para no reintentar en bucle.
    const retryDelay = Math.min(baseDelay * 2 ** attempts, MAX_ERROR_RETRY_DELAY_MS);
    attempts += 1;
    retryTimer = ctx.setTimeoutFn(() => {
      retryTimer = null;
      if (isOnlineVisible(ctx)) {
        triggerSync({ forceRetry: true });
      }
    }, retryDelay);
    retryTimer?.unref?.();
  };
  return { observe, clear };
}

async function teardownActive(state, elements, getLibrary) {
  const current = state.active;
  state.active = null;
  state.activating = false;
  if (elements?.panel) {
    elements.panel.hidden = true;
  }
  if (elements?.syncNow) {
    elements.syncNow.onclick = null;
    elements.syncNow.disabled = true;
  }
  if (elements?.reviewConflicts) {
    elements.reviewConflicts.onclick = null;
    elements.reviewConflicts.hidden = true;
    elements.reviewConflicts.disabled = true;
  }
  state.conflictDialog?.close?.();
  if (!current) {
    return;
  }
  current.unsubscribeMutation?.();
  current.cleanupTriggers?.();
  current.closeTabs?.();
  current.clearErrorRetry?.();
  try {
    await current.orchestrator.stop();
  } catch {
    // Detener el orquestador no debe romper el bloqueo de sesión.
  }
  try {
    current.store.close();
  } catch {
    // Base ya cerrada.
  }
  getLibrary?.()?.rerender?.();
}

function bindPeriodicSync(ctx, triggerSync) {
  if (!(ctx.autoSyncIntervalMs > 0 && typeof ctx.setIntervalFn === "function")) {
    return null;
  }
  const timer = ctx.setIntervalFn(() => {
    if (isOnlineVisible(ctx)) {
      triggerSync();
    }
  }, ctx.autoSyncIntervalMs);
  timer?.unref?.();
  return () => ctx.clearIntervalFn?.(timer);
}

function bindAutoSyncListeners(ctx, triggerSync) {
  const cleanups = [];
  let lastResumeSyncAt = 0;
  const triggerOnResume = () => {
    const nowMs = ctx.now();
    if (nowMs - lastResumeSyncAt < VISIBILITY_THROTTLE_MS) {
      return;
    }
    lastResumeSyncAt = nowMs;
    triggerSync({ forceRetry: true });
  };
  const onOnline = () => triggerSync({ forceRetry: true });
  if (typeof ctx.addEventListener === "function") {
    ctx.addEventListener("online", onOnline);
    ctx.addEventListener("pageshow", triggerOnResume);
    cleanups.push(() => {
      ctx.removeEventListener?.("online", onOnline);
      ctx.removeEventListener?.("pageshow", triggerOnResume);
    });
  }
  if (typeof ctx.doc?.addEventListener === "function") {
    const onVisibility = () => {
      if (ctx.doc.visibilityState === "visible") {
        triggerOnResume();
      }
    };
    ctx.doc.addEventListener("visibilitychange", onVisibility);
    cleanups.push(() => ctx.doc.removeEventListener?.("visibilitychange", onVisibility));
  }
  const stopPeriodic = bindPeriodicSync(ctx, triggerSync);
  if (stopPeriodic) {
    cleanups.push(stopPeriodic);
  }
  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}

function bindSyncTriggers(ctx, library, client, archiveId, runEpoch, getOrchestrator) {
  const triggerSync = (opts = {}) => {
    const orch = getOrchestrator();
    if (ctx.state.epoch === runEpoch && orch) {
      void orch.syncNow(opts);
    }
  };
  const unsubscribeMutation = !ctx.state.hasPersistentMutationListener && typeof library.onMutation === "function"
    ? library.onMutation(() => triggerSync({ forceRetry: true }))
    : null;
  const cleanupAuto = bindAutoSyncListeners(ctx, triggerSync);
  const stopSignals = bindSignalPoller(ctx, client, archiveId, getOrchestrator, triggerSync);
  const cleanupTriggers = () => {
    cleanupAuto();
    stopSignals?.();
  };
  if (ctx.elements?.panel) {
    ctx.elements.panel.hidden = false;
  }
  if (ctx.elements?.syncNow) {
    ctx.elements.syncNow.disabled = false;
    ctx.elements.syncNow.onclick = () => triggerSync({ forceRetry: true });
  }
  return { triggerSync, unsubscribeMutation, cleanupTriggers };
}

async function activateForUnlockedSession(ctx, runEpoch) {
  const library = ctx.getLibrary?.();
  const client = ctx.session.getClient?.();
  if (!library || !client || !ctx.url || !ctx.key) {
    return;
  }
  const { scope, authorize, localGuard } = await ctx.session.withUnlocked(
    async (_key, s, auth, guard) => ({ scope: s, authorize: auth, localGuard: guard }),
  );
  if (runEpoch !== ctx.state.epoch) {
    return;
  }
  const store = await ctx.openStore({
    userId: scope.userId,
    archiveId: scope.archiveId,
    keyId: scope.keyId,
  });
  if (runEpoch !== ctx.state.epoch) {
    store.close();
    return;
  }
  await syncClientRealtimeJwt(client);
  if (runEpoch !== ctx.state.epoch) {
    store.close();
    return;
  }
  const remote = ctx.createRemote({
    client,
    url: ctx.url,
    publishableKey: ctx.key,
    scope,
    authorize,
    localGuard,
    enabled: true,
    fenced: true,
  });
  let orchestrator = null;
  const triggers = bindSyncTriggers(ctx, library, client, scope.archiveId, runEpoch, () => orchestrator);
  const tabs = bindCrossTabChannel(ctx.BroadcastChannelCtor, scope.archiveId, () => triggers.triggerSync());
  const errorRetry = createErrorRetryScheduler(ctx, triggers.triggerSync);
  const realtime = tryCreateRealtime({
    createRealtime: ctx.createRealtime,
    client,
    archiveId: scope.archiveId,
    onSignal: () => triggers.triggerSync(),
    isAuthorized: () => ctx.session.getState().unlocked,
  });
  library.markCloudLinked?.();
  const presenter = createSyncStatusPresenter(ctx.elements, {
    setTimeoutFn: ctx.setTimeoutFn,
    clearTimeoutFn: ctx.clearTimeoutFn,
  });
  let lastSyncedCount = 0;
  let lastUiFingerprint = "";
  orchestrator = ctx.createOrchestrator({
    store,
    remote,
    library,
    session: ctx.session,
    realtime,
    validateImage: library.validateImage,
    makeThumb: library.makeThumb,
    stampHashes: library.stampRecordHashes,
    onStateChange: snap => {
      if (ctx.state.epoch !== runEpoch) {
        return;
      }
      presenter.present(snap);
      errorRetry.observe(snap);
      if (snap.running) {
        return;
      }
      if (snap.counts?.synced > lastSyncedCount) {
        tabs.notify();
      }
      lastSyncedCount = snap.counts?.synced || 0;
      const nextUiFingerprint = syncUiFingerprint(snap);
      if (nextUiFingerprint !== lastUiFingerprint) {
        lastUiFingerprint = nextUiFingerprint;
        library.rerender?.();
      }
    },
  });
  ctx.state.active = {
    store,
    remote,
    library,
    orchestrator,
    unsubscribeMutation: triggers.unsubscribeMutation,
    cleanupTriggers: triggers.cleanupTriggers,
    notifyTabs: tabs.notify,
    closeTabs: tabs.close,
    clearErrorRetry: () => {
      errorRetry.clear();
      presenter.cancel();
    },
  };
  if (ctx.elements?.reviewConflicts) {
    ctx.elements.reviewConflicts.onclick = () => void ctx.state.conflictDialog?.open?.();
  }
  renderSyncElements(ctx.elements, orchestrator.getSnapshot());
  orchestrator.start();
  const forceRetry = ctx.state.pendingMutation;
  ctx.state.pendingMutation = false;
  await orchestrator.syncNow({ forceRetry });
}

export function createCloudSyncRuntime({
  session,
  getLibrary = () => globalThis.ArchivitoLocalLibrary || null,
  url = "",
  key = "",
  elements = {},
  conflictDialogElements = null,
  openStore = openSyncStateStore,
  createRemote = createIncrementalRemote,
  createRealtime = createRealtimeSignalSubscriber,
  createOrchestrator = createLibrarySyncOrchestrator,
  addEventListener = globalThis.addEventListener?.bind(globalThis),
  removeEventListener = globalThis.removeEventListener?.bind(globalThis),
  doc = globalThis.document,
  navigatorObj = globalThis.navigator,
  setIntervalFn = globalThis.setInterval?.bind(globalThis),
  clearIntervalFn = globalThis.clearInterval?.bind(globalThis),
  setTimeoutFn = globalThis.setTimeout?.bind(globalThis),
  clearTimeoutFn = globalThis.clearTimeout?.bind(globalThis),
  BroadcastChannelCtor = globalThis.BroadcastChannel,
  autoSyncIntervalMs = DEFAULT_AUTO_SYNC_INTERVAL_MS,
  signalPollIntervalMs = DEFAULT_SIGNAL_POLL_INTERVAL_MS,
  errorRetryDelayMs = DEFAULT_ERROR_RETRY_DELAY_MS,
  now = () => Date.now(),
} = {}) {
  if (!session || typeof session.subscribe !== "function" || typeof session.getState !== "function") {
    throw new Error("Controlador de sesión requerido para el runtime de sincronización.");
  }

  const state = {
    epoch: 0,
    active: null,
    activating: false,
    pendingMutation: false,
    hasPersistentMutationListener: false,
    disposed: false,
    conflictDialog: null,
  };
  const ctx = {
    session,
    getLibrary,
    url,
    key,
    elements,
    openStore,
    createRemote,
    createRealtime,
    createOrchestrator,
    addEventListener,
    removeEventListener,
    doc,
    navigator: navigatorObj,
    setIntervalFn,
    clearIntervalFn,
    setTimeoutFn,
    clearTimeoutFn,
    BroadcastChannelCtor,
    autoSyncIntervalMs,
    signalPollIntervalMs,
    errorRetryDelayMs,
    now,
    state,
  };

  let unsubscribePersistentMutation = null;
  const initialLibrary = getLibrary?.();
  if (typeof initialLibrary?.onMutation === "function") {
    state.hasPersistentMutationListener = true;
    unsubscribePersistentMutation = initialLibrary.onMutation(() => {
      if (state.disposed) {
        return;
      }
      if (state.active) {
        void state.active.orchestrator.syncNow({ forceRetry: true }).then(() => state.active?.notifyTabs?.());
      } else {
        state.pendingMutation = true;
      }
    });
  }

  async function handleSessionChange(sessionState) {
    if (state.disposed) {
      return;
    }
    if (!sessionState?.unlocked) {
      state.epoch += 1;
      await teardownActive(state, elements, getLibrary);
      return;
    }
    if (state.active || state.activating) {
      return;
    }
    state.activating = true;
    const runEpoch = ++state.epoch;
    try {
      await activateForUnlockedSession(ctx, runEpoch);
    } catch (error) {
      if (runEpoch === state.epoch) {
        if (elements?.panel) {
          elements.panel.hidden = false;
        }
        setText(elements?.status, `No se pudo iniciar la sincronización: ${error?.message || "error inesperado"}`);
      }
    } finally {
      if (runEpoch === state.epoch) {
        state.activating = false;
      }
    }
  }

  const unsubscribeSession = session.subscribe(next => {
    void handleSessionChange(next);
  });

  const runtime = {
    badgeFor: localId => state.active?.orchestrator.badgeFor(localId) || null,
    getSnapshot: () => state.active?.orchestrator.getSnapshot() || null,
    listConflicts: () => listConflictsFromSnapshot(state.active?.orchestrator.getSnapshot() || null),
    syncNow: (opts = {}) => (state.active ? state.active.orchestrator.syncNow(opts) : Promise.resolve(null)),
    async inspectConflict(localId) {
      if (!state.active) {
        throw new Error("La sesión compartida debe estar desbloqueada para revisar conflictos.");
      }
      const { store, remote, library } = state.active;
      return inspectConflict({
        store,
        remote,
        library,
        session,
        validateImage: library.validateImage,
        makeThumb: library.makeThumb,
        localId,
      });
    },
    async resolveConflict(localId, strategy) {
      if (!state.active) {
        throw new Error("La sesión compartida debe estar desbloqueada para resolver conflictos.");
      }
      const { store, remote, library, orchestrator } = state.active;
      return resolveConflict({
        store,
        remote,
        library,
        session,
        validateImage: library.validateImage,
        makeThumb: library.makeThumb,
        stampHashes: library.stampRecordHashes,
        orchestrator,
        localId,
        strategy,
      });
    },
    openConflict: (localId = null) => (state.conflictDialog ? state.conflictDialog.open(localId) : Promise.resolve(null)),
    closeConflict: () => state.conflictDialog?.close?.(),
    async dispose() {
      state.disposed = true;
      state.epoch += 1;
      unsubscribePersistentMutation?.();
      unsubscribeSession();
      await teardownActive(state, elements, getLibrary);
    },
  };

  if (conflictDialogElements) {
    state.conflictDialog = createConflictDialogController({ dialog: conflictDialogElements, runtime });
  }

  if (session.getState()?.unlocked) {
    void handleSessionChange(session.getState());
  }

  return runtime;
}
