// CLOUD-02 / Fase 2 · PR 1: controlador puro de sesión Google OAuth y clave 256 bits en memoria
// para el panel compartido integrado en app/index.html. Sin importaciones de paquetes externos.
import { inspectKeyAccess, createSessionKeyGate } from "./session-key.mjs";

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
    return "Sólo en este dispositivo";
  }
  if (snapshot.state === "authorized") {
    return snapshot.unlocked
      ? "Archivo compartido desbloqueado"
      : "Conectado · Clave bloqueada";
  }
  if (snapshot.state === "denied") {
    return "Acceso denegado";
  }
  if (snapshot.state === "error") {
    return "Sin conexión";
  }
  return "Sin sesión";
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

function statusCopy(result) {
  if (result.state === "authorized") {
    const roleLabel = result.role === "owner" ? "propietario" : "editor";
    return `Acceso autorizado (${roleLabel}). Desbloqueá la clave en memoria para preparar la sincronización cifrada.`;
  }
  if (result.state === "denied") {
    return "Cuenta autenticada, sin autorización para este archivo. El propietario debe habilitar tu UID.";
  }
  return "Iniciá sesión con tu cuenta Google autorizada para comprobar el acceso al archivo compartido.";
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
  elements.dot?.classList?.toggle("unlocked", snapshot.unlocked);
  elements.dot?.classList?.toggle("online", snapshot.state === "authorized" && !snapshot.unlocked);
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
  emitState({ state: "local", role: null, archiveId: null, fingerprint: null, unlocked: false });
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
    "Clave verificada y desbloqueada en memoria RAM (no se persiste en disco).",
  );
  ctx.emitState({ unlocked: true });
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

async function refreshSession(ctx) {
  if (!ctx.gate) {
    return ctx.getState();
  }
  const token = ++ctx.seq;
  ctx.clearKeyPanel();
  setKeyButtonsDisabled(ctx.elements, false);
  setText(ctx.elements.status, "Verificando sesión y permisos…");
  try {
    const result = await ctx.gate.refresh();
    if (token !== ctx.seq) {
      return ctx.getState();
    }
    renderAuthControls(ctx.elements, result.state);
    setText(ctx.elements.status, statusCopy(result));
    if (result.state === "authorized") {
      renderKeyPanel(ctx.elements, result);
      ctx.emitState({
        state: "authorized",
        role: result.role,
        archiveId: result.archiveId,
        fingerprint: result.fingerprint,
        unlocked: false,
      });
    } else {
      ctx.emitState({
        state: result.state,
        role: null,
        archiveId: null,
        fingerprint: null,
        unlocked: false,
      });
    }
  } catch {
    if (token === ctx.seq) {
      renderAuthControls(ctx.elements, "error");
      setText(ctx.elements.status, "No se pudo verificar el acceso. La biblioteca local sigue funcionando sin conexión.");
      ctx.emitState({ state: "error", role: null, archiveId: null, fingerprint: null, unlocked: false });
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
    setText(ctx.elements.status, "No se pudo iniciar Google OAuth. Revisá la configuración y tu conexión.");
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
    ctx.emitState({ state: "error", role: null, archiveId: null, fingerprint: null, unlocked: false });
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

function notifyListeners(listeners, state) {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch {
      // Un error en un suscriptor externo nunca debe romper la sesión.
    }
  }
}

export function createCloudSessionController({
  url = "",
  key = "",
  createClient,
  elements,
  location = globalThis.location,
  addEventListener = globalThis.addEventListener?.bind(globalThis),
  root = globalThis,
} = {}) {
  if (!elements || typeof elements !== "object") {
    throw new Error("Elementos DOM requeridos para el panel compartido.");
  }
  const listeners = new Set();
  const configured = Boolean(url && key && typeof createClient === "function");
  let snapshot = {
    configured,
    state: configured ? "signed-out" : "local",
    role: null,
    archiveId: null,
    fingerprint: null,
    unlocked: false,
  };

  const ctx = {
    client: null,
    gate: null,
    seq: 0,
    keyEpoch: 0,
    elements,
    location,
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
      if (typeof addEventListener === "function") {
        addEventListener("pagehide", () => {
          ctx.seq += 1;
          ctx.clearKeyPanel();
          ctx.emitState({ unlocked: false });
        });
      }
      ctx.client.auth.onAuthStateChange(() => {
        ctx.seq += 1;
        ctx.clearKeyPanel();
        ctx.emitState({ unlocked: false });
        setTimeout(() => void refreshSession(ctx), 0);
      });
      return await refreshSession(ctx);
    } catch {
      renderAuthControls(elements, "error");
      setText(elements.status, "No se pudo iniciar el módulo de archivo compartido. Tu biblioteca local sigue operativa.");
      ctx.emitState({ state: "error", role: null, archiveId: null, fingerprint: null, unlocked: false });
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
