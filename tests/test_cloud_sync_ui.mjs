import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";
import {
  AUTH_STORAGE_KEY,
  resolveAuthStorage,
  cloudBadgeText,
  createCloudSessionController,
} from "../app/cloud-sync-ui.mjs";

const waitTick = () => new Promise(resolve => setTimeout(resolve, 25));

function makeClassList() {
  const classes = new Set();
  return {
    classes,
    toggle(name, force) {
      if (force) {
        classes.add(name);
      } else {
        classes.delete(name);
      }
    },
  };
}

function makeElements() {
  const keys = [
    "triggerLabel", "dot", "status", "login", "logout", "retry",
    "keyPanel", "keyStatus", "keyCode", "keyShow",
    "keyGenerate", "keyUnlock", "keyLock", "keyFingerprint",
  ];
  const elements = {};
  for (const k of keys) {
    elements[k] = {
      textContent: "",
      value: "",
      type: k === "keyCode" ? "password" : "text",
      hidden: false,
      disabled: false,
      checked: false,
      classList: makeClassList(),
      onclick: null,
      onchange: null,
    };
  }
  return elements;
}

function makeFakeSupabase(state) {
  let authListener = null;
  let lastOptions = null;
  const client = {
    auth: {
      async getSession() {
        return { data: { session: state.session ? { user: { id: state.session.userId } } : null }, error: null };
      },
      async getUser() {
        if (state.throwRefresh) {
          throw new Error("network down");
        }
        return { data: { user: state.session ? { id: state.session.userId } : null }, error: null };
      },
      async signInWithOAuth() {
        return { error: state.oauthErr ? new Error("oauth fail") : null };
      },
      async signOut() {
        if (state.signOutErr) {
          return { error: new Error("signout fail") };
        }
        state.session = null;
        return { error: null };
      },
      onAuthStateChange(fn) {
        authListener = fn;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from(table) {
      return {
        select() {
          return {
            eq() {
              if (table === "archive_members") {
                return Promise.resolve({ data: state.members ?? [], error: null });
              }
              return {
                maybeSingle: async () => ({
                  data: state.archive ? { id: state.archive.id, key_fingerprint: state.archive.fingerprint } : null,
                  error: null,
                }),
              };
            },
          };
        },
      };
    },
  };
  return {
    createClient(_u, _k, opts) {
      if (state.throwInit) {
        throw new Error("init failed");
      }
      lastOptions = opts;
      return client;
    },
    getLastOptions: () => lastOptions,
    triggerAuthChange: () => authListener?.(),
  };
}

test("CLOUD-02 (Fase 2 · PR 1): resolveAuthStorage prefiere localStorage con fallback seguro y cloudBadgeText cubre todos los estados", () => {
  const fakeLocal = { kind: "local" };
  const fakeSession = { kind: "session" };
  assert.equal(resolveAuthStorage({ localStorage: fakeLocal, sessionStorage: fakeSession }), fakeLocal);
  assert.equal(resolveAuthStorage({ sessionStorage: fakeSession }), fakeSession);
  assert.equal(resolveAuthStorage({
    get localStorage() { throw new Error("blocked"); },
    sessionStorage: fakeSession,
  }), fakeSession);
  assert.equal(resolveAuthStorage({
    get localStorage() { throw new Error("blocked"); },
    get sessionStorage() { throw new Error("blocked"); },
  }), undefined);
  assert.equal(resolveAuthStorage({}), undefined);

  assert.equal(cloudBadgeText({ configured: false }), "Sólo en este dispositivo");
  assert.equal(cloudBadgeText({ configured: true, state: "signed-out" }), "Sin sesión");
  assert.equal(cloudBadgeText({ configured: true, state: "denied" }), "Acceso denegado");
  assert.equal(cloudBadgeText({ configured: true, state: "error" }), "Sin conexión");
  assert.equal(cloudBadgeText({ configured: true, state: "authorized", unlocked: false }), "Conectado · Clave bloqueada");
  assert.equal(cloudBadgeText({ configured: true, state: "authorized", unlocked: true }), "Archivo compartido desbloqueado");
});

test("CLOUD-02 (Fase 2 · PR 1): modo solo local sin Supabase y errores de construcción/suscriptor", async () => {
  assert.throws(() => createCloudSessionController());
  const elements = makeElements();
  const controller = createCloudSessionController({ url: "", key: "", elements });
  assert.throws(() => controller.subscribe("not-a-fn"), TypeError);
  await assert.rejects(controller.withUnlocked(async () => "nope"));
  const state = await controller.init();
  assert.equal(state.configured, false);
  assert.equal(state.state, "local");
  assert.equal(elements.login.hidden, true);
  assert.equal(elements.keyPanel.hidden, true);
  assert.equal(elements.triggerLabel.textContent, "Sólo en este dispositivo");
  assert.equal(controller.getClient(), null);
  assert.deepEqual(await controller.refresh(), state);
  await elements.keyUnlock.onclick(); // seguro sin gate
});

test("CLOUD-02 (Fase 2 · PR 1): ciclo completo en index.html (localStorage OAuth, clave 256b solo en RAM, withUnlocked, lock y pagehide)", async () => {
  const realCode = await generateRecoveryCode();
  const realKey = await unlockRecoveryCode(realCode);
  const localData = new Map();
  const fakeLocalStorage = {
    getItem: k => localData.get(k) ?? null,
    setItem: (k, v) => localData.set(k, String(v)),
    removeItem: k => localData.delete(k),
  };
  const state = {
    session: { userId: "11111111-1111-4111-8111-111111111111" },
    members: [{ archive_id: "22222222-2222-4222-8222-222222222222", role: "owner" }],
    archive: { id: "22222222-2222-4222-8222-222222222222", fingerprint: null },
    oauthErr: false,
    signOutErr: false,
    throwRefresh: false,
    throwInit: false,
  };
  const supa = makeFakeSupabase(state);
  const elements = makeElements();
  const pageListeners = new Map();
  const seenStates = [];
  const controller = createCloudSessionController({
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key_123",
    createClient: supa.createClient,
    elements,
    location: { href: "https://archivito.pages.dev/app/index.html" },
    addEventListener: (ev, fn) => pageListeners.set(ev, fn),
    root: { localStorage: fakeLocalStorage },
  });
  const unsubBad = controller.subscribe(() => { throw new Error("observer boom"); });
  const unsub = controller.subscribe(s => seenStates.push(s));

  const initState = await controller.init();
  assert.equal(initState.state, "authorized");
  assert.equal(initState.role, "owner");
  assert.equal(initState.unlocked, false);
  assert.equal(supa.getLastOptions().auth.storageKey, AUTH_STORAGE_KEY);
  assert.equal(supa.getLastOptions().auth.storage, fakeLocalStorage);
  assert.equal(elements.triggerLabel.textContent, "Conectado · Clave bloqueada");
  assert.equal(elements.dot.classList.classes.has("online"), true);

  // Generar código candidato como propietario + mostrar + bloquear.
  await elements.keyGenerate.onclick();
  assert.ok(elements.keyCode.value.length > 20);
  assert.match(elements.keyFingerprint.textContent, /Huella candidata/);
  elements.keyShow.checked = true;
  elements.keyShow.onchange();
  assert.equal(elements.keyCode.type, "text");
  elements.keyLock.onclick();
  assert.equal(elements.keyCode.value, "");
  assert.equal(elements.keyCode.type, "password");

  // Editor sin huella registrada.
  state.members = [{ archive_id: state.archive.id, role: "editor" }];
  await controller.refresh();
  assert.match(elements.status.textContent, /Acceso autorizado \(editor\)/);
  assert.match(elements.keyStatus.textContent, /propietario debe completar/);

  // Huella registrada -> desbloquear clave 256 bits en RAM y ejecutar withUnlocked.
  state.archive.fingerprint = realKey.keyId;
  await controller.refresh();
  await assert.rejects(controller.withUnlocked(async () => "locked"));
  elements.keyCode.value = realCode;
  await elements.keyUnlock.onclick();
  assert.equal(controller.getState().unlocked, true);
  assert.equal(elements.triggerLabel.textContent, "Archivo compartido desbloqueado");
  assert.equal(elements.dot.classList.classes.has("unlocked"), true);
  assert.equal(elements.keyCode.value, "");
  // Garantía crítica: la clave de 256 bits jamás se guarda en localStorage.
  const serializedStorage = JSON.stringify([...localData.entries()]);
  assert.equal(serializedStorage.includes(realCode), false);
  assert.equal(serializedStorage.includes(realKey.keyId), false);

  const scopeSeen = await controller.withUnlocked(async (_keyObj, scope) => scope);
  assert.equal(scopeSeen.unlocked, true);
  assert.equal(scopeSeen.keyId, realKey.keyId);

  // Código inválido rechaza y limpia.
  elements.keyCode.value = "codigo-invalido";
  await elements.keyUnlock.onclick();
  assert.equal(controller.getState().unlocked, false);
  assert.match(elements.keyStatus.textContent, /Operación rechazada/);

  // Denegado y error de red.
  state.members = [];
  await controller.refresh();
  assert.equal(controller.getState().state, "denied");
  assert.equal(elements.triggerLabel.textContent, "Acceso denegado");

  state.throwRefresh = true;
  await elements.retry.onclick();
  assert.equal(controller.getState().state, "error");
  assert.equal(elements.triggerLabel.textContent, "Sin conexión");
  state.throwRefresh = false;

  // Logout con fallo y luego exitoso + login OAuth éxito/fallo.
  state.signOutErr = true;
  await elements.logout.onclick();
  assert.match(elements.status.textContent, /No se pudo cerrar la sesión/);
  state.signOutErr = false;
  await elements.logout.onclick();
  assert.equal(controller.getState().state, "signed-out");
  assert.equal(elements.triggerLabel.textContent, "Sin sesión");

  await elements.login.onclick();
  state.oauthErr = true;
  await elements.login.onclick();
  assert.match(elements.status.textContent, /No se pudo iniciar Google OAuth/);

  // onAuthStateChange y pagehide limpian el panel y bloquean la clave.
  supa.triggerAuthChange();
  await waitTick();
  pageListeners.get("pagehide")?.();
  assert.equal(elements.keyPanel.hidden, true);
  assert.equal(controller.getState().unlocked, false);
  assert.ok(seenStates.length > 0);
  unsub();
  unsubBad();

  // Fallo en createClient se degrada sin romper la biblioteca local.
  state.throwInit = true;
  const broken = createCloudSessionController({
    url: "https://demo.supabase.co",
    key: "sb_publishable_demo_key_123",
    createClient: supa.createClient,
    elements: makeElements(),
  });
  const errState = await broken.init();
  assert.equal(errState.state, "error");
});

test("CLOUD-02 (Fase 2 · PR 1): cloud-entry.js expone window.ArchivitoCloudSession y window.ArchivitoSyncUi en modo local limpio", async () => {
  const domIds = [
    "cloud-trigger-label", "cloud-dot", "cloud-status", "cloud-login", "cloud-logout", "cloud-retry",
    "cloud-key-panel", "cloud-key-status", "cloud-key-code", "cloud-key-show",
    "cloud-key-generate", "cloud-key-unlock", "cloud-key-lock", "cloud-key-fingerprint",
    "cloud-sync-panel", "cloud-sync-status", "cloud-quota-summary", "cloud-sync-counts", "cloud-sync-now",
    "cloud-review-conflicts", "conflict-wrap", "conflict-status", "conflict-local-summary",
    "conflict-remote-summary", "conflict-keep-both", "conflict-accept-remote", "conflict-keep-local",
    "conflict-close", "conflict-cancel",
  ];
  const map = new Map(domIds.map(id => [id, { textContent: "", value: "", type: "text", hidden: false, disabled: false, checked: false, classList: makeClassList() }]));
  const saved = {
    document: globalThis.document,
    __ARCHIVITO_SUPABASE_URL__: globalThis.__ARCHIVITO_SUPABASE_URL__,
    __ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__: globalThis.__ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__,
    ArchivitoCloudSession: globalThis.ArchivitoCloudSession,
    ArchivitoSyncUi: globalThis.ArchivitoSyncUi,
  };
  globalThis.document = { getElementById: id => map.get(id) || null };
  globalThis.__ARCHIVITO_SUPABASE_URL__ = "";
  globalThis.__ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__ = "";

  const hook = registerHooks({
    resolve(specifier, ctx, next) {
      if (specifier === "@supabase/supabase-js") {
        return { url: "test:fake-supabase-cloud-entry", shortCircuit: true };
      }
      return next(specifier, ctx);
    },
    load(modUrl, ctx, next) {
      if (modUrl === "test:fake-supabase-cloud-entry") {
        return { format: "module", source: "export function createClient() { return null; }", shortCircuit: true };
      }
      return next(modUrl, ctx);
    },
  });
  try {
    await import("../app/cloud-entry.js");
    await waitTick();
    assert.ok(globalThis.ArchivitoCloudSession);
    assert.equal(Object.isFrozen(globalThis.ArchivitoCloudSession), true);
    assert.equal(globalThis.ArchivitoCloudSession.getState().state, "local");
    assert.ok(globalThis.ArchivitoSyncUi);
    assert.equal(Object.isFrozen(globalThis.ArchivitoSyncUi), true);
    assert.equal(globalThis.ArchivitoSyncUi.badgeFor("demo"), null);
    assert.equal(globalThis.ArchivitoSyncUi.getSnapshot(), null);
    assert.equal(map.get("cloud-trigger-label").textContent, "Sólo en este dispositivo");
    assert.equal(map.get("cloud-sync-panel").hidden, true);
  } finally {
    hook.deregister();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }
});

