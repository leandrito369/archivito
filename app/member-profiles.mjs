// CLOUD-07 / PR 1: perfiles de pareja con nombrado cruzado cifrado (AES-256-GCM).
// owner nombra a editor; editor nombra a owner. Ambos ven ambos nombres en el archivo compartido.
import { sealMetadata, openMetadata, toBase64Url, fromBase64Url } from "./shared-crypto.mjs";

export const PROFILE_ROLES = Object.freeze(["owner", "editor"]);
export const PROFILE_FORMAT = "archivito-member-profile-v1";
export const PROFILE_OBJECT_IDS = Object.freeze({
  owner: "00000000-0000-4000-8000-000000000001",
  editor: "00000000-0000-4000-8000-000000000002",
});
export const DEFAULT_PROFILE_NAMES = Object.freeze({
  owner: "Propietario",
  editor: "Pareja",
});
export const MAX_DISPLAY_NAME_LENGTH = 40;
export const PROFILES_CACHE_PREFIX = "archivito-member-profiles-enc-v1:";

const PROFILE_COLUMNS = "archive_id,target_role,updated_by_role,key_id,revision,nonce,ciphertext,updated_at";

export function partnerRoleOf(role) {
  if (role === "owner") {
    return "editor";
  }
  if (role === "editor") {
    return "owner";
  }
  return null;
}

export function sanitizeDisplayName(raw) {
  if (typeof raw !== "string") {
    throw new TypeError("Ingresá un nombre válido.");
  }
  const clean = raw.trim().replaceAll(/\s+/g, " ");
  if (!clean) {
    throw new Error("El nombre no puede quedar vacío.");
  }
  if (clean.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new Error(`El nombre puede tener como máximo ${MAX_DISPLAY_NAME_LENGTH} caracteres.`);
  }
  return clean;
}

export function resolveAuthorName(profilesState, role, fallback = "Sin autoría") {
  if (!PROFILE_ROLES.includes(role)) {
    return fallback;
  }
  const custom = profilesState?.names?.[role];
  if (typeof custom === "string" && custom.trim()) {
    return custom.trim();
  }
  return DEFAULT_PROFILE_NAMES[role];
}

export async function sealProfileRow(
  unlockedKey,
  { archiveId, targetRole, updatedByRole, revision, displayName, updatedAt = new Date().toISOString() } = {},
) {
  if (!PROFILE_ROLES.includes(targetRole) || !PROFILE_ROLES.includes(updatedByRole) || targetRole === updatedByRole) {
    throw new Error("Solo podés definir el nombre del perfil de tu pareja.");
  }
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Revisión de perfil inválida.");
  }
  const cleanName = sanitizeDisplayName(displayName);
  const envelope = await sealMetadata(
    unlockedKey,
    { archiveId, objectId: PROFILE_OBJECT_IDS[targetRole], kind: "metadata", revision },
    { format: PROFILE_FORMAT, targetRole, updatedByRole, displayName: cleanName, updatedAt },
  );
  return {
    archive_id: archiveId,
    target_role: targetRole,
    updated_by_role: updatedByRole,
    key_id: unlockedKey.keyId,
    revision,
    nonce: toBase64Url(envelope.nonce),
    ciphertext: toBase64Url(envelope.ciphertext),
    updated_at: updatedAt,
  };
}

export async function openProfileRow(unlockedKey, expectedArchiveId, row) {
  if (!row || typeof row !== "object") {
    throw new Error("Fila de perfil inválida.");
  }
  const targetRole = row.target_role;
  const updatedByRole = row.updated_by_role;
  const revision = Number(row.revision);
  if (
    row.archive_id !== expectedArchiveId ||
    !PROFILE_ROLES.includes(targetRole) ||
    !PROFILE_ROLES.includes(updatedByRole) ||
    targetRole === updatedByRole ||
    row.key_id !== unlockedKey.keyId ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    throw new Error("Metadatos de perfil incompatibles con el archivo.");
  }
  const envelope = {
    version: 1,
    archiveId: expectedArchiveId,
    objectId: PROFILE_OBJECT_IDS[targetRole],
    kind: "metadata",
    revision,
    keyId: unlockedKey.keyId,
    nonce: fromBase64Url(row.nonce, 12),
    ciphertext: fromBase64Url(row.ciphertext, 4096),
  };
  const payload = await openMetadata(
    unlockedKey,
    { archiveId: expectedArchiveId, objectId: PROFILE_OBJECT_IDS[targetRole], kind: "metadata", revision },
    envelope,
  );
  if (
    payload.format !== PROFILE_FORMAT ||
    payload.targetRole !== targetRole ||
    payload.updatedByRole !== updatedByRole
  ) {
    throw new Error("Contenido de perfil no autenticado.");
  }
  return {
    targetRole,
    updatedByRole,
    displayName: sanitizeDisplayName(payload.displayName),
    revision,
    updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : row.updated_at || null,
  };
}

function setText(el, text) {
  if (el) {
    el.textContent = text;
  }
}

function toggleHidden(el, hidden) {
  if (!el) {
    return;
  }
  if (el.classList?.toggle) {
    el.classList.toggle("hidden", hidden);
  }
  if ("hidden" in el) {
    el.hidden = hidden;
  }
}

function toggleDialog(wrap, visible) {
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

function resolveDefaultStorage(root = globalThis) {
  try {
    return root?.localStorage || null;
  } catch {
    return null;
  }
}

function readCachedRows(storage, archiveId) {
  if (!storage || !archiveId) {
    return [];
  }
  try {
    const raw = storage.getItem(`${PROFILES_CACHE_PREFIX}${archiveId}`);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedRows(storage, archiveId, rows) {
  if (!storage || !archiveId) {
    return;
  }
  try {
    storage.setItem(`${PROFILES_CACHE_PREFIX}${archiveId}`, JSON.stringify(rows));
  } catch {
    // Almacenamiento local restringido o lleno.
  }
}

function mergeEncryptedRow(rows, nextRow) {
  const filtered = rows.filter(item => item?.target_role !== nextRow.target_role);
  return [...filtered, nextRow];
}

async function decryptRowsWithSession(session, archiveId, rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [];
  }
  return session.withUnlocked(async unlockedKey => {
    const settled = await Promise.allSettled(rows.map(row => openProfileRow(unlockedKey, archiveId, row)));
    return settled.filter(item => item.status === "fulfilled").map(item => item.value);
  });
}

function applyDecodedProfiles(prev, decoded) {
  const names = { ...prev.names };
  const revisions = { ...prev.revisions };
  for (const item of decoded) {
    if (item.revision >= (revisions[item.targetRole] || 0)) {
      names[item.targetRole] = item.displayName;
      revisions[item.targetRole] = item.revision;
    }
  }
  return { names, revisions };
}

function renderProfilesUi(elements, snapshot, dialogOpen) {
  if (!elements) {
    return;
  }
  const active = Boolean(snapshot.unlocked && snapshot.myRole && snapshot.partnerRole);
  toggleHidden(elements.trigger, !active);
  toggleHidden(elements.cloudButton, !active);
  const showBanner = Boolean(active && snapshot.needsPartnerName && !snapshot.dismissedPrompt && !dialogOpen);
  toggleHidden(elements.banner, !showBanner);

  const partnerName = snapshot.partnerRole ? snapshot.names[snapshot.partnerRole] : null;
  const selfName = snapshot.myRole ? snapshot.names[snapshot.myRole] : null;
  if (elements.selfName) {
    setText(
      elements.selfName,
      selfName || "Tu pareja todavía no eligió cómo llamarte.",
    );
  }
  if (elements.partnerCurrent) {
    setText(
      elements.partnerCurrent,
      partnerName ? `Nombre actual: ${partnerName}` : "Todavía sin nombre asignado.",
    );
  }
  if (elements.saveBtn) {
    elements.saveBtn.disabled = !active || snapshot.saving;
  }
  if (elements.partnerInput) {
    elements.partnerInput.disabled = !active || snapshot.saving;
  }
}

function subscribeProfilesRealtime(client, archiveId, onChange) {
  if (!client || typeof client.channel !== "function" || typeof client.removeChannel !== "function") {
    return null;
  }
  try {
    const channel = client
      .channel(`archivito-profiles-${archiveId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "archive_member_profiles", filter: `archive_id=eq.${archiveId}` },
        () => onChange(),
      )
      .subscribe();
    return () => {
      try {
        void client.removeChannel(channel);
      } catch {
        // Canal ya cerrado.
      }
    };
  } catch {
    return null;
  }
}

function notifyProfileListeners(listeners, snapshot) {
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Un observador defectuoso nunca detiene el controlador.
    }
  }
}

async function loadProfilesFromRemote(ctx, runEpoch, archiveId) {
  const client = ctx.session.getClient?.();
  if (!client || typeof client.from !== "function") {
    return;
  }
  const { data, error } = await client
    .from("archive_member_profiles")
    .select(PROFILE_COLUMNS)
    .eq("archive_id", archiveId);
  if (runEpoch !== ctx.state.epoch) {
    return;
  }
  if (error) {
    ctx.setSnapshot({ remoteAvailable: false, lastError: "Los perfiles compartidos todavía no están habilitados en Supabase." });
    return;
  }
  const rows = Array.isArray(data) ? data : [];
  ctx.state.cachedRows = rows;
  writeCachedRows(ctx.storage, archiveId, rows);
  const decoded = await decryptRowsWithSession(ctx.session, archiveId, rows);
  if (runEpoch !== ctx.state.epoch) {
    return;
  }
  const { names, revisions } = applyDecodedProfiles(ctx.getSnapshot(), decoded);
  ctx.setSnapshot({ names, revisions, remoteAvailable: true, lastError: null });
}

async function savePartnerProfileName(ctx, rawName) {
  const snap = ctx.getSnapshot();
  if (!snap.unlocked || !snap.archiveId || !snap.myRole || !snap.partnerRole) {
    throw new Error("Iniciá sesión en el archivo compartido para guardar el nombre de tu pareja.");
  }
  const cleanName = sanitizeDisplayName(rawName);
  const client = ctx.session.getClient?.();
  if (!client || typeof client.from !== "function") {
    throw new Error("Cliente compartido no disponible.");
  }
  ctx.setSnapshot({ saving: true, lastError: null });
  setText(ctx.elements?.status, "Cifrando y guardando nombre…");
  try {
    const nextRevision = (snap.revisions[snap.partnerRole] || 0) + 1;
    const updatedAt = new Date(ctx.now()).toISOString();
    const row = await ctx.session.withUnlocked(key =>
      sealProfileRow(key, {
        archiveId: snap.archiveId,
        targetRole: snap.partnerRole,
        updatedByRole: snap.myRole,
        revision: nextRevision,
        displayName: cleanName,
        updatedAt,
      }),
    );
    const { error } = await client
      .from("archive_member_profiles")
      .upsert(row, { onConflict: "archive_id,target_role" });
    if (error) {
      throw new Error("No se pudo guardar en Supabase. Verificá tu conexión o la migración de perfiles.");
    }
    ctx.state.cachedRows = mergeEncryptedRow(ctx.state.cachedRows, row);
    writeCachedRows(ctx.storage, snap.archiveId, ctx.state.cachedRows);
    const names = { ...ctx.getSnapshot().names, [snap.partnerRole]: cleanName };
    const revisions = { ...ctx.getSnapshot().revisions, [snap.partnerRole]: nextRevision };
    ctx.setSnapshot({ names, revisions, saving: false, remoteAvailable: true, lastError: null });
    setText(ctx.elements?.status, `Nombre guardado: «${cleanName}». Ambos verán este nombre en todo el archivo.`);
    return cleanName;
  } catch (error) {
    const message = error?.message || "No se pudo guardar el nombre.";
    ctx.setSnapshot({ saving: false, lastError: message });
    setText(ctx.elements?.status, message);
    throw error;
  }
}

function wireProfilesElements(ctx, actions) {
  const el = ctx.elements;
  if (!el) {
    return;
  }
  if (el.trigger) el.trigger.onclick = actions.open;
  if (el.cloudButton) el.cloudButton.onclick = actions.open;
  if (el.bannerCta) el.bannerCta.onclick = actions.open;
  if (el.bannerDismiss) {
    el.bannerDismiss.onclick = () => {
      ctx.setSnapshot({ dismissedPrompt: true });
    };
  }
  if (el.closeBtn) el.closeBtn.onclick = actions.close;
  if (el.cancelBtn) el.cancelBtn.onclick = actions.close;
  if (el.wrap?.addEventListener) {
    el.wrap.addEventListener("click", event => {
      if (event.target === el.wrap) {
        actions.close();
      }
    });
  }
  if (el.form?.addEventListener) {
    el.form.addEventListener("submit", event => {
      event.preventDefault();
      void actions.savePartnerName(el.partnerInput?.value || "").catch(() => {});
    });
  }
}

function createEmptySnapshot() {
  return {
    unlocked: false,
    archiveId: null,
    myRole: null,
    partnerRole: null,
    names: { owner: null, editor: null },
    revisions: { owner: 0, editor: 0 },
    needsPartnerName: false,
    dismissedPrompt: false,
    saving: false,
    remoteAvailable: true,
    lastError: null,
  };
}

function stopProfilesRealtime(state) {
  state.cleanupRealtime?.();
  state.cleanupRealtime = null;
}

async function hydrateCachedProfiles(ctx, runEpoch, archiveId) {
  const cached = readCachedRows(ctx.storage, archiveId);
  ctx.state.cachedRows = cached;
  try {
    const decoded = await decryptRowsWithSession(ctx.session, archiveId, cached);
    if (runEpoch === ctx.state.epoch && decoded.length > 0) {
      ctx.setSnapshot(applyDecodedProfiles(ctx.getSnapshot(), decoded));
    }
  } catch {
    // Caché antigua o clave rotada; la lectura remota la reemplazará.
  }
}

async function syncProfilesForSession(ctx, sessionState) {
  if (ctx.state.disposed) {
    return;
  }
  const myRole = PROFILE_ROLES.includes(sessionState?.role) ? sessionState.role : null;
  const partnerRole = partnerRoleOf(myRole);
  if (!sessionState?.unlocked || !sessionState.archiveId || !myRole) {
    ctx.state.epoch += 1;
    stopProfilesRealtime(ctx.state);
    ctx.state.cachedRows = [];
    ctx.state.dialogOpen = false;
    toggleDialog(ctx.elements.wrap, false);
    ctx.setSnapshot(createEmptySnapshot());
    return;
  }
  const current = ctx.state.snapshot;
  if (current.unlocked && current.archiveId === sessionState.archiveId && current.myRole === myRole) {
    return;
  }
  const runEpoch = ++ctx.state.epoch;
  stopProfilesRealtime(ctx.state);
  ctx.setSnapshot({
    ...createEmptySnapshot(),
    unlocked: true,
    archiveId: sessionState.archiveId,
    myRole,
    partnerRole,
  });
  await hydrateCachedProfiles(ctx, runEpoch, sessionState.archiveId);
  ctx.state.cleanupRealtime = subscribeProfilesRealtime(ctx.session.getClient?.(), sessionState.archiveId, () => {
    if (runEpoch === ctx.state.epoch) {
      void loadProfilesFromRemote(ctx, runEpoch, sessionState.archiveId);
    }
  });
  await loadProfilesFromRemote(ctx, runEpoch, sessionState.archiveId);
}

function openProfilesDialog(ctx) {
  const snap = ctx.getSnapshot();
  if (!snap.unlocked || !snap.partnerRole) {
    return;
  }
  ctx.state.dialogOpen = true;
  if (ctx.elements.partnerInput) {
    ctx.elements.partnerInput.value = snap.names[snap.partnerRole] || "";
  }
  setText(
    ctx.elements.status,
    snap.lastError || "Elegí cómo querés llamar a tu pareja. Tu pareja, desde su cuenta, elige el nombre con el que apareces vos.",
  );
  toggleDialog(ctx.elements.wrap, true);
  renderProfilesUi(ctx.elements, ctx.state.snapshot, true);
  ctx.elements.partnerInput?.focus?.();
}

export function createMemberProfilesController({
  session,
  elements = {},
  getLibrary = () => globalThis.ArchivitoLocalLibrary || null,
  storage = resolveDefaultStorage(),
  now = () => Date.now(),
} = {}) {
  if (!session || typeof session.subscribe !== "function" || typeof session.getState !== "function") {
    throw new Error("Controlador de sesión requerido para los perfiles.");
  }

  const listeners = new Set();
  const state = {
    epoch: 0,
    disposed: false,
    dialogOpen: false,
    cleanupRealtime: null,
    cachedRows: [],
    snapshot: createEmptySnapshot(),
  };

  const getSnapshot = () => ({
    ...state.snapshot,
    names: { ...state.snapshot.names },
    revisions: { ...state.snapshot.revisions },
  });

  const setSnapshot = patch => {
    const merged = { ...state.snapshot, ...patch };
    merged.needsPartnerName = Boolean(merged.unlocked && merged.partnerRole && !merged.names[merged.partnerRole]);
    state.snapshot = merged;
    renderProfilesUi(elements, merged, state.dialogOpen);
    notifyProfileListeners(listeners, getSnapshot());
    getLibrary?.()?.rerender?.();
  };

  const ctx = { session, elements, storage, now, state, getSnapshot, setSnapshot };
  const close = () => {
    state.dialogOpen = false;
    toggleDialog(elements.wrap, false);
    renderProfilesUi(elements, state.snapshot, false);
  };
  const actions = {
    open: () => openProfilesDialog(ctx),
    close,
    savePartnerName: rawName => savePartnerProfileName(ctx, rawName),
  };
  wireProfilesElements(ctx, actions);

  const unsubscribeSession = session.subscribe(next => void syncProfilesForSession(ctx, next));
  if (session.getState()?.unlocked) {
    void syncProfilesForSession(ctx, session.getState());
  } else {
    renderProfilesUi(elements, state.snapshot, false);
  }

  return {
    getState: getSnapshot,
    nameForRole: (role, fallback = "Sin autoría") => resolveAuthorName(state.snapshot, role, fallback),
    async refresh() {
      const snap = getSnapshot();
      if (snap.unlocked && snap.archiveId) {
        await loadProfilesFromRemote(ctx, state.epoch, snap.archiveId);
      }
      return getSnapshot();
    },
    savePartnerName: actions.savePartnerName,
    open: actions.open,
    close,
    subscribe(fn) {
      if (typeof fn !== "function") {
        throw new TypeError("Suscriptor de perfiles inválido.");
      }
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      state.disposed = true;
      state.epoch += 1;
      stopProfilesRealtime(state);
      unsubscribeSession();
      close();
    },
  };
}
