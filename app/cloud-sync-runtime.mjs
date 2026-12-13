// CLOUD-03 / CLOUD-05: runtime de sincronización automática para app/index.html.
// Sincroniza al abrir, al guardar/editar, al volver a la pestaña/PWA, al reconectar, por Realtime y respaldo periódico.
import { openSyncStateStore, formatSyncBytes } from "./sync-state-store.mjs";
import { createIncrementalRemote } from "./sync-incremental-remote.mjs";
import { createRealtimeSignalSubscriber } from "./sync-realtime-signal.mjs";
import { createLibrarySyncOrchestrator } from "./sync-library-bridge.mjs";
import { inspectConflict, resolveConflict } from "./sync-conflict-resolver.mjs";

const DEFAULT_AUTO_SYNC_INTERVAL_MS = 45000;
const VISIBILITY_THROTTLE_MS = 5000;

function setText(el, text) {
  if (el) {
    el.textContent = text;
  }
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
    return `${snapshot.counts.error} recuerdo(s) esperando reconexión automática.`;
  }
  if (snapshot.counts?.pending > 0) {
    return `${snapshot.counts.pending} recuerdo(s) pendiente(s) de subir.`;
  }
  if (snapshot.lastSyncAt) {
    return `Al día · última sincronización ${snapshot.lastSyncAt.slice(11, 16)} UTC`;
  }
  return "Sincronización automática activa.";
}

export function formatSyncCounts(counts) {
  const c = counts || {};
  return `Sincronizados: ${c.synced || 0} · Pendientes: ${c.pending || 0} · Conflictos: ${c.conflict || 0} · Errores: ${c.error || 0}`;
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
  if (snapshot.counts?.pending > 0) {
    return { label: `Pendiente (${snapshot.counts.pending})`, dotClass: "online" };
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

async function teardownActive(state, elements, getLibrary) {
  const current = state.active;
  state.active = null;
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
    if (ctx.doc?.visibilityState === "hidden" || ctx.navigator?.onLine === false) {
      return;
    }
    triggerSync();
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

function bindSyncTriggers(ctx, library, runEpoch, getOrchestrator) {
  const triggerSync = (opts = {}) => {
    const orch = getOrchestrator();
    if (ctx.state.epoch === runEpoch && orch) {
      void orch.syncNow(opts);
    }
  };
  const unsubscribeMutation = typeof library.onMutation === "function"
    ? library.onMutation(() => triggerSync())
    : null;
  const cleanupTriggers = bindAutoSyncListeners(ctx, triggerSync);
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
  const triggers = bindSyncTriggers(ctx, library, runEpoch, () => orchestrator);
  const realtime = tryCreateRealtime({
    createRealtime: ctx.createRealtime,
    client,
    archiveId: scope.archiveId,
    onSignal: () => triggers.triggerSync(),
    isAuthorized: () => ctx.session.getState().unlocked,
  });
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
      renderSyncElements(ctx.elements, snap);
      library.rerender?.();
    },
  });
  ctx.state.active = {
    store,
    remote,
    library,
    orchestrator,
    unsubscribeMutation: triggers.unsubscribeMutation,
    cleanupTriggers: triggers.cleanupTriggers,
  };
  if (ctx.elements?.reviewConflicts) {
    ctx.elements.reviewConflicts.onclick = () => void ctx.state.conflictDialog?.open?.();
  }
  renderSyncElements(ctx.elements, orchestrator.getSnapshot());
  orchestrator.start();
  await orchestrator.syncNow();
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
  autoSyncIntervalMs = DEFAULT_AUTO_SYNC_INTERVAL_MS,
  now = () => Date.now(),
} = {}) {
  if (!session || typeof session.subscribe !== "function" || typeof session.getState !== "function") {
    throw new Error("Controlador de sesión requerido para el runtime de sincronización.");
  }

  const state = { epoch: 0, active: null, disposed: false, conflictDialog: null };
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
    autoSyncIntervalMs,
    now,
    state,
  };

  async function handleSessionChange(sessionState) {
    if (state.disposed) {
      return;
    }
    if (!sessionState?.unlocked) {
      state.epoch += 1;
      await teardownActive(state, elements, getLibrary);
      return;
    }
    if (state.active) {
      return;
    }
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
