// CLOUD-02 / CLOUD-05 (ADR-0004): controlador puro de sesión Google OAuth y desbloqueo automático
// (custodia opcional vía RPC) con fallback manual para app/index.html.
import { inspectKeyAccess, fetchManagedKey, createSessionKeyGate } from "./session-key.mjs";

export const AUTH_STORAGE_KEY = "archivito-auth-v1";

export function resolveAuthStorage(root = globalThis) {
  try {
    if (root?.localStorage) {
      return root.localStorage;
    }
  } catch {
    // Algunos contextos privados restringen localStorage; caer a sessionStorage.
  }
  try {
    if (root?.sessionStorage) {
      return root.sessionStorage;
    }
  } catch {
    // Sin almacenamiento web disponible.
  }
  return undefined;
}

export function cloudBadgeText(snapshot) {
  if (!snapshot?.configured) {
    return "Solo local";
  }
  if (snapshot.state === "authorized") {
    return snapshot.unlocked ? "Sincronizado" : "Desbloquear";
  }
  if (snapshot.state === "denied") {
    return "Sin acceso";
  }
  if (snapshot.state === "error") {
    return "Sin conexión";
  }
  return "Entrar con Google";
}

function keyStatusCopy(access) {
  if (access.fingerprint !== null) {
    return "Clave registrada. Introducí el código privado de 256 bits para desbloquear en memoria.";
  }
  if (access.role === "owner") {
    return "Clave sin registrar. Generá un código privado de 256 bits y registrá solo su huella.";
  }
  return "Clave sin registrar. El propietario debe completar la configuración inicial.";
}

function statusCopy(result, autoUnlocked = false) {
  if (result.state === "authorized") {
    const roleLabel = result.role === "owner" ? "propietario" : "editor";
    return autoUnlocked
      ? `Conectado con Google (${roleLabel}). La sincronización automática está activa.`
      : `Conectado con Google (${roleLabel}). Desbloqueá la clave para activar la sincronización.`;
  }
  if (result.state === "denied") {
    return "Esta cuenta Google no tiene permiso para este archivo.";
  }
  return "Iniciá sesión con tu cuenta Google autorizada para sincronizar tus recuerdos.";
}

function setText(el, text) {
  if (el) {
    el.textContent = text;
  }
}

function resetKeyInputs(elements) {
  if (elements.keyCode) {
    elements.keyCode.value = "";
    elements.keyCode.type = "password";
  }
  if (elements.keyShow) {
    elements.keyShow.checked = false;
  }
}

function setKeyButtonsDisabled(elements, disabled) {
  if (elements.keyGenerate) {
    elements.keyGenerate.disabled = disabled;
  }
  if (elements.keyUnlock) {
    elements.keyUnlock.disabled = disabled;
  }
}

function updateCloudBadge(elements, snapshot) {
  setText(elements.triggerLabel, cloudBadgeText(snapshot));
  elements.dot?.classList?.toggle("unlocked", Boolean(snapshot.unlocked));
  elements.dot?.classList?.toggle("online", snapshot.state === "authorized" && !snapshot.unlocked);
  elements.dot?.classList?.toggle("conflict", snapshot.state === "denied");
}

function renderAuthControls(elements, state) {
  const isSignedOut = state === "signed-out";
  if (elements.login) {
    elements.login.hidden = !isSignedOut;
    elements.login.disabled = !isSignedOut;
  }
  if (elements.logout) {
    elements.logout.hidden = isSignedOut;
    elements.logout.disabled = false;
  }
  if (elements.retry) {
    elements.retry.hidden = state !== "error" && state !== "denied";
    elements.retry.disabled = false;
  }
}

function renderKeyPanel(elements, access) {
  if (elements.keyPanel) {
    elements.keyPanel.hidden = false;
  }
  if (elements.keyGenerate) {
    elements.keyGenerate.hidden = access.role !== "owner" || access.fingerprint !== null;
  }
  if (elements.keyUnlock) {
    elements.keyUnlock.hidden = access.fingerprint === null;
  }
  if (elements.keyCode) {
    elements.keyCode.disabled = access.fingerprint === null && access.role !== "owner";
  }
  setText(elements.keyStatus, keyStatusCopy(access));
  setText(elements.keyFingerprint, access.fingerprint ? `Huella registrada: ${access.fingerprint}` : "");
}

function applyUnconfiguredUi(elements, emitState) {
  if (elements.login) {
    elements.login.hidden = true;
    elements.login.disabled = true;
  }
  if (elements.logout) {
    elements.logout.hidden = true;
  }
  if (elements.retry) {
    elements.retry.hidden = true;
  }
  setText(elements.status, "Modo solo local: este entorno no tiene configuración pública de Supabase.");
  emitState({ state: "local", role: null, archiveId: null, fingerprint: null, unlocked: false, keyMode: null });
}

async function generateCandidateKey(ctx, epoch) {
  const value = await ctx.gate.candidate();
  if (epoch !== ctx.keyEpoch) {
    return;
  }
  if (ctx.elements.keyCode) {
    ctx.elements.keyCode.value = value.code;
  }
  setText(ctx.elements.keyFingerprint, `Huella candidata (64 caracteres): ${value.fingerprint}`);
  setText(
    ctx.elements.keyStatus,
    "Guardá este código fuera de Archivito. Solo la huella puede registrarse en Supabase.",
  );
}

async function unlockPrivateKey(ctx, epoch) {
  const rawCode = ctx.elements.keyCode ? ctx.elements.keyCode.value.trim() : "";
  resetKeyInputs(ctx.elements);
  await ctx.gate.unlock(rawCode);
  if (epoch !== ctx.keyEpoch) {
    return;
  }
  setText(
    ctx.elements.keyStatus,
    "Clave verificada y desbloqueada en memoria RAM.",
  );
  ctx.emitState({ unlocked: true, keyMode: "manual" });
}

async function runKeyAction(ctx, action) {
  if (!ctx.gate) {
    return;
  }
  const epoch = ++ctx.keyEpoch;
  setKeyButtonsDisabled(ctx.elements, true);
  try {
    if (action === "generate") {
      await generateCandidateKey(ctx, epoch);
    } else {
      await unlockPrivateKey(ctx, epoch);
    }
  } catch {
    if (epoch === ctx.keyEpoch) {
      resetKeyInputs(ctx.elements);
      setText(
        ctx.elements.keyStatus,
        "Operación rechazada. Revisá el código privado o comprobá nuevamente el acceso.",
      );
      ctx.emitState({ unlocked: false });
    }
  } finally {
    if (epoch === ctx.keyEpoch) {
      setKeyButtonsDisabled(ctx.elements, false);
    }
  }
}

async function tryAutoUnlockManagedKey(ctx, token, result) {
  if (!result.fingerprint || typeof ctx.fetchManagedKey !== "function") {
    return false;
  }
  const managedCode = await ctx.fetchManagedKey(ctx.client, result.archiveId);
  if (!managedCode || token !== ctx.seq) {
    return false;
  }
  try {
    await ctx.gate.unlock(managedCode);
    return token === ctx.seq;
  } catch {
    return false;
  }
}

async function applyAuthorizedState(ctx, token, result) {
  const autoUnlocked = await tryAutoUnlockManagedKey(ctx, token, result);
  if (token !== ctx.seq) {
    return;
  }
  setText(ctx.elements.status, statusCopy(result, autoUnlocked));
  if (autoUnlocked) {
    if (ctx.elements.keyPanel) {
      ctx.elements.keyPanel.hidden = true;
    }
    ctx.emitState({
      state: "authorized",
      userId: result.userId ?? null,
      role: result.role,
      archiveId: result.archiveId,
      fingerprint: result.fingerprint,
      unlocked: true,
      keyMode: "managed",
    });
    return;
  }
  renderKeyPanel(ctx.elements, result);
  ctx.emitState({
    state: "authorized",
    userId: result.userId ?? null,
    role: result.role,
    archiveId: result.archiveId,
    fingerprint: result.fingerprint,
    unlocked: false,
    keyMode: "manual",
  });
}

async function refreshSession(ctx) {
  if (!ctx.gate) {
    return ctx.getState();
  }
  const token = ++ctx.seq;
  ctx.clearKeyPanel();
  setKeyButtonsDisabled(ctx.elements, false);
  setText(ctx.elements.status, "Verificando cuenta Google…");
  try {
    const result = await ctx.gate.refresh();
    if (token !== ctx.seq) {
      return ctx.getState();
    }
    renderAuthControls(ctx.elements, result.state);
    if (result.state === "authorized") {
      await applyAuthorizedState(ctx, token, result);
    } else {
      setText(ctx.elements.status, statusCopy(result, false));
      ctx.emitState({
        state: result.state,
        userId: null,
        role: null,
        archiveId: null,
        fingerprint: null,
        unlocked: false,
        keyMode: null,
      });
    }
  } catch {
    if (token === ctx.seq) {
      renderAuthControls(ctx.elements, "error");
      setText(ctx.elements.status, "Sin conexión. Tu biblioteca local sigue funcionando normalmente.");
      ctx.emitState({ state: "error", userId: null, role: null, archiveId: null, fingerprint: null, unlocked: false, keyMode: null });
    }
  }
  return ctx.getState();
}

async function startOAuthLogin(ctx) {
  if (!ctx.client || !ctx.elements.login) {
    return;
  }
  ctx.elements.login.disabled = true;
  try {
    const redirectTo = new URL("./", ctx.location.href).href;
    const { error } = await ctx.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, queryParams: { prompt: "select_account" } },
    });
    if (error) {
      throw error;
    }
  } catch {
    ctx.elements.login.disabled = false;
    setText(ctx.elements.status, "No se pudo iniciar Google OAuth. Revisá tu conexión.");
  }
}

async function runLogout(ctx) {
  if (!ctx.client || !ctx.elements.logout) {
    return;
  }
  ctx.seq += 1;
  ctx.clearKeyPanel();
  ctx.elements.logout.disabled = true;
  try {
    const { error } = await ctx.client.auth.signOut({ scope: "local" });
    if (error) {
      throw error;
    }
    await refreshSession(ctx);
  } catch {
    renderAuthControls(ctx.elements, "error");
    setText(ctx.elements.status, "No se pudo cerrar la sesión. Reintentá.");
    ctx.emitState({ state: "error", role: null, archiveId: null, fingerprint: null, unlocked: false, keyMode: null });
  }
}

function wireKeyControls(ctx) {
  const { elements } = ctx;
  if (elements.keyShow) {
    elements.keyShow.onchange = () => {
      if (elements.keyCode) {
        elements.keyCode.type = elements.keyShow.checked ? "text" : "password";
      }
    };
  }
  if (elements.keyGenerate) {
    elements.keyGenerate.onclick = () => runKeyAction(ctx, "generate");
  }
  if (elements.keyUnlock) {
    elements.keyUnlock.onclick = () => runKeyAction(ctx, "unlock");
  }
  if (elements.keyLock) {
    elements.keyLock.onclick = ctx.lock;
  }
}

function wireAuthControls(ctx) {
  const { elements } = ctx;
  if (elements.login) {
    elements.login.onclick = () => startOAuthLogin(ctx);
  }
  if (elements.logout) {
    elements.logout.onclick = () => runLogout(ctx);
  }
  if (elements.retry) {
    elements.retry.onclick = () => refreshSession(ctx);
  }
}

function wireLifecycleRecovery(ctx, addEventListener, doc) {
  const recoverManagedIfNeeded = () => {
    const current = ctx.getState();
    if (current.state === "authorized" && !current.unlocked && current.keyMode === "managed") {
      void refreshSession(ctx);
    }
  };
  if (typeof addEventListener === "function") {
    addEventListener("pagehide", () => {
      ctx.seq += 1;
      ctx.clearKeyPanel();
      ctx.emitState({ unlocked: false });
    });
    addEventListener("pageshow", recoverManagedIfNeeded);
  }
  if (typeof doc?.addEventListener === "function") {
    doc.addEventListener("visibilitychange", () => {
      if (doc.visibilityState === "visible") {
        recoverManagedIfNeeded();
      }
    });
  }
}

function notifyListeners(listeners, state) {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch {
      // Un error en un suscriptor externo nunca debe romper la sesión.
    }
  }
}

async function exchangeOAuthCode(ctx, code, cleanUrl) {
  ctx.history?.replaceState?.(null, "", cleanUrl);
  if (typeof ctx.client.auth.exchangeCodeForSession !== "function") {
    return "exchanged";
  }
  const { error } = await ctx.client.auth.exchangeCodeForSession(code);
  if (error) {
    renderAuthControls(ctx.elements, "signed-out");
    setText(ctx.elements.status, "No se pudo completar Google OAuth. Volvé a iniciar sesión.");
    ctx.emitState({ state: "signed-out", role: null, archiveId: null, fingerprint: null, unlocked: false, keyMode: null });
    return "failed";
  }
  return "exchanged";
}

async function handleOAuthCallback(ctx) {
  const search = ctx.location?.search;
  if (!search) {
    return null;
  }
  const query = new URLSearchParams(search);
  const cleanUrl = ctx.location?.pathname || "./";
  if (query.has("code")) {
    return exchangeOAuthCode(ctx, query.get("code"), cleanUrl);
  }
  if (query.has("error") || query.has("error_description")) {
    ctx.history?.replaceState?.(null, "", cleanUrl);
    renderAuthControls(ctx.elements, "signed-out");
    setText(ctx.elements.status, "Google no completó el inicio de sesión. Volvé a intentarlo.");
    ctx.emitState({ state: "signed-out", role: null, archiveId: null, fingerprint: null, unlocked: false, keyMode: null });
    return "failed";
  }
  return null;
}

function shouldKeepActiveSession(snapshot, event, session) {
  if (event === "INITIAL_SESSION") {
    return true;
  }
  if (snapshot.state !== "authorized" || !snapshot.unlocked) {
    return false;
  }
  if (event === "TOKEN_REFRESHED") {
    return true;
  }
  if (event !== "SIGNED_IN") {
    return false;
  }
  const nextUid = session?.user?.id ?? null;
  return nextUid === null || nextUid === snapshot.userId;
}

export function createCloudSessionController({
  url = "",
  key = "",
  createClient,
  elements,
  location = globalThis.location,
  history = globalThis.history,
  addEventListener = globalThis.addEventListener?.bind(globalThis),
  doc = globalThis.document,
  root = globalThis,
  fetchManagedKeyFn = fetchManagedKey,
} = {}) {
  if (!elements || typeof elements !== "object") {
    throw new Error("Elementos DOM requeridos para el panel compartido.");
  }
  const listeners = new Set();
  const configured = Boolean(url && key && typeof createClient === "function");
  let snapshot = {
    configured,
    state: configured ? "signed-out" : "local",
    userId: null,
    role: null,
    archiveId: null,
    fingerprint: null,
    unlocked: false,
    keyMode: null,
  };

  const ctx = {
    client: null,
    gate: null,
    seq: 0,
    keyEpoch: 0,
    elements,
    location,
    history,
    fetchManagedKey: fetchManagedKeyFn,
    getState: () => ({ ...snapshot }),
    emitState(patch) {
      snapshot = { ...snapshot, ...patch };
      updateCloudBadge(elements, snapshot);
      notifyListeners(listeners, { ...snapshot });
    },
    clearKeyPanel() {
      ctx.keyEpoch += 1;
      ctx.gate?.clear();
      if (elements.keyPanel) {
        elements.keyPanel.hidden = true;
      }
      resetKeyInputs(elements);
      setText(elements.keyFingerprint, "");
      setText(elements.keyStatus, "");
    },
    lock() {
      ctx.keyEpoch += 1;
      ctx.gate?.lock();
      resetKeyInputs(elements);
      setKeyButtonsDisabled(elements, false);
      if (snapshot.state === "authorized") {
        setText(elements.keyStatus, "Clave bloqueada y limpiada de la memoria.");
      }
      ctx.emitState({ unlocked: false });
    },
  };

  async function init() {
    wireKeyControls(ctx);
    if (!configured) {
      ctx.clearKeyPanel();
      applyUnconfiguredUi(elements, ctx.emitState);
      return ctx.getState();
    }
    try {
      ctx.client = createClient(url, key, {
        auth: {
          flowType: "pkce",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: AUTH_STORAGE_KEY,
          storage: resolveAuthStorage(root),
        },
      });
      ctx.gate = createSessionKeyGate(() => inspectKeyAccess(ctx.client));
      wireAuthControls(ctx);
      wireLifecycleRecovery(ctx, addEventListener, doc);
      const callbackOutcome = await handleOAuthCallback(ctx);
      ctx.client.auth.onAuthStateChange((event, session) => {
        if (shouldKeepActiveSession(snapshot, event, session)) {
          return;
        }
        ctx.seq += 1;
        ctx.clearKeyPanel();
        ctx.emitState({ unlocked: false });
        setTimeout(() => void refreshSession(ctx), 0);
      });
      if (callbackOutcome === "failed") {
        return ctx.getState();
      }
      return await refreshSession(ctx);
    } catch {
      renderAuthControls(elements, "error");
      setText(elements.status, "No se pudo iniciar la cuenta compartida. Tu biblioteca local sigue operativa.");
      ctx.emitState({ state: "error", userId: null, role: null, archiveId: null, fingerprint: null, unlocked: false, keyMode: null });
      return ctx.getState();
    }
  }

  return {
    init,
    refresh: () => refreshSession(ctx),
    lock: ctx.lock,
    getState: ctx.getState,
    getClient: () => ctx.client,
    subscribe(fn) {
      if (typeof fn !== "function") {
        throw new TypeError("Suscriptor inválido.");
      }
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    withUnlocked(work) {
      if (!ctx.gate) {
        return Promise.reject(new Error("Sesión compartida no inicializada."));
      }
      return ctx.gate.withUnlocked(work);
    },
  };
}
